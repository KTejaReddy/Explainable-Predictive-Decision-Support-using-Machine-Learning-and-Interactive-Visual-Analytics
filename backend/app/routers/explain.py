"""Explainable AI Center: global/local explanations, PDP/ICE, prediction history."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import Model, Prediction, User
from ..schemas import LocalExplainRequest, PDPRequest
from ..services.explain_service import global_explanation, local_explanation, pdp_ice, summarize_explanation

router = APIRouter(prefix="/api", tags=["explain"])


@router.get("/models/{model_id}/explain/global")
def global_expl(model_id: int, db: Session = Depends(get_db), user: User = Depends(require_permission("explain.view"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    return global_explanation(m, model_id)


@router.post("/models/{model_id}/explain/local")
def local_expl(model_id: int, payload: LocalExplainRequest, request: Request,
               db: Session = Depends(get_db), user: User = Depends(require_permission("explain.view"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    explanation = local_explanation(m, model_id, payload.input_data)
    write_audit(db, user, "explain.local", "model", str(model_id), {"input_keys": list(payload.input_data.keys())[:10]}, client_ip(request))
    return explanation


@router.post("/models/{model_id}/explain/pdp")
def pdp_endpoint(model_id: int, payload: PDPRequest, db: Session = Depends(get_db),
                 user: User = Depends(require_permission("explain.view"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    return pdp_ice(m, model_id, payload.feature, payload.grid_points, payload.ice)


@router.get("/predictions")
def list_predictions(limit: int = 100, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(Prediction).order_by(Prediction.created_at.desc()).limit(limit).all()
    out = []
    for p in rows:
        m = db.get(Model, p.model_id)
        out.append({
            "id": p.id,
            "model_id": p.model_id,
            "model_name": m.name if m else "?",
            "model_algorithm": m.algorithm if m else "?",
            "task_type": p.output_data.get("task_type"),
            "prediction": p.output_data.get("prediction"),
            "confidence": p.output_data.get("confidence"),
            "risk": p.output_data.get("risk", {}).get("level"),
            "input_data": p.input_data,
            "created_by": p.created_by,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        })
    return out


@router.get("/predictions/{prediction_id}")
def get_prediction(prediction_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    p = db.get(Prediction, prediction_id)
    if not p:
        raise HTTPException(status_code=404, detail="Prediction not found")
    m = db.get(Model, p.model_id)
    return {
        "id": p.id,
        "model": {"id": m.id, "name": m.name, "algorithm": m.algorithm, "version": m.version} if m else None,
        "input_data": p.input_data,
        "output_data": p.output_data,
        "explanation": p.explanation,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


@router.post("/predictions/{prediction_id}/summary")
def prediction_summary(prediction_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    p = db.get(Prediction, prediction_id)
    if not p:
        raise HTTPException(status_code=404, detail="Prediction not found")
    m = db.get(Model, p.model_id)
    merged = (p.explanation or {}).get("merged", [])
    return {"summary": summarize_explanation(
        p.output_data.get("prediction"), p.output_data.get("confidence", 0.0),
        p.output_data.get("task_type", m.task_type if m else "classification"),
        p.output_data.get("probabilities"), merged,
    )}
