# Developer Guide

## 1. Prerequisites
- Python 3.12, Node 20+, npm 10+
- (optional) Docker + Docker Compose for the full stack

## 2. Repo layout
```
backend/
  app/
    core/       config, db, security, rbac, deps
    services/   data, ml, explain, decision, ai, reports, notify
    routers/    auth, datasets, features, models, explain, scenarios,
                reports, ai, admin, notifications, analytics
    models.py   ORM
    schemas.py  Pydantic
    main.py     FastAPI app + middleware
    seed.py     idempotent demo seeding
  tests/        pytest suite (27 tests)
frontend/
  src/
    lib/        api, auth, utils, permissions
    components/ ui, charts, Layout
    pages/      15 feature pages
docs/           this documentation set
```

## 3. Day-to-day commands

```bash
# backend
cd backend
pip install -r requirements.txt
python run.py                      # dev server :8010 with reload
python -m pytest tests -q          # run tests

# frontend
cd frontend
npm install
npm run dev                        # :5173, proxies /api → :8010
npx tsc --noEmit -p tsconfig.json  # typecheck
npm run build                      # production build
```

## 4. Conventions
- **Backend**: type hints everywhere, `from __future__ import annotations`, service
  functions raise `ValueError`/typed errors that routers translate to HTTP 4xx.
- **Frontend**: one default-exported page per module; server data via `useQuery`
  with query keys (`["datasets"]`, `["model", id]`, …); mutations invalidate keys.
- **Errors**: the API returns `{"detail": "..."}`; `api.ts` surfaces it as `ApiError.detail`.
- **Secrets**: never commit keys. Use `.env` (see `backend/.env.example`).

## 5. Adding an endpoint
1. Add a route in the right `routers/*.py` with `Depends(require_permission("…"))`.
2. Add request/response schemas in `schemas.py` if non-trivial.
3. Add a service function; keep the router thin.
4. Add a test in `tests/test_api.py`.
5. Run `python -m pytest tests -q`.

## 6. Adding a page
1. Create `src/pages/MyPage.tsx` (default export).
2. Register a route in `src/App.tsx` wrapped in `<Protected permission="…">`.
3. Add the nav item in `src/lib/permissions.ts` with the matching permission.
4. Ensure the backend route guard uses the same permission.

## 7. Troubleshooting
| Symptom | Fix |
|---|---|
| `ModuleNotFoundError: openpyxl` | `pip install openpyxl` |
| Port 8000 busy | The app defaults to 8010; change `uvicorn` port + `vite.config.ts` proxy target |
| SHAP "not fitted" errors on old models | Models store the fitted preprocessor inside the pipeline — re-train |
| Frontend 401 loop | Clear `localStorage` token; check backend is running |
| Naive/aware datetime errors | All timestamps are naive UTC; use `datetime.now(timezone.utc).replace(tzinfo=None)` |
