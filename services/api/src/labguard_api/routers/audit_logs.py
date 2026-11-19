"""Audit-log read surface (M9). Global-admin-only, newest first.

Rows are written by the services that perform the change (see
``labguard_api.audit``); this router never writes. Metadata is allow-listed
at write time, so nothing secret can appear here.
"""

import math

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from labguard_api.database import get_db
from labguard_api.deps import GlobalAdmin
from labguard_api.models import AuditLog, User
from labguard_api.schemas import AuditLogOut, Page

router = APIRouter(prefix="/api/v1/audit-logs", tags=["audit"])

MAX_PAGE_SIZE = 100
MAX_QUERY_LEN = 64


@router.get("", response_model=Page)
def list_audit_logs(
    _admin: GlobalAdmin,
    db: Session = Depends(get_db),
    action: str | None = Query(default=None, max_length=MAX_QUERY_LEN),
    entity_type: str | None = Query(default=None, max_length=MAX_QUERY_LEN),
    entity_id: str | None = Query(default=None, max_length=MAX_QUERY_LEN),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
) -> Page:
    base = select(AuditLog)
    if action:
        base = base.where(AuditLog.action == action)
    if entity_type:
        base = base.where(AuditLog.entity_type == entity_type)
    if entity_id:
        base = base.where(AuditLog.entity_id == entity_id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    pages = max(math.ceil(total / page_size), 1)
    page = min(page, pages)
    rows = db.execute(
        base.add_columns(User.email, User.display_name)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = [
        AuditLogOut(
            id=row[0].id,
            actor_user_id=row[0].actor_user_id,
            actor_email=row[1],
            actor_display_name=row[2],
            action=row[0].action,
            entity_type=row[0].entity_type,
            entity_id=row[0].entity_id,
            metadata=row[0].meta,
            created_at=row[0].created_at,
        ).model_dump(mode="json")
        for row in rows
    ]
    return Page(items=items, page=page, page_size=page_size, total=total)
