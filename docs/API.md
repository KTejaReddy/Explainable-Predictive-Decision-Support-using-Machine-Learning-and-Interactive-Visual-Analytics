# API Documentation

Base URL: `http://localhost:8000` (dev) — in Docker Compose the NGINX container proxies `/api/*` to the backend, so the SPA calls the same origin.

Interactive docs: `GET /docs` (Swagger UI) · `GET /redoc` (ReDoc)

---

## Authentication

All endpoints except `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/health` require a bearer token.

```
Authorization: Bearer <jwt>
```

### `POST /api/auth/login`
Body: `{ "username": "admin", "password": "admin123" }`
→ `{ "access_token": "<jwt>", "token_type": "bearer", "user": { "id", "username", "email", "full_name", "role" } }`

### `POST /api/auth/register`
Body: `{ "username", "email", "password", "full_name?", "role"? }` — role is forced to `business_analyst` unless the requester is an admin.

### `GET /api/auth/me`
→ current user profile + role.

### `PUT /api/auth/me`
Update `full_name` / `email`.

### `POST /api/auth/change-password`
Body: `{ "old_password", "new_password" }`

---

## Health

### `GET /api/health`
Public. → `{ "status", "app", "version", "environment", "database", "time" }`

---

## Datasets — `/api/datasets`

| Method | Path | Description |
|---|---|---|
| GET | `/api/datasets` | List datasets (with owner + row/col counts) |
| POST | `/api/datasets/upload` | Multipart CSV/XLSX/JSON upload → creates dataset + auto-profile |
| POST | `/api/datasets` | Create from metadata (e.g. after database import) |
| GET | `/api/datasets/{id}` | Dataset detail incl. profile + preview |
| GET | `/api/datasets/{id}/profile` | Full column profiles (dtype, missing%, unique, min/max, mean, outliers) |
| GET | `/api/datasets/{id}/target-suitability` | Per-column suitability as classification/regression target |
| GET | `/api/datasets/{id}/rows` | Paged row data `?limit=&offset=` |
| POST | `/api/datasets/{id}/clean` | Cleaning pipeline (missing/duplicate/outlier/impute options) → quality report |
| DELETE | `/api/datasets/{id}` | Delete dataset (admin / owner) |

**Clean body example**

```json
{
  "drop_duplicates": true,
  "missing_strategy": "median",
  "outlier_strategy": "clip",
  "outlier_method": "iqr",
  "impute_columns": []
}
```

---

## Feature Engineering — `/api/datasets/{id}`

| Method | Path | Description |
|---|---|---|
| GET | `/api/datasets/{id}/correlations` | Correlation matrix (Pearson) for numeric columns |
| GET | `/api/datasets/{id}/distributions` | Per-column histogram + boxplot data |
| POST | `/api/datasets/{id}/features` | Run feature pipeline: `{ "encoding": "onehot"|"label"|"target", "scaling": "standard"|"minmax"|"none", "impute": "median"|"mean"|"mode", "selection": "none"|"variance"|"correlation", "drop_columns": [...] }` → engineered dataset + feature list |
| GET | `/api/datasets/{id}/feature-jobs` | History of feature runs |

---

## Models — `/api/models`

| Method | Path | Description |
|---|---|---|
| GET | `/api/models/algorithms` | Supported algorithms per task type |
| GET | `/api/models` | Model registry (all, with metrics + deploy state) |
| GET | `/api/models/{id}` | Model detail incl. metrics, confusion, ROC, SHAP global |
| POST | `/api/models/train` | Train a model (see below) |
| POST | `/api/models/{id}/deploy` | Deploy model (replaces current deployed model) |
| POST | `/api/models/{id}/deprecate` | Mark deprecated (un-deploy) |
| DELETE | `/api/models/{id}` | Delete model |
| POST | `/api/models/{id}/rules` | Create business rule for model |
| DELETE | `/api/models/rules/{rule_id}` | Delete business rule |
| POST | `/api/models/predict` | Explainable prediction (see below) |

**Train body example**

```json
{
  "dataset_id": 1,
  "name": "churn-xgb-v3",
  "task_type": "classification",
  "algorithm": "xgboost",
  "target": "churn",
  "drop_columns": ["customer_id"],
  "test_size": 0.2,
  "hpo": { "enabled": true, "trials": 20 },
  "automl": false,
  "params": {}
}
```

Response includes `model_id`, metrics (`accuracy`, `f1`, `precision`, `recall`, `roc_auc` for classification; `r2`, `mae`, `rmse` for regression), `confusion`, `roc_data`, and `feature_columns`.

**Predict body example**

```json
{
  "model_id": 1,
  "input_data": { "tenure": 12, "monthly_charges": 79.9, "contract": "Month-to-month" },
  "include_explanation": true
}
```

Response: `{ "model_id", "prediction", "label", "confidence", "probabilities", "risk_score", "risk_level", "recommendations": [...], "summary": "plain-language...", "explanation": { "shap": [{feature, value, contribution}], "lime": [...], "baseline" } }`

---

## Explainability — `/api/models/{id}/explain`

| Method | Path | Description |
|---|---|---|
| GET | `/api/models/{id}/explain/global` | SHAP global importance (bar + beeswarm arrays) + feature importance |
| POST | `/api/models/{id}/explain/local` | Local explanation for a sample row: SHAP + LIME contributions |
| POST | `/api/models/{id}/explain/pdp` | Partial dependence + ICE curves for a feature: `{ "feature", "points": 20, "ice": true }` |

### Explanations — `/api/predictions`

| Method | Path | Description |
|---|---|---|
| GET | `/api/predictions` | Explanation / prediction history |
| GET | `/api/predictions/{id}` | Single prediction + full explanation |
| POST | `/api/predictions/{id}/summary` | Generate a plain-language summary of a prediction |

---

## Scenarios — `/api/scenarios`

| Method | Path | Description |
|---|---|---|
| POST | `/api/scenarios/simulate` | What-if: `{ "model_id", "base_input": {...}, "changes": { "tenure": 24 } }` → prediction before/after, delta, impact estimate |
| GET | `/api/scenarios` | Saved scenario list |
| GET | `/api/scenarios/{id}` | Single scenario |
| DELETE | `/api/scenarios/{id}` | Delete scenario |
| POST | `/api/scenarios/compare` | Compare two scenarios side-by-side |

**Simulate response**

```json
{
  "scenario_id": 3,
  "model_id": 1,
  "before": { "prediction": "Yes", "probability": 0.62 },
  "after":  { "prediction": "No",  "probability": 0.31 },
  "delta": -0.31,
  "impact": { "monetary": -1520.0, "operational": 18, "summary": "..." },
  "risk_score": 34,
  "recommendations": ["..."],
  "explanation": { "shap": [...] }
}
```

---

## Reports — `/api/reports`

| Method | Path | Description |
|---|---|---|
| POST | `/api/reports/generate` | Generate report: `{ "kind": "model"|"prediction"|"scenario"|"general"|"system", "ref_id"?, "title"? }` → markdown |
| GET | `/api/reports` | Report list |
| GET | `/api/reports/{id}` | Report markdown + payload |
| DELETE | `/api/reports/{id}` | Delete report |

---

## AI Integrations — `/api/ai`

| Method | Path | Description |
|---|---|---|
| GET | `/api/ai/provider-types` | Supported provider types (openai_compatible, anthropic, gemini, ollama, azure, openrouter, mistral, deepseek, groq) |
| GET | `/api/ai/providers` | Configured providers (keys masked) |
| POST | `/api/ai/providers` | Create provider (admin): name, provider_type, base_url, api_key, model, extra |
| PUT | `/api/ai/providers/{id}` | Update provider (admin) |
| DELETE | `/api/ai/providers/{id}` | Delete provider (admin) |
| POST | `/api/ai/providers/{id}/test` | Health-check the provider connection |
| POST | `/api/ai/chat` | Assistant chat: `{ "message", "context"?: {model_id?, dataset_id?, prediction_id?} }` → uses default provider; falls back to the built-in rule-based assistant if no key is configured |
| GET | `/api/ai/inference-logs` | Token/latency/status logs per call |
| GET | `/api/ai/prompts` | Prompt Studio templates |
| POST | `/api/ai/prompts` | Create/update prompt template |
| DELETE | `/api/ai/prompts/{id}` | Delete template |

API keys are **encrypted at rest** with Fernet (`ENCRYPTION_KEY`) and never returned by the API — responses mask them.

---

## Admin — `/api/admin` (admin role only)

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/users` | List users |
| POST | `/api/admin/users` | Create user (any role) |
| PUT | `/api/admin/users/{id}` | Update role / active status |
| DELETE | `/api/admin/users/{id}` | Delete user |
| GET | `/api/admin/audit` | Audit log (paginated) |
| GET | `/api/admin/stats` | Platform stats (users, datasets, models, predictions, storage) |
| GET | `/api/admin/flags` | Feature flags |
| PUT | `/api/admin/flags/{key}` | Toggle feature flag |
| GET | `/api/admin/settings` | App settings |
| PUT | `/api/admin/settings/{key}` | Update app setting |

---

## Notifications — `/api/notifications`

| Method | Path | Description |
|---|---|---|
| GET | `/api/notifications` | Current user's notifications |
| GET | `/api/notifications/unread-count` | Unread count (polled by the topbar) |
| POST | `/api/notifications/{id}/read` | Mark one read |
| POST | `/api/notifications/read-all` | Mark all read |

---

## Analytics — `/api/analytics`

| Method | Path | Description |
|---|---|---|
| GET | `/api/analytics/overview` | Executive KPIs: totals (datasets, models, predictions, scenarios, reports, users), prediction trend over time, model leaderboard (F1/accuracy), churn/probability distribution — role-filtered |

---

## Error Format

All errors are JSON: `{ "detail": "<message>" }`, with validation errors as `{ "detail": "Validation error", "errors": [...] }`.

| Code | Meaning |
|---|---|
| 400 | Bad request (e.g. no algorithm for task type) |
| 401 | Missing / invalid token |
| 403 | Role lacks permission |
| 404 | Resource not found |
| 409 | Duplicate resource |
| 422 | Validation error |
| 429 | Rate limit exceeded |
| 500 | Internal error (logged server-side) |

---

## Rate Limiting

Per-IP sliding window (default 300 req/min, `RATE_LIMIT_PER_MINUTE`). Exceeding it returns `429`. The limiter is in-memory — replace with Redis for multi-node deployments.
