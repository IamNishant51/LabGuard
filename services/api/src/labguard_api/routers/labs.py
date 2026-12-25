"""Lab endpoints (M2 surface): create/list/get labs, manage memberships.

Device CRUD, search, and audit events live in routers/devices.py (M3).
Every route is server-side authorized: global admins see everything,
other users only labs they belong to, and anything else is 404.
"""

import math
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from labguard_api import audit
from labguard_api.database import get_db
from labguard_api.deps import CurrentUser, GlobalAdmin, get_visible_lab, require_lab_manager
from labguard_api.errors import ApiError, lab_not_found
from labguard_api.models import Lab, LabMembership, Role, User
from labguard_api.schemas import LabIn, LabOut, LabPatch, MemberIn, MemberOut, Page

router = APIRouter(prefix="/api/v1/labs", tags=["labs"])

MAX_PAGE_SIZE = 100


@router.post("", response_model=LabOut, status_code=201)
def create_lab(payload: LabIn, _admin: GlobalAdmin, db: Session = Depends(get_db)) -> Lab:
    lab = Lab(name=payload.name.strip(), location=payload.location)
    db.add(lab)
    try:
        db.flush()
    except IntegrityError:
        raise ApiError("LAB_EXISTS", "A lab with this name already exists.", 409)
    audit.record_audit(
        db,
        actor=_admin,
        action=audit.LAB_CREATED,
        entity_type="lab",
        entity_id=lab.id,
        metadata={"lab_id": str(lab.id), "name": lab.name},
    )
    return lab


@router.get("", response_model=Page)
def list_labs(
    user: CurrentUser,
    db: Session = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = select(Lab).where(Lab.is_active.is_(True))
    if user.role != Role.ADMIN:
        base = base.join(LabMembership, LabMembership.lab_id == Lab.id).where(
            LabMembership.user_id == user.id
        )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    labs = list(db.scalars(base.order_by(Lab.name).offset((page - 1) * page_size).limit(page_size)))
    return Page(
        items=[LabOut.model_validate(lab).model_dump(mode="json") for lab in labs],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.get("/{lab_id}", response_model=LabOut)
def get_lab(lab_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)) -> Lab:
    return get_visible_lab(db, user, lab_id)


@router.patch("/{lab_id}", response_model=LabOut)
def update_lab(
    lab_id: uuid.UUID,
    payload: LabPatch,
    _admin: GlobalAdmin,
    db: Session = Depends(get_db),
) -> Lab:
    """Rename a lab or edit/clear its location. No-op patches write no audit."""
    lab = get_visible_lab(db, _admin, lab_id)
    # Assignments live inside the savepoint: a lost rename race rolls the
    # object state back too (mirrors incident alert-link attachment), so the
    # session stays usable and the race reports 409 instead of failing.
    changed: list[str] = []
    try:
        with db.begin_nested():
            if payload.name is not None and payload.name != lab.name:
                lab.name = payload.name
                changed.append("name")
            if "location" in payload.model_fields_set and payload.location != lab.location:
                lab.location = payload.location
                changed.append("location")
            db.flush()
    except IntegrityError:
        raise ApiError("LAB_EXISTS", "A lab with this name already exists.", 409)
    if not changed:
        return lab
    audit.record_audit(
        db,
        actor=_admin,
        action=audit.LAB_UPDATED,
        entity_type="lab",
        entity_id=lab.id,
        metadata={"lab_id": str(lab.id), "name": lab.name, "changed": changed},
    )
    return lab


@router.get("/{lab_id}/members", response_model=list[MemberOut])
def list_members(
    lab_id: uuid.UUID, user: CurrentUser, db: Session = Depends(get_db)
) -> list[MemberOut]:
    """Lab members, visible to anyone who may see the lab (M9 admin UI).

    Bounded to 500 rows: a lab has a handful of staff, not a paged dataset.
    """
    lab = get_visible_lab(db, user, lab_id)
    rows = db.execute(
        select(User, LabMembership.role)
        .join(LabMembership, LabMembership.user_id == User.id)
        .where(LabMembership.lab_id == lab.id)
        .order_by(User.display_name, User.email)
        .limit(500)
    ).all()
    return [
        MemberOut(
            user_id=member.id,
            email=member.email,
            display_name=member.display_name,
            role=role,
        )
        for member, role in rows
    ]


@router.post("/{lab_id}/members", response_model=MemberOut, status_code=201)
def add_member(
    lab_id: uuid.UUID,
    payload: MemberIn,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> MemberOut:
    lab = require_lab_manager(db, user, lab_id)
    member = db.get(User, payload.user_id)
    if member is None or not member.is_active:
        raise ApiError("USER_NOT_FOUND", "The requested user was not found.", 404)
    existing = db.get(LabMembership, (payload.user_id, lab.id))
    if existing is not None:
        if existing.role == payload.role:
            return _member_out(member, existing.role)
        existing.role = payload.role
        db.flush()
        _audit_membership(db, user, audit.LAB_MEMBER_UPDATED, lab, member, existing.role)
        return _member_out(member, existing.role)
    try:
        with db.begin_nested():
            db.add(LabMembership(user_id=member.id, lab_id=lab.id, role=payload.role))
            db.flush()
    except IntegrityError:
        # Lost a concurrent-insert race for the same membership: the row
        # now exists, so fall back to updating it instead of failing.
        existing = db.get(LabMembership, (payload.user_id, lab.id))
        if existing is None:
            raise
        existing.role = payload.role
        db.flush()
        _audit_membership(db, user, audit.LAB_MEMBER_UPDATED, lab, member, existing.role)
        return _member_out(member, existing.role)
    _audit_membership(db, user, audit.LAB_MEMBER_ADDED, lab, member, payload.role)
    return _member_out(member, payload.role)


def _member_out(member: User, role: str) -> MemberOut:
    return MemberOut(
        user_id=member.id, email=member.email, display_name=member.display_name, role=role
    )


def _audit_membership(
    db: Session, actor: User, action: str, lab: Lab, member: User, role: str
) -> None:
    """Granting or changing lab access is an administrative act: record who did it."""
    audit.record_audit(
        db,
        actor=actor,
        action=action,
        entity_type="lab",
        entity_id=lab.id,
        metadata={
            "lab_id": str(lab.id),
            "user_id": str(member.id),
            "email": member.email,
            "role": role,
        },
    )


@router.delete("/{lab_id}/members/{user_id}", status_code=204)
def remove_member(
    lab_id: uuid.UUID,
    user_id: uuid.UUID,
    user: CurrentUser,
    db: Session = Depends(get_db),
) -> None:
    lab = require_lab_manager(db, user, lab_id)
    existing = db.get(LabMembership, (user_id, lab.id))
    if existing is None:
        raise lab_not_found()
    member = db.get(User, user_id)
    removed_role = existing.role
    db.delete(existing)
    db.flush()
    if member is not None:
        _audit_membership(db, user, audit.LAB_MEMBER_REMOVED, lab, member, removed_role)
