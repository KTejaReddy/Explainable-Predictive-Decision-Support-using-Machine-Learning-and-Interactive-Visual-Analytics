"""Datasets: upload, list, profile, quality report, cleaning, rows."""
from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import Dataset, QualityRun, User
from ..schemas import CleanRequest, DatasetCreate, DatasetDetail, DatasetOut
from ..services.data_service import (
    build_preview,
    clean_dataframe,
    detect_target_suitability,
    get_dataset_df,
    load_dataframe,
    profile_dataframe,
    save_dataframe,
    serialize_df,
)
from ..services.notify_service import notify

router = APIRouter(prefix="/api/datasets", tags=["datasets"])


def _to_out(ds: Dataset) -> DatasetOut:
    return DatasetOut.model_validate(ds)


@router.get("", response_model=list[DatasetOut])
def list_datasets(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = db.query(Dataset)
    if user.role not in ("admin",):
        # executives see everything (read-only), others see all datasets they can access
        pass
    return q.order_by(Dataset.created_at.desc()).all()


@router.post("/upload", response_model=DatasetOut)
async def upload_dataset(
    request: Request,
    file: UploadFile = File(...),
    name: str = Form(""),
    description: str = Form(""),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("datasets.create")),
):
    fmt = (file.filename or "").rsplit(".", 1)[-1].lower()
    if fmt not in ("csv", "xlsx", "json"):
        raise HTTPException(status_code=400, detail="Unsupported format. Use CSV, XLSX or JSON.")

    data = await file.read()
    if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.MAX_UPLOAD_MB}MB limit")

    ds_name = name or Path(file.filename or "dataset").stem
    ds = Dataset(
        name=ds_name,
        description=description,
        original_filename=file.filename or "",
        file_format=fmt,
        created_by=user.id,
        status="uploaded",
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    dataset_dir = settings.UPLOAD_DIR / str(ds.id)
    dataset_dir.mkdir(parents=True, exist_ok=True)
    raw_path = dataset_dir / f"original.{fmt}"
    raw_path.write_bytes(data)

    try:
        df = load_dataframe(raw_path, fmt)
    except Exception as exc:
        db.delete(ds)
        db.commit()
        raise HTTPException(status_code=400, detail=f"Could not parse file: {exc}")

    file_path, cache_path = save_dataframe(df, dataset_dir, fmt)
    ds.file_path = file_path
    ds.cache_path = cache_path
    ds.row_count = len(df)
    ds.col_count = len(df.columns)
    ds.profile = profile_dataframe(df)
    ds.preview = build_preview(df)
    ds.status = "profiled"
    db.commit()
    db.refresh(ds)

    write_audit(db, user, "dataset.upload", "dataset", str(ds.id), {"name": ds.name, "rows": ds.row_count}, client_ip(request))
    notify(db, user.id, "Dataset uploaded", f"'{ds.name}' ({ds.row_count} rows) is ready for profiling.", "success", f"/datasets/{ds.id}")
    return _to_out(ds)


@router.post("", response_model=DatasetOut)
def create_dataset_meta(
    payload: DatasetCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("datasets.create")),
):
    ds = Dataset(name=payload.name, description=payload.description, created_by=user.id, status="uploaded")
    db.add(ds)
    db.commit()
    db.refresh(ds)
    write_audit(db, user, "dataset.create", "dataset", str(ds.id), {"name": ds.name})
    return _to_out(ds)


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(dataset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return DatasetDetail.model_validate(ds)


@router.get("/{dataset_id}/profile")
def dataset_profile(dataset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds.profile or {}


@router.get("/{dataset_id}/target-suitability")
def target_suitability(dataset_id: int, target: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    if target not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{target}' not found")
    return detect_target_suitability(df, target)


@router.get("/{dataset_id}/rows")
def dataset_rows(dataset_id: int, limit: int = 100, offset: int = 0, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    rows = serialize_df(df.iloc[offset: offset + limit])
    return {"rows": rows, "total": len(df), "offset": offset, "limit": limit}


@router.post("/{dataset_id}/clean")
def clean_dataset(
    dataset_id: int,
    payload: CleanRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("quality.run")),
):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    cleaned, report = clean_dataframe(df, payload.model_dump())
    if cleaned.empty or len(cleaned.columns) == 0:
        raise HTTPException(status_code=400, detail="Cleaning removed all data. Adjust options.")
    dataset_dir = Path(ds.file_path).parent
    _, cache_path = save_dataframe(cleaned, dataset_dir, ds.file_format)
    ds.cache_path = cache_path
    ds.row_count = len(cleaned)
    ds.col_count = len(cleaned.columns)
    ds.profile = report["after"]
    ds.preview = build_preview(cleaned)
    ds.status = "cleaned"
    db.add(QualityRun(dataset_id=ds.id, actions=payload.model_dump(), report=report, created_by=user.id))
    db.commit()
    write_audit(db, user, "dataset.clean", "dataset", str(ds.id), {"actions": payload.model_dump(), "row_delta": report.get("row_delta")}, client_ip(request))
    notify(db, user.id, "Data quality pipeline applied", f"'{ds.name}': {report.get('row_delta')} rows removed.", "success", f"/datasets/{ds.id}")
    return {"dataset": _to_out(ds), "report": report}


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("datasets.delete")),
):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    db.delete(ds)
    db.commit()
    write_audit(db, user, "dataset.delete", "dataset", str(dataset_id), {"name": ds.name}, client_ip(request))
    return {"ok": True}
