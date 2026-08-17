"""Admin Panel: users, audit logs, feature flags, settings, platform stats."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..core.rbac import ROLES
from ..core.security import hash_password
from ..models import (
    AIProvider,
    AppSetting,
    AuditLog,
    Dataset,
    FeatureFlag,
    InferenceLog,
    Model,
    Notification,
    Prediction,
    Report,
    Scenario,
    User,
)
from ..schemas import FeatureFlagIn, SettingsIn, UserOut, UserUpdate

router = APIRouter(prefix="/api/admin", tags=["admin"])


# --------------------------------------------------------------------------
# Users
# --------------------------------------------------------------------------
@router.get("/users")
def list_users(db: Session = Depends(get_db), user: User = Depends(require_permission("admin.users"))):
    rows = db.query(User).order_by(User.created_at.desc()).all()
    return [_user_out(u, db) for u in rows]


def _user_out(u: User, db: Session) -> dict:
    return {
        "id": u.id, "username": u.username, "email": u.email, "full_name": u.full_name,
        "role": u.role, "is_active": u.is_active,
        "created_at": u.created_at.isoformat() if u.created_at else None,
        "last_login": u.last_login.isoformat() if u.last_login else None,
        "predictions": db.query(Prediction).filter(Prediction.created_by == u.id).count(),
        "models": db.query(Model).filter(Model.created_by == u.id).count(),
        "datasets": db.query(Dataset).filter(Dataset.created_by == u.id).count(),
    }


@router.post("/users")
def create_user(payload: dict, request: Request, db: Session = Depends(get_db),
                user: User = Depends(require_permission("admin.users"))):
    username = payload.get("username", "")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=409, detail="Username already exists")
    role = payload.get("role", "business_analyst")
    if role not in ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    u = User(
        username=username,
        email=payload.get("email", f"{username}@localhost"),
        full_name=payload.get("full_name", username),
        hashed_password=hash_password(payload.get("password", "ChangeMe123!")),
        role=role,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    write_audit(db, user, "admin.user.create", "user", str(u.id), {"username": u.username, "role": u.role}, client_ip(request))
    return _user_out(u, db)


@router.put("/users/{user_id}")
def update_user(user_id: int, payload: UserUpdate, request: Request, db: Session = Depends(get_db),
                user: User = Depends(require_permission("admin.users"))):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.role is not None:
        if payload.role not in ROLES:
            raise HTTPException(status_code=400, detail="Invalid role")
        target.role = payload.role
    if payload.full_name is not None:
        target.full_name = payload.full_name
    if payload.email is not None:
        target.email = payload.email
    if payload.is_active is not None:
        target.is_active = payload.is_active
    if payload.password:
        target.hashed_password = hash_password(payload.password)
    db.commit()
    db.refresh(target)
    write_audit(db, user, "admin.user.update", "user", str(user_id),
                {"role": payload.role} if payload.role else None, client_ip(request))
    return _user_out(target, db)


@router.delete("/users/{user_id}")
def delete_user(user_id: int, request: Request, db: Session = Depends(get_db),
                user: User = Depends(require_permission("admin.users"))):
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(target)
    db.commit()
    write_audit(db, user, "admin.user.delete", "user", str(user_id), {"username": target.username}, client_ip(request))
    return {"ok": True}


# --------------------------------------------------------------------------
# Audit / stats / flags / settings
# --------------------------------------------------------------------------
@router.get("/audit")
def audit_logs(limit: int = 200, action: str | None = None, db: Session = Depends(get_db),
               user: User = Depends(require_permission("admin.audit"))):
    q = db.query(AuditLog)
    if action:
        q = q.filter(AuditLog.action == action)
    rows = q.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [{
        "id": r.id, "username": r.username, "action": r.action, "resource_type": r.resource_type,
        "resource_id": r.resource_id, "detail": r.detail, "ip": r.ip,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]


@router.get("/stats")
def platform_stats(db: Session = Depends(get_db), user: User = Depends(require_permission("admin.users"))):
    models = db.query(Model).all()
    predictions = db.query(Prediction).count()
    datasets = db.query(Dataset).count()
    users = db.query(User).count()
    scenarios = db.query(Scenario).count()
    reports = db.query(Report).count()
    deployed = db.query(Model).filter(Model.is_deployed.is_(True)).count()
    providers = db.query(AIProvider).count()
    active_providers = db.query(AIProvider).filter(AIProvider.enabled.is_(True)).count()

    models_by_algo: dict[str, int] = {}
    for m in models:
        models_by_algo[m.algorithm] = models_by_algo.get(m.algorithm, 0) + 1

    status_counts = {"ready": 0, "training": 0, "failed": 0, "deprecated": 0}
    for m in models:
        status_counts[m.status] = status_counts.get(m.status, 0) + 1

    return {
        "users": users, "datasets": datasets, "models": len(models), "predictions": predictions,
        "scenarios": scenarios, "reports": reports, "deployed_models": deployed,
        "ai_providers": providers, "active_providers": active_providers,
        "models_by_algorithm": models_by_algo,
        "model_status": status_counts,
        "inference_calls": db.query(InferenceLog).count(),
    }


@router.get("/flags")
def get_flags(db: Session = Depends(get_db), user: User = Depends(require_permission("admin.flags"))):
    rows = db.query(FeatureFlag).all()
    return {f.key: {"enabled": f.enabled, "description": f.description} for f in rows}


@router.put("/flags/{key}")
def set_flag(key: str, payload: FeatureFlagIn, request: Request, db: Session = Depends(get_db),
             user: User = Depends(require_permission("admin.flags"))):
    flag = db.get(FeatureFlag, key)
    if not flag:
        flag = FeatureFlag(key=key, enabled=payload.enabled, description=payload.description)
        db.add(flag)
    else:
        flag.enabled = payload.enabled
        flag.description = payload.description
    db.commit()
    write_audit(db, user, "admin.flag", "flag", key, {"enabled": payload.enabled}, client_ip(request))
    return {"key": key, "enabled": flag.enabled}


@router.get("/settings")
def get_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(AppSetting).all()
    return {s.key: s.value for s in rows}


@router.put("/settings/{key}")
def set_setting(key: str, payload: SettingsIn, request: Request, db: Session = Depends(get_db),
                user: User = Depends(require_permission("admin.settings"))):
    s = db.get(AppSetting, key)
    if not s:
        s = AppSetting(key=key, value=payload.value)
        db.add(s)
    else:
        s.value = payload.value
    db.commit()
    write_audit(db, user, "admin.settings", "settings", key, {}, client_ip(request))
    return {"key": key, "value": s.value}
