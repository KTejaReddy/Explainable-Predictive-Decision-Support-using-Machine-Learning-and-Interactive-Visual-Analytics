import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Database, GitBranch, Play, Wand2 } from "lucide-react";
import { api } from "../lib/api";
import { Button, Card, CardHeader, EmptyState, Field, Select, Spinner, Toggle, useToast } from "../components/ui";
import { BarV, Heatmap, LineV } from "../components/charts";
import { cx, fmtNum } from "../lib/utils";

export default function Features() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [datasetId, setDatasetId] = useState<string>(params.get("dataset") || "");
  const [target, setTarget] = useState("");
  const [encoding, setEncoding] = useState("onehot");
  const [scaling, setScaling] = useState("standard");
  const [method, setMethod] = useState("variance");
  const [topK, setTopK] = useState(0);
  const [jobResult, setJobResult] = useState<any>(null);
  const [showCorr, setShowCorr] = useState(false);

  const { data: datasets } = useQuery<any[]>({ queryKey: ["datasets"], queryFn: () => api.get("/datasets") });
  const selected = datasets?.find((d) => String(d.id) === datasetId);

  const { data: columns } = useQuery<any[]>({
    queryKey: ["dataset-cols", datasetId],
    queryFn: async () => {
      const d = await api.get<any>(`/datasets/${datasetId}`);
      return (d.profile?.columns || []).filter((c: any) => c.type !== "datetime");
    },
    enabled: !!datasetId,
  });

  const { data: correlations } = useQuery<any>({
    queryKey: ["correlations", datasetId],
    queryFn: () => api.get(`/datasets/${datasetId}/correlations`),
    enabled: showCorr && !!datasetId,
  });

  const { data: distributions } = useQuery<any>({
    queryKey: ["distributions", datasetId],
    queryFn: () => api.get(`/datasets/${datasetId}/distributions`),
    enabled: showCorr && !!datasetId,
  });

  const run = useMutation({
    mutationFn: () =>
      api.post(`/datasets/${datasetId}/features`, {
        name: "feature-set",
        encoding,
        scaling,
        selection_method: method,
        select_top_k: topK,
        target_column: target || undefined,
        drop_columns: [],
      }),
    onSuccess: (res: any) => {
      setJobResult(res.result);
      show(`Feature engineering complete — ${res.result.n_engineered} engineered features`);
    },
    onError: (e: any) => show(e.detail || "Feature job failed", "error"),
  });

  const scoreColor = (s: number) => (s >= 0.7 ? "text-mint" : s >= 0.4 ? "text-amber" : "text-slate-400");

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Feature Engineering</h1>
        <p className="mt-1 text-sm text-slate-500">Encode, scale and select the features that drive your models.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Pipeline configuration" subtitle="Applied by the training engine too" />
          <div className="space-y-4 p-5">
            <Field label="Dataset">
              <select className="input" value={datasetId} onChange={(e) => { setDatasetId(e.target.value); setJobResult(null); }}>
                <option value="">Select a dataset…</option>
                {datasets?.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({fmtNum(d.row_count, 0)} rows)</option>
                ))}
              </select>
            </Field>
            <Field label="Target column" hint="Optional — powers mutual-information selection">
              <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">None</option>
                {columns?.map((c) => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Categorical encoding">
              <Select value={encoding} onChange={setEncoding} options={[
                { value: "onehot", label: "One-Hot Encoding" },
                { value: "label", label: "Label Encoding" },
                { value: "none", label: "Drop categoricals" },
              ]} />
            </Field>
            <Field label="Numeric scaling">
              <Select value={scaling} onChange={setScaling} options={[
                { value: "standard", label: "StandardScaler (z-score)" },
                { value: "minmax", label: "MinMaxScaler" },
                { value: "robust", label: "RobustScaler" },
                { value: "none", label: "No scaling" },
              ]} />
            </Field>
            <Field label="Selection method">
              <Select value={method} onChange={setMethod} options={[
                { value: "variance", label: "Variance threshold" },
                { value: "mutual_info", label: "Mutual information (target)" },
                { value: "correlation", label: "Correlation with target" },
              ]} />
            </Field>
            <Field label="Keep top K features" hint="0 = keep all">
              <input type="number" className="input" value={topK} min={0} onChange={(e) => setTopK(Number(e.target.value))} />
            </Field>
            <Button className="w-full" loading={run.isPending} disabled={!datasetId} onClick={() => run.mutate()} icon={<Play className="h-4 w-4" />}>
              Run feature pipeline
            </Button>
            <Toggle checked={showCorr} onChange={setShowCorr} label="Show correlations & distributions" />
          </div>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          {jobResult ? (
            <>
              <Card>
                <CardHeader title="Engineered feature set" subtitle={`${jobResult.n_engineered} transformed features · ${jobResult.encoding} · ${jobResult.scaling}`} />
                <div className="p-5">
                  <div className="mb-4 flex flex-wrap gap-1.5">
                    {jobResult.engineered_features.slice(0, 28).map((f: string) => (
                      <span key={f} className="rounded-md border border-base-600 bg-base-900 px-2 py-1 font-mono text-[11px] text-slate-300">
                        {f}
                      </span>
                    ))}
                    {jobResult.n_engineered > 28 && (
                      <span className="rounded-md bg-base-800 px-2 py-1 text-[11px] text-slate-500">+{jobResult.n_engineered - 28} more</span>
                    )}
                  </div>
                </div>
              </Card>
              <Card>
                <CardHeader title={`Feature ranking — ${method.replace("_", " ")}`} subtitle={`${jobResult.selection.selected_count} features ranked`} />
                <div className="p-5">
                  <BarV
                    data={jobResult.selection.top.map((s: any) => ({ name: s.feature.replace(/^(num|cat|lbl_\d+)__/, ""), score: s.score }))}
                    dataKey="score"
                    xKey="name"
                    color="#38bdf8"
                    height={Math.min(360, 40 + jobResult.selection.top.length * 22)}
                    horizontal
                  />
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <EmptyState
                icon={<Wand2 className="h-7 w-7" />}
                title="Run a feature pipeline"
                body="Configure encoding, scaling and selection on the left — you'll get an engineered feature ranking plus correlation analysis."
                action={
                  <Button variant="ghost" onClick={() => navigate("/datasets")}>Pick a dataset first</Button>
                }
              />
            </Card>
          )}

          {showCorr && correlations && (
            <Card>
              <CardHeader title="Correlation matrix" subtitle="Pearson correlation of numeric features" />
              <div className="p-5">
                <Heatmap matrix={correlations.matrix} columns={correlations.columns} />
              </div>
            </Card>
          )}

          {showCorr && distributions && (
            <div className="grid gap-6 lg:grid-cols-2">
              {distributions.numeric.slice(0, 4).map((d: any) => (
                <Card key={d.feature}>
                  <CardHeader title={d.feature} subtitle={`mean ${fmtNum(d.mean)} · std ${fmtNum(d.std)}`} />
                  <div className="p-4">
                    <BarV
                      data={d.bins.slice(0, -1).map((b: number, i: number) => ({ name: b.toFixed(1), count: d.counts[i] }))}
                      dataKey="count"
                      xKey="name"
                      height={170}
                      color="#6366f1"
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
      {toast}
    </div>
  );
}
