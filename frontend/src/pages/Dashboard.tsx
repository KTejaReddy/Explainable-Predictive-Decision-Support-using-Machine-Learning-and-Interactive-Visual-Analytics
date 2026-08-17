import React, { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Cpu,
  Database,
  FileText,
  GitBranch,
  Lightbulb,
  Rocket,
  Sliders,
  Sparkles,
  Target,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AreaV, BarV, LineV, Sparkline } from "../components/charts";
import { Badge, Button, Card, CardHeader, EmptyState, Gauge, StatCard } from "../components/ui";
import { cx, fmtNum, fmtPct, riskColor, timeAgo } from "../lib/utils";

interface Overview {
  kpis: Record<string, number>;
  deployed_model: any;
  top_features: { feature: string; importance: number }[];
  prediction_trend: { date: string; count: number }[];
  models_by_algorithm: { algorithm: string; count: number }[];
  model_metrics: { name: string; algorithm: string; metric: string; value: number }[];
  recent_predictions: any[];
  recent_scenarios: any[];
  recommendations: { title: string; detail: string; priority: number; confidence: number; prediction_id: number }[];
  datasets: any[];
  role: string;
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery<Overview>({
    queryKey: ["overview"],
    queryFn: () => api.get("/analytics/overview"),
  });

  const role = user?.role || "business_analyst";
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  if (isLoading || !data) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-base-600 border-t-accent" />
      </div>
    );
  }

  const k = data.kpis;

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent-400">{role.replace("_", " ")} workspace</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white">
          {greeting}, {user?.full_name?.split(" ")[0] || user?.username} 👋
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {role === "executive"
            ? "Your read-only decision cockpit — KPIs, recommendations and risk at a glance."
            : role === "data_scientist"
            ? "Build, evaluate and explain predictive models across your datasets."
            : role === "business_analyst"
            ? "Run predictions, simulate scenarios and produce reports."
            : "Full platform overview — data, models, decisions and integrations."}
        </p>
      </motion.div>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Datasets" value={k.datasets} icon={<Database className="h-5 w-5" />} delay={0} />
        <StatCard label="Models" value={k.models} icon={<Cpu className="h-5 w-5" />} accent="text-sky2" delay={0.05} />
        <StatCard label="Predictions" value={k.predictions} icon={<Sparkles className="h-5 w-5" />} accent="text-amber" delay={0.1} />
        <StatCard label="Scenarios" value={k.scenarios} icon={<Sliders className="h-5 w-5" />} accent="text-mint" delay={0.15} />
        <StatCard label="Deployed" value={k.deployed_models} icon={<Rocket className="h-5 w-5" />} accent="text-coral" delay={0.2} />
        <StatCard
          label="Avg confidence"
          value={fmtPct(k.avg_confidence)}
          icon={<Target className="h-5 w-5" />}
          accent="text-accent-400"
          delay={0.25}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Prediction trend */}
        <Card className="xl:col-span-2">
          <CardHeader title="Prediction activity" subtitle="Last 7 days" />
          <div className="p-4">
            <AreaV
              data={data.prediction_trend}
              keys={[{ key: "count", color: "#6366f1" }]}
              xKey="date"
              height={230}
            />
          </div>
        </Card>

        {/* Deployed model */}
        <Card>
          <CardHeader
            title="Production model"
            subtitle="Currently serving predictions"
            action={<Badge className="bg-accent/10 text-accent-400 border border-accent/30">DEPLOYED</Badge>}
          />
          <div className="p-5">
            {data.deployed_model ? (
              <>
                <p className="text-lg font-extrabold text-white">{data.deployed_model.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {data.deployed_model.algorithm} · {data.deployed_model.task_type}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {Object.entries(data.deployed_model.metrics || {})
                    .filter(([, v]) => typeof v === "number")
                    .slice(0, 4)
                    .map(([key, val]) => (
                      <div key={key} className="rounded-lg bg-base-900/70 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{key}</p>
                        <p className="mt-0.5 font-mono text-lg font-bold text-white">{fmtNum(val as number, 4)}</p>
                      </div>
                    ))}
                </div>
                {data.top_features.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Top drivers</p>
                    <div className="space-y-1.5">
                      {data.top_features.slice(0, 4).map((f) => (
                        <div key={f.feature} className="flex items-center gap-2 text-xs">
                          <span className="w-40 truncate text-slate-400">{f.feature}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-base-700">
                            <div className="h-full rounded-full bg-gradient-to-r from-accent to-sky2" style={{ width: `${Math.min(100, f.importance * 300)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Button variant="ghost" className="mt-5 w-full" onClick={() => navigate("/explain")}>
                  Open Explainable AI <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : (
              <EmptyState icon={<Cpu className="h-6 w-6" />} title="No deployed model" body="Train and deploy a model to see it here." action={<Button onClick={() => navigate("/training")}>Train a model</Button>} />
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Model quality */}
        <Card>
          <CardHeader title="Model performance" subtitle="F1 / R² across models" />
          <div className="p-4">
            {data.model_metrics.length ? (
              <BarV data={data.model_metrics} dataKey="value" xKey="name" color="#34d399" height={220} />
            ) : (
              <EmptyState title="No models yet" body="Train a model to see performance comparisons." />
            )}
          </div>
        </Card>

        {/* Algorithm mix */}
        <Card>
          <CardHeader title="Algorithm mix" subtitle="By model registry" />
          <div className="p-4">
            {data.models_by_algorithm.length ? (
              <BarV data={data.models_by_algorithm} dataKey="count" xKey="algorithm" color="#38bdf8" height={220} />
            ) : (
              <EmptyState title="No models" />
            )}
          </div>
        </Card>

        {/* Risk / recent */}
        <Card>
          <CardHeader title="Recent predictions" subtitle="Latest model decisions" />
          <div className="divide-y divide-base-700/60">
            {data.recent_predictions.length === 0 && <p className="p-5 text-xs text-slate-500">Run a prediction to populate this feed.</p>}
            {data.recent_predictions.slice(0, 5).map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-base-800 text-accent-400">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">{String(p.prediction)}</p>
                  <p className="text-[11px] text-slate-500">{timeAgo(p.created_at)}</p>
                </div>
                <span className={cx("text-xs font-semibold", riskColor(p.risk))}>{p.risk}</span>
                <span className="font-mono text-xs text-slate-400">{fmtPct(p.confidence, 0)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Recommendations + datasets for exec/analyst */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Priority recommendations"
            subtitle="Derived from predictions & business rules"
            action={<Lightbulb className="h-4 w-4 text-amber" />}
          />
          <div className="divide-y divide-base-700/60">
            {data.recommendations.length === 0 && <p className="p-5 text-xs text-slate-500">Recommendations appear once predictions are made.</p>}
            {data.recommendations.slice(0, 6).map((r, i) => (
              <div key={i} className="flex items-start gap-3 px-4 py-3">
                <div className={cx("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold", r.priority >= 80 ? "bg-coral/15 text-coral" : r.priority >= 60 ? "bg-amber/15 text-amber" : "bg-mint/15 text-mint")}>
                  {r.priority}
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-200">{r.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{r.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Datasets & data quality" subtitle="Ready for modelling" action={<Link to="/datasets" className="text-xs font-semibold text-accent-400 hover:underline">View all</Link>} />
          <div className="divide-y divide-base-700/60">
            {data.datasets.length === 0 && <p className="p-5 text-xs text-slate-500">No datasets uploaded.</p>}
            {data.datasets.map((d) => (
              <Link key={d.id} to={`/datasets/${d.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-base-800/50">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-base-800 text-sky2">
                  <Database className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{d.name}</p>
                  <p className="text-[11px] text-slate-500">{fmtNum(d.rows, 0)} rows · {d.cols} columns</p>
                </div>
                {d.quality != null && (
                  <div className="text-right">
                    <p className={cx("text-sm font-bold", d.quality >= 80 ? "text-mint" : d.quality >= 60 ? "text-amber" : "text-coral")}>{d.quality}</p>
                    <p className="text-[10px] text-slate-600">quality</p>
                  </div>
                )}
                <span className={cx("badge", d.grade === "A" ? "bg-mint/10 text-mint" : d.grade === "B" ? "bg-sky2/10 text-sky2" : "bg-amber/10 text-amber")}>{d.grade}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Train a model", desc: "AutoML or manual", icon: <Cpu className="h-4 w-4" />, path: "/training", perm: "models.train" },
          { label: "Run prediction", desc: "Explain any outcome", icon: <Sparkles className="h-4 w-4" />, path: "/predict", perm: "predict.run" },
          { label: "Simulate scenario", desc: "What-if + impact", icon: <Sliders className="h-4 w-4" />, path: "/scenarios", perm: "scenarios.run" },
          { label: "Generate report", desc: "Share the analysis", icon: <FileText className="h-4 w-4" />, path: "/reports", perm: "reports.run" },
        ]
          .filter((a) => can(a.perm))
          .map((a) => (
            <motion.button
              key={a.label}
              whileHover={{ y: -2 }}
              onClick={() => navigate(a.path)}
              className="card card-hover flex items-center gap-3 p-4 text-left"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent-400">{a.icon}</div>
              <div>
                <p className="text-[13px] font-bold text-white">{a.label}</p>
                <p className="text-[11px] text-slate-500">{a.desc}</p>
              </div>
              <ArrowRight className="ml-auto h-4 w-4 text-slate-600" />
            </motion.button>
          ))}
      </div>
    </div>
  );
}
