"""Staff account administration (M9): global-admin-only create/list/update.

Bootstrap creates the first global admin; this router creates the rest and
lets an admin change a display name, role, active flag, or password. There
is no delete: deactivation keeps audit history and blocks login. Every
mutation writes one audit row in the same transaction; no-op patches write
none (mirrors the device/incident rule). Passwords and hashes never appear
in responses or audit metadata.
"""

import math
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from labguard_api import audit
from labguard_api.database import get_db
from labguard_api.deps import GlobalAdmin
from labguard_api.errors import ApiError
from labguard_api.models import User, UserSession
from labguard_api.routers.devices import _escape_like
from labguard_api.schemas import Page, UserIn, UserOut, UserPatch
from labguard_api.security import hash_password

router = APIRouter(prefix="/api/v1/users", tags=["users"])

MAX_PAGE_SIZE = 100
MAX_QUERY_LEN = 100


def user_not_found() -> ApiError:
    return ApiError("USER_NOT_FOUND", "The requested user was not found.", 404)


@router.post("", response_model=UserOut, status_code=201)
def create_user(payload: UserIn, admin: GlobalAdmin, db: Session = Depends(get_db)) -> User:
    user = User(
        email=payload.email,
        display_name=payload.display_name,
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        # Email is the unique identity; a lost race reports the conflict.
        raise ApiError("USER_EXISTS", "An account with this email already exists.", 409)
    audit.record_audit(
        db,
        actor=admin,
        action=audit.USER_CREATED,
        entity_type="user",
        entity_id=user.id,
        metadata={"email": user.email, "display_name": user.display_name, "role": user.role},
    )
    return user


@router.get("", response_model=Page)
def list_users(
    _admin: GlobalAdmin,
    db: Session = Depends(get_db),
    q: str | None = Query(default=None, max_length=MAX_QUERY_LEN),
    is_active: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = select(User)
    if q is not None and q.strip():
        needle = f"%{_escape_like(q.strip().lower())}%"
        base = base.where(
            or_(
                func.lower(User.email).like(needle, escape="\\"),
                func.lower(User.display_name).like(needle, escape="\\"),
            )
        )
    if is_active is not None:
        base = base.where(User.is_active.is_(is_active))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    users = list(
        db.scalars(base.order_by(User.email).offset((page - 1) * page_size).limit(page_size))
    )
    return Page(
        items=[UserOut.model_validate(u).model_dump(mode="json") for u in users],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    payload: UserPatch,
    admin: GlobalAdmin,
    db: Session = Depends(get_db),
) -> User:
    """Apply only changed fields; a password change also revokes that user's sessions."""
    user = db.get(User, user_id)
    if user is None:
        raise user_not_found()
    # An admin must not lock themselves out of the only account they control.
    if user.id == admin.id and (
        payload.is_active is False or (payload.role is not None and payload.role != user.role)
    ):
        raise ApiError(
            "SELF_LOCKOUT",
            "You cannot deactivate or change the role of your own account.",
            409,
        )
    changed: list[str] = []
    if payload.display_name is not None and payload.display_name != user.display_name:
        user.display_name = payload.display_name
        changed.append("display_name")
    if payload.role is not None and payload.role != user.role:
        user.role = payload.role
        changed.append("role")
    if payload.is_active is not None and payload.is_active != user.is_active:
        user.is_active = payload.is_active
        changed.append("is_active")
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
        db.execute(
            update(UserSession)
            .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(timezone.utc))
        )
        changed.append("password")
    if not changed:
        return user
    db.flush()
    audit.record_audit(
        db,
        actor=admin,
        action=audit.USER_UPDATED,
        entity_type="user",
        entity_id=user.id,
        metadata={
            "email": user.email,
            "display_name": user.display_name,
            "role": user.role,
            "is_active": user.is_active,
            "changed": changed,
        },
    )
    return user
