# Testing Documentation

How the platform is tested, how to run the suite, and the QA checklist used before release.

---

## 1. Test Stack

- **Backend**: `pytest` + FastAPI `TestClient` against an isolated temporary SQLite database (see `backend/tests/conftest.py`).
- **Frontend**: TypeScript strict typecheck (`tsc --noEmit`) + production build (`vite build`) as the compile-time gate; interactive QA via the live preview.
- **CI**: GitHub Actions runs both (see `.github/workflows/ci.yml`).

---

## 2. Running the Backend Suite

```bash
cd backend
pip install -r requirements.txt pytest httpx   # httpx needed for TestClient
python -m pytest tests -q
```

Expected: **27 tests, all passing** (add `-v` for the full list).

### What the suite covers

| Area | Coverage |
|---|---|
| Auth | login issues JWT, wrong password rejected, /me works, role enforced on register |
| RBAC | executive gets 403 on write endpoints (dataset upload, training, user creation) |
| Datasets | upload CSV → dataset created, profiled, rows fetchable, cleaning produces a report |
| Feature engineering | correlations endpoint, feature pipeline job runs |
| Models | algorithm list, training (classification), deploy/deprecate lifecycle, prediction returns confidence + explanation + recommendations |
| Explainability | global SHAP, local contributions, PDP/ICE |
| Scenarios | simulate produces before/after + impact; compare two scenarios |
| Reports | generate model report markdown; list/fetch |
| AI | provider CRUD masks keys; chat falls back gracefully without keys |
| Admin | stats, users CRUD, audit log |
| Notifications | list, unread count, mark-read |
| Analytics | executive overview aggregates |

### Isolated test DB
`conftest.py` overrides `DATABASE_URL` to a temp file, creates tables, seeds minimal fixtures, and truncates between tests — the suite never touches your dev `decision.db`.

---

## 3. Frontend Verification

```bash
cd frontend
npx tsc --noEmit -p tsconfig.json   # strict typecheck
npm run build                       # production bundle (PostCSS/Tailwind + Rollup)
```

Known environment quirk: if the build fails on `browserslist`, remove `node_modules` + `package-lock.json` and `npm install` again (a partial install can corrupt packages).

---

## 4. End-to-End Flow (manual / preview)

The seeded environment makes the full journey testable in minutes:

1. **Login** as `admin/admin123` → Executive-style overview with KPIs + charts.
2. **Registry** → the seeded churn model shows metrics (F1 0.82, ROC 0.917).
3. **Prediction Center** → select the model, fill inputs, run → outcome, confidence gauge, risk, recommendations, SHAP waterfall, summary. (Empty inputs default to dataset means; categorical selects render string values correctly.)
4. **Scenario Simulator** → tweak tenure/charges → before/after probabilities + monetary & operational impact.
5. **Explainability** → global beeswarm + local waterfall + PDP/ICE curves.
6. **Assistant** → no API key configured? The built-in rule-based assistant answers why/compare/summarize questions using the real model state.
7. **Admin** → users, audit log, feature flags, settings; AI Integrations → add a provider (key is masked & encrypted).
8. **Logout** → login as `executive/executive123` → read-only sidebar, no write buttons, 403 responses if forced.

---

## 5. QA Checklist (used before each release)

**Functional**
- [ ] All sidebar routes resolve for each role; unknown routes → 404 page.
- [ ] Dataset upload (CSV/XLSX/JSON) → profile → clean → engineer → train round trip works.
- [ ] Training with: default, AutoML, HPO, regression task.
- [ ] Deploy/deprecate lifecycle; exactly one deployed model.
- [ ] Prediction returns decision payload incl. explanation.
- [ ] Scenario simulate + compare + save + history.
- [ ] Report generation for model/prediction/scenario.
- [ ] AI provider CRUD, test connection, chat with fallback.
- [ ] Notifications bell updates unread count.
- [ ] Admin: user CRUD, audit log, flags, settings.

**Security**
- [ ] JWT expiry & invalid-token rejection.
- [ ] RBAC: executive 403 on writes; admin-only routes block other roles.
- [ ] API keys masked in every response; encrypted at rest.
- [ ] Rate limit returns 429.
- [ ] Audit log entries for destructive actions.

**UI/UX**
- [ ] Dark enterprise theme, responsive down to ~360px, focus states visible.
- [ ] Empty states, loading states, error toasts on every page.
- [ ] Charts render with real data (Recharts + custom SVG beeswarm/heatmap/tree).

**Performance**
- [ ] First paint of dashboard < 2s on seeded data (Vite bundle ~ < 300 KB gz).
- [ ] Prediction round-trip < 1s (SHAP on a 7,500-row sample precomputed).

**Regression**
- [ ] Full `pytest` suite green.
- [ ] `tsc --noEmit` + `vite build` green.

---

## 6. Known Limitations (documented, not hidden)

- Rate limiter is in-memory (single-node only).
- ML training is synchronous; adopt Celery for long AutoML in production.
- SHAP beeswarm sample is capped (e.g. 200 rows) for UI performance.
- Multi-class explanations use the predicted class's SHAP slice.
