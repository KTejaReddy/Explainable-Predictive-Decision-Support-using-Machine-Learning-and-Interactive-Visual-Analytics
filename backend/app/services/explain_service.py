"""Explainable AI service.

Delivers global & local explanations using SHAP (when installed), LIME
(with a self-contained local-surrogate fallback), partial dependence and
ICE curves, and plain-language summaries so non-technical decision makers
can reason about any prediction.
"""
from __future__ import annotations

import logging
import time
from typing import Any

import numpy as np
import pandas as pd

from .data_service import _fill_missing as _fill, get_dataset_df
from .ml_service import load_artifact

logger = logging.getLogger("explain_service")

try:
    import shap  # type: ignore
except Exception:  # pragma: no cover
    shap = None

try:
    import lime.lime_tabular  # type: ignore
except Exception:  # pragma: no cover
    lime_lib = None
else:
    lime_lib = lime.lime_tabular


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def _prepare_sample(model_row, artifact: dict, max_rows: int = 300) -> tuple[pd.DataFrame | None, Any]:
    """Rebuild the training feature frame for a model and return a sample.

    The training frame lives with the model's source Dataset.
    """
    from ..core.db import SessionLocal
    from ..models import Dataset

    db = SessionLocal()
    try:
        ds = db.get(Dataset, model_row.dataset_id) if getattr(model_row, "dataset_id", None) else None
        if not ds or not ds.cache_path:
            return None, None
        df = get_dataset_df(ds.cache_path, ds.file_path, ds.file_format)
    finally:
        db.close()
    feats = artifact.get("feature_columns") or []
    if not feats:
        return None, None
    X = df[feats].copy()
    X = _fill(X)
    if len(X) > max_rows:
        X = X.sample(max_rows, random_state=42)
    return X, artifact["ct"]


def _contributions_from_estimator(artifact: dict) -> list[dict]:
    """Global importance without data: built-in importances/coefficients."""
    est = artifact["pipeline"].named_steps["model"]
    names = artifact.get("engineered_columns", [])
    try:
        imp = est.feature_importances_
        arr = np.asarray(imp, dtype=float)
        return [{"feature": names[i], "importance": round(float(v), 6)} for i, v in enumerate(arr)]
    except Exception:
        pass
    try:
        coef = np.asarray(est.coef_)
        if coef.ndim > 1:
            coef = np.abs(coef).mean(axis=0)
        arr = np.abs(coef).astype(float)
        total = arr.sum() or 1.0
        return [{"feature": names[i], "importance": round(float(v / total), 6)} for i, v in enumerate(arr)]
    except Exception:
        return []


# --------------------------------------------------------------------------
# Global explanation
# --------------------------------------------------------------------------
def global_explanation(model_row, model_id: int) -> dict:
    artifact = load_artifact(model_id)
    est = artifact["pipeline"].named_steps["model"]
    names = artifact.get("engineered_columns", [])

    result: dict[str, Any] = {"method": "builtin", "features": [], "beeswarm": [], "ready": True}
    try:
        X_sample, ct = _prepare_sample(model_row, artifact, max_rows=250)
        Xt = ct.transform(X_sample)
    except Exception as exc:
        logger.warning("Could not rebuild sample for SHAP: %s", exc)
        X_sample, Xt, ct = None, None, None

    # 1) built-in importance (always available)
    builtin = _contributions_from_estimator(artifact)

    # 2) SHAP global
    shap_ok = False
    if shap is not None and Xt is not None and est is not None:
        try:
            t0 = time.time()
            if "tree" in str(type(est)).lower() or "forest" in str(type(est)).lower() or "gradient" in str(type(est)).lower() or "xgboost" in str(type(est)).lower() or "lgbm" in str(type(est)).lower() or "catboost" in str(type(est)).lower():
                explainer = shap.TreeExplainer(est)
            elif "linear" in str(type(est)).lower() or "logistic" in str(type(est)).lower() or "ridge" in str(type(est)).lower() or "lasso" in str(type(est)).lower():
                explainer = shap.LinearExplainer(est, Xt)
            else:
                explainer = shap.KernelExplainer(_predict_fn(est, artifact["task_type"]), Xt.head(80))
            shap_values = explainer.shap_values(Xt.head(150))
            sv, base = _normalise_shap(shap_values, est, artifact)
            if sv is not None:
                shap_ok = True
                mean_abs = np.abs(sv).mean(axis=0)
                order = np.argsort(-mean_abs)
                result["method"] = "shap"
                result["features"] = [
                    {"feature": names[i], "importance": round(float(mean_abs[i]), 6),
                     "mean_abs_shap": round(float(mean_abs[i]), 6)} for i in order
                ]
                # beeswarm payload (top 20 features)
                Xv = Xt.head(150)
                top = order[:20]
                bees = []
                for i in top:
                    bees.append({
                        "feature": names[i],
                        "shap_values": [round(float(v), 5) for v in sv[:, i]],
                        "feature_values": [round(float(v), 4) if isinstance(v, (int, float)) else str(v) for v in Xv.iloc[:, i]],
                    })
                result["beeswarm"] = bees
                result["base_value"] = round(float(base), 5)
        except Exception as exc:
            logger.warning("SHAP global failed (%s); falling back to permutation importance", exc)

    if not shap_ok:
        # 3) permutation importance (real, data-driven)
        if X_sample is not None and Xt is not None:
            try:
                from sklearn.inspection import permutation_importance
                y = _pseudo_target(X_sample, artifact)  # use model's own predictions as target
                pi = permutation_importance(est, Xt, y, n_repeats=5, random_state=42, scoring=PRIMARY(artifact["task_type"]))
                result["features"] = [
                    {"feature": names[i], "importance": round(float(pi.importances_mean[i]), 6)} for i in range(len(names))
                ]
                result["method"] = "permutation"
            except Exception as exc:
                logger.warning("Permutation importance failed: %s", exc)
                result["features"] = builtin
                result["method"] = "builtin"
        else:
            result["features"] = builtin
            result["method"] = "builtin"

    result["features"] = sorted(result["features"], key=lambda f: -f["importance"])[:50]
    return result


def PRIMARY(task: str) -> str:
    return "f1_weighted" if task == "classification" else "r2"


def _pseudo_target(X_sample: pd.DataFrame, artifact: dict) -> np.ndarray:
    pred = artifact["pipeline"].predict(X_sample)
    return np.asarray(pred)


def _predict_fn(est, task: str):
    if task == "classification":
        def fn(X):
            try:
                p = est.predict_proba(X)
                return p[:, 1] if p.shape[1] == 2 else p
            except Exception:
                return est.predict(X)
        return fn
    return est.predict


def _normalise_shap(shap_values, est, artifact: dict):
    """Return (values_for_positive_or_predicted_class, base_value)."""
    task = artifact["task_type"]
    try:
        if isinstance(shap_values, list):
            if len(shap_values) == 2 and task == "classification":
                return shap_values[1], shap_values[1].base_values
            # multiclass: use the class the model would predict for each row
            preds = est.predict(_dummy(shap_values))
            idx = [int(p) for p in preds]
            stacked = np.stack([shap_values[c][i] for i, c in enumerate(idx)])
            return stacked, float(np.mean([shap_values[c].base_values for c in set(idx)])) if hasattr(shap_values[0], "base_values") else 0.0
        sv = np.asarray(shap_values)
        try:
            base = float(np.mean(getattr(shap_values, "base_values", 0.0) or 0.0))
        except Exception:
            base = 0.0
        if sv.ndim == 3:
            # newer shap returns (n_samples, n_features, n_classes)
            n_classes = sv.shape[2]
            sv = sv[:, :, 1] if n_classes == 2 else sv.mean(axis=2)
        return sv, base
    except Exception as exc:
        logger.warning("SHAP normalisation issue: %s", exc)
        try:
            sv = np.asarray(shap_values)
            if sv.ndim == 3:
                sv = sv[:, :, 1] if sv.shape[2] == 2 else sv.mean(axis=2)
            return sv, 0.0
        except Exception:
            return None, 0.0


def _dummy(shap_values) -> np.ndarray:
    if isinstance(shap_values, list):
        return np.zeros((shap_values[0].shape[0], shap_values[0].shape[1]))
    sv = np.asarray(shap_values)
    return np.zeros((sv.shape[0], sv.shape[-1]))


# --------------------------------------------------------------------------
# Local explanation (LIME + SHAP)
# --------------------------------------------------------------------------
def local_explanation(model_row, model_id: int, input_row: dict[str, Any]) -> dict:
    artifact = load_artifact(model_id)
    ct = artifact["ct"]
    task = artifact["task_type"]
    est = artifact["pipeline"].named_steps["model"]
    feats = artifact.get("feature_columns", [])
    label_map = artifact.get("label_map", {})

    df_row = _fill(pd.DataFrame([{f: input_row.get(f, np.nan) for f in feats}]))
    Xt = ct.transform(df_row)

    # --- SHAP local --------------------------------------------------------
    shap_contrib: list[dict] = []
    shap_ok = False
    if shap is not None:
        try:
            if "tree" in str(type(est)).lower() or "forest" in str(type(est)).lower() or "gradient" in str(type(est)).lower() or "xgboost" in str(type(est)).lower() or "lgbm" in str(type(est)).lower() or "catboost" in str(type(est)).lower():
                explainer = shap.TreeExplainer(est)
            elif "linear" in str(type(est)).lower() or "logistic" in str(type(est)).lower() or "ridge" in str(type(est)).lower() or "lasso" in str(type(est)).lower():
                explainer = shap.LinearExplainer(est, Xt)
            else:
                explainer = shap.KernelExplainer(_predict_fn(est, task), Xt)
            sv = explainer.shap_values(Xt)
            sv, base = _normalise_shap(sv, est, artifact)
            if sv is not None:
                vals = np.asarray(sv).reshape(-1)
                eng = artifact.get("engineered_columns", [])
                pairs = sorted(zip(eng, vals), key=lambda kv: -abs(kv[1]))
                shap_contrib = [{"feature": f, "value": round(float(v), 5)} for f, v in pairs]
                shap_ok = True
        except Exception as exc:
            logger.warning("SHAP local failed: %s", exc)

    # --- LIME-style local surrogate ----------------------------------------
    lime_contrib: list[dict] = []
    try:
        if lime_lib is not None:
            X_sample, _ = _prepare_sample(model_row, artifact, max_rows=200)
            if X_sample is not None and len(X_sample) > 20:
                explainer = lime_lib.LimeTabularExplainer(
                    X_sample.values,
                    feature_names=X_sample.columns.tolist(),
                    categorical_features=[i for i, c in enumerate(X_sample.columns)
                                          if not pd.api.types.is_numeric_dtype(X_sample[c])],
                    mode="classification" if task == "classification" else "regression",
                    random_state=42,
                )
                pred_fn = (
                    lambda x: est.predict_proba(ct.transform(pd.DataFrame(x, columns=X_sample.columns)))
                    if task == "classification"
                    else lambda x: est.predict(ct.transform(pd.DataFrame(x, columns=X_sample.columns)))
                )
                exp = explainer.explain_instance(
                    X_sample.iloc[0].values if False else _as_values(df_row, X_sample),
                    pred_fn,
                    num_features=min(15, len(feats)),
                )
                lime_contrib = [
                    {"feature": str(f), "value": round(float(v), 5)} for f, v in exp.as_list()
                ]
    except Exception as exc:
        logger.warning("LIME failed (%s); using built-in surrogate", exc)
    if not lime_contrib:
        lime_contrib = _local_surrogate(artifact, df_row, Xt)

    return {
        "shap": {"ok": shap_ok, "contributions": shap_contrib},
        "lime": {"contributions": lime_contrib},
        "merged": _merge_contributions(shap_contrib, lime_contrib),
    }


def _as_values(df_row: pd.DataFrame, X_sample: pd.DataFrame) -> np.ndarray:
    """Map a raw input row to a numeric-ish vector compatible with LIME."""
    vec = []
    for col in X_sample.columns:
        v = df_row[col].iloc[0]
        if pd.api.types.is_numeric_dtype(X_sample[col]):
            vec.append(float(v) if pd.notnull(v) else float(X_sample[col].median()))
        else:
            vec.append(str(v))
    return np.array(vec, dtype=object)


def _local_surrogate(artifact: dict, df_row: pd.DataFrame, Xt: pd.DataFrame) -> list[dict]:
    """Self-contained LIME-style local surrogate (Ridge on perturbed inputs).

    Perturbs the instance, predicts with the real model, and fits a weighted
    linear model whose coefficients approximate local feature contributions.
    """
    est = artifact["pipeline"].named_steps["model"]
    ct = artifact["ct"]
    feats = artifact.get("feature_columns", [])
    task = artifact["task_type"]
    try:
        rng = np.random.default_rng(42)
        n_perturb = 500
        Xt0 = Xt.to_numpy().reshape(1, -1) if hasattr(Xt, "to_numpy") else np.asarray(Xt).reshape(1, -1)
        noise = rng.normal(0, 1, size=(n_perturb, Xt0.shape[1]))
        Xp = np.tile(Xt0, (n_perturb, 1)) + noise * 0.15
        if task == "classification":
            yp = est.predict_proba(Xp)
            yp = yp[:, 1] if yp.shape[1] == 2 else yp[:, 0]
        else:
            yp = est.predict(Xp)
        dist = np.sqrt(((Xp - Xt0) ** 2).sum(axis=1))
        kernel = np.exp(-(dist**2) / (2 * (0.75 * dist.std() + 1e-9) ** 2))

        from sklearn.linear_model import Ridge
        from sklearn.preprocessing import StandardScaler

        scaler = StandardScaler().fit(Xp)
        Xs = scaler.transform(Xp)
        model = Ridge(alpha=1.0).fit(Xs, yp, sample_weight=kernel)
        coef = model.coef_
        eng = artifact.get("engineered_columns", [])
        # contribution of feature i at the instance point = coef_i * z_i
        z0 = Xs[0]
        contribs = []
        for i, c in enumerate(coef):
            if i >= len(eng):
                continue
            contribs.append({"feature": eng[i], "value": round(float(c) * float(z0[i]), 5)})
        contribs.sort(key=lambda kv: -abs(kv["value"]))
        return contribs
    except Exception as exc:
        logger.warning("Local surrogate failed: %s", exc)
        return []


def _merge_contributions(shap_c: list[dict], lime_c: list[dict]) -> list[dict]:
    scores: dict[str, float] = {}
    for c in shap_c[:12]:
        scores[c["feature"]] = scores.get(c["feature"], 0.0) + abs(c["value"])
    for c in lime_c[:12]:
        scores[c["feature"]] = scores.get(c["feature"], 0.0) + abs(c["value"])
    ranked = sorted(scores.items(), key=lambda kv: -kv[1])
    # SHAP values are authoritative when available; LIME fills the gaps only.
    by_feat = {c["feature"]: c["value"] for c in shap_c}
    for c in lime_c:
        if c["feature"] not in by_feat:
            by_feat[c["feature"]] = c["value"]
    return [{"feature": f, "value": round(by_feat.get(f, 0.0), 5), "strength": round(s, 5)} for f, s in ranked[:15]]


# --------------------------------------------------------------------------
# PDP / ICE
# --------------------------------------------------------------------------
def pdp_ice(model_row, model_id: int, feature: str, grid_points: int = 20, ice: bool = True) -> dict:
    artifact = load_artifact(model_id)
    ct = artifact["ct"]
    task = artifact["task_type"]
    feats = artifact.get("feature_columns", [])
    if feature not in feats:
        raise ValueError(f"Feature '{feature}' not part of this model's inputs")

    df, _ = _prepare_sample(model_row, artifact, max_rows=200)
    if df is None:
        raise ValueError("No sample data available for PDP")

    col = df[feature]
    if pd.api.types.is_numeric_dtype(col):
        grid = np.linspace(col.min(), col.max(), grid_points)
        is_numeric = True
    else:
        grid = col.dropna().unique()[:grid_points]
        is_numeric = False

    pdp_ys: list[float] = []
    ice_curves: list[dict] = []
    max_instances = min(25, len(df))
    ice_data = []
    est = artifact["pipeline"].named_steps["model"]
    for g in grid:
        df_work = df.copy()
        df_work[feature] = g
        Xt = ct.transform(df_work)
        if task == "classification":
            try:
                p = est.predict_proba(Xt)
                y = p[:, 1] if p.shape[1] == 2 else p.max(axis=1)
            except Exception:
                y = est.predict(Xt)
        else:
            y = est.predict(Xt)
        y = np.asarray(y, dtype=float)
        pdp_ys.append(round(float(y.mean()), 5))
        if ice:
            ice_data.append(y[:max_instances])

    if ice:
        for i in range(max_instances):
            ice_curves.append({
                "instance": i,
                "points": [
                    {"value": _grid_label(grid[j], is_numeric), "y": round(float(ice_data[j][i]), 5)}
                    for j in range(len(grid))
                ],
            })

    return {
        "feature": feature,
        "numeric": is_numeric,
        "grid": [_grid_label(g, is_numeric) for g in grid],
        "pdp": [{"value": _grid_label(g, is_numeric), "y": y} for g, y in zip(grid, pdp_ys)],
        "ice": ice_curves,
    }


def _grid_label(value: Any, is_numeric: bool) -> Any:
    if is_numeric:
        return round(float(value), 4)
    return str(value)


# --------------------------------------------------------------------------
# Plain-language summary
# --------------------------------------------------------------------------
def summarize_explanation(
    prediction: Any,
    confidence: float,
    task: str,
    probabilities: dict | None,
    contributions: list[dict],
    label_map: dict | None = None,
    engine: str = "rule-based",
) -> str:
    conf_label = "high" if confidence >= 0.8 else "medium" if confidence >= 0.6 else "low"
    if task == "classification":
        head = (
            f"The model predicts **{prediction}** with {conf_label} confidence ({confidence*100:.0f}%)."
            if probabilities is None
            else f"The model predicts **{prediction}** with {conf_label} confidence ({confidence*100:.0f}%). "
            + " ".join(f"P({k}) = {v*100:.0f}%" for k, v in list(probabilities.items())[:3])
        )
    else:
        head = f"The model predicts a value of **{prediction}** with {conf_label} confidence ({confidence*100:.0f}%)."

    if not contributions:
        return head + "\n\nNo feature contributions could be computed for this prediction."
    pos = [c for c in contributions if c.get("value", 0) > 0]
    neg = [c for c in contributions if c.get("value", 0) < 0]
    lines = [head, ""]
    if pos:
        top = sorted(pos, key=lambda c: -c["value"])[0]
        lines.append(f"The strongest factor **pushing toward this outcome** is *{top['feature']}* (contribution {top['value']:+.3f}).")
    if neg:
        top = sorted(neg, key=lambda c: c["value"])[0]
        lines.append(f"The strongest factor **pulling against it** is *{top['feature']}* (contribution {top['value']:+.3f}).")
    others = ", ".join(c["feature"] for c in contributions[1:6])
    if others:
        lines.append(f"Other influential features: {others}.")
    if conf_label != "high":
        lines.append(
            "Confidence is not high — verify input quality and consider collecting more data for the dominant features."
        )
    lines.append(f"\n_Generated by the {engine} explanation engine._")
    return "\n\n".join(lines)
