import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartScatter, Database } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Card, CardHeader, EmptyState, Field, Select, Spinner } from "../components/ui";
import { BarV, DistributionBars, Heatmap, LineV, ScatterV } from "../components/charts";
import { fmtNum } from "../lib/utils";

export default function Analytics() {
  const [datasetId, setDatasetId] = useState("");
  const [scatterX, setScatterX] = useState("");
  const [scatterY, setScatterY] = useState("");

  const { data: datasets } = useQuery<any[]>({ queryKey: ["datasets"], queryFn: () => api.get("/datasets") });

  const { data: correlations } = useQuery<any>({
    queryKey: ["analytics-corr", datasetId],
    queryFn: () => api.get(`/datasets/${datasetId}/correlations`),
    enabled: !!datasetId,
  });
  const { data: distributions } = useQuery<any>({
    queryKey: ["analytics-dist", datasetId],
    queryFn: () => api.get(`/datasets/${datasetId}/distributions`),
    enabled: !!datasetId,
  });
  const { data: rowsData } = useQuery<any>({
    queryKey: ["analytics-rows", datasetId],
    queryFn: async () => {
      const d = await api.get<any>(`/datasets/${datasetId}/rows?limit=400`);
      return d;
    },
    enabled: !!datasetId,
  });

  const numericCols = useMemo(() => correlations?.columns || [], [correlations]);

  React.useEffect(() => {
    if (numericCols.length >= 2) {
      if (!scatterX || !numericCols.includes(scatterX)) setScatterX(numericCols[0]);
      if (!scatterY || !numericCols.includes(scatterY)) setScatterY(numericCols[1]);
    }
  }, [numericCols]);

  const scatterData = useMemo(() => {
    if (!rowsData || !scatterX || !scatterY) return [];
    return rowsData.rows
      .map((r: any) => ({ [scatterX]: r[scatterX], [scatterY]: r[scatterY] }))
      .filter((p: any) => typeof p[scatterX] === "number" && typeof p[scatterY] === "number");
  }, [rowsData, scatterX, scatterY]);

  const trendFeature = useMemo(() => {
    if (!distributions?.datetime?.length) return null;
    return distributions.datetime[0].feature;
  }, [distributions]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Visual Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">Explore relationships, distributions and trends in your data.</p>
        </div>
        <div className="w-72">
          <Field label="Dataset">
            <select className="input" value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
              <option value="">Select dataset…</option>
              {datasets?.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {!datasetId ? (
        <Card>
          <EmptyState icon={<ChartScatter className="h-7 w-7" />} title="Pick a dataset to explore" body="Correlation matrices, scatter plots, distributions and time-series trends will appear here." />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Correlation matrix" subtitle="Pearson correlation — numeric features" action={<Badge className="bg-sky2/10 text-sky2 border border-sky2/25">{numericCols.length} features</Badge>} />
              <div className="p-5">
                {correlations ? <Heatmap matrix={correlations.matrix} columns={correlations.columns} /> : <Spinner />}
              </div>
              {correlations?.top_pairs?.length > 0 && (
                <div className="border-t border-base-700/60 px-5 py-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Strongest relationships</p>
                  <div className="space-y-1">
                    {correlations.top_pairs.slice(0, 5).map((p: any, i: number) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <span className="w-40 truncate text-slate-400">{p.a} × {p.b}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-base-700">
                          <div className={p.correlation >= 0 ? "h-full bg-gradient-to-r from-accent to-sky2" : "h-full bg-gradient-to-r from-coral to-coral/50"} style={{ width: `${Math.abs(p.correlation) * 100}%` }} />
                        </div>
                        <span className="w-12 text-right font-mono text-slate-400">{p.correlation.toFixed(3)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader
                title="Feature scatter"
                subtitle="Two-dimensional relationship"
                action={
                  <div className="flex gap-2">
                    <Select value={scatterX} onChange={setScatterX} options={numericCols.map((c: string) => ({ value: c, label: c }))} className="w-36" />
                    <Select value={scatterY} onChange={setScatterY} options={numericCols.map((c: string) => ({ value: c, label: c }))} className="w-36" />
                  </div>
                }
              />
              <div className="p-4">
                {scatterData.length ? <ScatterV data={scatterData} xKey={scatterX} yKey={scatterY} height={320} /> : <Spinner label="Loading rows…" />}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Numeric distributions" subtitle="Histograms of each numeric feature" />
            <div className="grid gap-6 p-5 lg:grid-cols-2">
              {distributions?.numeric?.slice(0, 6).map((d: any) => (
                <div key={d.feature}>
                  <p className="mb-2 text-xs font-semibold text-slate-400">
                    {d.feature} <span className="ml-2 font-mono text-[10px] font-normal text-slate-600">μ={fmtNum(d.mean)} σ={fmtNum(d.std)}</span>
                  </p>
                  <BarV data={d.bins.slice(0, -1).map((b: number, i: number) => ({ name: b.toFixed(1), count: d.counts[i] }))} dataKey="count" xKey="name" height={180} color="#818cf8" />
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Categorical distributions" subtitle="Value counts" />
              <div className="grid gap-6 p-5 sm:grid-cols-2">
                {distributions?.categorical?.slice(0, 6).map((d: any) => (
                  <div key={d.feature}>
                    <p className="mb-2 text-xs font-semibold text-slate-400">{d.feature}</p>
                    <DistributionBars values={d.values.map((v: any) => ({ label: v.label, count: v.count }))} />
                  </div>
                ))}
              </div>
            </Card>

            {trendFeature && (
              <Card>
                <CardHeader title={`Time trend — ${trendFeature}`} subtitle="Range of the datetime feature" />
                <div className="p-5 text-sm text-slate-400">
                  <p>Min: <span className="font-mono text-slate-200">{distributions.datetime[0].min}</span></p>
                  <p className="mt-1">Max: <span className="font-mono text-slate-200">{distributions.datetime[0].max}</span></p>
                  <p className="mt-4 text-xs text-slate-500">
                    Time-series forecasting is available via the model trainer when a datetime column is present.
                  </p>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
