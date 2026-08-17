"""Machine-learning service: pipelines, training, AutoML, HPO, prediction.

Every trained artifact is a single joblib bundle containing the full sklearn
Pipeline (ColumnTransformer + estimator), the label mapping, engineered
feature names and training metadata — making predictions and explainability
reproducible from one file.
"""
from __future__ import annotations

import logging
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    ExtraTreesClassifier,
    ExtraTreesRegressor,
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import (
    ElasticNet,
    Lasso,
    LinearRegression,
    LogisticRegression,
    Ridge,
    SGDRegressor,
)
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    explained_variance_score,
    f1_score,
    log_loss,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    recall_score,
    r2_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import GridSearchCV, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.naive_bayes import GaussianNB
from sklearn.preprocessing import LabelEncoder, MinMaxScaler, OneHotEncoder, RobustScaler, StandardScaler
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from ..core.config import settings
from .data_service import _fill_missing, get_dataset_df, safe_json, sanitise_json, serialize_df

logger = logging.getLogger("ml_service")

# --------------------------------------------------------------------------
# Model registry
# --------------------------------------------------------------------------
def _try_import(mod: str, name: str):
    try:
        return __import__(mod, fromlist=[name])
    except Exception:
        return None


xgboost = _try_import("xgboost", "XGBClassifier")
lightgbm = _try_import("lightgbm", "LGBMClassifier")
catboost = _try_import("catboost", "CatBoostClassifier")

MODEL_REGISTRY: dict[str, dict[str, Any]] = {
    "logistic_regression": {
        "label": "Logistic Regression",
        "builder": lambda params, task: LogisticRegression(max_iter=2000, **params),
        "tasks": ["classification"],
        "params": {},
        "family": "linear",
    },
    "random_forest": {
        "label": "Random Forest",
        "builder": lambda params, task: (
            RandomForestClassifier(n_jobs=-1, random_state=42, **params)
            if task == "classification" else RandomForestRegressor(n_jobs=-1, random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {"n_estimators": 200},
        "family": "tree",
    },
    "gradient_boosting": {
        "label": "Gradient Boosting",
        "builder": lambda params, task: (
            GradientBoostingClassifier(random_state=42, **params)
            if task == "classification" else GradientBoostingRegressor(random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {},
        "family": "tree",
    },
    "extra_trees": {
        "label": "Extra Trees",
        "builder": lambda params, task: (
            ExtraTreesClassifier(n_jobs=-1, random_state=42, **params)
            if task == "classification" else ExtraTreesRegressor(n_jobs=-1, random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {"n_estimators": 200},
        "family": "tree",
    },
    "decision_tree": {
        "label": "Decision Tree",
        "builder": lambda params, task: (
            DecisionTreeClassifier(random_state=42, **params)
            if task == "classification" else DecisionTreeRegressor(random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {"max_depth": 6},
        "family": "tree",
    },
    "linear_regression": {
        "label": "Linear Regression",
        "builder": lambda params, task: LinearRegression(**params),
        "tasks": ["regression"],
        "params": {},
        "family": "linear",
    },
    "ridge": {
        "label": "Ridge Regression",
        "builder": lambda params, task: Ridge(**params),
        "tasks": ["regression"],
        "params": {},
        "family": "linear",
    },
    "lasso": {
        "label": "Lasso Regression",
        "builder": lambda params, task: Lasso(max_iter=10000, **params),
        "tasks": ["regression"],
        "params": {},
        "family": "linear",
    },
    "elastic_net": {
        "label": "ElasticNet",
        "builder": lambda params, task: ElasticNet(max_iter=10000, **params),
        "tasks": ["regression"],
        "params": {},
        "family": "linear",
    },
    "svm": {
        "label": "Support Vector Machine",
        "builder": lambda params, task: (
            SVC(probability=True, random_state=42, **params)
            if task == "classification" else SVR(**params)
        ),
        "tasks": ["classification", "regression"],
        "params": {},
        "family": "kernel",
    },
    "k_neighbors": {
        "label": "K-Nearest Neighbours",
        "builder": lambda params, task: KNeighborsClassifier(**params),
        "tasks": ["classification"],
        "params": {"n_neighbors": 7},
        "family": "distance",
    },
    "naive_bayes": {
        "label": "Gaussian Naive Bayes",
        "builder": lambda params, task: GaussianNB(**params),
        "tasks": ["classification"],
        "params": {},
        "family": "probabilistic",
    },
}
if xgboost:
    MODEL_REGISTRY["xgboost"] = {
        "label": "XGBoost",
        "builder": lambda params, task: (
            xgboost.XGBClassifier(n_jobs=-1, random_state=42, eval_metric="logloss", **params)
            if task == "classification" else xgboost.XGBRegressor(n_jobs=-1, random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {"n_estimators": 200},
        "family": "tree",
    }
if lightgbm:
    MODEL_REGISTRY["lightgbm"] = {
        "label": "LightGBM",
        "builder": lambda params, task: (
            lightgbm.LGBMClassifier(n_jobs=-1, random_state=42, verbose=-1, **params)
            if task == "classification" else lightgbm.LGBMRegressor(n_jobs=-1, random_state=42, verbose=-1, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {"n_estimators": 200},
        "family": "tree",
    }
if catboost:
    MODEL_REGISTRY["catboost"] = {
        "label": "CatBoost",
        "builder": lambda params, task: (
            catboost.CatBoostClassifier(verbose=0, random_state=42, **params)
            if task == "classification" else catboost.CatBoostRegressor(verbose=0, random_state=42, **params)
        ),
        "tasks": ["classification", "regression"],
        "params": {},
        "family": "tree",
    }

AUTOML_CANDIDATES = {
    "classification": ["logistic_regression", "random_forest", "gradient_boosting", "extra_trees", "xgboost", "decision_tree"],
    "regression": ["linear_regression", "ridge", "random_forest", "gradient_boosting", "extra_trees", "xgboost"],
}

PRIMARY_METRIC = {"classification": "f1", "regression": "r2"}

SCALERS = {
    "none": None,
    "standard": StandardScaler(),
    "minmax": MinMaxScaler(),
    "robust": RobustScaler(),
}


def list_available_algorithms(task: str | None = None) -> list[dict]:
    out = []
    for key, spec in MODEL_REGISTRY.items():
        if task and task not in spec["tasks"]:
            continue
        out.append({"key": key, "label": spec["label"], "tasks": spec["tasks"], "family": spec["family"]})
    return out


# --------------------------------------------------------------------------
# Data preparation
# --------------------------------------------------------------------------
def prepare_xy(
    df: pd.DataFrame,
    target: str,
    task_type: str,
    drop_columns: list[str] | None = None,
) -> tuple[pd.DataFrame, pd.Series, dict]:
    drop_columns = drop_columns or []
    exclude = {target, *drop_columns}
    # drop likely identifier / uninformative columns
    for col in df.columns:
        if col in exclude or col == "id" or col.lower() in ("row_id", "index", "unnamed: 0"):
            exclude.add(col)
    X = df[[c for c in df.columns if c not in exclude]].copy()
    y = df[target].copy()

    # drop fully-missing columns and constant columns
    X = X.dropna(axis=1, how="all")
    X = X.loc[:, X.nunique(dropna=False) > 1]

    # classification: encode target labels
    label_map: dict[str, Any] = {}
    classes: list[Any] = []
    if task_type == "classification":
        le = LabelEncoder()
        y_clean = y.astype(str) if y.dtype == object else y
        y_encoded = le.fit_transform(y_clean.fillna("__missing__"))
        label_map = {int(i): str(c) for i, c in enumerate(le.classes_)}
        classes = [str(c) for c in le.classes_]
        y = pd.Series(y_encoded, index=df.index)
    else:
        y = pd.to_numeric(y, errors="coerce")
    return X, y, {"label_map": label_map, "classes": classes, "excluded": sorted(exclude)}


def build_pipeline(
    X: pd.DataFrame, task_type: str, encoding: str = "onehot", scaling: str = "standard", extra: dict | None = None
) -> tuple[ColumnTransformer, list[str]]:
    numeric_cols = [c for c in X.columns if pd.api.types.is_numeric_dtype(X[c])]
    categorical_cols = [c for c in X.columns if c not in numeric_cols]

    transformers: list[tuple] = []
    if numeric_cols:
        scaler = SCALERS.get(scaling)
        transformers.append(("num", scaler if scaler else "passthrough", numeric_cols))
    if categorical_cols:
        if encoding == "onehot":
            transformers.append(
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols)
            )
        elif encoding == "label":
            transformers.extend(
                ("lbl_" + str(i), LabelEncoderColumn(col), [col]) for i, col in enumerate(categorical_cols)
            )
        else:
            transformers.append(("cat_drop", "drop", categorical_cols))
    ct = ColumnTransformer(transformers, remainder="drop")
    ct.set_output(transform="pandas")
    return ct, categorical_cols


class LabelEncoderColumn:
    """Transformer wrapper so LabelEncoder works inside ColumnTransformer."""

    def __init__(self, col: str):
        self.col = col
        self.encoder = LabelEncoder()

    def fit(self, X, y=None):
        self.encoder.fit(X[self.col].astype(str))
        return self

    def transform(self, X):
        return self.encoder.transform(X[self.col].astype(str))

    def get_feature_names_out(self, input_features=None):
        return [self.col]


# --------------------------------------------------------------------------
# Training
# --------------------------------------------------------------------------
def _compute_metrics(y_true, y_pred, task: str, proba=None, classes=None) -> dict:
    if task == "classification":
        m = {
            "accuracy": round(accuracy_score(y_true, y_pred), 4),
            "precision": round(precision_score(y_true, y_pred, average="weighted", zero_division=0), 4),
            "recall": round(recall_score(y_true, y_pred, average="weighted", zero_division=0), 4),
            "f1": round(f1_score(y_true, y_pred, average="weighted", zero_division=0), 4),
        }
        if proba is not None and proba.shape[1] == 2:
            try:
                m["roc_auc"] = round(roc_auc_score(y_true, proba[:, 1]), 4)
                fpr, tpr, _ = roc_curve(y_true, proba[:, 1])
                m["roc_data"] = [fpr.tolist(), tpr.tolist()]
            except Exception:
                pass
        try:
            m["log_loss"] = round(float(log_loss(y_true, proba, labels=list(range(len(classes or []))) or None)), 4) \
                if proba is not None else None
        except Exception:
            pass
        cm = confusion_matrix(y_true, y_pred)
        m["confusion"] = {"matrix": cm.tolist(), "labels": classes or [str(i) for i in range(cm.shape[0])]}
        return m
    m = {
        "r2": round(r2_score(y_true, y_pred), 4),
        "mae": round(mean_absolute_error(y_true, y_pred), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y_true, y_pred))), 4),
        "explained_variance": round(explained_variance_score(y_true, y_pred), 4),
    }
    mask = y_true != 0
    if mask.sum() > 0:
        m["mape"] = round(float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100), 2)
    return m


def train_model(
    df: pd.DataFrame,
    target: str,
    task_type: str,
    algorithm: str,
    params: dict,
    test_size: float,
    random_state: int,
    encoding: str,
    scaling: str,
    drop_columns: list[str] | None = None,
    hpo: bool = False,
    hpo_trials: int = 20,
) -> dict:
    X, y, meta = prepare_xy(df, target, task_type, drop_columns)
    X = _fill_missing(X)
    if len(X) < 20:
        raise ValueError("Dataset too small for training (need >= 20 usable rows)")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=(y if task_type == "classification" and y.nunique() > 1 else None)
    )

    ct, _cat_cols = build_pipeline(X, task_type, encoding=encoding, scaling=scaling)
    base_spec = MODEL_REGISTRY[algorithm]

    # ---- optional HPO via Optuna -----------------------------------------
    hpo_report: dict = {"enabled": hpo, "trials": 0, "best_params": None}
    if hpo:
        try:
            import optuna
        except Exception:
            optuna = None
        if optuna:
            trials = _optuna_search(
                optuna, ct, X_train, y_train, X_test, y_test, task_type, algorithm, hpo_trials, random_state
            )
            hpo_report = {"enabled": True, "trials": len(trials["trials"]), "best_params": trials["best_params"]}
            params = {**params, **trials["best_params"]}
        else:
            # deterministic fallback: small grid search on key params
            grid = _fallback_grid(algorithm, task_type)
            est = base_spec["builder"](params, task_type)
            gs = GridSearchCV(est, grid, cv=3, scoring=PRIMARY_METRIC[task_type], n_jobs=-1)
            gs.fit(ct.fit_transform(X_train), y_train)
            params = {**params, **gs.best_params_}
            hpo_report = {"enabled": True, "trials": len(grid.get("n_estimators", [1])), "best_params": gs.best_params_}

    # ---- final model ------------------------------------------------------
    estimator = base_spec["builder"](params, task_type)
    pipeline = _build_final_pipeline(ct, estimator)
    pipeline.fit(X_train, y_train)

    X_test_t = ct.transform(X_test)
    pred = pipeline.predict(X_test)
    proba = None
    if task_type == "classification":
        try:
            proba = pipeline.predict_proba(X_test)
        except Exception:
            pass
    metrics = _compute_metrics(y_test, pred, task_type, proba, meta["classes"])

    # residual spread for regression confidence calibration
    residual_std, target_std = 0.0, 0.0
    if task_type == "regression":
        train_pred = pipeline.predict(X_train)
        residual_std = float(np.std(y_train - train_pred))
        target_std = float(np.std(y_train)) or 1.0

    engineered_names = []
    try:
        engineered_names = [str(c) for c in ct.get_feature_names_out()]
    except Exception:
        engineered_names = [str(c) for c in X.columns]

    return {
        "pipeline": pipeline,
        "ct": ct,
        "metrics": metrics,
        "feature_columns": [str(c) for c in X.columns],
        "engineered_columns": engineered_names,
        "label_map": meta["label_map"],
        "classes": meta["classes"],
        "task_type": task_type,
        "algorithm": algorithm,
        "params": params,
        "hpo": hpo_report,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "split": {"test_size": test_size, "random_state": random_state},
        "residual_std": residual_std,
        "target_std": target_std,
        "excluded": meta["excluded"],
    }


def _build_final_pipeline(ct: ColumnTransformer, estimator) -> Any:
    from sklearn.pipeline import Pipeline

    return Pipeline([("pre", ct), ("model", estimator)])


def _optuna_search(optuna, ct, X_train, y_train, X_test, y_test, task_type, algorithm, n_trials, seed):
    def objective(trial):
        p = {}
        if algorithm == "random_forest" or algorithm == "extra_trees":
            p = {
                "n_estimators": trial.suggest_int("n_estimators", 100, 400, step=50),
                "max_depth": trial.suggest_int("max_depth", 3, 15),
                "min_samples_split": trial.suggest_int("min_samples_split", 2, 10),
            }
        elif algorithm == "gradient_boosting" or algorithm == "xgboost":
            p = {
                "n_estimators": trial.suggest_int("n_estimators", 100, 400, step=50),
                "max_depth": trial.suggest_int("max_depth", 2, 8),
                "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True),
            }
        elif algorithm == "logistic_regression":
            p = {"C": trial.suggest_float("C", 0.01, 10, log=True)}
        elif algorithm == "svm":
            p = {"C": trial.suggest_float("C", 0.1, 10, log=True)}
        elif algorithm == "lightgbm":
            p = {
                "n_estimators": trial.suggest_int("n_estimators", 100, 400, step=50),
                "num_leaves": trial.suggest_int("num_leaves", 10, 80),
                "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True),
            }
        elif algorithm == "catboost":
            p = {
                "depth": trial.suggest_int("depth", 3, 10),
                "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True),
            }
        elif algorithm in ("ridge", "lasso", "elastic_net"):
            p = {"alpha": trial.suggest_float("alpha", 0.001, 10, log=True)}

        spec = MODEL_REGISTRY[algorithm]
        try:
            est = spec["builder"](p, task_type)
            est.fit(ct.transform(X_train), y_train)
            from sklearn.metrics import accuracy_score, r2_score

            yp = est.predict(ct.transform(X_test))
            metric = accuracy_score(y_test, yp) if task_type == "classification" else r2_score(y_test, yp)
            return float(metric) if metric is not None and not np.isnan(metric) else -1.0
        except Exception:
            return -1.0

    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=seed))
    study.optimize(objective, n_trials=n_trials, show_progress_bar=False)
    return {"best_params": study.best_params, "trials": [t.value for t in study.trials]}


def _fallback_grid(algorithm: str, task_type: str) -> dict:
    if algorithm in ("random_forest", "extra_trees"):
        return {"n_estimators": [100, 250], "max_depth": [5, 10, None]}
    if algorithm in ("gradient_boosting",):
        return {"learning_rate": [0.05, 0.1, 0.2], "max_depth": [3, 6]}
    if algorithm == "logistic_regression":
        return {"C": [0.1, 1.0, 10.0]}
    if algorithm == "svm":
        return {"C": [0.5, 1.0, 5.0]}
    return {}


# --------------------------------------------------------------------------
# Persistence
# --------------------------------------------------------------------------
def persist_model(artifact: dict, model_id: int) -> str:
    artifact = dict(artifact)
    # Pipeline.fit clones its steps; the fitted preprocessor lives inside the
    # pipeline. Expose it so explainability code can transform raw rows.
    try:
        artifact["ct"] = artifact["pipeline"].named_steps["pre"]
    except Exception:
        pass
    path = settings.MODEL_DIR / f"model_{model_id}.joblib"
    joblib.dump(artifact, path)
    return str(path)


def load_artifact(model_id: int) -> dict:
    path = settings.MODEL_DIR / f"model_{model_id}.joblib"
    if not path.exists():
        raise FileNotFoundError(f"Model artifact {model_id} not found on disk")
    return joblib.load(path)


# --------------------------------------------------------------------------
# Prediction
# --------------------------------------------------------------------------
def predict(model_id: int, input_row: dict[str, Any]) -> dict:
    artifact = load_artifact(model_id)
    ct: ColumnTransformer = artifact["ct"]
    pipeline = artifact["pipeline"]
    task = artifact["task_type"]
    label_map = artifact.get("label_map", {})

    # align input to training feature columns, coerce dtypes from X columns
    row = {}
    for col in artifact["feature_columns"]:
        row[col] = input_row.get(col, np.nan)
    df_row = _fill_missing(pd.DataFrame([row]))
    Xt = ct.transform(df_row)

    t0 = time.time()
    pred_raw = pipeline.predict(df_row)  # pipeline owns the pre-transform
    latency = int((time.time() - t0) * 1000)

    out: dict[str, Any] = {"latency_ms": latency}
    if task == "classification":
        raw = pred_raw[0]
        label = label_map.get(int(raw), str(raw))
        out["prediction"] = label
        proba = None
        try:
            proba = pipeline.predict_proba(df_row)[0]
        except Exception:
            pass
        if proba is not None:
            out["probabilities"] = {
                label_map.get(int(i), str(i)): round(float(p), 4) for i, p in enumerate(proba)
            }
            out["confidence"] = round(float(max(proba)), 4)
        else:
            out["confidence"] = 0.5
        out["is_classification"] = True
    else:
        value = float(pred_raw[0])
        out["prediction"] = None if (np.isnan(value) or np.isinf(value)) else round(value, 4)
        residual_std = artifact.get("residual_std", 0.0)
        target_std = artifact.get("target_std", 1.0) or 1.0
        conf = float(np.clip(1.0 - residual_std / target_std, 0.0, 1.0))
        out["confidence"] = round(conf, 4)
        out["is_classification"] = False
    out["classes"] = artifact.get("classes", [])
    out["task_type"] = task
    out["label_map"] = label_map
    out["engineered_columns"] = artifact.get("engineered_columns", [])
    out["artifact"] = artifact
    return out


def interpret_confidence(conf: float) -> str:
    if conf >= 0.8:
        return "High"
    if conf >= 0.6:
        return "Medium"
    return "Low"


def automl_run(
    df: pd.DataFrame,
    target: str,
    task_type: str,
    candidates: list[str] | None,
    test_size: float,
    random_state: int,
    encoding: str,
    scaling: str,
    drop_columns: list[str] | None = None,
) -> tuple[dict, list[dict]]:
    X, y, meta = prepare_xy(df, target, task_type, drop_columns)
    X = _fill_missing(X)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state,
        stratify=(y if task_type == "classification" and y.nunique() > 1 else None),
    )
    cands = candidates or [c for c in AUTOML_CANDIDATES[task_type] if c in MODEL_REGISTRY]
    results: list[dict] = []
    best: dict | None = None
    best_score = -1.0
    ct, _ = build_pipeline(X, task_type, encoding=encoding, scaling=scaling)
    for name in cands:
        if name not in MODEL_REGISTRY:
            continue
        spec = MODEL_REGISTRY[name]
        try:
            est = spec["builder"](spec["params"], task_type)
            pipe = _build_final_pipeline(ct, est)
            pipe.fit(X_train, y_train)
            yp = pipe.predict(X_test)
            if task_type == "classification":
                score = f1_score(y_test, yp, average="weighted", zero_division=0)
            else:
                score = r2_score(y_test, yp)
            results.append({"algorithm": name, "label": spec["label"], "score": round(float(score), 4),
                            "metric": PRIMARY_METRIC[task_type]})
            if float(score) > best_score:
                best_score = float(score)
                best = {"algorithm": name, "score": round(float(score), 4)}
        except Exception as exc:
            results.append({"algorithm": name, "label": spec["label"], "score": None, "error": str(exc)[:120]})
    return {"best": best, "results": results}, meta


def sanitize_output(value: Any) -> Any:
    return sanitise_json(value)
