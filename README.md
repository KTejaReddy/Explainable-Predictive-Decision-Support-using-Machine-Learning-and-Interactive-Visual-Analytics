# Explainable Predictive Decision Support using Machine Learning and Interactive Visual Analytics

An **enterprise-grade Decision Intelligence Platform** for a Final Year B.Tech CSE project.
The platform combines Machine Learning, Explainable AI (SHAP / LIME / PDP / ICE), interactive
visual analytics, scenario simulation, decision intelligence and a Bring-Your-Own-Key AI
assistant — so organisations don't just get predictions, they get *explanations* and *actions*.

---

## ✨ Capabilities

| Module | What it does |
|---|---|
| **Executive Dashboard** | Role-aware KPIs, model health, recommendations, risk overview |
| **Dataset Manager** | CSV / Excel / JSON upload, profiling, sample explorer |
| **Data Quality Center** | Missing-value, duplicate & outlier detection + automated cleaning |
| **Feature Engineering** | One-hot / label encoding, 3 scalers, variance / MI / correlation selection |
| **Model Training** | 12+ algorithms, **AutoML**, **Optuna HPO**, classification + regression |
| **Model Registry** | Versioning, metrics, ROC, confusion matrix, deploy / deprecate |
| **Prediction Center** | Live scoring with confidence gauge, risk score, recommendations |
| **Explainable AI Center** | SHAP global + beeswarm, LIME local, PDP & ICE, explanation history |
| **Scenario Simulator** | Real-time what-if, expected-value cost/benefit, scenario compare |
| **Visual Analytics** | Correlation heatmaps, scatter, distributions, trends |
| **Reports** | Markdown reports for models, predictions, scenarios, platform |
| **AI Assistant** | BYOK (OpenAI, Claude, Gemini, Groq, DeepSeek, OpenRouter, Mistral, Ollama, Azure) + local fallback engine |
| **Admin Panel** | User/RBAC management, audit trail, feature flags, platform stats |

## 🔐 Roles (RBAC)

- **Admin** — complete control (users, AI providers, flags, audit)
- **Data Scientist** — datasets, features, training, registry, explainability
- **Business Analyst** — predictions, scenarios, reports, dashboards
- **Executive** — read-only decision dashboard, KPIs, recommendations

Every role sees a different sidebar, dashboard and set of permitted actions.

## 🚀 Quick start

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --port 8010        # seeds demo data automatically
```

### Frontend
```bash
cd frontend
npm install
npm run dev                              # http://localhost:5173  (proxies /api → :8010)
```

### Docker (full stack)
```bash
docker compose up --build                # http://localhost:8080
```

### Demo accounts (all passwords `Decision@123`)
`admin` · `scientist` · `analyst` · `executive`

## 🧪 Tests
```bash
cd backend && python -m pytest tests -q
```

## 📚 Documentation
See [`docs/`](docs/) — Architecture, Developer, Trainer, Student, Deployment, API,
Database, Model, XAI, Testing guides, Release Notes and the full Project Report.

## 🏗 Tech stack
**Frontend:** React 18 · Vite · TypeScript · TailwindCSS · Framer Motion · TanStack Query · Recharts · React Router
**Backend:** FastAPI · SQLAlchemy · Pydantic · scikit-learn · XGBoost · SHAP · LIME · Optuna · PyJWT · cryptography
**Deployment:** Docker · Docker Compose · NGINX · GitHub Actions CI · SQLite (dev) / PostgreSQL (prod)
