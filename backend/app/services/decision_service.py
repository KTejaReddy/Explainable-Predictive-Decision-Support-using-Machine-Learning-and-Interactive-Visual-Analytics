"""Decision Intelligence engine.

Converts raw predictions + explanations into actionable decisions:
business-rule evaluation, risk scoring, ranked recommendations with
confidence, and financial/operational impact estimates for scenarios.
"""
from __future__ import annotations

from typing import Any

from .ml_service import interpret_confidence


# --------------------------------------------------------------------------
# Business rules
# --------------------------------------------------------------------------
def evaluate_rule(rule: dict, input_row: dict[str, Any], prediction: Any) -> bool:
    """Evaluate a single business rule {feature, op, value} against a row."""
    cond = rule.get("condition") or {}
    feature = cond.get("feature")
    op = cond.get("op")
    target = cond.get("value")
    if not feature or not op:
        return False
    actual = input_row.get(feature)
    try:
        if op in (">", ">=", "<", "<="):
            actual_f, target_f = float(actual), float(target)
            return {
                ">": actual_f > target_f,
                ">=": actual_f >= target_f,
                "<": actual_f < target_f,
                "<=": actual_f <= target_f,
            }[op]
        if op in ("==", "!="):
            return (str(actual) == str(target)) if op == "==" else (str(actual) != str(target))
        if op == "in":
            return str(actual) in [str(t) for t in (target if isinstance(target, list) else [target])]
        if op == "between":
            lo, hi = target
            return lo <= float(actual) <= hi
    except (TypeError, ValueError):
        return False
    return False


def evaluate_rules(rules: list[dict], input_row: dict[str, Any], prediction: Any) -> list[dict]:
    hits = []
    for rule in rules:
        if not rule.get("enabled", True):
            continue
        fired = evaluate_rule(rule, input_row, prediction)
        hits.append({
            "id": rule.get("id"),
            "name": rule.get("name"),
            "fired": fired,
            "priority": rule.get("priority", 50),
            "action": rule.get("action", ""),
            "recommendation": rule.get("recommendation", ""),
        })
    return hits


# --------------------------------------------------------------------------
# Risk score
# --------------------------------------------------------------------------
def risk_score(prediction: Any, confidence: float, contributions: list[dict], rule_hits: list[dict]) -> dict:
    """Heuristic 0-100 risk: low confidence, strong negative drivers and
    triggered high-priority rules increase the risk of acting on the prediction."""
    score = 20.0
    reasons: list[str] = []

    if confidence < 0.6:
        score += (0.6 - confidence) * 200
        reasons.append(f"low model confidence ({confidence:.0%})")
    if confidence < 0.75:
        reasons.append("confidence below 75% threshold")

    neg_mag = sum(abs(c.get("value", 0)) for c in contributions if c.get("value", 0) < 0)
    if neg_mag > 0.2:
        score += min(neg_mag * 60, 25)
        reasons.append("strong negative feature drivers present")

    for hit in rule_hits:
        if hit.get("fired") and hit.get("priority", 50) >= 70:
            score += 15
            reasons.append(f"high-priority rule '{hit.get('name')}' triggered")
        if hit.get("fired") and hit.get("priority", 50) >= 90:
            score += 10

    score = round(max(0.0, min(100.0, score)), 1)
    level = "Low" if score < 35 else "Medium" if score < 65 else "High"
    return {"score": score, "level": level, "reasons": reasons[:6]}


# --------------------------------------------------------------------------
# Recommendations
# --------------------------------------------------------------------------
def recommendations(
    prediction: Any,
    confidence: float,
    task: str,
    contributions: list[dict],
    rule_hits: list[dict],
    probabilities: dict | None = None,
) -> list[dict]:
    recs: list[dict] = []
    conf_label = interpret_confidence(confidence)

    if conf_label == "Low":
        recs.append({
            "priority": 90,
            "title": "Validate inputs before acting",
            "detail": f"Model confidence is low ({confidence:.0%}). Re-check data quality of the dominant features before making a decision.",
            "confidence": 0.6,
        })
    else:
        recs.append({
            "priority": 80,
            "title": "Decision is reasonably supported",
            "detail": f"Confidence {confidence:.0%} ({conf_label}). Proceed with the predicted course of action subject to business rules.",
            "confidence": confidence,
        })

    pos = [c for c in contributions if c.get("value", 0) > 0]
    neg = [c for c in contributions if c.get("value", 0) < 0]
    if pos:
        top = max(pos, key=lambda c: c["value"])
        recs.append({
            "priority": 70,
            "title": f"Reinforce driver: {top['feature']}",
            "detail": f"'{top['feature']}' contributes most positively ({top['value']:+.3f}) to the predicted outcome. Actions that increase this factor should improve results.",
            "confidence": min(0.95, confidence + 0.1),
        })
    if neg:
        top = min(neg, key=lambda c: c["value"])
        recs.append({
            "priority": 75,
            "title": f"Investigate blocker: {top['feature']}",
            "detail": f"'{top['feature']}' is the strongest negative driver ({top['value']:+.3f}). Mitigating it may flip or strengthen the decision.",
            "confidence": min(0.9, confidence + 0.05),
        })

    if task == "classification" and probabilities:
        top_class, top_p = max(probabilities.items(), key=lambda kv: kv[1])
        runner_ups = sorted(probabilities.items(), key=lambda kv: -kv[1])[1:3]
        margin = top_p - (runner_ups[0][1] if runner_ups else 0)
        if margin < 0.1:
            recs.append({
                "priority": 85,
                "title": "Near-tie between outcomes",
                "detail": f"P({top_class}) = {top_p:.0%} but runner-up(s) are close ({', '.join(f'{k} {v:.0%}' for k, v in runner_ups)}). Use scenario simulation before committing.",
                "confidence": 0.55,
            })

    for hit in rule_hits:
        if hit.get("fired") and hit.get("recommendation"):
            recs.append({
                "priority": hit.get("priority", 50),
                "title": hit.get("name"),
                "detail": hit.get("recommendation"),
                "confidence": 0.7,
                "rule": True,
            })
        elif hit.get("fired") and hit.get("action"):
            recs.append({
                "priority": hit.get("priority", 50),
                "title": hit.get("name"),
                "detail": f"Rule action: {hit.get('action')}",
                "confidence": 0.7,
                "rule": True,
            })

    recs.sort(key=lambda r: -r["priority"])
    return recs[:8]


# --------------------------------------------------------------------------
# Impact estimation (scenario economics)
# --------------------------------------------------------------------------
def impact_estimate(
    before: dict,
    after: dict,
    task: str,
    positive_value: float = 1000.0,
    negative_cost: float = 500.0,
    unit_value: float | None = None,
    population_size: int = 1000,
    positive_class: str | None = None,
) -> dict:
    """Expected-value based cost/benefit for a scenario."""
    if task == "classification":
        pb = before.get("probabilities") or {}
        pa = after.get("probabilities") or {}
        if not pb and before.get("probability") is not None:
            pb = {str(before.get("prediction")): before.get("probability")}
        if not pa and after.get("probability") is not None:
            pa = {str(after.get("prediction")): after.get("probability")}

        pos_before = _positive_prob(pb, before.get("prediction"), positive_class)
        pos_after = _positive_prob(pa, after.get("prediction"), positive_class)
        neg_before, neg_after = 1.0 - pos_before, 1.0 - pos_after

        ev_before = pos_before * positive_value - neg_before * negative_cost
        ev_after = pos_after * positive_value - neg_after * negative_cost
        delta_ev = ev_after - ev_before
        total = delta_ev * population_size
        return {
            "positive_class": pos_class_label(pb, before.get("prediction"), positive_class),
            "ev_before": round(ev_before, 2),
            "ev_after": round(ev_after, 2),
            "delta_ev_per_record": round(delta_ev, 2),
            "population_size": population_size,
            "total_financial_impact": round(total, 2),
            "probability_shift": round(pos_after - pos_before, 4),
            "kind": "probability-shift",
        }
    # regression
    before_v = before.get("prediction")
    after_v = after.get("prediction")
    delta = 0.0
    if isinstance(before_v, (int, float)) and isinstance(after_v, (int, float)):
        delta = after_v - before_v
    unit = unit_value if unit_value is not None else 1.0
    total = delta * unit * population_size
    return {
        "delta_per_unit": round(delta, 4),
        "unit_value": unit,
        "population_size": population_size,
        "delta_ev_per_record": round(delta * unit, 2),
        "total_financial_impact": round(total, 2),
        "kind": "regression-delta",
    }


def _positive_prob(probabilities: dict, prediction: Any, positive_class: str | None) -> float:
    """Probability mass on the 'positive' outcome for a single probability dict."""
    keys = list(probabilities.keys())
    if not keys:
        return 0.5
    if positive_class and positive_class in probabilities:
        return float(probabilities[positive_class])
    if len(keys) == 2:
        # binary: positive = the label the user would treat as good (default: 'No' for churn)
        labels = sorted(keys)
        pos_key = "No" if "No" in labels else labels[-1]
        return float(probabilities.get(pos_key, 0.5))
    # multiclass: treat the predicted class as the active one
    return float(probabilities.get(str(prediction), max(probabilities.values())))


def pos_class_label(probabilities: dict, prediction: Any, positive_class: str | None) -> str:
    keys = list(probabilities.keys())
    if not keys:
        return "positive"
    if positive_class:
        return positive_class
    if len(keys) == 2:
        labels = sorted(keys)
        return "Yes" if "Yes" in labels else labels[-1]
    return str(prediction)
