"""Notifications and audit helpers."""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..core.deps import write_audit
from ..models import AuditLog, Notification, User


def notify(
    db: Session,
    user_id: int | None,
    title: str,
    body: str = "",
    kind: str = "info",
    link: str = "",
) -> Notification | None:
    if user_id is None:
        return None
    n = Notification(user_id=user_id, title=title, body=body, kind=kind, link=link)
    db.add(n)
    db.commit()
    db.refresh(n)
    return n


def audit(db: Session, user: User | None, action: str, resource_type: str = "", resource_id: str = "", detail: dict | None = None, ip: str = "") -> None:
    write_audit(db, user, action, resource_type, resource_id, detail, ip)


def recent_audit(db: Session, limit: int = 100) -> list[AuditLog]:
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
