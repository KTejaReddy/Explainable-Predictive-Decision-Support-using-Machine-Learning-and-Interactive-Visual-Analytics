# Database Documentation

This document describes the data model backing the Decision Intelligence Platform.

---

## 1. Engine & Migration Strategy

- **ORM**: SQLAlchemy 2.x (declarative `Base` in `backend/app/core/db.py`)
- **Default**: SQLite (zero-config, file `backend/decision.db`) — perfect for demos & academic use
- **Production**: PostgreSQL 16 via `DATABASE_URL=postgresql+psycopg2://...`
- **Schema creation**: `init_db()` runs `Base.metadata.create_all` on startup — tables are created idempotently. For production schema evolution, adopt Alembic (`alembic init` + autogenerate from `app.models`).
- **Timestamps**: stored as **naive UTC** (`utcnow()` helper) — aware/naive mixing raises `TypeError` in SQLite comparisons, so the codebase standardises on naive UTC everywhere.

---

## 2. Entity Relationship Overview

```
User ──< Notification
  │
  ├──< AuditLog
  ├──< Dataset ──< QualityRun
  │              ─< FeatureJob
  │
  ├──< Model ──< Prediction
  │     │      ─< Scenario
  │     │      ─< BusinessRule
  │
  ├──< Report
  ├──< AIProvider ──< InferenceLog
  ├──< PromptTemplate
```

Plus key-value stores: `FeatureFlag`, `AppSetting`.

---

## 3. Table Reference

### users
| Column | Type | Notes |
|---|---|---|
| id | int PK | |
| username | str(80) | unique, indexed |
| email | str(255) | unique, indexed |
| full_name | str(160) | |
| hashed_password | str(255) | bcrypt |
| role | str(32) | `admin` \| `data_scientist` \| `business_analyst` \| `executive` |
| is_active | bool | |
| created_at / last_login | datetime | |

### datasets
| Column | Type | Notes |
|---|---|---|
| id | int PK | |
| name, description | str/text | |
| original_filename | str(255) | uploaded file name |
| file_format | str(16) | csv \| xlsx \| json |
| file_path | str(512) | raw stored file |
| cache_path | str(512) | pickled DataFrame |
| row_count / col_count | int | |
| target_column | str(160) | user-chosen target |
| task_type | str(24) | classification \| regression |
| status | str(24) | uploaded → profiled → cleaned → engineered → ready |
| profile | JSON | column profiles + quality report |
| preview | JSON | first N rows |
| columns | JSON | column metadata (dtype, role) |
| created_by | FK users.id | |

### quality_runs
History of cleaning operations per dataset: `actions` (options used), `report` (before/after metrics), `created_by`, `created_at`.

### feature_jobs
Versioned feature-engineering runs: `dataset_id`, `name`, `spec` (encoding/scaling/selection), `result` (feature list + metrics).

### models
| Column | Type | Notes |
|---|---|---|
| id | int PK | |
| name, version | str/int | version auto-increments per name |
| dataset_id | FK | source dataset |
| task_type | str(24) | |
| algorithm | str(64) | random_forest, xgboost, lightgbm, catboost, logistic, svm, gradient_boosting, extra_trees, mlp, linear, ridge, lasso, elasticnet, prophet, arima, isolation_forest, autoencoder |
| params | JSON | hyperparameters |
| metrics | JSON | f1, accuracy, roc_auc (classification) / r2, mae, rmse (regression) |
| cv_scores | JSON | cross-validation fold scores |
| roc_data | JSON | `[[fpr], [tpr], auc]` |
| confusion | JSON | TP/FP/TN/FN + matrix |
| feature_columns | JSON | pre-transform names |
| engineered_columns | JSON | post-transform names |
| file_path | str(512) | joblib pipeline artifact |
| status | str(24) | training \| ready \| failed \| deprecated |
| is_deployed | bool | single deployable model |
| train_rows / test_rows / split | int / JSON | split config |
| automl | bool | trained by AutoML |
| hpo | JSON | optuna trial details |

### predictions
Input/output snapshot per inference: `model_id`, `dataset_id`, `source_row`, `input_data`, `output_data` (prediction, probabilities, confidence), `explanation` (SHAP/LIME contributions), `created_by`, `created_at`.

### scenarios
What-if simulations: `model_id`, `base_input`, `changes`, `result` (before/after + impact), `is_saved`, `created_by`.

### business_rules
Rule engine entries: `model_id`, `name`, `condition` (`{feature, op, value}`), `action`, `recommendation`, `priority`, `enabled`.

### reports
Generated markdown reports: `title`, `kind` (model/prediction/scenario/general/system), `markdown`, `payload` (JSON source data).

### notifications
Per-user inbox: `user_id`, `title`, `body`, `kind` (info/success/warning/error), `read`, `link`.

### audit_logs
Immutable trail: `user_id`, `username`, `action`, `resource_type`, `resource_id`, `detail` (JSON), `ip`, `created_at`.

### ai_providers
BYOK providers: `name`, `provider_type` (openai_compatible/anthropic/gemini/ollama/azure/...), `base_url`, `api_key_encrypted` (Fernet), `model`, `extra` (azure deployment, org, headers), `enabled`, `is_default`, `health_status`, `health_detail`, `last_checked`.

### prompt_templates
Prompt Studio: `name`, `purpose` (explain/recommend/compare/summarize/general), `template`, `variables`.

### inference_logs
AI call telemetry: `provider_id`, `provider_name`, `model`, `purpose`, `prompt_preview`, `response_preview`, `tokens_in`, `tokens_out`, `latency_ms`, `status` (ok/error/fallback), `error`.

### feature_flags
`key` PK, `enabled`, `description`.

### app_settings
`key` PK, `value` (JSON), `description`.

---

## 4. JSON Column Conventions

JSON columns (`profile`, `preview`, `metrics`, `params`, `explanation`, etc.) are stored as native JSON in PostgreSQL and as serialized text in SQLite — SQLAlchemy's `JSON` type abstracts this away, so all code reads/writes plain Python dicts.

---

## 5. Seeding

`backend/app/seed.py` — `seed_all()` runs at startup:

1. Creates roles & demo users (admin/scientist/analyst/executive).
2. Generates synthetic **churn** (7,500 rows) and **credit-risk** (8,000 rows) datasets with realistic distributions.
3. Runs profiling + cleaning so datasets are `ready`.
4. Trains a deployment-ready churn model (F1 ≈ 0.82) so the dashboards are alive instantly.
5. Seeds notifications, an AI provider slot, prompts, and feature flags.

Seeding is idempotent (skips existing rows by unique keys). Delete `backend/decision.db` to force a full reseed.

---

## 6. Data Access Control

- Dataset/Model ownership is tracked via `created_by`; admin sees everything.
- RBAC (`core/rbac.py`) gates read/write per role (e.g. `executive` is read-only for datasets/models).
- All destructive actions write an `AuditLog` entry with the actor, resource, and IP.
