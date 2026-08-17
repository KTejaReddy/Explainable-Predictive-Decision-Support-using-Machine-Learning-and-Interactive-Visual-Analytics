import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Plus, Rocket, Sparkles, Trash2, TrendingDown } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Spinner, Select, Tabs, Table, Td, useToast } from "../components/ui";
import { BarV, Confusion, ROC } from "../components/charts";
import { cx, fmtNum, timeAgo } from "../lib/utils";

export default function ModelDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useAuth();
  const { toast, show } = useToast();
  const [tab, setTab] = useState("metrics");
  const [ruleOpen, setRuleOpen] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleFeature, setRuleFeature] = useState("");
  const [ruleOp, setRuleOp] = useState(">");
  const [ruleValue, setRuleValue] = useState("");
  const [ruleAction, setRuleAction] = useState("");
  const [ruleRec, setRuleRec] = useState("");
  const [rulePriority, setRulePriority] = useState(60);

  const { data: m, isLoading } = useQuery<any>({
    queryKey: ["model", id],
    queryFn: () => api.get(`/models/${id}`),
  });

  const deploy = useMutation({
    mutationFn: () => api.post(`/models/${id}/deploy`),
    onSuccess: () => {
      show("Model deployed to production");
      qc.invalidateQueries({ queryKey: ["model", id] });
      qc.invalidateQueries({ queryKey: ["models"] });
    },
  });
  const deprecate = useMutation({
    mutationFn: () => api.post(`/models/${id}/deprecate`),
    onSuccess: () => {
      show("Model deprecated");
      qc.invalidateQueries({ queryKey: ["model", id] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/models/${id}`),
    onSuccess: () => {
      show("Model deleted");
      navigate("/registry");
    },
  });
  const addRule = useMutation({
    mutationFn: () =>
      api.post(`/models/${id}/rules`, {
        name: ruleName,
        condition: { feature: ruleFeature, op: ruleOp, value: ruleOp === "between" ? ruleValue.split(",").map((s) => Number(s.trim())) : isNaN(Number(ruleValue)) ? ruleValue : Number(ruleValue) },
        action: ruleAction,
        recommendation: ruleRec,
        priority: rulePriority,
        enabled: true,
      }),
    onSuccess: () => {
      show("Business rule added");
      setRuleOpen(false);
      setRuleName("");
      qc.invalidateQueries({ queryKey: ["model", id] });
    },
    onError: (e: any) => show(e.detail || "Failed to add rule", "error"),
  });

  if (isLoading || !m) return <div className="flex h-full items-center justify-center"><Spinner label="Loading model…" /></div>;

  const metrics = m.metrics || {};

  const primary = m.task_type === "classification" ? "f1" : "r2";
  const primaryVal = metrics[primary];

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 p-6">
      <Link to="/registry" className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> Model Registry
      </Link>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-sky2 text-white">
          <BarChart3 className="h-6 w-6" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{m.name}</h1>
            <Badge className="bg-base-700 text-slate-300">v{m.version}</Badge>
            {m.is_deployed && <Badge className="bg-mint/10 text-mint border border-mint/25">DEPLOYED</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            {m.algorithm} · {m.task_type} · {fmtNum(m.train_rows, 0)} train / {fmtNum(m.test_rows, 0)} test rows{m.dataset_name ? ` · dataset: ${m.dataset_name}` : ""} · trained {timeAgo(m.created_at)}
          </p>
        </div>
        <div className="flex gap-2">
          {can("predict.run") && (
            <Button onClick={() => navigate("/predict")} icon={<Sparkles className="h-4 w-4" />}>
              Predict
            </Button>
          )}
          {can("explain.view") && (
            <Button variant="ghost" onClick={() => navigate(`/explain?model=${m.id}`)}>Explain</Button>
          )}
          {m.status === "ready" && !m.is_deployed && can("models.deploy") && (
            <Button variant="success" loading={deploy.isPending} onClick={() => deploy.mutate()} icon={<Rocket className="h-4 w-4" />}>
              Deploy
            </Button>
          )}
          {m.is_deployed && can("models.delete") && (
            <Button variant="ghost" loading={deprecate.isPending} onClick={() => deprecate.mutate()} icon={<TrendingDown className="h-4 w-4" />}>
              Deprecate
            </Button>
          )}
          {can("models.delete") && (
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()} icon={<Trash2 className="h-4 w-4" />} />
          )}
        </div>
      </div>

      <Tabs
        tabs={[
          { key: "metrics", label: "Metrics" },
          { key: "features", label: "Features" },
          { key: "rules", label: `Business Rules (${m.rules?.length || 0})` },
          { key: "config", label: "Configuration" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "metrics" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Performance metrics" subtitle="Held-out test set" />
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
              {Object.entries(metrics)
                .filter(([k, v]) => typeof v === "number" && typeof v !== "object" && k !== "train_seconds")
                .map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-base-900/60 p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{k}</p>
                    <p className={cx("mt-1 font-mono text-xl font-extrabold", k === primary ? (primaryVal >= 0.8 ? "text-mint" : "text-amber") : "text-white")}>
                      {fmtNum(v as number, 4)}
                    </p>
                  </div>
                ))}
              {typeof metrics.train_seconds === "number" && (
                <div className="rounded-lg bg-base-900/60 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Train time</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-white">{metrics.train_seconds}s</p>
                </div>
              )}
            </div>
            {m.hpo?.enabled && m.hpo?.best_params && (
              <div className="border-t border-base-700/60 p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Optuna best params</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(m.hpo.best_params).map(([k, v]) => (
                    <span key={k} className="rounded-md bg-base-900 px-2 py-1 font-mono text-[11px] text-sky2">{k}={String(v)}</span>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {m.task_type === "classification" && metrics.roc_data && (
            <Card>
              <CardHeader title="ROC curve" subtitle={`AUC = ${metrics.roc_auc ?? "—"}`} />
              <div className="p-4">
                <ROC fpr={metrics.roc_data[0]} tpr={metrics.roc_data[1]} auc={metrics.roc_auc} />
              </div>
            </Card>
          )}

          {m.task_type === "classification" && metrics.confusion && (
            <Card className="lg:col-span-2">
              <CardHeader title="Confusion matrix" subtitle="Actual vs predicted on the test set" />
              <div className="p-5">
                <Confusion matrix={metrics.confusion.matrix} labels={metrics.confusion.labels} />
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "features" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title={`Input features (${m.feature_columns?.length || 0})`} subtitle="Raw features the model was trained on" />
            <div className="flex flex-wrap gap-1.5 p-5">
              {m.feature_columns?.map((f: string) => (
                <span key={f} className="rounded-md border border-base-600 bg-base-900 px-2 py-1 font-mono text-[11px] text-slate-300">{f}</span>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title={`Engineered dimensions (${m.engineered_columns?.length || 0})`} subtitle="Post-transform feature space" />
            <div className="flex flex-wrap gap-1.5 p-5">
              {m.engineered_columns?.slice(0, 60).map((f: string) => (
                <span key={f} className="rounded-md border border-base-700 bg-base-850 px-2 py-1 font-mono text-[10px] text-slate-400">{f}</span>
              ))}
              {(m.engineered_columns?.length || 0) > 60 && (
                <span className="rounded-md bg-base-800 px-2 py-1 text-[11px] text-slate-500">+{m.engineered_columns.length - 60} more</span>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "rules" && (
        <Card>
          <CardHeader
            title="Decision business rules"
            subtitle="Triggered on every prediction to shape recommendations & risk"
            action={can("models.train") ? (
              <Button onClick={() => setRuleOpen(true)} icon={<Plus className="h-4 w-4" />}>Add rule</Button>
            ) : undefined}
          />
          <Table headers={["Rule", "Condition", "Priority", "Action / recommendation", ""]} empty="No business rules yet — add one to steer decisions.">
            {m.rules?.map((r: any) => (
              <tr key={r.id} className="hover:bg-base-800/40">
                <Td className="font-semibold text-white">{r.name}</Td>
                <Td className="font-mono text-xs text-sky2">
                  {r.condition.feature} {r.condition.op} {Array.isArray(r.condition.value) ? r.condition.value.join(", ") : r.condition.value}
                </Td>
                <Td><Badge className={r.priority >= 80 ? "bg-coral/10 text-coral" : r.priority >= 60 ? "bg-amber/10 text-amber" : "bg-slate-500/10 text-slate-400"}>{r.priority}</Badge></Td>
                <Td className="text-xs text-slate-400">{r.action || r.recommendation || "—"}</Td>
                <Td>
                  {can("models.train") && (
                    <Button variant="subtle" className="text-[11px]" onClick={async () => { await api.del(`/models/rules/${r.id}`); qc.invalidateQueries({ queryKey: ["model", id] }); show("Rule removed"); }}>
                      Remove
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === "config" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Hyperparameters" />
            <div className="flex flex-wrap gap-1.5 p-5">
              {Object.entries(m.params || {}).filter(([k]) => k !== "automl").map(([k, v]) => (
                <span key={k} className="rounded-md bg-base-900 px-2 py-1 font-mono text-[11px] text-amber">{k}={String(v)}</span>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Training metadata" />
            <div className="space-y-2 p-5 text-sm">
              <p className="flex justify-between border-b border-base-700/50 pb-2"><span className="text-slate-500">Split</span><span className="font-mono text-xs text-slate-300">{m.split?.test_size * 100}% test</span></p>
              <p className="flex justify-between border-b border-base-700/50 pb-2"><span className="text-slate-500">AutoML</span><span className="font-mono text-xs text-slate-300">{m.automl ? "Yes" : "No"}</span></p>
              <p className="flex justify-between border-b border-base-700/50 pb-2"><span className="text-slate-500">HPO</span><span className="font-mono text-xs text-slate-300">{m.hpo?.enabled ? `Yes (${m.hpo.trials} trials)` : "No"}</span></p>
              <p className="flex justify-between border-b border-base-700/50 pb-2"><span className="text-slate-500">Excluded columns</span><span className="font-mono text-xs text-slate-300">{(m.params?.excluded || []).join(", ") || "—"}</span></p>
              <p className="flex justify-between"><span className="text-slate-500">Description</span><span className="text-xs text-slate-300">{m.description || "—"}</span></p>
            </div>
          </Card>
        </div>
      )}

      <Modal open={ruleOpen} onClose={() => setRuleOpen(false)} title="Add business rule">
        <div className="space-y-4">
          <Field label="Rule name">
            <Input value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="e.g. High-risk long-term customer" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Feature">
              <Select value={ruleFeature} onChange={setRuleFeature} options={m.feature_columns?.map((f: string) => ({ value: f, label: f })) || []} />
            </Field>
            <Field label="Operator">
              <Select value={ruleOp} onChange={setRuleOp} options={[
                { value: ">", label: ">" }, { value: ">=", label: "≥" }, { value: "<", label: "<" },
                { value: "<=", label: "≤" }, { value: "==", label: "=" }, { value: "!=", label: "≠" }, { value: "in", label: "in" },
              ]} />
            </Field>
            <Field label="Value">
              <Input value={ruleValue} onChange={(e) => setRuleValue(e.target.value)} placeholder="e.g. 24" />
            </Field>
          </div>
          <Field label="Action (optional)">
            <Input value={ruleAction} onChange={(e) => setRuleAction(e.target.value)} placeholder="e.g. Offer retention discount" />
          </Field>
          <Field label="Recommendation (optional)">
            <Input value={ruleRec} onChange={(e) => setRuleRec(e.target.value)} placeholder="e.g. Prioritise this customer for outreach" />
          </Field>
          <Field label="Priority (0–100)">
            <input type="range" min={0} max={100} value={rulePriority} onChange={(e) => setRulePriority(Number(e.target.value))} className="w-full accent-[#6366f1]" />
            <span className="font-mono text-xs text-slate-400">{rulePriority}</span>
          </Field>
          <Button className="w-full" loading={addRule.isPending} onClick={() => addRule.mutate()}>Add rule</Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
