"""Role-aware dashboard analytics aggregations."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import get_current_user
from ..models import Dataset, Model, Notification, Prediction, Scenario, User

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview")
def overview(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    models = db.query(Model).all()
    datasets = db.query(Dataset).all()
    predictions = db.query(Prediction).order_by(Prediction.created_at.desc()).all()
    scenarios = db.query(Scenario).order_by(Scenario.created_at.desc()).all()
    unread = db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).count()

    deployed = next((m for m in models if m.is_deployed), (models[0] if models else None))
    top_features = []
    if deployed and deployed.feature_columns:
        from ..services.ml_service import load_artifact

        try:
            artifact = load_artifact(deployed.id)
            est = artifact["pipeline"].named_steps["model"]
            names = artifact.get("engineered_columns", [])
            try:
                imp = est.feature_importances_
                top_features = [
                    {"feature": names[i], "importance": round(float(v), 5)}
                    for i, v in sorted(enumerate(imp), key=lambda kv: -kv[1])[:8]
                ]
            except Exception:
                pass
        except Exception:
            pass

    last_7 = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    pred_by_day: Counter = Counter()
    for p in predictions:
        if p.created_at and p.created_at >= last_7:
            pred_by_day[p.created_at.date().isoformat()] += 1
    days = [(last_7 + timedelta(days=i)).date().isoformat() for i in range(8)]
    prediction_trend = [{"date": d, "count": pred_by_day.get(d, 0)} for d in days]

    model_by_algo = Counter(m.algorithm for m in models)
    metric_dist = []
    for m in models:
        key = "f1" if m.task_type == "classification" else "r2"
        v = (m.metrics or {}).get(key)
        if isinstance(v, (int, float)):
            metric_dist.append({"name": m.name, "algorithm": m.algorithm, "metric": key, "value": round(float(v), 4)})

    recent_predictions = [{
        "id": p.id, "model_id": p.model_id, "prediction": p.output_data.get("prediction"),
        "confidence": p.output_data.get("confidence"), "risk": (p.output_data.get("risk") or {}).get("level"),
        "created_at": p.created_at.isoformat() if p.created_at else None,
    } for p in predictions[:8]]

    recommendations = []
    for p in predictions[:5]:
        recs = p.output_data.get("recommendations") or []
        for r in recs[:3]:
            recommendations.append({
                "title": r.get("title"), "detail": r.get("detail"), "priority": r.get("priority"),
                "confidence": r.get("confidence"), "prediction_id": p.id,
            })
    recommendations.sort(key=lambda r: -(r.get("priority") or 0))

    return {
        "role": user.role,
        "kpis": {
            "models": len(models),
            "datasets": len(datasets),
            "predictions": len(predictions),
            "scenarios": len(scenarios),
            "deployed_models": sum(1 for m in models if m.is_deployed),
            "unread": unread,
            "avg_confidence": round(sum(float(p.output_data.get("confidence", 0) or 0) for p in predictions) / max(len(predictions), 1), 3),
        },
        "deployed_model": {
            "id": deployed.id, "name": deployed.name, "algorithm": deployed.algorithm,
            "task_type": deployed.task_type, "metrics": deployed.metrics,
        } if deployed else None,
        "top_features": top_features,
        "prediction_trend": prediction_trend,
        "models_by_algorithm": [{"algorithm": k, "count": v} for k, v in model_by_algo.items()],
        "model_metrics": metric_dist,
        "recent_predictions": recent_predictions,
        "recent_scenarios": [{
            "id": s.id, "name": s.name, "model_id": s.model_id,
            "impact": (s.result.get("impact") or {}).get("total_financial_impact"),
            "created_at": s.created_at.isoformat() if s.created_at else None,
        } for s in scenarios[:6]],
        "recommendations": recommendations[:10],
        "datasets": [{
            "id": d.id, "name": d.name, "rows": d.row_count, "cols": d.col_count,
            "status": d.status, "quality": (d.profile or {}).get("quality_score"),
            "grade": (d.profile or {}).get("grade"),
        } for d in datasets[:10]],
        "notifications_unread": unread,
    }
