import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Bot, CornerDownLeft, Link2, Send, Sparkles, User } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, Select, Spinner, useToast } from "../components/ui";
import { cx, timeAgo } from "../lib/utils";

interface Msg {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  fallback?: boolean;
}

const SUGGESTIONS = [
  "Why was this prediction generated?",
  "What features influenced the result?",
  "Suggest ways to improve this prediction.",
  "Summarise the attached model.",
  "Compare the saved scenarios.",
  "Explain this decision in simple language.",
  "What is the risk level and why?",
];

export default function Assistant() {
  const { toast, show } = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [providerId, setProviderId] = useState("");
  const [context, setContext] = useState<Record<string, number | undefined>>({ model_id: undefined, prediction_id: undefined, scenario_id: undefined });
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: providers } = useQuery<any[]>({ queryKey: ["providers"], queryFn: () => api.get("/ai/providers") });
  const { data: models } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });
  const { data: predictions } = useQuery<any[]>({ queryKey: ["predictions"], queryFn: () => api.get("/predictions?limit=30") });
  const { data: scenarios } = useQuery<any[]>({ queryKey: ["scenarios"], queryFn: () => api.get("/scenarios") });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content }]);
    setBusy(true);
    try {
      const res = await api.post<any>("/ai/chat", {
        messages: [{ role: "user", content }],
        provider_id: providerId ? Number(providerId) : undefined,
        context,
      });
      setMessages((m) => [...m, { role: "assistant", content: res.reply, provider: res.provider, fallback: res.used_fallback }]);
    } catch (e: any) {
      show(e.detail || "Request failed", "error");
      setMessages((m) => [...m, { role: "assistant", content: "⚠️ The request failed. Check the AI provider configuration." }]);
    } finally {
      setBusy(false);
    }
  };

  const activeContext = Object.entries(context).filter(([, v]) => v).length;
  const contextLabel = (key: string) =>
    key === "model_id" ? "Model" : key === "prediction_id" ? "Prediction" : "Scenario";

  const nameOf = (key: string, id?: number) => {
    if (!id) return "";
    if (key === "model_id") return models?.find((m) => m.id === id)?.name;
    if (key === "prediction_id") return `#${id}`;
    return scenarios?.find((s) => s.id === id)?.name;
  };

  return (
    <div className="mx-auto flex h-full max-w-[1100px] flex-col p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">AI Assistant</h1>
          <p className="mt-1 text-sm text-slate-500">
            Ask why a prediction was made, get recommendations, or compare scenarios — powered by your connected AI provider.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="bg-accent/10 text-accent-400 border border-accent/25">
            {(providers || []).filter((p) => p.enabled).length > 0 ? `${(providers || []).filter((p) => p.enabled).length} provider(s) connected` : "Local fallback engine active"}
          </Badge>
          {providers && providers.length > 0 && (
            <Select value={providerId} onChange={setProviderId} options={[{ value: "", label: "Default provider" }, ...providers.filter((p) => p.enabled).map((p) => ({ value: String(p.id), label: p.name }))]} className="w-48" />
          )}
        </div>
      </div>

      {/* Context attachment */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-base-700 bg-base-850/70 px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Link2 className="h-3.5 w-3.5" /> Context:
        </span>
        {(["model_id", "prediction_id", "scenario_id"] as const).map((key) => (
          <select
            key={key}
            className="input w-auto py-1 text-xs"
            value={context[key] ?? ""}
            onChange={(e) => setContext({ ...context, [key]: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">No {contextLabel(key)}</option>
            {key === "model_id" && models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            {key === "prediction_id" && predictions?.map((p) => <option key={p.id} value={p.id}>Prediction #{p.id} — {String(p.prediction)}</option>)}
            {key === "scenario_id" && scenarios?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        ))}
        {activeContext > 0 && (
          <span className="ml-auto text-[11px] text-slate-500">{activeContext} attached — the assistant sees this data</span>
        )}
      </div>

      {/* Messages */}
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-sky2 shadow-xl shadow-accent/25">
                <Bot className="h-7 w-7 text-white" />
              </div>
              <p className="text-sm font-semibold text-slate-300">How can I help you decide?</p>
              <p className="max-w-md text-xs text-slate-500">
                Attach a model, prediction or scenario above, then ask about it. Without a provider key the assistant uses the built-in explanation engine.
              </p>
              <div className="mt-2 flex max-w-lg flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-full border border-base-600 bg-base-900 px-3 py-1.5 text-[11px] text-slate-400 transition-all hover:border-accent/50 hover:text-white"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cx("flex gap-3", m.role === "user" ? "justify-end" : "justify-start")}>
              {m.role === "assistant" && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-sky2">
                  <Bot className="h-4 w-4 text-white" />
                </div>
              )}
              <div className={cx("max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed", m.role === "user" ? "rounded-br-sm bg-accent text-white" : "rounded-bl-sm border border-base-700 bg-base-900 text-slate-200")}>
                {m.role === "assistant" ? <div className="whitespace-pre-line">{m.content}</div> : m.content}
                {m.role === "assistant" && (m.provider || m.fallback) && (
                  <p className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
                    {m.fallback && <Badge className="bg-amber/10 text-amber border border-amber/25">local fallback</Badge>}
                    {m.provider && m.provider !== "local" && <span>via {m.provider}</span>}
                  </p>
                )}
              </div>
              {m.role === "user" && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-base-800">
                  <User className="h-4 w-4 text-slate-400" />
                </div>
              )}
            </motion.div>
          ))}
          {busy && (
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-sky2">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div className="flex gap-1 rounded-2xl border border-base-700 bg-base-900 px-4 py-3">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent-400" style={{ animationDelay: `${d * 0.15}s` }} />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-base-700/70 p-3">
          <div className="flex items-center gap-2 rounded-xl border border-base-600 bg-base-900/80 px-3 py-1.5 focus-within:border-accent/60">
            <Sparkles className="h-4 w-4 shrink-0 text-accent-400" />
            <input
              className="flex-1 bg-transparent py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
              placeholder="Ask about the attached prediction, model or scenario…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
            />
            <Button variant="subtle" disabled={!input.trim() || busy} onClick={() => send()} className="p-2">
              <CornerDownLeft className="h-4 w-4" />
            </Button>
          </div>
          <p className="mt-2 px-1 text-[10px] text-slate-600">
            Bring your own API key — connect providers under AI Integrations (admin only). Keys are encrypted at rest.
          </p>
        </div>
      </Card>
      {toast}
    </div>
  );
}
