import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Cpu, Play, Rocket, Sparkles, Wand2 } from "lucide-react";
import { api } from "../lib/api";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Spinner, Toggle, useToast } from "../components/ui";
import { BarV, Confusion, ROC, LineV } from "../components/charts";
import { cx, fmtNum } from "../lib/utils";

interface Algorithm {
  key: string;
  label: string;
  tasks: string[];
  family: string;
}

export default function Training() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast, show } = useToast();

  const [datasetId, setDatasetId] = useState<string>(params.get("dataset") || "");
  const [target, setTarget] = useState("");
  const [taskType, setTaskType] = useState("auto");
  const [algorithm, setAlgorithm] = useState("auto");
  const [automl, setAutoml] = useState(true);
  const [hpo, setHpo] = useState(false);
  const [hpoTrials, setHpoTrials] = useState(15);
  const [testSize, setTestSize] = useState(0.2);
  const [modelName, setModelName] = useState("");
  const [result, setResult] = useState<any>(null);
  const [running, setRunning] = useState(false);

  const { data: datasets } = useQuery<any[]>({ queryKey: ["datasets"], queryFn: () => api.get("/datasets") });
  const { data: algorithms } = useQuery<Algorithm[]>({ queryKey: ["algorithms"], queryFn: () => api.get("/models/algorithms") });

  const { data: columns } = useQuery<any[]>({
    queryKey: ["ds-cols", datasetId],
    queryFn: async () => {
      const d = await api.get<any>(`/datasets/${datasetId}`);
      return d.profile?.columns || [];
    },
    enabled: !!datasetId,
  });

  const run = useMutation({
    mutationFn: () =>
      api.post("/models/train", {
        name: modelName,
        dataset_id: Number(datasetId),
        target_column: target,
        task_type: taskType,
        algorithm: automl ? "auto" : algorithm,
        candidates: [],
        test_size: testSize,
        random_state: 42,
        encoding: "onehot",
        scaling: "standard",
        hpo,
        hpo_trials: hpoTrials,
        description: `Trained via UI — ${automl ? "AutoML" : algorithm}${hpo ? " + HPO" : ""}`,
      }),
    onSuccess: (res: any) => {
      setRunning(false);
      show(`Model trained successfully (id ${res.model_id})`);
      qc.invalidateQueries({ queryKey: ["models"] });
      navigate(`/registry/${res.model_id}`);
    },
    onError: (e: any) => {
      setRunning(false);
      show(e.detail || "Training failed", "error");
    },
  });

  const start = () => {
    if (!datasetId || !target) {
      show("Select a dataset and target column", "error");
      return;
    }
    setRunning(true);
    run.mutate();
  };

  const taskOptions = [
    { value: "auto", label: "Auto-detect from data" },
    { value: "classification", label: "Classification" },
    { value: "regression", label: "Regression" },
  ];

  const effectiveTask = taskType !== "auto" ? taskType : undefined;
  const filteredAlgorithms = algorithms?.filter((a) => !effectiveTask || a.tasks.includes(effectiveTask)) || [];

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Model Training</h1>
        <p className="mt-1 text-sm text-slate-500">Train production models with AutoML, hyperparameter optimisation and full evaluation.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Training configuration" subtitle="Everything the engine needs" />
          <div className="space-y-4 p-5">
            <Field label="Dataset">
              <select className="input" value={datasetId} onChange={(e) => { setDatasetId(e.target.value); setTarget(""); setResult(null); }}>
                <option value="">Select a dataset…</option>
                {datasets?.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({fmtNum(d.row_count, 0)} rows)</option>
                ))}
              </select>
            </Field>
            <Field label="Target column">
              <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Select target…</option>
                {columns?.map((c) => (
                  <option key={c.name} value={c.name}>{c.name} <span className="text-slate-600">({c.type})</span></option>
                ))}
              </select>
            </Field>
            <Field label="Task type">
              <Select value={taskType} onChange={setTaskType} options={taskOptions} />
            </Field>

            <div className="rounded-lg bg-base-900/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent-400" />
                  <span className="text-sm font-semibold text-white">AutoML</span>
                </div>
                <Toggle checked={automl} onChange={setAutoml} />
              </div>
              {!automl ? (
                <Field label="Algorithm">
                  <Select
                    value={algorithm}
                    onChange={setAlgorithm}
                    options={filteredAlgorithms.map((a) => ({ value: a.key, label: `${a.label} (${a.family})` }))}
                  />
                </Field>
              ) : (
                <p className="text-[11px] text-slate-500">Tests multiple algorithms and picks the best by F1 / R².</p>
              )}
            </div>

            <div className="rounded-lg bg-base-900/60 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-amber" />
                  <span className="text-sm font-semibold text-white">Hyperparameter optimisation</span>
                </div>
                <Toggle checked={hpo} onChange={setHpo} />
              </div>
              {hpo && (
                <div className="mt-3">
                  <Field label="Optuna trials">
                    <Input type="number" value={hpoTrials} min={3} max={100} onChange={(e) => setHpoTrials(Number(e.target.value))} />
                  </Field>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Test split ratio">
                <Select
                  value={String(testSize)}
                  onChange={(v) => setTestSize(Number(v))}
                  options={[0.15, 0.2, 0.25, 0.3].map((v) => ({ value: String(v), label: `${Math.round(v * 100)}% test` }))}
                />
              </Field>
              <Field label="Model name (optional)">
                <Input value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="auto-generated" />
              </Field>
            </div>

            <Button className="w-full py-2.5" loading={running} disabled={running} onClick={start} icon={<Play className="h-4 w-4" />}>
              {running ? "Training…" : "Start training"}
            </Button>
            {running && (
              <div className="flex items-center gap-3 rounded-lg border border-accent/30 bg-accent/10 p-3 text-xs text-accent-400">
                <Spinner />
                <span>
                  {automl ? "Running AutoML trials…" : "Training model…"}
                  {hpo && " Running Optuna trials…"}
                </span>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader
              title="Available algorithms"
              subtitle="Supported by the training engine"
              action={<Badge className="bg-accent/10 text-accent-400 border border-accent/25">{algorithms?.length || 0} algorithms</Badge>}
            />
            <div className="grid gap-2 p-4 sm:grid-cols-2">
              {(filteredAlgorithms || []).map((a, i) => (
                <motion.div
                  key={a.key}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="flex items-center gap-3 rounded-lg border border-base-700 bg-base-900/50 p-3"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-base-800 text-sky2">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-white">{a.label}</p>
                    <p className="text-[10px] text-slate-500">{a.family} · {a.tasks.join(", ")}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="How it works" subtitle="Your models are reproducible & versioned" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              {[
                { n: "01", t: "Prepare", d: "Target encoding, one-hot categoricals, scaling and train/test split — handled automatically." },
                { n: "02", t: "Train", d: automl ? "AutoML evaluates candidate algorithms and Optuna tunes hyperparameters." : "Your chosen algorithm is trained with sensible defaults." },
                { n: "03", t: "Register", d: "Full metrics, ROC, confusion matrix, SHAP explainability and one-click deployment." },
              ].map((s) => (
                <div key={s.n} className="rounded-lg bg-base-900/60 p-4">
                  <p className="font-mono text-xs font-bold text-accent-400">{s.n}</p>
                  <p className="mt-1 text-sm font-bold text-white">{s.t}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{s.d}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
      {toast}
    </div>
  );
}
