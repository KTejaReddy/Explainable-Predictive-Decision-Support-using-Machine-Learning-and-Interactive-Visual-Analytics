import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Activity, Bot, KeyRound, Plus, Plug, PlugZap, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select, Spinner, Tabs, Table, Td, Toggle, useToast } from "../components/ui";
import { cx, timeAgo } from "../lib/utils";

const TYPE_COLORS: Record<string, string> = {
  openai: "bg-mint/15 text-mint",
  anthropic: "bg-amber/15 text-amber",
  gemini: "bg-sky2/15 text-sky2",
  groq: "bg-accent/15 text-accent-400",
  deepseek: "bg-coral/15 text-coral",
  openrouter: "bg-violet-500/15 text-violet-400",
  mistral: "bg-orange-500/15 text-orange-400",
  ollama: "bg-slate-500/15 text-slate-300",
  azure: "bg-blue-500/15 text-blue-400",
};

export default function Integrations() {
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [tab, setTab] = useState("providers");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ name: "", provider_type: "openai", base_url: "", api_key: "", model: "", is_default: false, enabled: true });
  const [testResult, setTestResult] = useState<any>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [promptForm, setPromptForm] = useState({ name: "", purpose: "general", template: "" });
  const [promptOpen, setPromptOpen] = useState(false);

  const { data: types } = useQuery<any[]>({ queryKey: ["provider-types"], queryFn: () => api.get("/ai/provider-types") });
  const { data: providers, isLoading } = useQuery<any[]>({ queryKey: ["providers"], queryFn: () => api.get("/ai/providers") });
  const { data: logs } = useQuery<any[]>({ queryKey: ["inference-logs"], queryFn: () => api.get("/ai/inference-logs") });
  const { data: prompts } = useQuery<any[]>({ queryKey: ["prompts"], queryFn: () => api.get("/ai/prompts") });

  const save = useMutation({
    mutationFn: () => (editing ? api.put(`/ai/providers/${editing.id}`, form) : api.post("/ai/providers", form)),
    onSuccess: () => {
      show(editing ? "Provider updated" : "Provider connected");
      setOpen(false);
      setEditing(null);
      setForm({ name: "", provider_type: "openai", base_url: "", api_key: "", model: "", is_default: false, enabled: true });
      qc.invalidateQueries({ queryKey: ["providers"] });
    },
    onError: (e: any) => show(e.detail || "Save failed", "error"),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/ai/providers/${id}`),
    onSuccess: () => {
      show("Provider removed");
      qc.invalidateQueries({ queryKey: ["providers"] });
    },
  });

  const test = async (p: any) => {
    setTestingId(p.id);
    setTestResult(null);
    try {
      const res = await api.post<any>(`/ai/providers/${p.id}/test`);
      setTestResult({ provider: p.name, ...res });
      qc.invalidateQueries({ queryKey: ["providers"] });
    } catch (e: any) {
      setTestResult({ provider: p.name, ok: false, error: e.detail || "Connection failed" });
    } finally {
      setTestingId(null);
    }
  };

  const addPrompt = useMutation({
    mutationFn: () => api.post("/ai/prompts", promptForm),
    onSuccess: () => {
      show("Prompt template saved");
      setPromptOpen(false);
      setPromptForm({ name: "", purpose: "general", template: "" });
      qc.invalidateQueries({ queryKey: ["prompts"] });
    },
  });

  const openEdit = (p: any) => {
    setEditing(p);
    setForm({ name: p.name, provider_type: p.provider_type, base_url: p.base_url, api_key: "", model: p.model, is_default: p.is_default, enabled: p.enabled });
    setOpen(true);
  };

  const selectedType = types?.find((t) => t.key === form.provider_type);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">AI Integrations</h1>
        <p className="mt-1 text-sm text-slate-500">Bring your own API keys — OpenAI, Claude, Gemini, Groq, DeepSeek, OpenRouter, Mistral, Ollama, Azure. Keys are encrypted at rest. Admin only.</p>
      </div>

      <Tabs
        tabs={[
          { key: "providers", label: "AI Providers", icon: <Plug className="h-3.5 w-3.5" /> },
          { key: "studio", label: "Prompt Studio", icon: <Bot className="h-3.5 w-3.5" /> },
          { key: "logs", label: "Inference Logs", icon: <Activity className="h-3.5 w-3.5" /> },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "providers" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => { setEditing(null); setForm({ name: "", provider_type: "openai", base_url: "", api_key: "", model: "", is_default: false, enabled: true }); setOpen(true); }} icon={<Plus className="h-4 w-4" />}>
              Connect provider
            </Button>
          </div>
          {isLoading ? (
            <Spinner />
          ) : !providers?.length ? (
            <Card>
              <EmptyState
                icon={<PlugZap className="h-7 w-7" />}
                title="No AI providers connected"
                body="Connect your own API key to power the AI Assistant. Without one, the built-in local explanation engine answers instead."
              />
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {providers.map((p, i) => (
                <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cx("card card-hover p-5", p.is_default && "border-accent/50")}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={cx("flex h-10 w-10 items-center justify-center rounded-xl", TYPE_COLORS[p.provider_type] || "bg-base-700 text-slate-300")}>
                        <Plug className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-bold text-white">{p.name}</p>
                        <p className="text-[11px] text-slate-500">{p.provider_type} · {p.model || "default model"}</p>
                      </div>
                    </div>
                    {p.is_default && <Badge className="bg-accent/15 text-accent-400 border border-accent/30">DEFAULT</Badge>}
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs text-slate-400">
                    <p className="flex justify-between"><span className="text-slate-600">Key</span><span className="font-mono text-slate-300">{p.has_key ? "•••••••• configured" : "no key set"}</span></p>
                    <p className="flex justify-between"><span className="text-slate-600">Endpoint</span><span className="max-w-[60%] truncate font-mono text-[10px]">{p.base_url || "default"}</span></p>
                    <p className="flex justify-between">
                      <span className="text-slate-600">Health</span>
                      <span className={cx("font-semibold", p.health_status === "ok" ? "text-mint" : p.health_status === "error" ? "text-coral" : "text-slate-400")}>
                        {p.health_status}
                      </span>
                    </p>
                  </div>

                  <div className="mt-4 flex gap-2">
                    <Button variant="ghost" className="flex-1 py-1.5 text-xs" loading={testingId === p.id} onClick={() => test(p)} icon={<PlugZap className="h-3.5 w-3.5" />}>
                      Test
                    </Button>
                    <Button variant="ghost" className="flex-1 py-1.5 text-xs" onClick={() => openEdit(p)}>Edit</Button>
                    <button onClick={() => remove.mutate(p.id)} className="rounded-lg border border-base-600 p-2 text-slate-600 hover:border-coral/40 hover:text-coral">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {testResult && (
            <Card className="border-accent/30">
              <CardHeader title={`Connection test — ${testResult.provider}`} action={<Badge className={testResult.ok ? "bg-mint/10 text-mint" : "bg-coral/10 text-coral"}>{testResult.ok ? "OK" : "FAILED"}</Badge>} />
              <div className="p-4 text-sm">
                {testResult.ok ? (
                  <>
                    <p className="text-mint">✓ Provider responded successfully ({testResult.latency_ms} ms).</p>
                    <p className="mt-1 text-xs text-slate-400">Reply: “{testResult.reply}” · model {testResult.model}</p>
                  </>
                ) : (
                  <Alert kind="error">{testResult.error}</Alert>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "studio" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setPromptOpen(true)} icon={<Plus className="h-4 w-4" />}>New template</Button>
          </div>
          <Card>
            <Table headers={["Name", "Purpose", "Template preview", ""]} empty="No prompt templates yet.">
              {prompts?.map((t) => (
                <tr key={t.id} className="hover:bg-base-800/40">
                  <Td className="font-semibold text-white">{t.name}</Td>
                  <Td><Badge className="bg-accent/10 text-accent-400 border border-accent/25">{t.purpose}</Badge></Td>
                  <Td className="max-w-md truncate font-mono text-xs text-slate-500">{t.template}</Td>
                  <Td>
                    <button onClick={async () => { await api.del(`/ai/prompts/${t.id}`); qc.invalidateQueries({ queryKey: ["prompts"] }); show("Template deleted"); }} className="rounded-md p-1.5 text-slate-600 hover:text-coral">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      {tab === "logs" && (
        <Card>
          <Table headers={["Provider", "Purpose", "Prompt", "Tokens", "Latency", "Status", "Time"]} empty="No inference calls yet — use the AI Assistant.">
            {logs?.slice(0, 30).map((l) => (
              <tr key={l.id} className="hover:bg-base-800/40">
                <Td className="font-semibold text-slate-200">{l.provider}</Td>
                <Td className="text-xs text-slate-500">{l.purpose}</Td>
                <Td className="max-w-sm truncate text-xs text-slate-400">{l.prompt_preview}</Td>
                <Td mono className="text-xs">↑{l.tokens_in} ↓{l.tokens_out}</Td>
                <Td mono className="text-xs">{l.latency_ms}ms</Td>
                <Td>
                  <Badge className={l.status === "ok" ? "bg-mint/10 text-mint" : "bg-amber/10 text-amber"}>{l.status}</Badge>
                </Td>
                <Td className="text-xs text-slate-500">{timeAgo(l.created_at)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {/* Provider modal */}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : "Connect AI provider"} wide>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. OpenAI Production" />
          </Field>
          <Field label="Provider type">
            <Select value={form.provider_type} onChange={(v) => {
              const t = types?.find((x) => x.key === v);
              setForm({ ...form, provider_type: v, base_url: t?.default_base_url || "", model: t?.default_model || "" });
            }} options={types?.map((t) => ({ value: t.key, label: t.label })) || []} />
          </Field>
          <Field label="API base URL" hint="Leave default for standard endpoints">
            <Input value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder={selectedType?.default_base_url || "https://api.openai.com/v1"} />
          </Field>
          <Field label="Model" hint="Provider default if left empty">
            <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder={selectedType?.default_model || "gpt-4o-mini"} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="API key" hint={editing ? "Leave empty to keep the existing (encrypted) key" : "Encrypted with Fernet before storage"}>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <Input type="password" value={form.api_key} onChange={(e) => setForm({ ...form, api_key: e.target.value })} className="pl-9 font-mono" placeholder={editing?.has_key ? "•••••••• (keep existing)" : "sk-…"} />
              </div>
            </Field>
          </div>
          <div className="flex items-center gap-6 sm:col-span-2">
            <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label="Enabled" />
            <Toggle checked={form.is_default} onChange={(v) => setForm({ ...form, is_default: v })} label="Set as default provider" />
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button loading={save.isPending} disabled={!form.name} onClick={() => save.mutate()}>{editing ? "Save changes" : "Connect provider"}</Button>
        </div>
      </Modal>

      {/* Prompt modal */}
      <Modal open={promptOpen} onClose={() => setPromptOpen(false)} title="New prompt template">
        <div className="space-y-4">
          <Field label="Template name">
            <Input value={promptForm.name} onChange={(e) => setPromptForm({ ...promptForm, name: e.target.value })} />
          </Field>
          <Field label="Purpose">
            <Select value={promptForm.purpose} onChange={(v) => setPromptForm({ ...promptForm, purpose: v })} options={[
              { value: "general", label: "General" },
              { value: "explain", label: "Explain prediction" },
              { value: "recommend", label: "Recommendations" },
              { value: "compare", label: "Compare scenarios" },
              { value: "summarize", label: "Summarise model" },
            ]} />
          </Field>
          <Field label="Template body" hint="Use {{variables}} for placeholders">
            <textarea className="input min-h-[140px] font-mono text-xs" value={promptForm.template} onChange={(e) => setPromptForm({ ...promptForm, template: e.target.value })} placeholder="Explain why {{feature}} drives the prediction {{outcome}}…" />
          </Field>
          <Button className="w-full" loading={addPrompt.isPending} disabled={!promptForm.name || !promptForm.template} onClick={() => addPrompt.mutate()}>
            Save template
          </Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
