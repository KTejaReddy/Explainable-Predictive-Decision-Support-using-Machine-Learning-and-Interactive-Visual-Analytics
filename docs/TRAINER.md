# Trainer Guide — operating the platform as a Data Scientist

## 1. The full workflow

```
Upload → Profile → Clean → Engineer → Train → Evaluate → Deploy → Explain → Simulate
```

## 2. Step-by-step

### 2.1 Upload a dataset
- **Datasets → Upload dataset** — CSV, XLSX or JSON (≤ 200 MB).
- The platform auto-profiles: types, missing %, outliers (IQR), duplicates,
  cardinality and a **quality score + grade (A–D)**.

### 2.2 Clean the data
- **Datasets → Data Quality tab** — review flagged issues, then configure:
  - missing-value strategy (median / mean / mode / drop),
  - duplicate removal, outlier clipping (IQR), high-missing column drop.
- Run the pipeline; the quality score updates before/after.

### 2.3 Engineer features
- **Feature Engineering** — pick encoding (one-hot / label), scaling
  (standard / minmax / robust) and selection (variance / mutual information /
  correlation with target). You get an engineered feature ranking.

### 2.4 Train a model
- **Model Training** — choose dataset + target column (task auto-detected).
- **AutoML**: evaluates candidates (logistic regression, random forest,
  gradient boosting, extra trees, xgboost, decision tree) and picks the best by F1/R².
- **HPO**: Optuna search over the algorithm's key hyperparameters.
- Results: accuracy/precision/recall/F1/ROC-AUC (classification) or R²/MAE/RMSE (regression),
  ROC curve and confusion matrix on the held-out test set.

### 2.5 Register & deploy
- **Model Registry** — every model is versioned. `Deploy` promotes it to the
  production slot (only one deployed at a time); `Deprecate` retires it.

### 2.6 Explain
- **Explainable AI** — global SHAP importance + beeswarm, per-record local
  contributions (SHAP + LIME), PDP & ICE curves, and prediction history.

### 2.7 Simulate & decide
- **Scenario Simulator** — edit any input, re-score live, quantify
  expected-value financial impact across a population, and compare scenarios.

## 3. Best practices
- Start with AutoML for a baseline, then fine-tune the winner with HPO.
- Drop ID columns (`customer_id`, …) — the trainer auto-excludes id-like columns.
- Use the deployed model for predictions; keep experimental models non-deployed.
- Review SHAP beeswarm before production: it shows *direction* and *magnitude*
  of each feature's effect.
- Add business rules (Model Detail → Business Rules) to encode policy; they shape
  recommendations and risk scores on every prediction.

## 4. Understanding the metrics
| Metric | Use |
|---|---|
| F1 (weighted) | Primary for imbalanced classification |
| ROC-AUC | Ranking quality — how well the model separates classes |
| Confusion matrix | Where errors happen (false positives vs false negatives) |
| R² | Variance explained (regression) |
| MAE / RMSE | Absolute error magnitude (RMSE penalises large errors) |
