import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Gauge as GaugeIcon, Lightbulb, Play, ShieldAlert, Sparkles, Table2 } from "lucide-react";
import { api } from "../lib/api";
import { Alert, Badge, Button, Card, CardHeader, Field, Gauge, Select, Spinner, useToast } from "../components/ui";
import { cx, fmtNum, fmtPct, riskColor } from "../lib/utils";

export default function Predict() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { toast, show } = useToast();
  const [modelId, setModelId] = useState(params.get("model") || "");
  const [datasetRow, setDatasetRow] = useState<string>("");
  const [inputs, setInputs] = useState<Record<string, any>>({});
  const [result, setResult] = useState<any>(null);
  const [predictions, setPredictions] = useState<any[]>([]);
  const [activePred, setActivePred] = useState(0);

  const { data: models } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });
  const model = models?.find((m) => String(m.id) === modelId);

  const { data: rowsData } = useQuery<any>({
    queryKey: ["rows", datasetRow],
    queryFn: async () => {
      const d = await api.get<any>(`/datasets/${datasetRow}/rows?limit=200`);
      return d;
    },
    enabled: !!datasetRow,
  });

  useEffect(() => {
    if (model?.feature_columns?.length) {
      setInputs((prev) => {
        const next: Record<string, any> = {};
        for (const f of model.feature_columns) next[f] = prev[f] ?? (typeof prev[f] === "number" ? prev[f] : "");
        return next;
      });
    }
  }, [modelId]);

  const isNumeric = (f: string) => {
    const v = inputs[f];
    if (!model?.feature_columns?.length) return false;
    return typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)));
  };

  const run = useMutation({
    mutationFn: (): Promise<any> => api.post("/models/predict", { model_id: Number(modelId), input_data: inputs, explain: true, source_dataset_id: datasetRow ? Number(datasetRow) : null }),
    onSuccess: (res: any) => {
      setPredictions(res.predictions);
      setActivePred(0);
      setResult(res);
    },
    onError: (e: any) => show(e.detail || "Prediction failed", "error"),
  });

  const pred = predictions[activePred];
  const probEntries = pred?.probabilities ? Object.entries(pred.probabilities).sort((a, b) => (b[1] as number) - (a[1] as number)) : [];
  const merged = pred?.explanation?.merged || [];

  const fillFromRow = (i: number) => {
    const row = rowsData.rows[i];
    if (!row || !model) return;
    const next: Record<string, any> = {};
    for (const f of model.feature_columns) next[f] = row[f] ?? "";
    setInputs(next);
    show(`Loaded row ${i + 1} into the input builder`);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Prediction Center</h1>
        <p className="mt-1 text-sm text-slate-500">Score any record, see confidence, understand why — and act on it.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* Input builder */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="Input builder"
            subtitle={model ? `${model.name} · ${model.algorithm}` : "Select a model first"}
            action={
              <Badge className="bg-accent/10 text-accent-400 border border-accent/25">
                {model?.feature_columns?.length || 0} features
              </Badge>
            }
          />
          <div className="space-y-4 p-5">
            <Field label="Model">
              <select className="input" value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <option value="">Select model…</option>
                {models?.filter((m) => m.status === "ready").map((m) => (
                  <option key={m.id} value={m.id}>{m.name} {m.is_deployed ? "●" : ""} ({m.task_type})</option>
                ))}
              </select>
            </Field>

            {model && (
              <>
                <Field label="Load sample row from dataset (optional)">
                  <div className="flex gap-2">
                    <select className="input" value={datasetRow} onChange={(e) => setDatasetRow(e.target.value)}>
                      <option value="">No dataset</option>
                      {models?.filter((mm) => mm.dataset_id).map((mm) => (
                        <option key={mm.dataset_id} value={mm.dataset_id}>{mm.dataset_name || `Dataset ${mm.dataset_id}`}</option>
                      ))}
                    </select>
                  </div>
                  {rowsData && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rowsData.rows.slice(0, 8).map((_: any, i: number) => (
                        <button key={i} onClick={() => fillFromRow(i)} className="rounded-md border border-base-600 px-2 py-1 text-[10px] text-slate-400 transition-colors hover:border-accent/50 hover:text-white">
                          Row {i + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>

                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                  {model.feature_columns.map((f: string) => {
                    const sample = rowsData?.rows?.[0]?.[f];
                    const v = inputs[f];
                    const numeric = typeof sample === "number" || (typeof v === "number") || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)));
                    return (
                      <Field key={f} label={f}>
                        <input
                          className="input font-mono text-xs"
                          value={inputs[f] ?? ""}
                          type={numeric ? "number" : "text"}
                          step="any"
                          placeholder={typeof sample === "number" ? String(sample) : sample !== undefined ? String(sample) : "value…"}
                          onChange={(e) => setInputs({ ...inputs, [f]: numeric ? Number(e.target.value) : e.target.value })}
                        />
                      </Field>
                    );
                  })}
                </div>

                <Button
                  className="w-full py-2.5"
                  loading={run.isPending}
                  disabled={!modelId || !Object.values(inputs).some((v) => v !== "" && v !== undefined && v !== null)}
                  onClick={() => run.mutate()}
                  icon={<Play className="h-4 w-4" />}
                >
                  Run prediction
                </Button>
              </>
            )}
            {!model && <p className="text-xs text-slate-500">Select a ready model to start scoring records.</p>}
          </div>
        </Card>

        {/* Results */}
        <div className="space-y-6 xl:col-span-3">
          {!pred && !run.isPending && (
            <Card>
              <CardHeader title="Prediction output" />
              <div className="p-10 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-base-800 text-slate-500">
                  <GaugeIcon className="h-7 w-7" />
                </div>
                <p className="text-sm font-semibold text-slate-300">Run a prediction to see the decision card</p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                  You'll get the predicted outcome, confidence gauge, class probabilities, SHAP/LIME feature contributions, risk score and ranked recommendations.
                </p>
              </div>
            </Card>
          )}

          {run.isPending && <Card><Spinner label="Computing prediction, SHAP & LIME explanations…" /></Card>}

          {pred && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="md:col-span-2 p-6">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">Predicted outcome</p>
                  <div className="mt-1 flex items-center gap-4">
                    <p className="text-4xl font-extrabold text-white">{String(pred.prediction)}</p>
                    <Badge className="bg-base-800 text-slate-400">{pred.task_type}</Badge>
                  </div>
                  <div className="mt-5 space-y-2">
                    {probEntries.map(([label, p]) => (
                      <div key={label} className="flex items-center gap-3">
                        <span className="w-20 text-xs font-semibold text-slate-400">{label}</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-base-700">
                          <motion.div
                            className={cx("h-full rounded-full", label === String(pred.prediction) ? "bg-gradient-to-r from-accent to-sky2" : "bg-base-500")}
                            initial={{ width: 0 }}
                            animate={{ width: `${(p as number) * 100}%` }}
                            transition={{ duration: 0.6 }}
                          />
                        </div>
                        <span className="w-14 text-right font-mono text-xs text-slate-400">{fmtPct(p as number, 0)}</span>
                      </div>
                    ))}
                  </div>
                </Card>
                <Card className="flex flex-col items-center justify-center p-6">
                  <Gauge value={pred.confidence} label="confidence" />
                  <p className="mt-2 text-xs text-slate-500">
                    {pred.confidence >= 0.8 ? "High confidence — decision supported" : pred.confidence >= 0.6 ? "Moderate confidence — verify inputs" : "Low confidence — validate before acting"}
                  </p>
                </Card>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-amber" />
                    <p className="text-sm font-bold text-white">Risk assessment</p>
                  </div>
                  <div className="mt-3 flex items-center gap-4">
                    <p className={cx("text-4xl font-extrabold", riskColor(pred.risk?.level))}>{pred.risk?.score ?? "—"}</p>
                    <div>
                      <Badge className={cx("border", pred.risk?.level === "Low" ? "bg-mint/10 text-mint border-mint/25" : pred.risk?.level === "Medium" ? "bg-amber/10 text-amber border-amber/25" : "bg-coral/10 text-coral border-coral/25")}>
                        {pred.risk?.level}
                      </Badge>
                      <p className="mt-1 text-[11px] text-slate-500">{pred.risk?.reasons?.length || 0} contributing factors</p>
                    </div>
                  </div>
                  {pred.risk?.reasons?.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-slate-400">
                      {pred.risk.reasons.map((r: string, i: number) => (
                        <li key={i} className="flex gap-1.5"><span className="text-amber">•</span>{r}</li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-mint" />
                    <p className="text-sm font-bold text-white">Recommendations</p>
                  </div>
                  <div className="mt-3 space-y-2">
                    {pred.recommendations?.slice(0, 4).map((r: any, i: number) => (
                      <div key={i} className="rounded-lg bg-base-900/60 p-2.5">
                        <p className="text-xs font-bold text-slate-200">{r.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{r.detail}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <Card className="mt-4">
                <CardHeader
                  title="Feature contributions — why this prediction"
                  subtitle="SHAP values merged with LIME local explanations"
                  action={
                    <Button variant="ghost" className="text-xs" onClick={() => navigate(`/explain?model=${modelId}&prediction=${pred.record_id}`)}>
                      Full explainability <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  }
                />
                <div className="grid gap-3 p-5 sm:grid-cols-2">
                  {merged.slice(0, 8).map((c: any, i: number) => {
                    const v = c.value;
                    const pct = Math.min(100, Math.abs(v) * 400);
                    return (
                      <div key={i} className="rounded-lg bg-base-900/60 p-3">
                        <div className="flex items-center justify-between">
                          <p className="truncate font-mono text-xs text-slate-300">{c.feature}</p>
                          <span className={cx("font-mono text-xs font-bold", v >= 0 ? "text-mint" : "text-coral")}>{v >= 0 ? "+" : ""}{fmtNum(v, 4)}</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-base-700">
                          <motion.div
                            className={cx("h-full rounded-full", v >= 0 ? "bg-mint" : "bg-coral")}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.5, delay: i * 0.05 }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {pred.summary && (
                  <div className="border-t border-base-700/60 px-5 py-4">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Plain-language explanation</p>
                    <div className="whitespace-pre-line text-sm leading-relaxed text-slate-300">
                      {pred.summary.split("\n\n").map((para: string, i: number) => (
                        <p key={i} className="mb-1">
                          {para.split(/(\*\*.*?\*\*|\*.*?\*)/g).map((part, j) =>
                            part.startsWith("**") ? (
                              <strong key={j} className="font-bold text-white">{part.slice(2, -2)}</strong>
                            ) : part.startsWith("*") && part.endsWith("*") ? (
                              <em key={j} className="text-sky2 not-italic">{part.slice(1, -1)}</em>
                            ) : (
                              <React.Fragment key={j}>{part}</React.Fragment>
                            )
                          )}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </Card>

              {predictions.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {predictions.map((_, i) => (
                    <button key={i} onClick={() => setActivePred(i)} className={cx("rounded-md px-3 py-1 text-xs font-semibold", i === activePred ? "bg-accent text-white" : "bg-base-800 text-slate-400 hover:text-white")}>
                      #{i + 1}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>
      {toast}
    </div>
  );
}
