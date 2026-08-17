"""Model lifecycle: train (incl. AutoML + HPO), registry, deploy, predict.

The predict endpoint composes prediction + explanation + decision
intelligence (rules, risk, recommendations) into a single response the
frontend renders as the "Decision Intelligence Center".
"""
from __future__ import annotations

import json
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import BusinessRule, Dataset, Model, Prediction, User
from ..schemas import (
    BusinessRuleIn,
    PredictOut,
    PredictRequest,
    TrainOut,
    TrainRequest,
)
from ..services.data_service import get_dataset_df
from ..services.decision_service import evaluate_rules, recommendations, risk_score
from ..services.explain_service import local_explanation, summarize_explanation
from ..services.ml_service import (
    automl_run,
    list_available_algorithms,
    persist_model,
    predict as ml_predict,
    train_model,
)
from ..services.notify_service import notify

router = APIRouter(prefix="/api/models", tags=["models"])


@router.get("/algorithms")
def algorithms(task: str | None = None, user: User = Depends(get_current_user)):
    return list_available_algorithms(task)


@router.get("")
def list_models(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    models = db.query(Model).order_by(Model.created_at.desc()).all()
    return [_model_out(m, db) for m in models]


def _model_out(m: Model, db: Session | None = None) -> dict:
    ds = db.get(Dataset, m.dataset_id) if db and m.dataset_id else None
    return {
        "id": m.id,
        "name": m.name,
        "version": m.version,
        "dataset_id": m.dataset_id,
        "task_type": m.task_type,
        "algorithm": m.algorithm,
        "metrics": m.metrics,
        "cv_scores": m.cv_scores,
        "status": m.status,
        "is_deployed": m.is_deployed,
        "description": m.description,
        "train_rows": m.train_rows,
        "test_rows": m.test_rows,
        "automl": m.automl,
        "hpo": m.hpo,
        "split": m.split,
        "feature_columns": m.feature_columns,
        "engineered_columns": m.engineered_columns,
        "created_by": m.created_by,
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "dataset_name": ds.name if ds else None,
        "primary_metric": _primary(m),
    }


def _primary(m: Model) -> float | None:
    key = "f1" if m.task_type == "classification" else "r2"
    v = (m.metrics or {}).get(key)
    return v if isinstance(v, (int, float)) else None


@router.get("/{model_id}")
def get_model(model_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    out = _model_out(m)
    rules = db.query(BusinessRule).filter(BusinessRule.model_id == model_id).all()
    out["rules"] = [
        {"id": r.id, "name": r.name, "condition": r.condition, "action": r.action,
         "recommendation": r.recommendation, "priority": r.priority, "enabled": r.enabled}
        for r in rules
    ]
    return out


@router.post("/train", response_model=TrainOut)
def train(
    payload: TrainRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("models.train")),
):
    ds = db.get(Dataset, payload.dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    if not ds.cache_path:
        raise HTTPException(status_code=400, detail="Dataset has no cached data. Re-upload it.")

    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    if payload.target_column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Target column '{payload.target_column}' not in dataset")

    task_type = payload.task_type
    if task_type == "auto":
        from ..services.data_service import detect_target_suitability

        task_type = detect_target_suitability(df, payload.target_column)["suggested_task"]

    algorithm = payload.algorithm
    automl_report = None
    if algorithm == "auto":
        automl_result, meta = automl_run(
            df, payload.target_column, task_type, payload.candidates,
            payload.test_size, payload.random_state, payload.encoding, payload.scaling, payload.drop_columns,
        )
        automl_report = automl_result.get("best")
        if not automl_report or not automl_report.get("algorithm"):
            raise HTTPException(status_code=400, detail="AutoML could not find a working model")
        algorithm = automl_report["algorithm"]

    t0 = time.time()
    result = train_model(
        df, payload.target_column, task_type, algorithm, payload.params,
        payload.test_size, payload.random_state, payload.encoding, payload.scaling,
        payload.drop_columns, payload.hpo, payload.hpo_trials,
    )
    train_seconds = round(time.time() - t0, 2)

    name = payload.name or f"{algorithm}-{task_type}"
    existing = db.query(Model).filter(Model.name == name).count()
    if existing:
        name = f"{name}-{existing + 1}"

    m = Model(
        name=name,
        version=1,
        dataset_id=ds.id,
        task_type=result["task_type"],
        algorithm=algorithm,
        params=result["params"],
        metrics=result["metrics"],
        feature_columns=result["feature_columns"],
        engineered_columns=result["engineered_columns"],
        train_rows=result["train_rows"],
        test_rows=result["test_rows"],
        split=result["split"],
        automl=payload.algorithm == "auto",
        hpo=result["hpo"],
        status="training",
        description=payload.description,
        created_by=user.id,
    )
    if automl_report:
        m.params["automl"] = automl_report
    db.add(m)
    db.commit()
    db.refresh(m)

    artifact = dict(result)
    artifact["model_id"] = m.id
    artifact["residual_std"] = result.get("residual_std", 0.0)
    artifact["target_std"] = result.get("target_std", 1.0)
    artifact["label_map"] = result.get("label_map", {})
    artifact["classes"] = result.get("classes", [])
    artifact["excluded"] = result.get("excluded", [])
    m.file_path = persist_model(artifact, m.id)
    m.status = "ready"
    m.metrics["train_seconds"] = train_seconds
    db.commit()

    write_audit(db, user, "model.train", "model", str(m.id),
                {"algorithm": algorithm, "task": task_type, "metrics": result["metrics"],
                 "automl": automl_report}, client_ip(request))
    notify(db, user.id, "Model training complete",
           f"'{m.name}' ({algorithm}) is ready. F1/R²: {_primary(m)}.", "success", f"/registry/{m.id}")
    return TrainOut(job_id=f"train-{m.id}", model_id=m.id, status="ready")


@router.post("/{model_id}/deploy")
def deploy_model(model_id: int, request: Request, db: Session = Depends(get_db), user: User = Depends(require_permission("models.deploy"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    if m.status != "ready":
        raise HTTPException(status_code=400, detail="Only ready models can be deployed")
    for other in db.query(Model).filter(Model.is_deployed.is_(True)).all():
        other.is_deployed = False
    m.is_deployed = True
    db.commit()
    write_audit(db, user, "model.deploy", "model", str(model_id), {"name": m.name}, client_ip(request))
    notify(db, user.id, "Model deployed", f"'{m.name}' is now the production model.", "success", f"/registry/{m.id}")
    return {"ok": True, "deployed": True}


@router.post("/{model_id}/deprecate")
def deprecate_model(model_id: int, request: Request, db: Session = Depends(get_db), user: User = Depends(require_permission("models.delete"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    m.status = "deprecated"
    m.is_deployed = False
    db.commit()
    write_audit(db, user, "model.deprecate", "model", str(model_id), {"name": m.name}, client_ip(request))
    return {"ok": True}


@router.delete("/{model_id}")
def delete_model(model_id: int, request: Request, db: Session = Depends(get_db), user: User = Depends(require_permission("models.delete"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    db.delete(m)
    db.commit()
    write_audit(db, user, "model.delete", "model", str(model_id), {"name": m.name}, client_ip(request))
    return {"ok": True}


# --------------------------------------------------------------------------
# Business rules
# --------------------------------------------------------------------------
@router.post("/{model_id}/rules")
def create_rule(model_id: int, payload: BusinessRuleIn, db: Session = Depends(get_db),
                user: User = Depends(require_permission("models.train"))):
    m = db.get(Model, model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    rule = BusinessRule(model_id=model_id, created_by=user.id, **payload.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "name": rule.name, "fired": False}


@router.delete("/rules/{rule_id}")
def delete_rule(rule_id: int, db: Session = Depends(get_db), user: User = Depends(require_permission("models.train"))):
    rule = db.get(BusinessRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")
    db.delete(rule)
    db.commit()
    return {"ok": True}


# --------------------------------------------------------------------------
# Prediction
# --------------------------------------------------------------------------
@router.post("/predict")
def predict(
    payload: PredictRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("predict.run")),
):
    m = db.get(Model, payload.model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    if m.status != "ready":
        raise HTTPException(status_code=400, detail=f"Model is not ready (status: {m.status})")

    inputs = payload.input_data if isinstance(payload.input_data, list) else [payload.input_data]
    predictions = []
    for row in inputs:
        out = ml_predict(m.id, row)
        explanation = {}
        if payload.explain:
            try:
                explanation = local_explanation(m, m.id, row)
            except Exception as exc:
                explanation = {"error": str(exc)[:200], "shap": {"ok": False, "contributions": []}, "lime": {"contributions": []}, "merged": []}

        merged = explanation.get("merged", [])
        out["summary"] = summarize_explanation(
            out.get("prediction"), out.get("confidence", 0.0), out["task_type"],
            out.get("probabilities"), merged,
        )

        rules = db.query(BusinessRule).filter(BusinessRule.model_id == m.id).all()
        rule_dicts = [
            {"id": r.id, "name": r.name, "condition": r.condition, "action": r.action,
             "recommendation": r.recommendation, "priority": r.priority, "enabled": r.enabled}
            for r in rules
        ]
        rule_hits = evaluate_rules(rule_dicts, row, out.get("prediction"))
        risk = risk_score(out.get("prediction"), out.get("confidence", 0.0), merged, rule_hits)
        recs = recommendations(out.get("prediction"), out.get("confidence", 0.0), out["task_type"], merged, rule_hits, out.get("probabilities"))
        out["risk"] = risk
        out["recommendations"] = recs
        out["rule_hits"] = rule_hits
        out["input_row"] = row

        record = Prediction(
            model_id=m.id,
            dataset_id=payload.source_dataset_id,
            source_row=payload.source_row,
            input_data=row,
            output_data={k: v for k, v in out.items() if k not in ("artifact", "label_map", "engineered_columns")},
            explanation=explanation,
            created_by=user.id,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        predictions.append({"record_id": record.id, "prediction": out["prediction"],
                            "confidence": out["confidence"], "probabilities": out.get("probabilities"),
                            "risk": risk, "recommendations": recs, "explanation": explanation,
                            "summary": out["summary"], "input_row": row, "task_type": out["task_type"]})

    write_audit(db, user, "prediction.run", "model", str(m.id), {"n": len(predictions)}, client_ip(request))
    return {
        "predictions": predictions,
        "model": _model_out(m, db),
        "count": len(predictions),
    }
