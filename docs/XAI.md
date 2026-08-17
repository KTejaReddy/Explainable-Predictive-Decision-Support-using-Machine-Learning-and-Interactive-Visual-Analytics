# Explainable AI (XAI) Documentation

This document describes the explainability module: what each explanation means, how it is computed, and how to interpret the visualizations in the Explainable AI Center.

---

## 1. Why Explainability?

The platform exists to turn black-box predictions into transparent decisions. Every prediction ships with:

1. **Why this outcome?** — local feature contributions (SHAP + LIME)
2. **What matters globally?** — global importance + beeswarm
3. **How would changes affect it?** — PDP / ICE curves
4. **Is the prediction trustworthy?** — confidence, risk score, calibration context
5. **What should we do?** — rule-based recommendations + plain-language summary

---

## 2. Global Explanations

**Endpoint:** `GET /api/models/{id}/explain/global`

### SHAP Global Importance (bar chart)
Mean absolute SHAP value per feature across the validation sample — *the average magnitude of each feature's contribution to the model output*.

| Feature | Mean |SHAP| | Interpretation |
|---|---|---|---|
| `monthly_charges` | 0.21 | drives most predictions, either direction |
| `contract` | 0.17 | contract type strongly shapes churn risk |
| `tenure` | 0.12 | tenure consistently matters |

### SHAP Beeswarm (summary plot)
One dot per sample per feature; **x** = SHAP value (direction & magnitude of influence), **color** = feature value (red high, blue low).

- **Reading it**: if high feature values pile up on the positive side, the feature pushes *toward* the positive class when large (e.g. high `monthly_charges` → more churn risk).
- A wide, symmetric spread = the feature matters but cuts both ways.

### Permutation/Feature Importance
Classical importances accompany the SHAP output so users can cross-check the two families of explanations.

---

## 3. Local Explanations (per prediction)

**Endpoint:** `POST /api/models/{id}/explain/local` · also returned inline by `POST /api/models/predict`

### SHAP (additive attribution)
SHAP decomposes the prediction as:

```
f(x) = baseline + Σ contribution_i
```

- **baseline** = expected prediction across the training background sample (e.g. 0.46)
- Each **contribution** is in probability units: `0.46 + 0.117 (tenure) + 0.15 (contract) + 0.08 (charges) = 0.81`
- Positive contribution pushes toward the positive class; negative away.

The implementation handles SHAP's newer **3D output shape** `(n, features, classes)` for multi-class models and normalises it back to `(n, features)` contributions for the predicted class.

### LIME (local surrogate)
A locally-fitted interpretable linear model explains the neighbourhood of the instance. Its feature weights corroborate the SHAP attribution. When the LIME surrogate is low-quality (near-zero variance), the service prefers the SHAP values rather than letting noise override them.

### Contribution waterfall (UI)
The Explainable AI Center renders a **waterfall chart**: baseline → stacked +/- contributions → final probability, so the "why" is legible at a glance.

---

## 4. Partial Dependence & ICE

**Endpoint:** `POST /api/models/{id}/explain/pdp` with `{ "feature", "points", "ice" }`

- **PDP**: the average predicted probability as the chosen feature varies over its range (other features held at their observed values) — the *average* effect.
- **ICE** (Individual Conditional Expectation): the same curve for each sample individually — reveals heterogeneity hidden by the average (e.g. a feature that helps some customers but hurts others).

### Interpretation
- Steep PDP slope → strong average influence (e.g. churn probability falls sharply past 24 months tenure).
- Crossing ICE lines → the feature interacts with others; consider slicing by segments.

---

## 5. Confidence & Trust

| Signal | Meaning |
|---|---|
| **Confidence** | top-class `predict_proba` (0–1). ≥ 0.8 = high trust; 0.5–0.7 = near decision boundary — flag for human review. |
| **Risk score** | 0–100 calibrated score combining predicted probability + business rules (e.g. high charges + month-to-month + short tenure). |
| **Baseline drift** | if the prediction is far from the baseline, the case is atypical — worth investigating. |

The UI marks low-confidence predictions with a "review" callout so decision makers never treat a 51% call as a certainty.

---

## 6. Fairness & Bias Considerations

While full bias auditing is an admin workflow, the platform surfaces the raw material:

- Feature importance lists make it obvious when protected attributes dominate decisions.
- The Prediction History page links every decision to its full explanation (SHAP/LIME) for auditability.
- The **Audit Log** records who generated which prediction/explanation, satisfying accountability requirements.
- Every explanation is persisted on the `Prediction` row (`explanation` JSON) — explanations are reproducible from history, not recomputed ad hoc.

---

## 7. Plain-Language Summaries

`POST /api/predictions/{id}/summary` (and the live summary in the Prediction Center) turns the explanation into a business sentence:

> "This customer is 91% likely to churn — mainly because of their month-to-month contract (+0.21) and high monthly charges (+0.15). Offering a 12-month contract could reduce the risk to ~58%."

The summary is generated from the SHAP contributions + top business rules, so it is always grounded in the actual model output — no hallucinated reasoning.

---

## 8. The XAI Center (UI)

| Panel | Content |
|---|---|
| Global view | SHAP bar + beeswarm for the selected model |
| Local view | pick a row → waterfall + contribution table (SHAP & LIME) |
| PDP/ICE | interactive curve for any feature with point count control |
| History | every explained prediction, re-openable |
| Summary | one-click plain-language explanation |

---

## 9. Implementation Notes

- SHAP `TreeExplainer` / `KernelExplainer` chosen by model family with automatic fallback to `PermutationExplainer`.
- LIME `LimeTabularExplainer` with the fitted preprocessor, so explanations are computed in the same feature space the model sees.
- Both libraries are optional dependencies — if missing, SHAP-based explanations still work (SHAP is a hard requirement of the seed environment) and the UI degrades gracefully.
