"""Data layer: ingestion (CSV/XLSX/JSON), profiling, quality and cleaning.

All heavy lifting uses pandas/numpy; results are serialised to JSON so the
rest of the platform (and the React frontend) can consume them directly.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from ..core.config import settings


# --------------------------------------------------------------------------
# Loaders
# --------------------------------------------------------------------------
def load_dataframe(path: str | Path, fmt: str) -> pd.DataFrame:
    path = Path(path)
    if fmt == "csv":
        return pd.read_csv(path)
    if fmt == "xlsx":
        try:
            return pd.read_excel(path)
        except ImportError:
            raise RuntimeError("Reading Excel requires 'openpyxl'. Run: pip install openpyxl")
    if fmt == "json":
        return pd.read_json(path)
    if fmt == "pkl":
        return joblib.load(path)
    raise ValueError(f"Unsupported format: {fmt}")


def _fill_missing(X: pd.DataFrame) -> pd.DataFrame:
    """Median-fill numeric columns, 'missing' for categorical."""
    X = X.copy()
    for col in X.columns:
        if X[col].isna().any():
            if pd.api.types.is_numeric_dtype(X[col]):
                X[col] = X[col].fillna(X[col].median())
            else:
                X[col] = X[col].fillna("missing")
    return X


def _safe_float(v: Any) -> float | None:
    try:
        f = float(v)
        return None if math.isnan(f) or math.isinf(f) else round(f, 6)
    except (TypeError, ValueError):
        return None


def _safe_str(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and math.isnan(v):
        return ""
    return str(v)


def infer_column_meta(df: pd.DataFrame) -> list[dict]:
    """Per-column profile used by Data Quality Center + feature engineering."""
    meta: list[dict] = []
    total = max(len(df), 1)
    for col in df.columns:
        series = df[col]
        missing = int(series.isna().sum())
        unique = int(series.nunique(dropna=True))
        dtype = "numeric" if pd.api.types.is_numeric_dtype(series) else (
            "datetime" if pd.api.types.is_datetime64_any_dtype(series) else "categorical"
        )
        col_meta: dict[str, Any] = {
            "name": str(col),
            "dtype": str(series.dtype),
            "type": dtype,
            "missing": missing,
            "missing_pct": round(100.0 * missing / total, 2),
            "unique": unique,
            "cardinality_pct": round(100.0 * unique / total, 2) if total else 0,
            "is_categorical": dtype == "categorical",
            "is_numeric": dtype == "numeric",
            "is_datetime": dtype == "datetime",
            "sample": [_safe_str(v) for v in series.dropna().head(5).tolist()],
        }
        if dtype == "numeric":
            desc = series.describe()
            col_meta.update(
                {
                    "min": _safe_float(desc.get("min")),
                    "max": _safe_float(desc.get("max")),
                    "mean": _safe_float(desc.get("mean")),
                    "std": _safe_float(desc.get("std")),
                    "median": _safe_float(series.median()),
                    "q1": _safe_float(series.quantile(0.25)),
                    "q3": _safe_float(series.quantile(0.75)),
                    "skew": _safe_float(series.skew()),
                }
            )
            q1, q3 = series.quantile(0.25), series.quantile(0.75)
            iqr = (q3 - q1) or 1.0
            lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outliers = int(((series < lo) | (series > hi)).sum())
            col_meta["outliers"] = outliers
            col_meta["outlier_pct"] = round(100.0 * outliers / total, 2)
        else:
            col_meta["outliers"] = 0
            col_meta["outlier_pct"] = 0.0
            top = series.value_counts(dropna=True).head(6)
            col_meta["top_values"] = [
                {"value": _safe_str(k), "count": int(v)} for k, v in top.items()
            ]
        meta.append(col_meta)
    return meta


def profile_dataframe(df: pd.DataFrame) -> dict:
    total = max(len(df), 1)
    dup = int(df.duplicated().sum())
    dup_pct = 100.0 * dup / total
    columns = infer_column_meta(df)

    missing_pcts = [c["missing_pct"] for c in columns]
    outlier_pcts = [c["outlier_pct"] for c in columns]
    avg_missing = sum(missing_pcts) / len(missing_pcts) if missing_pcts else 0
    avg_outlier = sum(outlier_pcts) / len(outlier_pcts) if outlier_pcts else 0
    quality_score = round(100.0 - avg_missing * 0.5 - avg_outlier * 0.25 - dup_pct * 0.5, 1)
    quality_score = max(0.0, min(100.0, quality_score))

    issues: list[dict] = []
    for c in columns:
        if c["missing_pct"] > 20:
            issues.append({"severity": "high", "column": c["name"], "message": f"{c['missing_pct']}% missing values"})
        elif c["missing_pct"] > 0:
            issues.append({"severity": "medium", "column": c["name"], "message": f"{c['missing_pct']}% missing values"})
        if c["type"] == "numeric" and c.get("outlier_pct", 0) > 5:
            issues.append({"severity": "medium", "column": c["name"], "message": f"{c['outlier_pct']}% outliers (IQR)"})
        if c["type"] == "categorical" and c["cardinality_pct"] > 90 and c["unique"] > 50:
            issues.append({"severity": "low", "column": c["name"], "message": "High-cardinality categorical (consider dropping)"})
    if dup_pct > 0:
        issues.append({"severity": "medium", "column": "", "message": f"{dup:.0f} duplicate rows ({dup_pct:.1f}%)"})

    return {
        "row_count": int(len(df)),
        "col_count": int(len(df.columns)),
        "duplicates": dup,
        "duplicate_pct": round(dup_pct, 2),
        "quality_score": quality_score,
        "grade": "A" if quality_score >= 90 else "B" if quality_score >= 75 else "C" if quality_score >= 60 else "D",
        "columns": columns,
        "issues": issues,
        "memory_kb": round(df.memory_usage(deep=True).sum() / 1024, 1),
    }


def build_preview(df: pd.DataFrame, n: int = 20) -> list[dict]:
    return df.head(n).where(pd.notnull(df), None).to_dict(orient="records")


def detect_target_suitability(df: pd.DataFrame, target: str) -> dict:
    """Heuristic task detection: classification vs regression for a column."""
    s = df[target]
    unique = s.nunique(dropna=True)
    if pd.api.types.is_numeric_dtype(s):
        is_classif = unique <= 20 or unique / max(len(s), 1) < 0.05
        return {
            "suggested_task": "classification" if is_classif else "regression",
            "unique_values": int(unique),
            "classes": [_safe_str(v) for v in s.dropna().unique()[:20]],
        }
    return {
        "suggested_task": "classification",
        "unique_values": int(unique),
        "classes": [_safe_str(v) for v in s.dropna().unique()[:20]],
    }


# --------------------------------------------------------------------------
# Cleaning
# --------------------------------------------------------------------------
def clean_dataframe(df: pd.DataFrame, options: dict) -> tuple[pd.DataFrame, dict]:
    report: dict[str, Any] = {"actions": {}, "before": profile_dataframe(df)}
    worked = df.copy()

    # 1) drop user-selected columns
    drop_cols = [c for c in options.get("drop_columns", []) if c in worked.columns]
    if drop_cols:
        worked = worked.drop(columns=drop_cols)
        report["actions"]["dropped_columns"] = drop_cols

    # 2) duplicates
    if options.get("drop_duplicates", True):
        before = len(worked)
        worked = worked.drop_duplicates()
        report["actions"]["dropped_duplicates"] = before - len(worked)

    # 3) high-missing columns
    pct = options.get("drop_high_missing_pct", 100.0)
    if pct < 100.0:
        missing_pct = worked.isna().mean() * 100
        high = missing_pct[missing_pct > pct].index.tolist()
        if high:
            worked = worked.drop(columns=high)
            report["actions"]["dropped_high_missing"] = high

    # 4) missing value strategy
    fill = options.get("fill_missing", "median")
    if fill in ("mean", "median", "mode"):
        for col in worked.columns:
            if worked[col].isna().any():
                if pd.api.types.is_numeric_dtype(worked[col]):
                    worked[col] = worked[col].fillna(
                        worked[col].median() if fill == "median" else worked[col].mean()
                    )
                elif fill == "mode":
                    worked[col] = worked[col].fillna(worked[col].mode().iloc[0] if not worked[col].mode().empty else "")
                else:
                    worked[col] = worked[col].fillna("")
        report["actions"]["fill_missing"] = fill
    elif fill == "drop":
        n_before = len(worked)
        worked = worked.dropna()
        report["actions"]["rows_dropped_for_missing"] = n_before - len(worked)

    # 5) outlier clipping
    if options.get("clip_outliers", False):
        method = options.get("outlier_method", "iqr")
        clipped = 0
        for col in worked.columns:
            if not pd.api.types.is_numeric_dtype(worked[col]):
                continue
            s = worked[col]
            if method == "iqr":
                q1, q3 = s.quantile(0.25), s.quantile(0.75)
                iqr = (q3 - q1) or 1.0
                lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            else:
                mu, sd = s.mean(), s.std()
                lo, hi = mu - 3 * sd, mu + 3 * sd
            n = int(((s < lo) | (s > hi)).sum())
            if n:
                worked[col] = s.clip(lower=lo, upper=hi)
                clipped += n
        report["actions"]["clipped_outliers"] = clipped

    report["after"] = profile_dataframe(worked)
    report["row_delta"] = len(df) - len(worked)
    report["col_delta"] = len(df.columns) - len(worked.columns)
    return worked, report


# --------------------------------------------------------------------------
# Persistence
# --------------------------------------------------------------------------
def save_dataframe(df: pd.DataFrame, dataset_dir: Path, fmt: str = "csv") -> tuple[str, str]:
    dataset_dir.mkdir(parents=True, exist_ok=True)
    raw = dataset_dir / f"data.{fmt}"
    cache = dataset_dir / "data.pkl"
    if fmt == "csv":
        df.to_csv(raw, index=False)
    elif fmt == "xlsx":
        df.to_excel(raw, index=False)
    else:
        df.to_json(raw, orient="records")
    joblib.dump(df, cache)
    return str(raw), str(cache)


def get_dataset_df(cache_path: str, file_path: str, fmt: str) -> pd.DataFrame:
    if cache_path and Path(cache_path).exists():
        return load_dataframe(cache_path, "pkl")
    return load_dataframe(file_path, fmt)


def sanitise_json(value: Any) -> Any:
    """Make numpy/pandas values JSON-serialisable."""
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if isinstance(value, dict):
        return {str(k): sanitise_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitise_json(v) for v in value]
    return value


def serialize_df(df: pd.DataFrame) -> list[dict]:
    return sanitise_json(df.where(pd.notnull(df), None).to_dict(orient="records"))


def safe_json(data: Any) -> str:
    return json.dumps(sanitise_json(data), default=str)
