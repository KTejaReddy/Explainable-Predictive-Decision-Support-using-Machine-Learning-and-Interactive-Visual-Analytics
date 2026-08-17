import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Droplets,
  Eraser,
  Play,
  Sparkles,
  Table2,
} from "lucide-react";
import { api } from "../lib/api";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Select, Spinner, Tabs, Table, Td, Toggle, useToast } from "../components/ui";
import { DistributionBars } from "../components/charts";
import { cx, fmtNum, gradeColor } from "../lib/utils";

interface Profile {
  quality_score: number;
  grade: string;
  duplicates: number;
  duplicate_pct: number;
  row_count: number;
  col_count: number;
  issues: { severity: string; column: string; message: string }[];
  columns: any[];
}

export default function DatasetDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [tab, setTab] = useState("overview");
  const [fillMissing, setFillMissing] = useState("median");
  const [clipOutliers, setClipOutliers] = useState(true);
  const [dropDuplicates, setDropDuplicates] = useState(true);
  const [dropHighMissing, setDropHighMissing] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [rowsTotal, setRowsTotal] = useState(0);

  const { data: ds, isLoading } = useQuery<any>({
    queryKey: ["dataset", id],
    queryFn: () => api.get(`/datasets/${id}`),
  });

  const loadRows = async (limit = 50) => {
    const r = await api.get<{ rows: any[]; total: number }>(`/datasets/${id!}/rows?limit=${limit}`);
    setRows(r.rows);
    setRowsTotal(r.total);
  };

  React.useEffect(() => {
    if (tab === "data" && !rows.length) loadRows();
  }, [tab]);

  const clean = useMutation({
    mutationFn: (): Promise<any> =>
      api.post(`/datasets/${id!}/clean`, {
        drop_duplicates: dropDuplicates,
        fill_missing: fillMissing,
        drop_high_missing_pct: dropHighMissing ? 50 : 100,
        clip_outliers: clipOutliers,
        outlier_method: "iqr",
      }),
    onSuccess: (res: any) => {
      show(`Cleaning applied — ${Math.abs(res.report.row_delta)} rows affected`);
      qc.invalidateQueries({ queryKey: ["dataset", id] });
      setRows([]);
    },
    onError: (e: any) => show(e.detail || "Cleaning failed", "error"),
  });

  const profile: Profile | null = ds?.profile || null;
  const columns = profile?.columns || [];

  const cleanFeatureNames = useMemo(() => {
    // map engineered num__/cat__ back to readable names
    return (name: string) => name.replace(/^(num|cat|lbl_\d+)__/, "");
  }, []);

  if (isLoading || !ds) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner label="Loading dataset…" />
      </div>
    );
  }

  const issueCount = profile?.issues?.length || 0;

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 p-6">
      <button onClick={() => navigate("/datasets")} className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> All datasets
      </button>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky2/30 to-accent/30 text-sky2">
            <Database className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{ds.name}</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {fmtNum(ds.row_count, 0)} rows · {ds.col_count} columns · {ds.file_format.toUpperCase()} · target: {ds.target_column || "not set"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className={cx("text-3xl font-extrabold", gradeColor(profile?.grade || "D"))}>{profile?.quality_score ?? "—"}</p>
            <p className="text-[10px] uppercase tracking-widest text-slate-500">Quality score</p>
          </div>
          <Badge className={profile?.grade === "A" ? "bg-mint/10 text-mint border border-mint/25" : profile?.grade === "B" ? "bg-sky2/10 text-sky2 border border-sky2/25" : "bg-amber/10 text-amber border border-amber/25"}>
            Grade {profile?.grade}
          </Badge>
        </div>
      </div>

      <Tabs
        tabs={[
          { key: "overview", label: "Overview", icon: <Database className="h-3.5 w-3.5" /> },
          { key: "quality", label: `Data Quality${issueCount ? ` (${issueCount})` : ""}`, icon: <AlertTriangle className="h-3.5 w-3.5" /> },
          { key: "data", label: "Sample Data", icon: <Table2 className="h-3.5 w-3.5" /> },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Column profiles" subtitle="Types, missing values, outliers & distributions" />
            <div className="max-h-[520px] overflow-y-auto p-2">
              <Table headers={["Column", "Type", "Missing", "Outliers", "Unique", "Range / top"]}>
                {columns.map((c) => (
                  <tr key={c.name} className="border-b border-base-700/40 hover:bg-base-800/40">
                    <Td className="font-semibold text-slate-200">{c.name}</Td>
                    <Td>
                      <Badge className={c.is_numeric ? "bg-sky2/10 text-sky2" : c.is_datetime ? "bg-amber/10 text-amber" : "bg-accent/10 text-accent-400"}>
                        {c.type}
                      </Badge>
                    </Td>
                    <Td className={cx("font-mono text-xs", c.missing_pct > 20 ? "text-coral" : c.missing_pct > 0 ? "text-amber" : "text-mint")}>
                      {c.missing_pct}%
                    </Td>
                    <Td className={cx("font-mono text-xs", c.outlier_pct > 5 ? "text-amber" : "text-slate-400")}>{c.outlier_pct}%</Td>
                    <Td mono>{c.unique}</Td>
                    <Td className="text-xs text-slate-400">
                      {c.is_numeric ? `${fmtNum(c.min)} … ${fmtNum(c.max)}` : c.top_values?.slice(0, 2).map((t: any) => t.value).join(", ") || "—"}
                    </Td>
                  </tr>
                ))}
              </Table>
            </div>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader title="Distributions" subtitle="Top categorical values" />
              <div className="grid gap-5 p-5 sm:grid-cols-2">
                {profile?.columns
                  .filter((c) => c.type === "categorical" && c.top_values?.length)
                  .slice(0, 6)
                  .map((c) => (
                    <div key={c.name}>
                      <p className="mb-2 text-xs font-semibold text-slate-400">{c.name}</p>
                      <DistributionBars values={c.top_values.map((t: any) => ({ label: t.value, count: t.count }))} />
                    </div>
                  ))}
              </div>
            </Card>
            <Card>
              <CardHeader title="Next steps" subtitle="From data to decision" />
              <div className="space-y-2.5 p-5">
                {[
                  { label: "1. Fix quality issues", desc: `${issueCount} issues found`, path: "quality", act: () => setTab("quality") },
                  { label: "2. Engineer features", desc: "Encoding, scaling, selection", path: "features", act: () => navigate(`/features?dataset=${ds.id}`) },
                  { label: "3. Train a model", desc: "Pick a target column", path: "training", act: () => navigate(`/training?dataset=${ds.id}`) },
                ].map((s) => (
                  <button key={s.label} onClick={s.act} className="card card-hover flex w-full items-center gap-3 p-3.5 text-left">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent-400">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-white">{s.label}</p>
                      <p className="text-[11px] text-slate-500">{s.desc}</p>
                    </div>
                    <Play className="h-4 w-4 text-slate-600" />
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "quality" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Detected issues" subtitle="Auto-flagged by the data quality engine" action={<Badge className="bg-coral/10 text-coral border border-coral/25">{issueCount} issues</Badge>} />
            <div className="divide-y divide-base-700/60">
              {profile?.issues?.length === 0 && (
                <p className="p-5 text-sm text-mint">✓ Dataset looks clean. No quality issues detected.</p>
              )}
              {profile?.issues?.map((iss, i) => (
                <motion.div key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.04 }} className="flex items-start gap-3 px-4 py-3">
                  <AlertTriangle className={cx("mt-0.5 h-4 w-4 shrink-0", iss.severity === "high" ? "text-coral" : iss.severity === "medium" ? "text-amber" : "text-sky2")} />
                  <div>
                    <p className="text-sm text-slate-300">{iss.message}</p>
                    {iss.column && <p className="font-mono text-[11px] text-slate-600">column: {iss.column}</p>}
                  </div>
                </motion.div>
              ))}
            </div>
            <div className="border-t border-base-700/60 p-4 text-xs text-slate-500">
              {fmtNum(profile?.duplicates, 0)} duplicate rows ({profile?.duplicate_pct}%) detected.
            </div>
          </Card>

          <Card>
            <CardHeader title="Cleaning pipeline" subtitle="Apply automated data preparation" />
            <div className="space-y-5 p-5">
              <Field label="Missing values strategy">
                <Select
                  value={fillMissing}
                  onChange={setFillMissing}
                  options={[
                    { value: "median", label: "Median imputation (numeric)" },
                    { value: "mean", label: "Mean imputation" },
                    { value: "mode", label: "Mode imputation" },
                    { value: "drop", label: "Drop rows with missing values" },
                    { value: "none", label: "Leave as-is" },
                  ]}
                />
              </Field>
              <div className="space-y-2.5 rounded-lg bg-base-900/60 p-4">
                <Toggle checked={dropDuplicates} onChange={setDropDuplicates} label="Remove duplicate rows" />
                <Toggle checked={clipOutliers} onChange={setClipOutliers} label="Clip outliers (IQR method)" />
                <Toggle checked={dropHighMissing} onChange={setDropHighMissing} label="Drop columns with >50% missing" />
              </div>
              <Button className="w-full" loading={clean.isPending} onClick={() => clean.mutate()} icon={<Eraser className="h-4 w-4" />}>
                Run cleaning pipeline
              </Button>
              {clean.data && (
                <Alert kind="success">
                  Done — {Math.abs(clean.data.report.row_delta)} rows removed, quality score now{" "}
                  <span className="font-bold">{clean.data.report.after.quality_score}</span>
                </Alert>
              )}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg bg-base-900/60 p-3 text-center">
                  <p className="text-xs text-slate-500">Missing (avg)</p>
                  <p className="text-lg font-bold text-white">
                    {profile?.columns?.length ? (profile.columns.reduce((a: number, c: any) => a + c.missing_pct, 0) / profile.columns.length).toFixed(1) : "—"}%
                  </p>
                </div>
                <div className="rounded-lg bg-base-900/60 p-3 text-center">
                  <p className="text-xs text-slate-500">Outliers (avg)</p>
                  <p className="text-lg font-bold text-white">
                    {profile?.columns?.length ? (profile.columns.reduce((a: number, c: any) => a + c.outlier_pct, 0) / profile.columns.length).toFixed(1) : "—"}%
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === "data" && (
        <Card>
          <CardHeader
            title={`Sample data (${fmtNum(rowsTotal, 0)} rows total)`}
            action={<Button variant="ghost" onClick={() => loadRows()}>Refresh</Button>}
          />
          <div className="max-h-[560px] overflow-auto">
            <Table headers={(ds.columns?.length ? ds.columns : Object.keys(rows[0] || {})).map((c: string) => cleanFeatureNames(String(c)))} empty="No rows">
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-base-700/40 hover:bg-base-800/40">
                  {Object.entries(r).map(([k, v], j) => (
                    <Td key={k} mono={typeof v === "number" || typeof v === "boolean"}>
                      {String(v ?? "—")}
                    </Td>
                  ))}
                </tr>
              ))}
            </Table>
          </div>
        </Card>
      )}
      {toast}
    </div>
  );
}
