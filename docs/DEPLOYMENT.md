# Deployment Guide

This guide covers every supported way to run the **Explainable Predictive Decision Support** platform — from a local developer setup to a production Docker deployment behind NGINX.

---

## 1. Architecture at a Glance

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│  Browser (React SPA)        │        │  FastAPI (Python 3.12)       │
│  served by NGINX :80/:443   │ ─────► │  :8000  (inside Docker)      │
│  Vite dev server :5173      │  HTTP  │  REST + WebSocket-ready      │
└─────────────────────────────┘        │  JWT auth · RBAC · XAI       │
                                       │  SHAP · LIME · ML training   │
                                       └──────────────┬───────────────┘
                                                      │ SQLAlchemy
                                    ┌─────────────────┴──────────────────┐
                                    │  PostgreSQL 16 (:5432)              │
                                    │  Redis 7 (:6379) — Celery broker    │
                                    └─────────────────────────────────────┘
```

| Component | Tech | Port (host) |
|---|---|---|
| Frontend | React + Vite + Tailwind (static build) | 80 / 443 via NGINX |
| Backend API | FastAPI + Uvicorn | 8000 |
| Database | PostgreSQL 16 | 5432 |
| Cache / broker | Redis 7 | 6379 |
| Worker | Celery (optional, for background jobs) | — |
| Reverse proxy | NGINX | 80 / 443 |

---

## 2. Prerequisites

- **Docker** 24+ and **Docker Compose** v2 (recommended path)
- Or: Python **3.12+**, Node.js **20+**, npm **10+**, PostgreSQL 16 (manual path)
- Git

---

## 3. Quick Start — Docker Compose (recommended)

### 3.1 One-command boot

```bash
git clone <repo-url> decision-platform
cd decision-platform
cp backend/.env.example backend/.env
docker compose up --build -d
```

### 3.2 Verify

```bash
docker compose ps                 # all services healthy
curl http://localhost:8000/api/health
```

Expected health payload:

```json
{
  "status": "ok",
  "app": "Decision Intelligence Platform",
  "version": "1.0.0",
  "environment": "production",
  "database": "ok",
  "time": "2026-08-04T12:00:00Z"
}
```

Open the app at **http://localhost** (NGINX serves the SPA and proxies `/api` to FastAPI).

### 3.3 Demo accounts (seeded automatically)

| Role | Username | Password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Data Scientist | `scientist` | `scientist123` |
| Business Analyst | `analyst` | `analyst123` |
| Executive | `executive` | `executive123` |

> ⚠️ Change all passwords immediately in any non-demo deployment.

### 3.4 Useful compose commands

```bash
docker compose logs -f api       # backend logs
docker compose logs -f web       # frontend / nginx logs
docker compose exec api python -m pytest tests -q   # run backend tests in-container
docker compose down              # stop (keeps volumes)
docker compose down -v           # stop and wipe volumes (fresh seed on next boot)
```

---

## 4. Manual / Local Development Setup

### 4.1 Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Optional accelerators (installed when available; app falls back gracefully)
pip install lime optuna xgboost lightgbm catboost seaborn

cp .env.example .env             # edit DATABASE_URL / SECRET_KEY

# SQLite (default, zero-config) or PostgreSQL:
#   sqlite:///./decision.db
#   postgresql+psycopg2://user:pass@localhost:5432/decision

python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
# or: python run.py
```

The first boot creates tables and seeds demo data (datasets, models, users, notifications). Open:

- API docs: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

### 4.2 Frontend

```bash
cd frontend
npm install
cp .env.example .env             # VITE_API_BASE points at the backend
npm run dev                      # http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8000` (see `vite.config.ts`), so no CORS friction in development.

### 4.3 Production frontend build

```bash
cd frontend
npm run build                    # emits static site into dist/
```

---

## 5. Environment Variables

### 5.1 Backend (`backend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `APP_NAME` | Decision Intelligence Platform | App display name |
| `APP_VERSION` | 1.0.0 | Version string returned by `/api/health` |
| `ENVIRONMENT` | development | `development` / `production` / `testing` |
| `SECRET_KEY` | (auto-generated) | JWT signing secret — **set a long random value in prod** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 720 | JWT lifetime |
| `DATABASE_URL` | `sqlite:///./decision.db` | SQLAlchemy connection string |
| `CORS_ORIGINS` | `["http://localhost:5173","http://localhost"]` | Comma-separated allowed origins |
| `RATE_LIMIT_PER_MINUTE` | 300 | Per-IP API request budget |
| `UPLOAD_DIR` | `./uploads` | Stored dataset files |
| `ENCRYPTION_KEY` | (auto-generated) | Fernet key for encrypting AI API keys at rest |

### 5.2 Frontend (`frontend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE` | `/api` | Base URL for backend API (absolute URL in dev, same-origin `/api` in Docker) |

---

## 6. Production Hardening Checklist

- [ ] Set a **strong, unique** `SECRET_KEY` (e.g. `openssl rand -hex 32`).
- [ ] Set a **strong** `ENCRYPTION_KEY` (Fernet key via `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`).
- [ ] Switch `DATABASE_URL` to PostgreSQL; disable SQLite.
- [ ] Set `ENVIRONMENT=production` (debug off, stricter logging).
- [ ] Put **NGINX or a cloud LB** in front (provided `nginx.conf` terminates HTTP and proxies `/api`).
- [ ] Enable TLS (Let's Encrypt / cloud-managed certs) — the provided config is HTTP for simplicity; add your `server` block for 443.
- [ ] Restrict `CORS_ORIGINS` to your real domain.
- [ ] Change all seeded demo passwords.
- [ ] Configure rate limiting; swap the in-memory limiter for Redis in multi-node deployments.
- [ ] Run `docker compose exec api python -m pytest tests -q` before every release.
- [ ] Wire up external monitoring (Prometheus/Grafana or a SaaS APM) and centralised log shipping.

---

## 7. CI/CD (GitHub Actions)

`.github/workflows/ci.yml` runs on every push/PR:

1. **Backend tests** — installs `requirements.txt` + test deps, runs `pytest`.
2. **Frontend build** — `npm ci` + `npm run build` + TypeScript check.

Add a deploy job that builds the Docker images and pushes them to your registry (GHCR / Docker Hub), then a CD step (e.g. `docker compose pull && up -d` on the host via SSH, or a Render/Railway deploy hook).

### Example release flow

```bash
git tag v1.0.0
git push origin main --tags     # triggers CI + release build
```

---

## 8. Docker Images

### Backend (`backend/Dockerfile`)

- `python:3.12-slim` base
- Installs `requirements.txt` plus `pytest` for in-container tests
- Runs `uvicorn app.main:app --host 0.0.0.0 --port 8000`
- Healthcheck: `curl -f http://localhost:8000/api/health`

### Frontend (`frontend/Dockerfile`)

- Multi-stage: `node:20-alpine` builds the static bundle → `nginx:alpine` serves it
- `frontend/nginx.conf` SPA fallback + `/api` reverse proxy to the `api` service

### Root `nginx.conf`

Standalone reverse proxy used by the root-level compose for the API-only route.

---

## 9. Scaling & Operations Notes

- **Multi-node API**: the in-memory rate limiter and SQLite store are single-node. Move to PostgreSQL + Redis and a shared volume for `UPLOAD_DIR` (or S3-compatible object storage) before horizontal scaling.
- **Celery**: the stack declares Redis + Celery for background jobs; the current implementation runs ML training synchronously. Adopt `ml_service` tasks behind Celery for long AutoML runs in high-concurrency deployments.
- **Backups**: `pg_dump` the database and snapshot the uploads volume nightly. The SQLite default stores everything in `backend/decision.db` + `backend/uploads/`.
- **Logging**: structured logs to stdout (`%(asctime)s %(levelname)s %(name)s: %(message)s`); collect with your log shipper.

---

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| `Address already in use` on 8000 | Another process owns the port (this workspace had one). Run on `8010`: `uvicorn app.main:app --port 8010` and set `VITE_API_BASE`. |
| Frontend calls fail with CORS | Confirm `CORS_ORIGINS` in `backend/.env` contains the frontend origin; dev Vite proxy avoids this. |
| `browserslist` / PostCSS build error | Clean reinstall: `cd frontend && rm -rf node_modules package-lock.json && npm install`. |
| Model page 500 | Check `/tmp/uvicorn.log` (or `docker compose logs api`); a common cause is a stale stored pipeline — retrain the model. |
| SHAP shows all-zero contributions | Restart the API after upgrading SHAP; the service normalises SHAP's 3D `(n, features, classes)` output. |
| Seed not running | The seed runs on startup (`seed_all()`); delete the DB file (`backend/decision.db`) and restart for a fresh seed. |
