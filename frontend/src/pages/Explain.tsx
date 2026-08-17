import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Eye, GitBranch, History, Play } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Select, Spinner, Tabs, useToast } from "../components/ui";
import { BarV, Beeswarm, PDPChart } from "../components/charts";
import { cx, fmtNum, timeAgo } from "../lib/utils";

export default function Explain() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { toast, show } = useToast();
  const [modelId, setModelId] = useState(params.get("model") || "");
  const [tab, setTab] = useState(params.get("prediction") ? "local" : "global");
  const [feature, setFeature] = useState("");
  const [pdpResult, setPdpResult] = useState<any>(null);
  const [pdpLoading, setPdpLoading] = useState(false);
  const [localRow, setLocalRow] = useState<Record<string, any>>({});
  const [localResult, setLocalResult] = useState<any>(null);
  const [localLoading, setLocalLoading] = useState(false);

  const { data: models } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });
  const { data: global, isLoading: globalLoading } = useQuery<any>({
    queryKey: ["global-explain", modelId],
    queryFn: () => api.get(`/models/${modelId}/explain/global`),
    enabled: !!modelId,
  });
  const { data: predictions } = useQuery<any[]>({ queryKey: ["predictions"], queryFn: () => api.get("/predictions?limit=50") });

  const model = models?.find((m) => String(m.id) === modelId);

  useEffect(() => {
    if (model?.feature_columns?.length) {
      setFeature((prev) => prev || model.feature_columns[0]);
      setLocalRow((prev) => {
        const next: Record<string, any> = {};
        for (const f of model.feature_columns) next[f] = prev[f] ?? "";
        return next;
      });
    }
  }, [modelId]);

  const loadPdp = async () => {
    if (!modelId || !feature) return;
    setPdpLoading(true);
    try {
      const res = await api.post(`/models/${modelId}/explain/pdp`, { model_id: Number(modelId), feature, grid_points: 18, ice: true });
      setPdpResult(res);
    } catch (e: any) {
      show(e.detail || "PDP failed", "error");
    } finally {
      setPdpLoading(false);
    }
  };

  const runLocal = async () => {
    if (!modelId) return;
    setLocalLoading(true);
    try {
      const res = await api.post(`/models/${modelId}/explain/local`, { model_id: Number(modelId), input_data: localRow });
      setLocalResult(res);
    } catch (e: any) {
      show(e.detail || "Local explanation failed", "error");
    } finally {
      setLocalLoading(false);
    }
  };

  const usePrediction = async (pid: number) => {
    try {
      const p = await api.get<any>(`/predictions/${pid}`);
      if (model && p.model?.id === model.id) {
        const next: Record<string, any> = {};
        for (const f of model.feature_columns) next[f] = p.input_data?.[f] ?? "";
        setLocalRow(next);
        setLocalResult(p.explanation);
        setTab("local");
        show("Loaded prediction inputs & explanation");
      } else {
        show("That prediction belongs to a different model", "error");
      }
    } catch {
      show("Could not load prediction", "error");
    }
  };

  const cleanName = (n: string) => n.replace(/^(num|cat|lbl_\d+)__/, "");

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Explainable AI Center</h1>
          <p className="mt-1 text-sm text-slate-500">SHAP · LIME · Partial dependence · ICE — understand every model and every prediction.</p>
        </div>
        <div className="w-72">
          <Field label="Model">
            <select className="input" value={modelId} onChange={(e) => setModelId(e.target.value)}>
              <option value="">Select model…</option>
              {models?.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.task_type})</option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {!modelId ? (
        <Card>
          <EmptyState icon={<Eye className="h-7 w-7" />} title="Select a model" body="Global explanations (SHAP importance, beeswarm) and local explanations (per-prediction) need a trained model." />
        </Card>
      ) : (
        <>
          <Tabs
            tabs={[
              { key: "global", label: "Global explanation", icon: <GitBranch className="h-3.5 w-3.5" /> },
              { key: "local", label: "Local explanation", icon: <Play className="h-3.5 w-3.5" /> },
              { key: "pdp", label: "PDP & ICE", icon: <ArrowRight className="h-3.5 w-3.5" /> },
              { key: "history", label: "Explanation history", icon: <History className="h-3.5 w-3.5" /> },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "global" && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader
                  title="Feature importance"
                  subtitle={`Method: ${global?.method === "shap" ? "SHAP (mean |value|)" : global?.method === "permutation" ? "Permutation importance" : "Model built-in"}`}
                  action={globalLoading ? <Spinner /> : <Badge className="bg-accent/10 text-accent-400 border border-accent/25">{global?.features?.length} features</Badge>}
                />
                <div className="p-5">
                  {globalLoading ? (
                    <Spinner label="Computing SHAP values…" />
                  ) : (
                    <BarV
                      data={(global?.features || []).slice(0, 18).map((f: any) => ({ name: cleanName(f.feature), importance: f.importance }))}
                      dataKey="importance"
                      xKey="name"
                      height={Math.max(260, Math.min(560, 30 + (global?.features?.slice(0, 18).length || 0) * 26))}
                      color="#a78bfa"
                      horizontal
                    />
                  )}
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="SHAP beeswarm"
                  subtitle="Each dot = one observation · colour = feature value"
                  action={<Badge className="bg-sky2/10 text-sky2 border border-sky2/25">SHAP</Badge>}
                />
                <div className="p-4">
                  {globalLoading ? (
                    <Spinner label="Building beeswarm…" />
                  ) : global?.beeswarm?.length ? (
                    <Beeswarm data={global.beeswarm} />
                  ) : (
                    <EmptyState title="Beeswarm unavailable" body="SHAP explainer could not be built for this model — built-in importances are shown instead." />
                  )}
                </div>
              </Card>
            </div>
          )}

          {tab === "local" && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader title="Input row" subtitle="Explain any single record" action={predictions?.length ? <Button variant="ghost" className="text-xs" onClick={() => setTab("history")}>From history</Button> : undefined} />
                <div className="max-h-[520px] space-y-2.5 overflow-y-auto p-5">
                  {model?.feature_columns?.map((f: string) => (
                    <div key={f} className="flex items-center gap-3">
                      <label className="w-44 shrink-0 truncate text-xs text-slate-400">{cleanName(f)}</label>
                      <input
                        className="input font-mono text-xs"
                        value={localRow[f] ?? ""}
                        onChange={(e) => setLocalRow({ ...localRow, [f]: isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value) })}
                      />
                    </div>
                  ))}
                  <Button className="mt-3 w-full" loading={localLoading} onClick={runLocal} icon={<Play className="h-4 w-4" />}>
                    Compute local explanation
                  </Button>
                </div>
              </Card>

              <Card>
                <CardHeader title="Local contributions" subtitle="SHAP + LIME for this record" />
                <div className="p-5">
                  {localLoading ? (
                    <Spinner label="Running SHAP & LIME…" />
                  ) : localResult ? (
                    <div className="space-y-5">
                      <div className="space-y-2">
                        {localResult.merged?.slice(0, 12).map((c: any, i: number) => (
                          <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="flex items-center gap-3">
                            <span className="w-44 truncate font-mono text-xs text-slate-300">{cleanName(c.feature)}</span>
                            <div className="relative h-5 flex-1">
                              <div className="absolute inset-y-0 left-1/2 w-px bg-base-600" />
                              {c.value >= 0 ? (
                                <motion.div
                                  className="absolute inset-y-0.5 left-1/2 rounded-r bg-gradient-to-r from-accent to-sky2"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(48, Math.abs(c.value) * 400)}%` }}
                                  transition={{ duration: 0.4, delay: i * 0.05 }}
                                />
                              ) : (
                                <motion.div
                                  className="absolute inset-y-0.5 right-1/2 rounded-l bg-gradient-to-l from-coral to-coral/60"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(48, Math.abs(c.value) * 400)}%` }}
                                  transition={{ duration: 0.4, delay: i * 0.05 }}
                                />
                              )}
                            </div>
                            <span className={cx("w-24 text-right font-mono text-xs font-bold", c.value >= 0 ? "text-mint" : "text-coral")}>
                              {c.value >= 0 ? "+" : ""}{fmtNum(c.value, 4)}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-3 border-t border-base-700/60 pt-4">
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">SHAP</p>
                          <Badge className={localResult.shap?.ok ? "bg-mint/10 text-mint" : "bg-coral/10 text-coral"}>{localResult.shap?.ok ? "computed" : "unavailable"}</Badge>
                          <p className="mt-1.5 text-[11px] text-slate-500">{localResult.shap?.contributions?.length || 0} contributions</p>
                        </div>
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">LIME surrogate</p>
                          <Badge className="bg-sky2/10 text-sky2">{localResult.lime?.contributions?.length || 0} contributions</Badge>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <EmptyState title="No local explanation yet" body="Fill the input row and compute contributions." />
                  )}
                </div>
              </Card>
            </div>
          )}

          {tab === "pdp" && (
            <Card>
              <CardHeader title="Partial dependence & ICE curves" subtitle="How the prediction responds to one feature" />
              <div className="grid gap-4 p-5 lg:grid-cols-4">
                <div className="lg:col-span-1">
                  <Field label="Feature">
                    <Select value={feature} onChange={(v) => { setFeature(v); setPdpResult(null); }} options={model?.feature_columns?.map((f: string) => ({ value: f, label: cleanName(f) })) || []} />
                  </Field>
                  <Button className="mt-3 w-full" loading={pdpLoading} onClick={loadPdp} icon={<Play className="h-4 w-4" />}>
                    Plot
                  </Button>
                </div>
                <div className="lg:col-span-3">
                  {pdpResult ? (
                    <>
                      <PDPChart pdp={pdpResult.pdp} ice={pdpResult.ice} />
                      <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-500">
                        <span className="flex items-center gap-1.5"><span className="h-1 w-6 rounded bg-[#6366f1]" /> Partial dependence (average)</span>
                        <span className="flex items-center gap-1.5"><span className="h-1 w-6 rounded bg-[#2b3350]" /> ICE (individual instances)</span>
                      </div>
                    </>
                  ) : (
                    <EmptyState title="Pick a feature to plot" body="PDP shows the average effect of a feature; ICE shows how individual records react." />
                  )}
                </div>
              </div>
            </Card>
          )}

          {tab === "history" && (
            <Card>
              <CardHeader title="Prediction & explanation history" subtitle="Re-run or load any past explanation" />
              <div className="divide-y divide-base-700/60">
                {!predictions?.length && <p className="p-5 text-xs text-slate-500">No predictions recorded yet.</p>}
                {predictions?.slice(0, 15).map((p) => (
                  <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white">
                        {String(p.prediction)}{" "}
                        <span className="ml-1 text-xs font-normal text-slate-500">· {p.model_name} ({p.model_algorithm})</span>
                      </p>
                      <p className="text-[11px] text-slate-500">{timeAgo(p.created_at)} · risk: {p.risk || "—"}</p>
                    </div>
                    <Badge className={p.confidence >= 0.8 ? "bg-mint/10 text-mint" : p.confidence >= 0.6 ? "bg-amber/10 text-amber" : "bg-coral/10 text-coral"}>
                      {fmtNum(p.confidence * 100, 0)}%
                    </Badge>
                    <Button variant="ghost" className="text-xs" onClick={() => usePrediction(p.id)} icon={<ArrowRight className="h-3.5 w-3.5" />}>
                      Load
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
      {toast}
    </div>
  );
}
