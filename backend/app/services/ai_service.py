"""AI Integration service (Bring-Your-Own-Key).

Adapters for OpenAI-compatible endpoints (OpenAI, Groq, DeepSeek, OpenRouter,
Mistral, LM Studio), Ollama, Anthropic Claude, Google Gemini and Azure OpenAI.
Keys are stored encrypted at rest (Fernet). If no provider/key is available
the assistant gracefully degrades to a context-aware local explanation engine.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Any

import httpx

from ..core.config import settings
from ..core.security import decrypt_secret

logger = logging.getLogger("ai_service")

PROVIDER_TYPES = [
    "openai_compatible", "openai", "anthropic", "gemini", "groq", "deepseek",
    "openrouter", "mistral", "ollama", "azure",
]

DEFAULT_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "mistral": "https://api.mistral.ai/v1",
    "ollama": "http://localhost:11434/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta",
    "azure": "",  # required: https://{resource}.openai.azure.com/openai/deployments/{dep}
}

DEFAULT_MODELS = {
    "openai": "gpt-4o-mini",
    "groq": "llama-3.3-70b-versatile",
    "deepseek": "deepseek-chat",
    "openrouter": "openai/gpt-4o-mini",
    "mistral": "mistral-small-latest",
    "ollama": "llama3.2",
    "anthropic": "claude-3-5-haiku-latest",
    "gemini": "gemini-1.5-flash",
}


def serialize_provider(p: Any) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "provider_type": p.provider_type,
        "base_url": p.base_url,
        "model": p.model,
        "extra": p.extra or {},
        "enabled": p.enabled,
        "is_default": p.is_default,
        "health_status": p.health_status,
        "health_detail": p.health_detail,
        "has_key": bool(p.api_key_encrypted),
        "key_masked": "••••••••" if p.api_key_encrypted else None,
        "last_checked": p.last_checked,
        "created_at": p.created_at,
    }


def provider_key(p: Any) -> str:
    if not p.api_key_encrypted:
        return ""
    return decrypt_secret(p.api_key_encrypted)


# --------------------------------------------------------------------------
# Chat adapters
# --------------------------------------------------------------------------
async def chat_with_provider(
    provider: Any,
    messages: list[dict],
    temperature: float = 0.4,
    max_tokens: int | None = None,
) -> dict:
    ptype = provider.provider_type
    base = provider.base_url or DEFAULT_BASE_URLS.get(ptype, "")
    model = provider.model or DEFAULT_MODELS.get(ptype, "")
    key = provider_key(provider)
    max_tokens = max_tokens or settings.AI_DEFAULT_MAX_TOKENS
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"

    t0 = time.time()
    if ptype == "anthropic":
        url = f"{base}/messages" if base.endswith("v1") else f"{base}/v1/messages"
        system = "\n".join(m["content"] for m in messages if m["role"] == "system")
        user_msgs = [m for m in messages if m["role"] != "system"]
        body = {"model": model, "max_tokens": max_tokens, "messages": user_msgs, "temperature": temperature}
        if system:
            body["system"] = system
        headers["x-api-key"] = key
        headers["anthropic-version"] = "2023-06-01"
        resp = await _request(url, body, headers, t0)
        reply = "".join(b.get("text", "") for b in resp.get("content", []))
        usage = resp.get("usage", {})
        return _ok(reply, usage, model, ptype, t0)
    if ptype == "gemini":
        url = f"{base}/models/{model}:generateContent"
        if key:
            url += f"?key={key}"
        contents = []
        for m in messages:
            if m["role"] == "system":
                continue
            contents.append({"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]})
        body = {"contents": contents, "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens}}
        resp = await _request(url, body, headers, t0)
        try:
            reply = resp["candidates"][0]["content"]["parts"][0]["text"]
        except Exception:
            reply = ""
        usage = resp.get("usageMetadata", {})
        return _ok(reply, {"prompt_tokens": usage.get("promptTokenCount", 0), "completion_tokens": usage.get("candidatesTokenCount", 0)}, model, ptype, t0)
    if ptype == "azure":
        deployment = (provider.extra or {}).get("deployment") or model
        api_version = (provider.extra or {}).get("api_version", "2024-06-01")
        url = f"{base}/openai/deployments/{deployment}/chat/completions?api-version={api_version}"
        headers["api-key"] = key
    else:
        url = f"{base}/chat/completions" if ptype != "openai_compatible" else f"{base.rstrip('/')}/chat/completions"

    body = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
    if ptype == "ollama":
        body.pop("max_tokens", None)
    if ptype == "openrouter" and key:
        headers["HTTP-Referer"] = "http://localhost:5173"
        headers["X-Title"] = "Decision Intelligence Platform"
    extra_headers = (provider.extra or {}).get("headers") or {}
    headers.update(extra_headers)

    resp = await _request(url, body, headers, t0)
    try:
        reply = resp["choices"][0]["message"]["content"]
    except Exception:
        reply = ""
    usage = resp.get("usage", {})
    return _ok(reply, usage, model, ptype, t0)


async def _request(url: str, body: dict, headers: dict, t0: float) -> dict:
    async with httpx.AsyncClient(timeout=settings.AI_DEFAULT_TIMEOUT_SECONDS) as client:
        r = await client.post(url, json=body, headers=headers)
        if r.status_code >= 400:
            detail = r.text[:400]
            raise RuntimeError(f"Provider HTTP {r.status_code}: {detail}")
        return r.json()


def _ok(reply: str, usage: dict, model: str, ptype: str, t0: float) -> dict:
    return {
        "reply": reply,
        "model": model,
        "provider_type": ptype,
        "tokens_in": int(usage.get("prompt_tokens", 0) or 0),
        "tokens_out": int(usage.get("completion_tokens", 0) or 0),
        "latency_ms": int((time.time() - t0) * 1000),
        "used_fallback": False,
    }


async def test_connection(provider: Any) -> dict:
    try:
        res = await chat_with_provider(provider, [{"role": "user", "content": "Reply with the single word: ok"}], temperature=0, max_tokens=8)
        if not res.get("reply", "").strip():
            raise RuntimeError("Empty response from provider")
        return {"ok": True, **res}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:300], "latency_ms": 0}


# --------------------------------------------------------------------------
# Context enrichment for the assistant
# --------------------------------------------------------------------------
def build_system_context(context: dict) -> str:
    parts = ["You are an expert Decision Intelligence assistant inside an enterprise platform.",
             "Answer concisely, cite the data provided, and never invent numbers."]
    if context.get("model"):
        m = context["model"]
        parts.append(f"MODEL: {m.get('name')} v{m.get('version')}, algorithm {m.get('algorithm')}, "
                     f"task {m.get('task_type')}. Metrics: {json.dumps(m.get('metrics', {}), default=str)[:400]}. "
                     f"Features: {', '.join(m.get('feature_columns', [])[:15])}.")
    if context.get("prediction"):
        p = context["prediction"]
        out = p.get("output_data", {})
        parts.append(f"PREDICTION: outcome={out.get('prediction')}, confidence={out.get('confidence')}, "
                     f"probabilities={json.dumps(out.get('probabilities', {}), default=str)[:300]}. "
                     f"Input: {json.dumps(p.get('input_data', {}), default=str)[:500]}. "
                     f"Local explanation (top): {json.dumps((p.get('explanation', {}).get('merged') or [])[:6], default=str)}")
    if context.get("scenario"):
        s = context["scenario"]
        parts.append(f"SCENARIO: {s.get('name')}. Changes={json.dumps(s.get('changes', {}), default=str)[:300]}. "
                     f"Impact={json.dumps(s.get('result', {}).get('impact', {}), default=str)[:300]}. "
                     f"Outcome before={s.get('result', {}).get('before', {}).get('prediction')} after={s.get('result', {}).get('after', {}).get('prediction')}.")
    if context.get("dataset"):
        d = context["dataset"]
        parts.append(f"DATASET: {d.get('name')}, {d.get('row_count')} rows, {d.get('col_count')} cols, "
                     f"quality score {d.get('profile', {}).get('quality_score')}, "
                     f"issues: {json.dumps(d.get('profile', {}).get('issues', [])[:5], default=str)}")
    parts.append("If the user asks about explainability, use the provided prediction/explanation data. "
                 "If insufficient context is attached, tell the user which context to attach (e.g. a prediction) and ask clarifying questions.")
    return "\n".join(parts)


# --------------------------------------------------------------------------
# Local fallback assistant (no external key required)
# --------------------------------------------------------------------------
def fallback_chat(messages: list[dict], context: dict) -> dict:
    """Context-aware rule-based assistant used when no AI provider is configured."""
    text = " ".join(m["content"] for m in messages if m["role"] in ("user", "assistant"))
    low = text.lower()
    t0 = time.time()

    prediction = context.get("prediction") or {}
    out = prediction.get("output_data", {}) or {}
    merged = (prediction.get("explanation", {}) or {}).get("merged") or []
    model = context.get("model") or {}

    def wrap(reply: str) -> dict:
        return {
            "reply": reply,
            "model": "local-rules",
            "provider_type": "local",
            "tokens_in": len(text.split()),
            "tokens_out": len(reply.split()),
            "latency_ms": int((time.time() - t0) * 1000),
            "used_fallback": True,
        }

    if "why" in low or "explain" in low or "reason" in low or "because" in low:
        if not prediction:
            return wrap("I can explain predictions, but no prediction context is attached. Run a prediction first, then use 'Explain' or attach the prediction in this chat.")
        pos = [c for c in merged if c.get("value", 0) > 0][:3]
        neg = [c for c in merged if c.get("value", 0) < 0][:3]
        lines = [f"The model predicted **{out.get('prediction')}** with {float(out.get('confidence', 0))*100:.0f}% confidence."]
        if pos:
            lines.append("**Supporting factors:** " + ", ".join(f"{c['feature']} (+{c['value']:.3f})" for c in pos) + ".")
        if neg:
            lines.append("**Opposing factors:** " + ", ".join(f"{c['feature']} ({c['value']:.3f})" for c in neg) + ".")
        if not merged:
            lines.append("No feature contributions were computed for this prediction yet.")
        return wrap("\n\n".join(lines))
    if "summarize" in low or "summary" in low or "about the model" in low:
        if not model:
            return wrap("Attach a model context (e.g. from the Model Registry) so I can summarise it.")
        metrics = {k: v for k, v in (model.get("metrics") or {}).items() if isinstance(v, (int, float))}
        return wrap(
            f"**{model.get('name')}** v{model.get('version')} is a {model.get('algorithm')} model for {model.get('task_type')}. "
            f"Trained on {model.get('train_rows')} rows (test {model.get('test_rows')}), using {len(model.get('feature_columns') or [])} features. "
            f"Metrics: {', '.join(f'{k}={v}' for k, v in list(metrics.items())[:6])}."
        )
    if "recommend" in low or "improve" in low:
        if not prediction:
            return wrap("Attach a prediction to get recommendations.")
        if float(out.get("confidence", 0)) < 0.6:
            return wrap("⚠️ Confidence is low — validate input data quality for the dominant features before acting, and consider retraining with more samples.")
        if merged:
            top = merged[0]
            return wrap(f"Top recommendation: focus on **{top['feature']}** ({top['value']:+.3f}) — it is the strongest driver of the predicted outcome. "
                        "Run Scenario Simulation to quantify the impact of changing it.")
        return wrap("The prediction looks reasonably confident. Consider scenario simulation to explore alternative decisions.")
    if "compare" in low:
        scenario = context.get("scenario")
        if scenario:
            res = scenario.get("result", {})
            b, a = res.get("before", {}), res.get("after", {})
            imp = res.get("impact", {})
            return wrap(f"Comparing baseline vs scenario **{scenario.get('name')}**: outcome {b.get('prediction')} → {a.get('prediction')}, "
                        f"confidence {float(b.get('confidence', 0))*100:.0f}% → {float(a.get('confidence', 0))*100:.0f}%. "
                        f"Estimated total impact: {imp.get('total_financial_impact', '—')} across {imp.get('population_size', 0)} records.")
        return wrap("Attach two saved scenarios or a prediction + scenario to compare.")
    if "risk" in low:
        if prediction:
            risk = prediction.get("output_data", {}).get("risk") or {}
            if risk:
                return wrap(f"Risk level **{risk.get('level')}** (score {risk.get('score')}). Reasons: " + "; ".join(risk.get("reasons", [])) + ".")
        return wrap("Risk scoring is computed per prediction. Run a prediction to see its risk assessment.")
    if "bias" in low or "fair" in low:
        return wrap("Fairness monitoring: attach a model with training data to run group fairness metrics (demographic parity, equalized odds) on protected attributes.")

    if prediction:
        return wrap(
            f"Here's what I know: model **{model.get('name', '—')}** predicts **{out.get('prediction')}** "
            f"with {float(out.get('confidence', 0))*100:.0f}% confidence. "
            f"Ask me *why this prediction was made*, to *summarise the model*, or to *recommend improvements*."
        )
    if model:
        return wrap(
            f"Attached model: **{model.get('name')}** ({model.get('algorithm')}, {model.get('task_type')}). "
            f"Ask me to *summarise it*, *explain a prediction*, or attach a prediction for deeper analysis."
        )
    return wrap(
        "I'm your local decision-intelligence assistant. I can explain predictions, summarise models, compare "
        "scenarios and give recommendations — but no AI provider key is configured and no context is attached yet. "
        "Either connect an AI provider under **AI Integrations** (admin), or attach a model/prediction context to this chat."
    )
