# Architecture Guide

## 1. System overview

```
┌──────────────────────────────┐      ┌──────────────────────────────┐
│         React SPA            │      │          FastAPI             │
│  Vite · TS · Tailwind        │──────▶│  Feature-based routers       │
│  TanStack Query · Recharts   │ /api  │  Service layer (business)    │
│  Framer Motion               │      │  Repository (SQLAlchemy ORM)  │
└──────────────────────────────┘      └──────────────┬───────────────┘
                                                     │
                              ┌──────────────────────┼──────────────────────┐
                              ▼                      ▼                      ▼
                    ┌─────────────────┐   ┌──────────────────┐   ┌─────────────────┐
                    │  SQLite /        │   │  Model artifacts │   │  Uploaded data   │
                    │  PostgreSQL      │   │  (joblib)        │   │  (CSV/pkl)       │
                    └─────────────────┘   └──────────────────┘   └─────────────────┘
```

## 2. Clean architecture layers

The backend follows a **layered / feature-based** architecture:

| Layer | Location | Responsibility |
|---|---|---|
| **API / Router** | `app/routers/*.py` | HTTP contract, validation, RBAC guards, audit calls |
| **Service** | `app/services/*.py` | Business logic: ML, XAI, decisions, AI, data |
| **Repository / ORM** | `app/models.py` | SQLAlchemy persistence model |
| **Core** | `app/core/*.py` | Config, security, DB engine, RBAC matrix, dependencies |
| **Schema** | `app/schemas.py` | Pydantic request/response contracts |

### Service modules
- `data_service.py` — ingestion (CSV/XLSX/JSON), profiling, quality scoring, cleaning, DataFrame persistence
- `ml_service.py` — model registry (12+ algorithms), pipelines, AutoML, Optuna HPO, prediction, artifact persistence
- `explain_service.py` — SHAP (global + local), LIME + local-surrogate fallback, PDP/ICE, plain-language summaries
- `decision_service.py` — business rules, risk scoring, ranked recommendations, expected-value impact estimation
- `ai_service.py` — BYOK provider adapters (OpenAI-compatible, Anthropic, Gemini, Azure, Ollama), test connection, fallback engine
- `reports_service.py` — Markdown report builders
- `notify_service.py` — notifications + audit helpers

## 3. Frontend architecture

- `src/lib/api.ts` — typed fetch wrapper with JWT injection & 401 handling
- `src/lib/auth.tsx` — AuthContext (user, permissions, login/logout)
- `src/components/ui.tsx` — design system (Button, Card, Modal, Table, Tabs, Toggle, Gauge…)
- `src/components/charts.tsx` — Recharts wrappers + custom SVG (SHAP beeswarm, heatmap, confusion, ROC)
- `src/components/Layout.tsx` — role-filtered sidebar + topbar + notifications
- `src/pages/*` — one module per page (15 pages)

### State management
- Server state → **TanStack Query** (cached, invalidated per entity)
- Auth/session → React context
- Local UI state → React hooks (no global store needed)

## 4. RBAC design

`app/core/rbac.py` defines a **permission matrix** (`permission → roles`). Both the
backend (`require_permission(...)` dependency) and the frontend (`navFor(permissions)`
sidebar + `<Protected permission>` routes) consume the same matrix, so the surface a
user sees always matches what the API allows.

## 5. Security architecture

| Concern | Implementation |
|---|---|
| Authentication | PyJWT HS256 access tokens, bcrypt password hashing |
| Authorization | Role-based permission matrix (server-enforced) |
| Secret storage | Fernet (AES) symmetric encryption for provider API keys |
| Audit | Every sensitive action writes an `AuditLog` row |
| Rate limiting | Per-IP sliding window middleware (Redis-ready) |
| Input validation | Pydantic schemas + FastAPI validation on every endpoint |
| CORS | Whitelist from env (`CORS_ORIGINS`) |
| Storage isolation | Uploads & models keyed by dataset/model id, never executable |

## 6. Model artifact lifecycle

1. User uploads dataset → `data.csv` + `data.pkl` cache
2. Training builds a **single joblib artifact** containing:
   - fitted `Pipeline` (ColumnTransformer + estimator)
   - fitted preprocessor (for explainability transforms)
   - label map, engineered feature names, split, metrics, residual std
3. Prediction & explainability load the same artifact → reproducible results
4. Deploy/deprecate is a registry flag; the artifact stays versioned by id

## 7. Extensibility (plugin-friendly)

- New algorithms → add a builder to `MODEL_REGISTRY` (guarded imports)
- New AI providers → add an adapter branch in `ai_service.chat_with_provider`
- New reports → add a builder in `reports_service`
- Feature flags (`feature_flags` table) toggle platform capabilities without redeploys
