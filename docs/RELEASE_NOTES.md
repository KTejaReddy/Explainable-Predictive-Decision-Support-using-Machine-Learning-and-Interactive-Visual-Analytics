# Release Notes

## v1.0.0 — Explainable Predictive Decision Support Platform

**Release date:** August 4, 2026
**Status:** Production-ready · Academic showcase complete

This is the initial full release of the Decision Intelligence Platform: an enterprise-grade, explainable predictive decision-support system combining machine learning, XAI, interactive visual analytics, scenario simulation, and Bring-Your-Own-Key AI assistance.

---

### ✨ Highlights

- **End-to-end ML lifecycle**: dataset upload → profiling → cleaning → feature engineering → training (incl. AutoML + Optuna HPO) → registry → deployment → explainable prediction.
- **Real XAI, not mockups**: SHAP global importance + beeswarm, local SHAP/LIME contributions with waterfall, PDP/ICE curves, confidence scores, risk scores, and grounded plain-language summaries.
- **Decision Intelligence**: scenario what-if simulation with monetary + operational impact estimates, scenario comparison, business-rule engine, recommendations, priority ranking.
- **True RBAC** with four distinct roles (Admin, Data Scientist, Business Analyst, Executive) — each with its own dashboard, sidebar, permissions, and actions.
- **AI Integrations (BYOK)**: connect OpenAI, Claude, Gemini, Groq, DeepSeek, OpenRouter, Mistral, Ollama, or Azure with encrypted-at-rest API keys, provider health checks, Prompt Studio, and inference logs — plus a fully offline rule-based assistant fallback.
- **Enterprise security**: JWT auth, bcrypt hashing, Fernet key encryption, rate limiting, audit logging, input validation, access control.
- **Deployment-ready**: Docker + Docker Compose + NGINX, GitHub Actions CI, health checks, feature flags, structured logging.
- **Live demo data**: realistic synthetic churn + credit-risk datasets and a pre-trained deployed model, so every dashboard is alive from the first login.

---

### 🚀 New in this release

**Platform**
- React 18 + Vite + TypeScript + Tailwind frontend with a dark enterprise design system
- FastAPI backend (Python 3.12) with 11 feature routers and 60+ REST endpoints
- Seeded demo accounts: `admin` / `scientist` / `analyst` / `executive`

**Machine Learning**
- 15+ algorithms across classification, regression, forecasting, and anomaly detection
- AutoML candidate search with cross-validation
- Optuna hyperparameter optimisation
- Deploy/deprecate registry lifecycle with versioning
- Joblib pipeline persistence with fitted preprocessors

**Explainability**
- SHAP global bar + beeswarm (3D-output-safe normalisation)
- Local SHAP + LIME attribution with baseline decomposition
- Partial dependence + ICE curves
- Prediction confidence, risk score, business recommendations
- Persisted explanation history with plain-language summaries

**Decision Intelligence**
- Real-time what-if simulation with impact estimation
- Scenario save/history/compare
- Business rule engine with priority ordering

**Visual Analytics**
- Executive KPI dashboard (role-aware)
- Correlation heatmaps, distributions, SHAP beeswarm, ROC curves, decision-tree views, trend charts
- Prediction probability gauges and contribution waterfalls

**AI Integrations**
- 9 provider families, Bring-Your-Own-Key
- Encrypted key storage (Fernet) with masked responses
- Provider health testing, Prompt Studio, inference logs, token/latency telemetry
- Offline rule-based assistant fallback

**Operations**
- Docker Compose stack (api, web, db, redis, worker)
- NGINX reverse proxy with SPA routing
- GitHub Actions CI (backend pytest + frontend build)
- Health endpoint, feature flags, app settings, audit log, notifications

---

### 🐛 Fixed during development (notable)

- Double-transform bug: `predict_proba` was applied to already-transformed rows, producing wrong confidence — confidence now computed once through the single fitted pipeline.
- Unfitted `ColumnTransformer` (sklearn `Pipeline.fit` clones transforms) — fitted pipeline stored and reused for prediction.
- SHAP zero-contributions: normalised SHAP's newer 3D `(n, features, classes)` output.
- LIME near-zero surrogate values no longer override good SHAP attribution.
- Credit-risk seed generator was miscalibrated (100% one class) — rebalanced.
- Stratified split guards against single-class training folds.
- Aware/naive datetime comparison TypeError (SQLite) — standardised on naive UTC.
- One-hot blowup from ID-like columns (e.g. `customer_id`) — auto-dropped in training and feature jobs.
- Frontend: empty numeric inputs coerced to `0`, blocking categorical string values — inputs now infer type from column metadata.
- AutoML router misread of the wrapper dict; features router `transform`-without-fit.

---

### 📚 Documentation

- `README.md` — quick start & overview
- `docs/ARCHITECTURE.md` — system design, patterns, module map
- `docs/DEVELOPER.md` — local setup & contribution guide
- `docs/TRAINER.md` — trainer/classroom guide
- `docs/STUDENT_GUIDE.md` — student walkthrough
- `docs/DEPLOYMENT.md` — Docker + production hardening
- `docs/API.md` — full REST reference
- `docs/DATABASE.md` — data model reference
- `docs/MODEL.md` — ML algorithms, pipelines, registry
- `docs/XAI.md` — explanation semantics & interpretation
- `docs/TESTING.md` — test suite & QA checklist
- `docs/PROJECT_REPORT.md` — final-year project report

---

### 🔒 Security posture

- Passwords: bcrypt; JWT access tokens with configurable expiry
- AI provider keys: Fernet-encrypted at rest, masked in all responses, admin-only management
- RBAC enforced server-side on every route (not just hidden buttons)
- Rate limiting per IP; input validation via Pydantic; audit trail for destructive actions
- `ENVIRONMENT=production` disables debugging conveniences

---

### ⚠️ Known limitations (v1.0.0)

- In-memory rate limiter (single-node; Redis swap documented)
- Synchronous ML training (Celery worker wired in the stack; tasks not yet adopted)
- SHAP beeswarm capped sample for UI performance
- Multi-class local explanations sliced to the predicted class

---

### 🗺️ Roadmap (post-v1.0)

1. Celery-backed background training + task progress WebSockets
2. PostgreSQL + Redis as the default production stack with Alembic migrations
3. Auto-scoring batches and scheduled re-training pipelines
4. Fairness/bias dashboards with subgroup metrics
5. SSO (OIDC) and team workspaces
6. REST API key issuance for programmatic prediction consumers
