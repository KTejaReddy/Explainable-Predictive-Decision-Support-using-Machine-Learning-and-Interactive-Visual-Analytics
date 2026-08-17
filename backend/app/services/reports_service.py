"""Report generation: professional Markdown documents the user can view/download."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def _ts() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def model_report(model: dict) -> str:
    m = f"""
# Model Report — {model['name']}

**Generated:** {_ts()} · **Status:** {model['status']} · **Version:** v{model['version']}

## Summary
- **Algorithm:** {model['algorithm']}
- **Task type:** {model['task_type']}
- **Training rows / test rows:** {model['train_rows']} / {model['test_rows']}
- **Split:** {model.get('split', {}).get('test_size')} test ratio
- **AutoML:** {"yes" if model.get('automl') else "no"} · **HPO:** {('yes (' + str(model.get('hpo', {}).get('trials')) + ' trials)') if model.get('hpo', {}).get('enabled') else 'no'}

## Performance Metrics
| Metric | Value |
|---|---|
""" + "\n".join(
        f"| {k} | {v} |" for k, v in (model.get("metrics") or {}).items() if isinstance(v, (int, float))
    ) + f"""

## Feature Engineering
- Features used: {len(model.get('feature_columns') or [])}
- Engineered dimensions: {len(model.get('engineered_columns') or [])}

## Explainability
Global explanations are available in the Explainable AI Center for this model
(SHAP global importance, beeswarm, partial dependence and ICE curves).

---
*Decision Intelligence Platform · Explainable Predictive Decision Support*
"""
    return m.strip()


def scenario_report(scenario: dict, model: dict) -> str:
    res = scenario.get("result") or {}
    before = res.get("before") or {}
    after = res.get("after") or {}
    impact = res.get("impact") or {}
    changes = scenario.get("changes") or {}
    rows = "\n".join(f"| {k} | {v} |" for k, v in changes.items()) or "| _no changes_ | |"
    return f"""
# Scenario Report — {scenario['name']}

**Generated:** {_ts()} · **Model:** {model['name']} (v{model['version']})

## Scenario Input Changes
| Feature | New Value |
|---|---|
{rows}

## Outcome Comparison
- **Before:** {before.get('prediction')} (confidence {before.get('confidence', 0)*100:.0f}%)
- **After:** {after.get('prediction')} (confidence {after.get('confidence', 0)*100:.0f}%)

## Estimated Business Impact
| Metric | Value |
|---|---|
| Δ EV per record | {impact.get('delta_ev_per_record', '—')} |
| Population size | {impact.get('population_size', '—')} |
| **Total financial impact** | **{impact.get('total_financial_impact', '—')}** |
| Probability shift | {impact.get('probability_shift', '—')} |

---
*Decision Intelligence Platform · Explainable Predictive Decision Support*
""".strip()


def prediction_report(prediction: dict, model: dict) -> str:
    out = prediction.get("output_data") or {}
    expl = prediction.get("explanation") or {}
    contribs = (expl.get("merged") or [])[:10]
    rows = "\n".join(
        f"| {c['feature']} | {c.get('value', 0):+.3f} |" for c in contribs
    ) or "| _no contributions_ | |"
    return f"""
# Prediction Report

**Generated:** {_ts()} · **Model:** {model['name']} (v{model['version']})

## Prediction
- **Predicted outcome:** {out.get('prediction')}
- **Confidence:** {out.get('confidence', 0)*100:.0f}%
- **Latency:** {out.get('latency_ms')} ms

## Feature Contributions (local explanation)
| Feature | Contribution |
|---|---|
{rows}

## Input
```json
{__import__('json').dumps(prediction.get('input_data') or {}, indent=2, default=str)[:2000]}
```

---
*Decision Intelligence Platform · Explainable Predictive Decision Support*
""".strip()


def general_report(payload: dict) -> str:
    sections = []
    for block in payload.get("blocks", []):
        if block.get("type") == "kpi":
            sections.append(f"## {block.get('title', 'KPIs')}\n" + "\n".join(
                f"- **{k['label']}:** {k['value']}" for k in block.get("items", [])
            ))
        elif block.get("type") == "table":
            headers = block.get("headers", [])
            rows = block.get("rows", [])
            lines = [f"## {block.get('title', 'Table')}", "| " + " | ".join(headers) + " |", "|" + "|".join(["---"] * len(headers)) + "|"]
            for r in rows[:50]:
                lines.append("| " + " | ".join(str(c) for c in r) + " |")
            sections.append("\n".join(lines))
        elif block.get("type") == "text":
            sections.append(f"## {block.get('title', 'Notes')}\n{block.get('content', '')}")
    body = "\n\n".join(sections) if sections else "_Empty report._"
    return f"# {payload.get('title', 'Platform Report')}\n\n**Generated:** {_ts()}\n\n{body}\n\n---\n*Decision Intelligence Platform · Explainable Predictive Decision Support*"


def system_report(stats: dict) -> str:
    rows = "\n".join(f"| {k} | {v} |" for k, v in stats.items())
    return f"""
# Platform System Report

**Generated:** {_ts()}

## Platform Snapshot
| Metric | Value |
|---|---|
{rows}

---
*Decision Intelligence Platform · Explainable Predictive Decision Support*
""".strip()
