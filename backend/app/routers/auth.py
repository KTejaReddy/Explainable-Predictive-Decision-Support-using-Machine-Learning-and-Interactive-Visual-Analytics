"""Authentication: login, register, profile, password change."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, write_audit
from ..core.rbac import ROLES, permissions_for_role
from ..core.security import create_access_token, hash_password, verify_password
from ..models import User
from ..schemas import (
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    TokenOut,
    UserOut,
    UserUpdate,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == req.username).first()
    if not user or not verify_password(req.password, user.hashed_password):
        write_audit(db, None, "auth.login_failed", "user", req.username, {"username": req.username}, client_ip(request))
        raise HTTPException(status_code=401, detail="Invalid username or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled. Contact an administrator.")
    user.last_login = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    write_audit(db, user, "auth.login", "user", str(user.id), {"role": user.role}, client_ip(request))
    token = create_access_token(user.id, user.role, {"username": user.username})
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenOut)
def register(req: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    if req.role not in ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    if db.query(User).filter(User.username == req.username).first():
        raise HTTPException(status_code=409, detail="Username already taken")
    if db.query(User).filter(User.email == req.email).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    # Public registration is limited to analyst/executive; admins/scientists are provisioned by admins.
    if req.role in ("admin", "data_scientist"):
        req.role = "business_analyst"
    user = User(
        username=req.username,
        email=req.email,
        full_name=req.full_name or req.username,
        hashed_password=hash_password(req.password),
        role=req.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    write_audit(db, user, "auth.register", "user", str(user.id), {"role": user.role}, client_ip(request))
    token = create_access_token(user.id, user.role)
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=dict)
def me(user: User = Depends(get_current_user)):
    return {
        "user": UserOut.model_validate(user).model_dump(),
        "permissions": permissions_for_role(user.role),
        "role": user.role,
    }


@router.put("/me", response_model=UserOut)
def update_profile(payload: UserUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.email is not None:
        user.email = payload.email
    if payload.password is not None:
        user.hashed_password = hash_password(payload.password)
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password")
def change_password(payload: ChangePasswordRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    write_audit(db, user, "auth.password_change", "user", str(user.id))
    return {"ok": True}
