"""AI Integrations: BYOK provider management (admin), chat, prompt studio, logs."""
from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..core.security import encrypt_secret
from ..models import AIProvider, Dataset, InferenceLog, Model, Prediction, PromptTemplate, Scenario, User
from ..schemas import (
    AIProviderIn,
    AIProviderOut,
    ChatOut,
    ChatRequest,
    PromptTemplateIn,
)
from ..services.ai_service import (
    DEFAULT_BASE_URLS,
    DEFAULT_MODELS,
    PROVIDER_TYPES,
    build_system_context,
    chat_with_provider,
    fallback_chat,
    serialize_provider,
    test_connection,
)

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.get("/provider-types")
def provider_types(user: User = Depends(get_current_user)):
    return [
        {"key": t, "label": t.replace("_", " ").title(), "default_base_url": DEFAULT_BASE_URLS.get(t, ""),
         "default_model": DEFAULT_MODELS.get(t, "")}
        for t in PROVIDER_TYPES
    ]


@router.get("/providers")
def list_providers(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(AIProvider).order_by(AIProvider.created_at.asc()).all()
    out = []
    for p in rows:
        ser = serialize_provider(p)
        if user.role != "admin":
            ser.pop("key_masked", None)
            ser["has_key"] = bool(p.api_key_encrypted)
        out.append(ser)
    return out


@router.post("/providers")
def create_provider(payload: AIProviderIn, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require_permission("ai.manage"))):
    if payload.provider_type not in PROVIDER_TYPES:
        raise HTTPException(status_code=400, detail=f"Unknown provider type. Allowed: {PROVIDER_TYPES}")
    if db.query(AIProvider).filter(AIProvider.name == payload.name).first():
        raise HTTPException(status_code=409, detail="Provider name already exists")
    p = AIProvider(
        name=payload.name,
        provider_type=payload.provider_type,
        base_url=payload.base_url or DEFAULT_BASE_URLS.get(payload.provider_type, ""),
        api_key_encrypted=encrypt_secret(payload.api_key) if payload.api_key else "",
        model=payload.model or DEFAULT_MODELS.get(payload.provider_type, ""),
        extra=payload.extra or {},
        enabled=payload.enabled,
        is_default=payload.is_default,
        created_by=user.id,
    )
    if p.is_default:
        for other in db.query(AIProvider).filter(AIProvider.is_default.is_(True)).all():
            other.is_default = False
    db.add(p)
    db.commit()
    db.refresh(p)
    write_audit(db, user, "ai.provider.create", "provider", str(p.id), {"name": p.name, "type": p.provider_type}, client_ip(request))
    return serialize_provider(p)


@router.put("/providers/{provider_id}")
def update_provider(provider_id: int, payload: AIProviderIn, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require_permission("ai.manage"))):
    p = db.get(AIProvider, provider_id)
    if not p:
        raise HTTPException(status_code=404, detail="Provider not found")
    if payload.name != p.name and db.query(AIProvider).filter(AIProvider.name == payload.name).first():
        raise HTTPException(status_code=409, detail="Provider name already exists")
    p.name = payload.name
    p.provider_type = payload.provider_type
    p.base_url = payload.base_url or DEFAULT_BASE_URLS.get(payload.provider_type, "")
    if payload.api_key:
        p.api_key_encrypted = encrypt_secret(payload.api_key)
    p.model = payload.model or DEFAULT_MODELS.get(payload.provider_type, "")
    p.extra = payload.extra or {}
    p.enabled = payload.enabled
    p.is_default = payload.is_default
    if p.is_default:
        for other in db.query(AIProvider).filter(AIProvider.is_default.is_(True), AIProvider.id != p.id).all():
            other.is_default = False
    db.commit()
    db.refresh(p)
    write_audit(db, user, "ai.provider.update", "provider", str(p.id), {"name": p.name}, client_ip(request))
    return serialize_provider(p)


@router.delete("/providers/{provider_id}")
def delete_provider(provider_id: int, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require_permission("ai.manage"))):
    p = db.get(AIProvider, provider_id)
    if not p:
        raise HTTPException(status_code=404, detail="Provider not found")
    db.delete(p)
    db.commit()
    write_audit(db, user, "ai.provider.delete", "provider", str(provider_id), {"name": p.name}, client_ip(request))
    return {"ok": True}


@router.post("/providers/{provider_id}/test")
async def test_provider(provider_id: int, request: Request, db: Session = Depends(get_db),
                        user: User = Depends(require_permission("ai.manage"))):
    p = db.get(AIProvider, provider_id)
    if not p:
        raise HTTPException(status_code=404, detail="Provider not found")
    res = await test_connection(p)
    p.health_status = "ok" if res.get("ok") else "error"
    p.health_detail = "" if res.get("ok") else res.get("error", "")
    from datetime import datetime, timezone
    p.last_checked = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    write_audit(db, user, "ai.provider.test", "provider", str(p.id), {"ok": res.get("ok")}, client_ip(request))
    return res


# --------------------------------------------------------------------------
# Chat
# --------------------------------------------------------------------------
@router.post("/chat", response_model=ChatOut)
async def chat(payload: ChatRequest, request: Request, db: Session = Depends(get_db),
               user: User = Depends(require_permission("ai.chat"))):
    context = await _enrich_context(db, payload.context)
    provider = None
    if payload.provider_id:
        provider = db.get(AIProvider, payload.provider_id)
        if not provider:
            raise HTTPException(status_code=404, detail="Provider not found")
    elif payload.context.get("provider_id"):
        provider = db.get(AIProvider, payload.context["provider_id"])
    if provider is None:
        provider = db.query(AIProvider).filter(AIProvider.is_default.is_(True), AIProvider.enabled.is_(True)).first()
    if provider is None:
        provider = db.query(AIProvider).filter(AIProvider.enabled.is_(True)).first()

    msgs = [{"role": m.role, "content": m.content} for m in payload.messages]
    system_prompt = build_system_context(context)

    used_fallback = False
    provider_name = "local"
    model_name = "local-rules"
    latency = 0
    tokens_in = tokens_out = 0
    reply = ""
    error = ""

    if provider:
        try:
            full_msgs = [{"role": "system", "content": system_prompt}] + msgs
            res = await chat_with_provider(provider, full_msgs, payload.temperature)
            reply = res["reply"]
            provider_name = provider.name
            model_name = res["model"]
            latency = res["latency_ms"]
            tokens_in, tokens_out = res["tokens_in"], res["tokens_out"]
            used_fallback = bool(res.get("used_fallback"))
        except Exception as exc:
            error = str(exc)[:300]
            fallback = fallback_chat(msgs, context)
            reply = (
                f"⚠️ *Provider '{provider.name}' failed ({error}). Falling back to the local explanation engine:*\n\n"
                + fallback["reply"]
            )
            used_fallback = True
            provider_name = f"{provider.name} (fallback)"
            latency = fallback["latency_ms"]
            tokens_in, tokens_out = fallback["tokens_in"], fallback["tokens_out"]
    else:
        fallback = fallback_chat(msgs, context)
        reply = fallback["reply"]
        used_fallback = True
        latency = fallback["latency_ms"]
        tokens_in, tokens_out = fallback["tokens_in"], fallback["tokens_out"]

    db.add(InferenceLog(
        provider_id=provider.id if provider else None,
        provider_name=provider_name,
        model=model_name,
        purpose="chat",
        prompt_preview=msgs[-1]["content"][:380] if msgs else "",
        response_preview=reply[:380],
        tokens_in=tokens_in,
        tokens_out=tokens_out,
        latency_ms=latency,
        status="fallback" if used_fallback else "ok",
        error=error,
        created_by=user.id,
    ))
    db.commit()
    write_audit(db, user, "ai.chat", "ai", "", {"provider": provider_name, "fallback": used_fallback}, client_ip(request))
    return ChatOut(reply=reply, provider=provider_name, model=model_name,
                   used_fallback=used_fallback, latency_ms=latency, context_summary=_context_summary(context))


async def _enrich_context(db: Session, context: dict) -> dict:
    out: dict = {}
    if context.get("model_id"):
        m = db.get(Model, context["model_id"])
        if m:
            out["model"] = {
                "id": m.id, "name": m.name, "version": m.version, "algorithm": m.algorithm,
                "task_type": m.task_type, "metrics": m.metrics, "train_rows": m.train_rows,
                "test_rows": m.test_rows, "feature_columns": m.feature_columns,
            }
    if context.get("prediction_id"):
        p = db.get(Prediction, context["prediction_id"])
        if p:
            out["prediction"] = {
                "input_data": p.input_data, "output_data": p.output_data, "explanation": p.explanation,
            }
    if context.get("scenario_id"):
        s = db.get(Scenario, context["scenario_id"])
        if s:
            out["scenario"] = {"name": s.name, "changes": s.changes, "result": s.result}
    if context.get("dataset_id"):
        d = db.get(Dataset, context["dataset_id"])
        if d:
            out["dataset"] = {"name": d.name, "row_count": d.row_count, "col_count": d.col_count,
                              "profile": d.profile or {}}
    return out


def _context_summary(context: dict) -> dict:
    return {k: ("attached" if v else "none") for k, v in context.items()}


@router.get("/inference-logs")
def inference_logs(limit: int = 100, db: Session = Depends(get_db), user: User = Depends(require_permission("ai.manage"))):
    rows = db.query(InferenceLog).order_by(InferenceLog.created_at.desc()).limit(limit).all()
    return [{
        "id": r.id, "provider": r.provider_name, "model": r.model, "purpose": r.purpose,
        "prompt_preview": r.prompt_preview, "response_preview": r.response_preview,
        "tokens_in": r.tokens_in, "tokens_out": r.tokens_out, "latency_ms": r.latency_ms,
        "status": r.status, "error": r.error, "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]


# --------------------------------------------------------------------------
# Prompt studio
# --------------------------------------------------------------------------
@router.get("/prompts")
def list_prompts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(PromptTemplate).order_by(PromptTemplate.created_at.asc()).all()
    return [{"id": r.id, "name": r.name, "purpose": r.purpose, "template": r.template,
             "variables": r.variables} for r in rows]


@router.post("/prompts")
def create_prompt(payload: PromptTemplateIn, request: Request, db: Session = Depends(get_db),
                  user: User = Depends(require_permission("ai.manage"))):
    t = PromptTemplate(name=payload.name, purpose=payload.purpose, template=payload.template,
                       variables=payload.variables, created_by=user.id)
    db.add(t)
    db.commit()
    db.refresh(t)
    write_audit(db, user, "ai.prompt.create", "prompt", str(t.id), {"name": t.name}, client_ip(request))
    return {"id": t.id, "name": t.name, "purpose": t.purpose}


@router.delete("/prompts/{prompt_id}")
def delete_prompt(prompt_id: int, db: Session = Depends(get_db), user: User = Depends(require_permission("ai.manage"))):
    t = db.get(PromptTemplate, prompt_id)
    if not t:
        raise HTTPException(status_code=404, detail="Prompt not found")
    db.delete(t)
    db.commit()
    return {"ok": True}
