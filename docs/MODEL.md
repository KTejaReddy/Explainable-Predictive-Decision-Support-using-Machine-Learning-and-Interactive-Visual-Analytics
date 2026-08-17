# Model Documentation

This document covers the machine-learning layer: supported algorithms, training pipelines, AutoML, hyperparameter optimisation, the model registry, and prediction semantics.

---

## 1. Supported Algorithms

### Classification

| Algorithm | Key | Notes |
|---|---|---|
| Random Forest | `random_forest` | default; robust baseline |
| XGBoost | `xgboost` | gradient boosting (optional dep) |
| LightGBM | `lightgbm` | fast gradient boosting (optional dep) |
| CatBoost | `catboost` | categorical-aware boosting (optional dep) |
| Gradient Boosting | `gradient_boosting` | sklearn GBM |
| Extra Trees | `extra_trees` | |
| Logistic Regression | `logistic` | linear baseline |
| SVM | `svm` | RBF kernel |
| MLP Classifier | `mlp` | small neural net (sklearn) |

### Regression

| Algorithm | Key |
|---|---|
| Linear Regression | `linear` |
| Ridge | `ridge` |
| Lasso | `lasso` |
| ElasticNet | `elasticnet` |
| Random Forest Regressor | `random_forest` |
| XGBoost Regressor | `xgboost` |

### Forecasting
- **Prophet** (`prophet`) and **ARIMA** (`arima`) slots are declared for time-series datasets. When the optional packages are unavailable the service reports a clear error instead of crashing.

### Anomaly Detection
- **Isolation Forest** (`isolation_forest`) for unsupervised anomaly scoring.

---

## 2. Training Pipeline (`services/ml_service.py`)

Every training run follows the same auditable pipeline:

1. **Validate inputs** — dataset exists & is `ready`; task type matches dataset; algorithm is available for the task.
2. **Load + clean** — drop the target and ID-like high-cardinality columns (e.g. `customer_id`) to avoid one-hot blowups.
3. **Preprocessing** — a scikit-learn `ColumnTransformer` handles:
   - Numeric: median imputation + chosen scaler (standard/minmax)
   - Categorical: strategy encoder (one-hot or label)
   - This is **fitted as part of the pipeline** (the `Pipeline` clone issue is handled by storing the fitted pipeline and transforming raw rows through it only once).
4. **Split** — stratified `train_test_split` for classification (guards against single-class folds), shuffled for regression.
5. **Train** — optional AutoML or Optuna HPO before final fitting.
6. **Evaluate** — classification: accuracy, precision, recall, F1, ROC-AUC, confusion matrix, ROC curve data. Regression: R², MAE, RMSE.
7. **Persist** — joblib pipeline artifact saved to `file_path`; metrics + metadata stored on the `Model` row; status → `ready`.
8. **Notify** — the trainer gets an in-app notification; audit log written.

### AutoML
`POST /api/models/train` with `automl: true` runs a lightweight AutoML loop:
- Tries a curated set of algorithms for the task (e.g. logistic, random forest, gradient boosting, extra trees, xgboost if present)
- 5-fold CV per candidate, keeps the best by F1 (classification) or R² (regression)
- Records `automl: true` and the winning config in `hpo`

### Hyperparameter Optimisation (Optuna)
`hpo: { enabled: true, trials: N }`:
- Optuna samples from per-algorithm search spaces (e.g. `n_estimators`, `max_depth`, `learning_rate`, `min_samples_split`...)
- Optimises F1 (classification) / R² (regression) with `TPESampler`
- Best params are persisted in the `hpo` JSON; the model is retrained with them

---

## 3. Feature Engineering Contract

Feature jobs (`/api/datasets/{id}/features`) produce an **engineered dataset** used by training:

| Step | Options |
|---|---|
| Encoding | `onehot` (default), `label`, `target` (mean encoding) |
| Scaling | `standard`, `minmax`, `none` |
| Imputation | `median` (default), `mean`, `mode` |
| Selection | `none`, `variance`, `correlation` (drops highly correlated pairs) |
| Drop columns | explicit list (e.g. ID columns) |

The engineered dataset stores its `columns` metadata (name, dtype, role, source) so the Prediction Center renders the right input widgets.

---

## 4. Model Registry & Lifecycle

| State | Meaning |
|---|---|
| `training` | in progress |
| `ready` | evaluated & usable |
| `failed` | training error (detail in logs) |
| `deprecated` | un-deployed, hidden from quick picks |

- **Deploy**: `POST /api/models/{id}/deploy` sets `is_deployed=true` (the previously deployed model is automatically un-deployed — exactly one model is deployable).
- **Versioning**: `version` increments per model name on successive training runs.
- **Delete**: removes the row + joblib artifact + dependent predictions (admin / owner only).

---

## 5. Prediction Semantics

`POST /api/models/predict` returns a **decision payload**, not just a class:

```json
{
  "prediction": "Yes",
  "label": "Churn risk",
  "confidence": 0.91,
  "probabilities": { "No": 0.09, "Yes": 0.91 },
  "risk_score": 82,
  "risk_level": "High",
  "recommendations": ["Offer a retention incentive before the contract renews", "..."],
  "summary": "This customer is 91% likely to churn, mainly driven by their month-to-month contract and high monthly charges...",
  "explanation": { "shap": [...], "lime": [...], "baseline": 0.46 }
}
```

- **Confidence** = top-class probability from `predict_proba`, computed on the **raw row through the single fitted pipeline** (avoids double-transform).
- **Risk score** = 0–100 calibrated from the positive-class probability and business rules.
- **Recommendations** = rule engine (`BusinessRule` table) + heuristic decision logic.
- **Explanation** = local SHAP contributions (see XAI doc).

---

## 6. Metrics Reference

| Task | Metrics |
|---|---|
| Classification | accuracy, precision, recall, f1, roc_auc, confusion matrix, ROC data, CV fold scores |
| Regression | r2, mae, rmse, CV fold scores |
| Anomaly | contamination, AUC if labels available |

The executive dashboard's model leaderboard ranks models by F1 (classification) or R² (regression).
