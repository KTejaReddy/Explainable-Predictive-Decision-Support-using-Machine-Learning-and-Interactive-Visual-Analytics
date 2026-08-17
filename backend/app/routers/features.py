"""Feature engineering: correlations, distributions, encoding/scaling jobs."""
from __future__ import annotations

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..core.deps import client_ip, get_current_user, require_permission, write_audit
from ..models import Dataset, FeatureJob, User
from ..schemas import FeatureRequest
from ..services.data_service import get_dataset_df, sanitise_json
from ..services.ml_service import SCALERS, build_pipeline

router = APIRouter(prefix="/api", tags=["features"])


@router.get("/datasets/{dataset_id}/correlations")
def correlations(dataset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    numeric = df.select_dtypes(include=[np.number])
    if numeric.shape[1] < 2:
        return {"matrix": [], "columns": [], "note": "Need at least 2 numeric columns"}
    corr = numeric.corr(method="pearson")
    # top feature pairs by |corr| excluding diagonal
    pairs = []
    cols = list(corr.columns)
    for i, c1 in enumerate(cols):
        for j, c2 in enumerate(cols):
            if i < j:
                v = float(corr.iloc[i, j])
                if not np.isnan(v):
                    pairs.append({"a": str(c1), "b": str(c2), "correlation": round(v, 4)})
    pairs.sort(key=lambda p: -abs(p["correlation"]))
    return {
        "matrix": sanitise_json(corr.round(4).to_dict(orient="list")),
        "columns": [str(c) for c in cols],
        "top_pairs": pairs[:15],
    }


@router.get("/datasets/{dataset_id}/distributions")
def distributions(dataset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    out = {"numeric": [], "categorical": [], "datetime": []}
    for col in df.columns:
        s = df[col]
        if pd.api.types.is_numeric_dtype(s):
            clean = s.dropna()
            if clean.empty:
                continue
            hist, edges = np.histogram(clean, bins=min(30, int(clean.nunique()) or 1))
            out["numeric"].append({
                "feature": str(col),
                "bins": [round(float(e), 4) for e in edges],
                "counts": [int(c) for c in hist],
                "mean": round(float(clean.mean()), 4),
                "std": round(float(clean.std()), 4),
            })
        elif pd.api.types.is_datetime64_any_dtype(s):
            out["datetime"].append({"feature": str(col), "min": str(s.min()), "max": str(s.max())})
        else:
            vc = s.value_counts(dropna=True).head(12)
            out["categorical"].append({
                "feature": str(col),
                "values": [{"label": str(k), "count": int(v)} for k, v in vc.items()],
            })
    return out


@router.post("/datasets/{dataset_id}/features")
def run_feature_job(
    dataset_id: int,
    payload: FeatureRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("features.run")),
):
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    X = df.drop(columns=[c for c in payload.drop_columns if c in df.columns])
    if payload.target_column and payload.target_column in X.columns:
        X = X.drop(columns=[payload.target_column])
    # drop ID-like high-cardinality categorical columns (e.g. customer_id)
    for col in X.columns:
        if X[col].dtype == object and X[col].nunique(dropna=True) > max(50, int(len(X) * 0.5)):
            X = X.drop(columns=[col])
    if X.shape[1] == 0:
        raise HTTPException(status_code=400, detail="No features remain after exclusions")

    ct, categorical_cols = build_pipeline(X, "classification", encoding=payload.encoding, scaling=payload.scaling)
    Xt = ct.fit_transform(X)
    engineered = [str(c) for c in Xt.columns] if hasattr(Xt, "columns") else []

    scores: list[dict] = []
    method = payload.selection_method
    try:
        if method == "variance" and hasattr(Xt, "var"):
            for c in Xt.columns:
                v = float(Xt[c].var())
                if not np.isnan(v):
                    scores.append({"feature": str(c), "score": round(v, 6), "method": "variance"})
        elif method == "mutual_info":
            from sklearn.feature_selection import mutual_info_classif, mutual_info_regression
            y = None
            if payload.target_column:
                y = df[payload.target_column]
                fn = mutual_info_classif if y.dtype == object or y.nunique() <= 20 else mutual_info_regression
                mi = fn(Xt, y.astype(float) if not y.dtype == object else y.astype("category").cat.codes)
                scores = [{"feature": str(Xt.columns[i]), "score": round(float(mi[i]), 6), "method": "mutual_info"}
                          for i in range(len(mi))]
        elif method == "correlation":
            corr = Xt.corrwith(_numeric_target(df, payload.target_column)) if payload.target_column else pd.Series(0.0, index=Xt.columns)
            scores = [{"feature": str(c), "score": round(float(abs(v)) if pd.notnull(v) else 0.0, 6), "method": "correlation"}
                      for c, v in corr.items()]
    except Exception:
        pass
    scores.sort(key=lambda s: -s.get("score", 0))

    selected = scores
    if payload.select_top_k and payload.select_top_k > 0 and scores:
        selected = scores[: payload.select_top_k]

    job = FeatureJob(
        dataset_id=ds.id,
        name=payload.name,
        spec=payload.model_dump(),
        result={
            "engineered_features": engineered,
            "n_engineered": len(engineered),
            "categorical_columns": categorical_cols,
            "selection": {"method": method, "top": selected[:30], "selected_count": len(selected)},
            "encoding": payload.encoding,
            "scaling": payload.scaling,
        },
        created_by=user.id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    write_audit(db, user, "features.run", "dataset", str(dataset_id), payload.model_dump(), client_ip(request))
    return {"job_id": job.id, "result": job.result}


def _numeric_target(df: pd.DataFrame, target: str | None):
    if not target or target not in df.columns:
        return pd.Series(0.0, index=[])
    s = df[target]
    if s.dtype == object:
        return s.astype("category").cat.codes
    return s


@router.get("/datasets/{dataset_id}/feature-jobs")
def feature_jobs(dataset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    jobs = db.query(FeatureJob).filter(FeatureJob.dataset_id == dataset_id).order_by(FeatureJob.created_at.desc()).all()
    return [{"id": j.id, "name": j.name, "spec": j.spec, "result": j.result,
             "created_at": j.created_at.isoformat() if j.created_at else None} for j in jobs]
