"""Scenario Simulator + What-If: live simulation, impact estimation, compare."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import Model, Scenario, User
from ..schemas import ScenarioSimulateRequest
from ..services.decision_service import impact_estimate
from ..services.ml_service import predict as ml_predict

router = APIRouter(prefix="/api/scenarios", tags=["scenarios"])


@router.post("/simulate")
def simulate(
    payload: ScenarioSimulateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("scenarios.run")),
):
    m = db.get(Model, payload.model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    if m.status != "ready":
        raise HTTPException(status_code=400, detail="Model not ready")

    before = ml_predict(m.id, payload.base_input)
    changed = {**payload.base_input, **payload.changes}
    after = ml_predict(m.id, changed)

    impact = impact_estimate(
        before, after, m.task_type,
        positive_value=payload.positive_value,
        negative_cost=payload.negative_cost,
        unit_value=payload.unit_value,
        population_size=payload.population_size,
        positive_class=payload.positive_class,
    )

    result = {
        "before": {
            "prediction": before["prediction"],
            "confidence": before["confidence"],
            "probabilities": before.get("probabilities"),
        },
        "after": {
            "prediction": after["prediction"],
            "confidence": after["confidence"],
            "probabilities": after.get("probabilities"),
        },
        "changed_features": list(payload.changes.keys()),
        "impact": impact,
        "task_type": m.task_type,
    }

    scenario = Scenario(
        name=payload.name,
        model_id=m.id,
        base_input=payload.base_input,
        changes=payload.changes,
        result=result,
        created_by=user.id,
    )
    db.add(scenario)
    db.commit()
    db.refresh(scenario)
    write_audit(db, user, "scenario.simulate", "model", str(m.id), {"changes": payload.changes}, client_ip(request))
    return {"scenario": _out(scenario), "result": result}


@router.get("")
def list_scenarios(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(Scenario).order_by(Scenario.created_at.desc()).limit(200).all()
    out = []
    for s in rows:
        m = db.get(Model, s.model_id)
        out.append({**_out(s), "model_name": m.name if m else "?", "model_algorithm": m.algorithm if m else "?"})
    return out


@router.get("/{scenario_id}")
def get_scenario(scenario_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    s = db.get(Scenario, scenario_id)
    if not s:
        raise HTTPException(status_code=404, detail="Scenario not found")
    m = db.get(Model, s.model_id)
    return {**_out(s), "model_name": m.name if m else "?"}


@router.delete("/{scenario_id}")
def delete_scenario(scenario_id: int, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require_permission("scenarios.run"))):
    s = db.get(Scenario, scenario_id)
    if not s:
        raise HTTPException(status_code=404, detail="Scenario not found")
    db.delete(s)
    db.commit()
    write_audit(db, user, "scenario.delete", "scenario", str(scenario_id), {"name": s.name}, client_ip(request))
    return {"ok": True}


@router.post("/compare")
def compare_scenarios(payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ids = payload.get("scenario_ids", [])
    rows = []
    for sid in ids:
        s = db.get(Scenario, sid)
        if not s:
            continue
        m = db.get(Model, s.model_id)
        rows.append({
            "id": s.id,
            "name": s.name,
            "model": m.name if m else "?",
            "before": s.result.get("before", {}).get("prediction"),
            "after": s.result.get("after", {}).get("prediction"),
            "confidence_before": s.result.get("before", {}).get("confidence"),
            "confidence_after": s.result.get("after", {}).get("confidence"),
            "delta_ev": s.result.get("impact", {}).get("delta_ev_per_record"),
            "total_impact": s.result.get("impact", {}).get("total_financial_impact"),
            "changed_features": s.result.get("changed_features", []),
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })
    return {"rows": rows}


def _out(s: Scenario) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "model_id": s.model_id,
        "base_input": s.base_input,
        "changes": s.changes,
        "result": s.result,
        "created_by": s.created_by,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }
