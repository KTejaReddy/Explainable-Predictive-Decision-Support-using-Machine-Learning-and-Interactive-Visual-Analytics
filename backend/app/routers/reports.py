"""Reports: generate markdown reports for models, predictions, scenarios, system."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import Model, Prediction, Report, Scenario, User
from ..schemas import ReportRequest
from ..services.notify_service import notify
from ..services.reports_service import general_report, model_report, prediction_report, scenario_report, system_report

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.post("/generate")
def generate_report(
    payload: ReportRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("reports.run")),
):
    title = payload.title
    markdown = ""
    kind = payload.kind
    if kind == "model":
        m = db.get(Model, payload.model_id) if payload.model_id else None
        if not m:
            raise HTTPException(status_code=404, detail="Model not found")
        markdown = model_report(_model_dict(m))
        title = title or f"Model Report — {m.name}"
    elif kind == "scenario":
        s = db.get(Scenario, payload.scenario_id) if payload.scenario_id else None
        if not s:
            raise HTTPException(status_code=404, detail="Scenario not found")
        m = db.get(Model, s.model_id) or Model(name="?")
        markdown = scenario_report(
            {"name": s.name, "changes": s.changes, "result": s.result}, _model_dict(m)
        )
        title = title or f"Scenario Report — {s.name}"
    elif kind == "prediction":
        p = db.get(Prediction, payload.prediction_id) if payload.prediction_id else None
        if not p:
            raise HTTPException(status_code=404, detail="Prediction not found")
        m = db.get(Model, p.model_id) or Model(name="?")
        markdown = prediction_report(
            {"input_data": p.input_data, "output_data": p.output_data, "explanation": p.explanation},
            _model_dict(m),
        )
        title = title or f"Prediction Report #{p.id}"
    elif kind == "general":
        markdown = general_report(payload.payload)
        title = title or payload.payload.get("title", "Platform Report")
    else:
        markdown = general_report(payload.payload)
        title = title or "Report"

    report = Report(title=title, kind=kind, markdown=markdown, payload=payload.payload, created_by=user.id)
    db.add(report)
    db.commit()
    db.refresh(report)
    write_audit(db, user, "report.generate", "report", str(report.id), {"kind": kind, "title": title}, client_ip(request))
    notify(db, user.id, "Report generated", f"'{title}' is ready to view or export.", "success", f"/reports/{report.id}")
    return _report_out(report)


@router.get("")
def list_reports(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(Report).order_by(Report.created_at.desc()).limit(200).all()
    return [_report_out(r) for r in rows]


@router.get("/{report_id}")
def get_report(report_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    r = db.get(Report, report_id)
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    return _report_out(r)


@router.delete("/{report_id}")
def delete_report(report_id: int, request: Request, db: Session = Depends(get_db),
                  user: User = Depends(require_permission("reports.run"))):
    r = db.get(Report, report_id)
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    db.delete(r)
    db.commit()
    write_audit(db, user, "report.delete", "report", str(report_id), {"title": r.title}, client_ip(request))
    return {"ok": True}


def _report_out(r: Report) -> dict:
    return {
        "id": r.id,
        "title": r.title,
        "kind": r.kind,
        "markdown": r.markdown,
        "created_by": r.created_by,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _model_dict(m: Model) -> dict:
    return {
        "name": m.name, "version": m.version, "algorithm": m.algorithm, "task_type": m.task_type,
        "status": m.status, "metrics": m.metrics, "train_rows": m.train_rows, "test_rows": m.test_rows,
        "split": m.split, "automl": m.automl, "hpo": m.hpo, "feature_columns": m.feature_columns,
        "engineered_columns": m.engineered_columns,
    }
