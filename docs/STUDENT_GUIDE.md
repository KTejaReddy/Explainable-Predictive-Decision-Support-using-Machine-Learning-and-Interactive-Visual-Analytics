# Student Guide — using the platform for coursework, demos & final-year defense

## 1. Getting oriented

The platform ships with **two demo datasets** (Customer Churn, Credit Risk) and a
**pre-trained, deployed churn model**, so every dashboard is populated on first boot.

### Demo accounts (password `Decision@123`)
| Account | Role | Best for demonstrating |
|---|---|---|
| `admin` | Administrator | User management, audit log, AI integrations, feature flags |
| `scientist` | Data Scientist | Dataset upload, cleaning, feature engineering, AutoML/HPO, SHAP |
| `analyst` | Business Analyst | Predictions, scenario simulation, reports, assistant |
| `executive` | Executive | Read-only decision dashboard, KPIs, recommendations |

## 2. A 10-minute demo script

1. **Login as scientist** → show the dashboard (KPIs, deployed model, top drivers).
2. **Datasets → Customer Churn** → overview (column profiles), Data Quality tab
   (issues + run cleaning), sample rows.
3. **Feature Engineering** → run a pipeline → show the feature ranking.
4. **Model Training** → AutoML on Credit Risk (or HPO on churn) → see it register.
5. **Registry** → metrics, ROC, confusion matrix → deploy.
6. **Prediction Center** → score a record → confidence gauge, risk, recommendations,
   SHAP contribution bars, plain-language "why".
7. **Explainable AI** → global SHAP + beeswarm, PDP/ICE, local explanation.
8. **Scenario Simulator** → change tenure/contract → watch P(No) move → total
   financial impact across a population → compare two scenarios.
9. **AI Assistant** → ask "Why was this prediction made?" (local engine answers
   without any API key; with an admin-added provider key it uses the LLM).
10. **Reports** → generate a model report → download the Markdown.
11. **Login as executive** → see the read-only cockpit (different sidebar!).

## 3. What makes this a strong final-year project

- **Explainability is real**: SHAP values, LIME local surrogates, PDP/ICE and
  plain-language explanations are computed from actual trained models.
- **Decision focus**: risk scores, business rules and expected-value impact
  estimation go beyond "prediction websites".
- **Enterprise engineering**: RBAC with per-role UIs, audit logging, encrypted
  provider keys, rate limiting, Docker + CI, feature flags, tests.
- **Bring-Your-Own-Key AI**: no hardcoded credentials anywhere.

## 4. Suggested defense talking points
- *Why does the model say churn = Yes?* → SHAP contributions: tenure +0.117,
  monthly charges +0.043, month-to-month contract +0.035.
- *How do we trust it?* → confidence 99%, risk score 20/100 (Low), business rules,
  audit trail of every action.
- *What's the business value?* → scenario simulation quantifies impact:
  a retention offer lifts P(No) from 1.3% → 29.7% ≈ +$2.28M over 10k customers.
- *How is it secure?* → JWT + RBAC matrix, Fernet-encrypted keys, rate limiting,
  CORS whitelist, input validation.
