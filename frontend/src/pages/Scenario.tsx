import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, ArrowLeftRight, DollarSign, Play, Save, Sliders, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Select, Spinner, Table, Td, useToast } from "../components/ui";
import { LineV, BarV } from "../components/charts";
import { cx, fmtMoney, fmtNum, fmtPct } from "../lib/utils";

export default function Scenario() {
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [modelId, setModelId] = useState("");
  const [datasetRow, setDatasetRow] = useState("");
  const [baseInput, setBaseInput] = useState<Record<string, any>>({});
  const [changes, setChanges] = useState<Record<string, any>>({});
  const [name, setName] = useState("Untitled scenario");
  const [positiveValue, setPositiveValue] = useState(1000);
  const [negativeCost, setNegativeCost] = useState(500);
  const [unitValue, setUnitValue] = useState<number | null>(null);
  const [population, setPopulation] = useState(1000);
  const [positiveClass, setPositiveClass] = useState("");
  const [result, setResult] = useState<any>(null);
  const [simulating, setSimulating] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareResult, setCompareResult] = useState<any[]>([]);

  const { data: models } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });
  const model = models?.find((m) => String(m.id) === modelId);
  const { data: scenarios } = useQuery<any[]>({ queryKey: ["scenarios"], queryFn: () => api.get("/scenarios") });
  const { data: rowsData } = useQuery<any>({
    queryKey: ["scn-rows", datasetRow],
    queryFn: async () => {
      const d = await api.get<any>(`/datasets/${datasetRow}/rows?limit=500`);
      return d;
    },
    enabled: !!datasetRow,
  });

  useEffect(() => {
    if (model?.feature_columns?.length) {
      setBaseInput((prev) => {
        const next: Record<string, any> = {};
        for (const f of model.feature_columns) next[f] = prev[f] ?? "";
        return next;
      });
    }
    if (model?.task_type === "classification" && model?.classes?.length) {
      setPositiveClass((prev) => prev || model.classes.find((c: string) => c === "No") || model.classes[0]);
    }
  }, [modelId]);

  const isRegression = model?.task_type === "regression";

  const simulate = useMutation({
    mutationFn: () =>
      api.post("/scenarios/simulate", {
        model_id: Number(modelId),
        base_input: baseInput,
        changes,
        name,
        positive_value: positiveValue,
        negative_cost: negativeCost,
        unit_value: unitValue,
        population_size: population,
        positive_class: positiveClass || undefined,
      }),
    onSuccess: (res: any) => {
      setResult(res.result);
      show("Scenario simulated");
      qc.invalidateQueries({ queryKey: ["scenarios"] });
    },
    onError: (e: any) => show(e.detail || "Simulation failed", "error"),
  });

  const runSim = () => {
    if (!modelId || !Object.values(baseInput).some((v) => v !== "")) {
      show("Select a model and load a base record first", "error");
      return;
    }
    simulate.mutate();
  };

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/scenarios/${id}`),
    onSuccess: () => {
      show("Scenario deleted");
      qc.invalidateQueries({ queryKey: ["scenarios"] });
    },
  });

  const loadRow = (i: number) => {
    const row = rowsData.rows[i];
    if (!row || !model) return;
    const next: Record<string, any> = {};
    for (const f of model.feature_columns) next[f] = row[f] ?? "";
    setBaseInput(next);
    setChanges({});
    setResult(null);
    show(`Base record loaded — row ${i + 1}`);
  };

  const doCompare = async () => {
    if (!compareIds.length) return;
    const res = await api.post<any>("/scenarios/compare", { scenario_ids: compareIds });
    setCompareResult(res.rows);
  };

  const displayValue = (v: any) => (v === "" || v === null || v === undefined ? "—" : String(v));

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Scenario Simulator</h1>
          <p className="mt-1 text-sm text-slate-500">Change inputs, watch the prediction move in real time, and quantify the business impact.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setCompareOpen(true)} icon={<ArrowLeftRight className="h-4 w-4" />}>
            Compare scenarios
          </Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Model & base record" subtitle="Start from a real record" />
          <div className="space-y-4 p-5">
            <Field label="Model">
              <select className="input" value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <option value="">Select model…</option>
                {models?.filter((m) => m.status === "ready").map((m) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.task_type})</option>
                ))}
              </select>
            </Field>
            {model && (
              <Field label="Base record from dataset">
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
                    {rowsData.rows.slice(0, 6).map((_: any, i: number) => (
                      <button key={i} onClick={() => loadRow(i)} className="rounded-md border border-base-600 px-2 py-1 text-[10px] text-slate-400 transition-colors hover:border-accent/50 hover:text-white">
                        Row {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </Field>
            )}
          </div>

          {model && (
            <div className="border-t border-base-700/60 p-5">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Scenario inputs — edit to simulate</p>
              <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
                {model.feature_columns.map((f: string) => {
                  const sample = rowsData?.rows?.[0]?.[f];
                  const bv = baseInput[f];
                  const numeric = typeof sample === "number" || (typeof bv === "number") || (typeof bv === "string" && bv.trim() !== "" && !isNaN(Number(bv)));
                  const current = changes[f] !== undefined ? changes[f] : baseInput[f];
                  const changed = changes[f] !== undefined;
                  return (
                    <div key={f} className={cx("rounded-lg p-2.5 transition-colors", changed ? "bg-accent/[0.07] border border-accent/20" : "bg-base-900/50 border border-transparent")}>
                      <div className="flex items-center justify-between">
                        <label className="truncate text-xs text-slate-400">{f}</label>
                        {changed && <Badge className="bg-accent/15 text-accent-400">modified</Badge>}
                      </div>
                      <input
                        className="input mt-1.5 font-mono text-xs"
                        type={numeric ? "number" : "text"}
                        step="any"
                        value={current ?? ""}
                        placeholder={typeof sample === "number" ? String(sample) : sample !== undefined ? String(sample) : "value"}
                        onChange={(e) => {
                          const v = numeric ? Number(e.target.value) : e.target.value;
                          if (v === baseInput[f] || e.target.value === String(baseInput[f])) {
                            const c = { ...changes };
                            delete c[f];
                            setChanges(c);
                          } else {
                            setChanges({ ...changes, [f]: v });
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3 border-t border-base-700/60 p-5">
            <Field label="Scenario name">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              {isRegression ? (
                <Field label="Value per unit">
                  <Input type="number" value={unitValue ?? ""} onChange={(e) => setUnitValue(Number(e.target.value))} />
                </Field>
              ) : (
                <>
                  <Field label="Positive outcome value">
                    <Input type="number" value={positiveValue} onChange={(e) => setPositiveValue(Number(e.target.value))} />
                  </Field>
                  <Field label="Negative outcome cost">
                    <Input type="number" value={negativeCost} onChange={(e) => setNegativeCost(Number(e.target.value))} />
                  </Field>
                </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Population size">
                <Input type="number" value={population} onChange={(e) => setPopulation(Number(e.target.value))} />
              </Field>
              {!isRegression && model?.classes?.length && (
                <Field label="Positive class">
                  <Select value={positiveClass} onChange={setPositiveClass} options={model.classes.map((c: string) => ({ value: c, label: c }))} />
                </Field>
              )}
            </div>
            <Button className="w-full py-2.5" loading={simulate.isPending} disabled={!modelId} onClick={runSim} icon={<Play className="h-4 w-4" />}>
              Simulate scenario
            </Button>
          </div>
        </Card>

        <div className="space-y-6 xl:col-span-3">
          {!result && !simulating && (
            <Card>
              <CardHeader title="Impact analysis" />
              <div className="p-10 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-base-800 text-slate-500">
                  <Sliders className="h-7 w-7" />
                </div>
                <p className="text-sm font-semibold text-slate-300">Run a simulation to see before/after and financial impact</p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                  The engine re-scores the record with your changes, then computes expected-value cost/benefit across the population.
                </p>
              </div>
            </Card>
          )}
          {simulating && <Card><Spinner label="Simulating scenario…" /></Card>}

          {result && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">Before</p>
                  <p className="mt-1 text-3xl font-extrabold text-white">{displayValue(result.before.prediction)}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <Badge className={result.before.confidence >= 0.8 ? "bg-mint/10 text-mint" : result.before.confidence >= 0.6 ? "bg-amber/10 text-amber" : "bg-coral/10 text-coral"}>
                      {fmtPct(result.before.confidence, 0)} confidence
                    </Badge>
                    {result.before.probabilities && (
                      <span className="text-[11px] text-slate-500">
                        {Object.entries(result.before.probabilities).map(([k, v]) => `${k} ${fmtPct(v as number, 0)}`).join(" · ")}
                      </span>
                    )}
                  </div>
                </Card>
                <Card className="p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">After</p>
                  <p className="mt-1 text-3xl font-extrabold text-white">{displayValue(result.after.prediction)}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <Badge className={result.after.confidence >= 0.8 ? "bg-mint/10 text-mint" : result.after.confidence >= 0.6 ? "bg-amber/10 text-amber" : "bg-coral/10 text-coral"}>
                      {fmtPct(result.after.confidence, 0)} confidence
                    </Badge>
                    {result.after.probabilities && (
                      <span className="text-[11px] text-slate-500">
                        {Object.entries(result.after.probabilities).map(([k, v]) => `${k} ${fmtPct(v as number, 0)}`).join(" · ")}
                      </span>
                    )}
                  </div>
                </Card>
              </div>

              <Card>
                <CardHeader
                  title="Estimated business impact"
                  subtitle={`${result.impact.kind === "probability-shift" ? "Expected-value shift on the positive class" : "Regression delta × unit value"} across ${fmtNum(result.impact.population_size, 0)} records`}
                  action={<DollarSign className="h-5 w-5 text-mint" />}
                />
                <div className="grid gap-4 p-5 sm:grid-cols-3">
                  <div className="rounded-xl bg-base-900/70 p-5 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Δ EV per record</p>
                    <p className={cx("mt-1 text-2xl font-extrabold", result.impact.delta_ev_per_record >= 0 ? "text-mint" : "text-coral")}>
                      {result.impact.delta_ev_per_record >= 0 ? "+" : ""}{fmtMoney(result.impact.delta_ev_per_record)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-base-900/70 p-5 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Probability shift</p>
                    <p className={cx("mt-1 text-2xl font-extrabold", result.impact.probability_shift >= 0 ? "text-mint" : "text-coral")}>
                      {result.impact.probability_shift >= 0 ? "+" : ""}{fmtPct(result.impact.probability_shift, 1)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-accent/10 border border-accent/30 p-5 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-accent-400">Total financial impact</p>
                    <p className={cx("mt-1 text-2xl font-extrabold", result.impact.total_financial_impact >= 0 ? "text-mint" : "text-coral")}>
                      {result.impact.total_financial_impact >= 0 ? "+" : ""}{fmtMoney(result.impact.total_financial_impact)}
                    </p>
                  </div>
                </div>
                <div className="px-5 pb-5">
                  <Button variant="success" className="w-full" icon={<Save className="h-4 w-4" />} onClick={() => show("Scenario saved to history")}>
                    Saved automatically — view in history below
                  </Button>
                </div>
              </Card>

              <Card>
                <CardHeader title="Saved scenarios" subtitle="Re-run, compare or delete" />
                <Table headers={["Name", "Model", "Before → After", "Δ EV/record", "Total impact", "Changed", ""]} empty="No scenarios yet">
                  {scenarios?.slice(0, 8).map((s) => (
                    <tr key={s.id} className="hover:bg-base-800/40">
                      <Td className="font-semibold text-white">{s.name}</Td>
                      <Td className="text-xs text-slate-500">{s.model_name}</Td>
                      <Td className="font-mono text-xs">
                        <span className="text-slate-400">{displayValue(s.result?.before?.prediction)}</span>
                        <ArrowRight className="mx-1 inline h-3 w-3 text-slate-600" />
                        <span className="font-bold text-white">{displayValue(s.result?.after?.prediction)}</span>
                      </Td>
                      <Td mono className={s.result?.impact?.delta_ev_per_record >= 0 ? "text-mint" : "text-coral"}>
                        {fmtMoney(s.result?.impact?.delta_ev_per_record)}
                      </Td>
                      <Td mono className={s.result?.impact?.total_financial_impact >= 0 ? "text-mint" : "text-coral"}>
                        {fmtMoney(s.result?.impact?.total_financial_impact)}
                      </Td>
                      <Td className="text-xs text-slate-500">{s.result?.changed_features?.length || 0} features</Td>
                      <Td>
                        <button onClick={() => remove.mutate(s.id)} className="rounded-md p-1.5 text-slate-600 hover:text-coral">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </Td>
                    </tr>
                  ))}
                </Table>
              </Card>
            </motion.div>
          )}
        </div>
      </div>

      {/* Compare modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setCompareOpen(false)}>
          <div className="card max-h-[85vh] w-full max-w-3xl overflow-y-auto border-base-600 p-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-base-700 px-5 py-4">
              <h3 className="text-sm font-bold text-white">Compare scenarios</h3>
              <button onClick={() => setCompareOpen(false)} className="text-slate-500 hover:text-white">✕</button>
            </div>
            <div className="p-5">
              <div className="mb-4 flex flex-wrap gap-2">
                {scenarios?.map((s) => {
                  const active = compareIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() => setCompareIds(active ? compareIds.filter((i) => i !== s.id) : [...compareIds, s.id])}
                      className={cx("rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all", active ? "border-accent bg-accent/15 text-white" : "border-base-600 bg-base-900 text-slate-400 hover:border-base-500")}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
              <Button disabled={compareIds.length < 2} onClick={doCompare} icon={<ArrowLeftRight className="h-4 w-4" />}>
                Compare
              </Button>
              {compareResult.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-base-700">
                        {["Scenario", "Outcome", "Confidence", "Δ EV", "Total impact"].map((h) => (
                          <th key={h} className="px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-700/60">
                      {compareResult.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 text-sm font-semibold text-white">{r.name}</td>
                          <td className="px-3 py-2 font-mono text-xs">{String(r.before)} → <span className="font-bold text-white">{String(r.after)}</span></td>
                          <td className="px-3 py-2 font-mono text-xs">{fmtPct(r.confidence_before, 0)} → {fmtPct(r.confidence_after, 0)}</td>
                          <td className="px-3 py-2 font-mono text-xs text-mint">{fmtMoney(r.delta_ev)}</td>
                          <td className="px-3 py-2 font-mono text-xs text-mint">{fmtMoney(r.total_impact)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {toast}
    </div>
  );
}
