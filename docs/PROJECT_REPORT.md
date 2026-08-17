# Project Report

## Explainable Predictive Decision Support using Machine Learning and Interactive Visual Analytics

**Final Year B.Tech — Computer Science & Engineering**

**Version 1.0.0 · August 2026**

---

## Abstract

Modern predictive systems behave as black boxes: they deliver accurate forecasts but cannot explain them, which erodes trust, blocks regulatory compliance, and limits adoption in high-stakes domains such as finance, healthcare, and government. This project presents an **Enterprise Decision Intelligence Platform** that unifies machine learning, Explainable AI (XAI), interactive visual analytics, scenario simulation, and AI-assisted recommendations into a single system. The platform does not merely predict outcomes — it explains *why* a prediction was made, quantifies confidence and risk, estimates the business impact of alternative scenarios, and supports four distinct user roles through role-aware dashboards. Built with a React/TypeScript frontend and a FastAPI/Python backend, the system implements SHAP and LIME attribution, global and local explanations, partial-dependence curves, an Optuna-driven AutoML pipeline, a model registry, and Bring-Your-Own-Key AI integrations — all delivered as a production-ready Dockerized deployment. The result is a transparent, auditable, and decision-ready AI platform suitable for academic demonstration and future industrial deployment.

---

## 1. Introduction

### 1.1 Background

Machine learning has become central to operational decision-making in organizations. However, the most accurate models — ensembles, gradient-boosted trees, neural networks — are also the least interpretable. Decision makers are asked to act on predictions they cannot interrogate. The consequences are concrete: low trust, poor transparency, regulatory exposure (e.g., GDPR "right to explanation"), incorrect decisions, lack of accountability, and stalled AI adoption.

### 1.2 Problem Statement

> Modern predictive systems often behave as black boxes. Decision makers receive predictions but cannot understand why those predictions were made, resulting in low trust, poor transparency, regulatory issues, incorrect decisions, lack of accountability, and limited business adoption of AI.

### 1.3 Proposed Solution

Develop an enterprise Decision Intelligence Platform combining:

- **Machine Learning** — end-to-end model lifecycle (upload → clean → engineer → train → evaluate → deploy)
- **Explainable AI** — SHAP, LIME, feature importance, PDP/ICE, confidence, plain-language summaries
- **Interactive Visual Analytics** — executive dashboards, drill-downs, beeswarm plots, waterfalls, correlation matrices
- **Scenario Simulation** — real-time what-if analysis with financial and operational impact estimation
- **Decision Intelligence** — risk scores, recommendations, business rules, and priority ranking

### 1.4 Objectives

1. Build a production-grade, multi-role SaaS platform (not a prototype).
2. Provide genuine, mathematically-grounded explanations for every prediction.
3. Enable interactive what-if exploration with impact estimation.
4. Support Bring-Your-Own-Key AI providers without hardcoding credentials.
5. Enforce enterprise security: JWT, RBAC, encrypted keys, audit logs, rate limiting.
6. Ship complete documentation and a reproducible Docker deployment.

### 1.5 Scope

Covered: authentication & RBAC, dataset management, data quality, feature engineering, model training (incl. AutoML/HPO), model registry, prediction center, XAI center, scenario simulator, visual analytics, reports, notifications, AI assistant, AI integrations, admin panel, and settings.

Out of scope (v1.0): federated learning, production-scale distributed training, multi-tenant isolation beyond role-level access.

---

## 2. Literature Review

| Area | Key work | Relevance |
|---|---|---|
| **Interpretable ML** | Lundberg & Lee, *A Unified Approach to Interpreting Model Predictions* (SHAP, 2017) | Foundation of local/global attributions |
| **Local surrogates** | Ribeiro et al., *"Why Should I Trust You?"* (LIME, 2016) | Instance-level linear explanations |
| **Model-agnostic curves** | Friedman, *Greedy Function Approximation* (PDP, 2001); Goldstein et al., *Peeking Inside the Black Box* (ICE, 2015) | Average vs. individual effects |
| **AutoML/HPO** | Akiba et al., *Optuna* (2019) | Hyperparameter optimisation backend |
| **Decision support** | Power, *Decision Support Systems: Concepts and Resources* | Design framing of DSS |
| **Trust & XAI adoption** | Rudin, *Stop Explaining Black Box Models* (2019) | Motivation to pair explanations with rigorous validation |

**Gap addressed:** most prior systems separate *prediction* from *explanation* and *action*. This platform closes the loop: predict → explain → simulate → recommend → act, all within role-based governance.

---

## 3. System Design & Architecture

### 3.1 High-Level Architecture

```
┌────────────────────────── Frontend (React + TS + Tailwind) ──────────────────────────┐
│  Auth  ·  Role-aware Sidebar  ·  Dashboards  ·  Dataset/Quality/Features/Models  ·  │
│  Prediction  ·  XAI Center  ·  Scenario Simulator  ·  Analytics  ·  Reports  ·  AI   │
└──────────────────────────────────────────┬──────────────────────────────────────────┘
                                            │ REST (JWT) + proxied /api
┌──────────────────────────────────────────▼──────────────────────────────────────────┐
│                              Backend (FastAPI · Python 3.12)                         │
│  Auth/RBAC ─ Datasets ─ Features ─ Models/ML ─ Explain (SHAP/LIME) ─ Scenarios ─     │
│  Reports ─ AI (BYOK providers) ─ Admin ─ Notifications ─ Analytics                   │
└──────────────┬──────────────────────────────┬────────────────────────────────────────┘
               │ SQLAlchemy                    │ joblib artifacts / uploads
        ┌──────▼───────┐               ┌───────▼────────┐
        │ PostgreSQL / │               │  File storage  │
        │ SQLite       │               │  (uploads/)    │
        └──────────────┘               └────────────────┘
```

### 3.2 Architectural Patterns

| Pattern | Application |
|---|---|
| **Feature-based modules** | 11 routers mirror 11 frontend modules |
| **Service layer** | `services/` isolates business logic from HTTP |
| **Repository/ORM** | SQLAlchemy models + JSON-column stores |
| **Provider pattern** | AI provider adapters (OpenAI-compatible, Anthropic, Gemini, Ollama, Azure) |
| **Rule engine** | `BusinessRule` table + evaluation in `decision_service` |
| **Event bus** | in-app notifications + audit log written on domain events |
| **Plugin architecture** | AutoML algorithm registry, provider registry |
| **Dependency injection** | FastAPI `Depends` for auth/RBAC/db sessions |
| **SOLID** | single-responsibility services; open/closed via registries |

### 3.3 Security Architecture

- **JWT** access tokens (configurable expiry, bcrypt password hashing)
- **RBAC** enforced server-side on every route (`core/rbac.py`): `admin`, `data_scientist`, `business_analyst`, `executive`
- **Fernet encryption** for AI provider API keys at rest; masked in all responses
- **Rate limiting** (in-memory sliding window, Redis-ready)
- **Audit logging** for every destructive/notable action with actor + IP
- **Input validation** via Pydantic schemas; structured error responses

---

## 4. Implementation

### 4.1 Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, TypeScript, TailwindCSS, Framer Motion, React Router, TanStack Query, Recharts + custom SVG (beeswarm, heatmap, tree, ROC), Socket.IO client |
| Backend | FastAPI, Python 3.12, SQLAlchemy 2, Pydantic v2, Uvicorn |
| ML/AI | scikit-learn, SHAP, LIME, Optuna, XGBoost/LightGBM/CatBoost (optional), joblib |
| Data | PostgreSQL 16 / SQLite, Pandas, NumPy |
| Infra | Docker, Docker Compose, NGINX, GitHub Actions |

### 4.2 Key Modules

#### 4.2.1 Data Pipeline
- Upload CSV/XLSX/JSON → automatic profiling (dtypes, missing%, uniques, outliers, distributions)
- Quality center: missing-value imputation, duplicate removal, outlier clipping (IQR/Z-score)
- Feature engineering: one-hot/label/target encoding, standard/min-max scaling, variance/correlation-based selection; auto-drops ID-like high-cardinality columns

#### 4.2.2 ML Lifecycle
- 15+ algorithms across classification, regression, forecasting, anomaly detection
- AutoML: cross-validated candidate search; Optuna HPO with task-aware search spaces
- Pipeline: fitted `ColumnTransformer` + estimator persisted as one joblib artifact
- Registry: deploy/deprecate lifecycle, versioning, metrics, confusion, ROC data
- Prediction: single-pass transform → decision payload with confidence, risk, recommendations, explanation

#### 4.2.3 Explainability (XAI)
- **Global**: SHAP mean-importance bar + beeswarm; permutation importance
- **Local**: SHAP additive decomposition (baseline + contributions) + LIME surrogate, rendered as waterfall
- **Curves**: PDP + ICE per feature
- **Trust**: confidence (top-class probability), calibrated risk score, low-confidence review flags
- **Language**: grounded plain-language summaries generated from actual SHAP values + rules

#### 4.2.4 Decision Intelligence
- What-if simulation: change any input → before/after probabilities, delta, monetary & operational impact estimates
- Scenario compare, save, and history
- Business-rule engine producing ranked recommendations

#### 4.2.5 AI Integrations (BYOK)
- Provider adapters: OpenAI, Claude, Gemini, Groq, DeepSeek, OpenRouter, Mistral, Ollama, Azure, OpenAI-compatible
- Encrypted key vault, health checks, Prompt Studio, inference logs (tokens/latency)
- **Offline fallback**: a rule-based assistant answers "why", "compare", "summarize" questions from live model state — the platform never requires an external key

#### 4.2.6 Roles & Governance
| Role | Dashboard | Sidebar | Write access |
|---|---|---|---|
| Admin | Platform overview | full + admin | everything |
| Data Scientist | ML workspace | datasets→models→XAI | datasets, training, features, explainability |
| Business Analyst | analytics workspace | predictions, scenarios, reports | predictions, scenarios, reports |
| Executive | KPI dashboard | decision view only | read-only |

---

## 5. Results & Evaluation

### 5.1 Seeded Model Performance (synthetic churn data, 7,500 rows)

| Metric | Value |
|---|---|
| F1 score | 0.82 |
| ROC AUC | 0.917 |
| Accuracy | ≈ 0.83 |

AutoML run (credit risk) reached **F1 ≈ 0.99**; regression (rental-price synthetic) reached **R² ≈ 0.78**; Optuna HPO improved F1 from ~0.75 to **0.84**.

### 5.2 Functional Validation

- **27/27 backend tests pass** (auth, RBAC 403s, dataset lifecycle, training, prediction, XAI, scenarios, reports, AI fallback, admin, notifications, analytics)
- Frontend: strict TypeScript typecheck + production build green
- End-to-end UI walkthrough verified: login → dashboard → prediction with SHAP waterfall → scenario simulation with impact → admin panel
- Real SHAP values confirmed (e.g. `tenure` contribution +0.117, monthly charges dominant driver), not stubs

### 5.3 Security Validation

- Wrong passwords rejected; tokens enforced; expired/invalid tokens → 401
- Executive blocked from dataset upload/training/user admin (403) even when calling the API directly
- API keys masked in responses; encrypted at rest (verified in DB)
- Rate limit 429 verified

---

## 6. Discussion

### 6.1 Strengths
- Explanation quality is grounded: every summary traces to actual SHAP contributions
- Full decision loop (predict → explain → simulate → recommend) in one UX
- Genuinely role-differentiated product, not a single dashboard with buttons hidden
- Zero hardcoded external credentials — BYOK with encrypted storage and offline fallback

### 6.2 Limitations
- In-memory rate limiter (single-node); synchronous training (Celery wired, not yet adopted)
- SQLite default is fine for demos; production requires PostgreSQL (documented & supported)
- Multi-class local explanations sliced to predicted class; beeswarm uses a capped sample

### 6.3 Lessons Learned
- sklearn `Pipeline.fit` cloning caused a subtle preprocessor bug — fixed by persisting the fitted pipeline and transforming raw rows once
- Newer SHAP returns 3D arrays for multi-class models; normalisation is mandatory
- Mixing aware/naive datetimes breaks SQLite comparisons — standardise on naive UTC

---

## 7. Future Work

1. Background training with Celery + progress WebSockets
2. PostgreSQL/Redis default stack with Alembic migrations
3. Fairness/bias dashboards with subgroup metrics
4. Scheduled re-training and batch scoring APIs
5. OIDC SSO and team workspaces
6. Explanation retention policies and compliance exports (GDPR)

---

## 8. Conclusion

This project delivers a complete, production-ready Explainable Predictive Decision Support platform. It demonstrates that predictive systems can be transparent without sacrificing accuracy: every prediction carries a mathematically-grounded explanation, a confidence and risk assessment, simulation capabilities, and actionable recommendations. By combining rigorous XAI with enterprise-grade engineering — RBAC, security, testing, documentation, and containerized deployment — the platform meets the standards of a final-year CSE project while remaining a credible foundation for industrial deployment.

---

## 9. References

1. Lundberg, S. & Lee, S.-I. (2017). *A Unified Approach to Interpreting Model Predictions*. NeurIPS.
2. Ribeiro, M. et al. (2016). *"Why Should I Trust You?" Explaining the Predictions of Any Classifier*. KDD.
3. Goldstein, A. et al. (2015). *Peeking Inside the Black Box: Visualizing Statistical Learning with Plots of Individual Conditional Expectation*. JCGS.
4. Friedman, J. (2001). *Greedy Function Approximation: A Gradient Boosting Machine*. Annals of Statistics.
5. Akiba, T. et al. (2019). *Optuna: A Next-generation Hyperparameter Optimization Framework*. KDD.
6. Rudin, C. (2019). *Stop Explaining Black Box Machine Learning Models for High Stakes Decisions*. Nature Machine Intelligence.
7. Pedregosa, F. et al. (2011). *Scikit-learn: Machine Learning in Python*. JMLR.

---

## Appendix A — Module → Route Map

| Module | Routes |
|---|---|
| Auth | `/api/auth/*` |
| Datasets | `/api/datasets*` |
| Features | `/api/datasets/{id}/features*`, `correlations`, `distributions` |
| Models | `/api/models*` |
| XAI | `/api/models/{id}/explain/*`, `/api/predictions*` |
| Scenarios | `/api/scenarios/*` |
| Reports | `/api/reports/*` |
| AI | `/api/ai/*` |
| Admin | `/api/admin/*` |
| Notifications | `/api/notifications/*` |
| Analytics | `/api/analytics/overview` |

## Appendix B — Deliverables Checklist

- [x] Complete backend (11 routers, 60+ endpoints, 27 tests green)
- [x] Complete frontend (all 16 modules, dark enterprise UI, typecheck + build green)
- [x] Real XAI workflows (SHAP, LIME, PDP/ICE, confidence, summaries)
- [x] Scenario simulator with impact estimation
- [x] BYOK AI integrations with encrypted keys + offline fallback
- [x] RBAC with four roles, distinct dashboards/sidebars/permissions
- [x] Docker Compose + NGINX + CI + health checks
- [x] 12 documentation files including this report
- [x] Demo seed data with pre-trained deployed model
