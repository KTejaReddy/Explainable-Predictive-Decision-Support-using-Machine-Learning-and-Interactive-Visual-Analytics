import React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Boxes, Cpu, Eye, Plus, Rocket, Sparkles, Trash2, TrendingDown } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, EmptyState, Modal, Spinner, Table, Td, useToast } from "../components/ui";
import { cx, fmtNum, timeAgo } from "../lib/utils";

export default function Registry() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useAuth();
  const { toast, show } = useToast();
  const [deleteTarget, setDeleteTarget] = React.useState<any>(null);

  const { data: models, isLoading } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });

  const deploy = useMutation({
    mutationFn: (id: number) => api.post(`/models/${id}/deploy`),
    onSuccess: () => {
      show("Model deployed to production");
      qc.invalidateQueries({ queryKey: ["models"] });
    },
    onError: (e: any) => show(e.detail || "Deploy failed", "error"),
  });
  const deprecate = useMutation({
    mutationFn: (id: number) => api.post(`/models/${id}/deprecate`),
    onSuccess: () => {
      show("Model deprecated");
      qc.invalidateQueries({ queryKey: ["models"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/models/${id}`),
    onSuccess: () => {
      show("Model deleted");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["models"] });
    },
  });

  if (isLoading) return <div className="flex h-full items-center justify-center"><Spinner label="Loading registry…" /></div>;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Model Registry</h1>
          <p className="mt-1 text-sm text-slate-500">Every trained model, versioned and ready for production.</p>
        </div>
        {can("models.train") && (
          <Button onClick={() => navigate("/training")} icon={<Plus className="h-4 w-4" />}>
            Train new model
          </Button>
        )}
      </div>

      {!models?.length ? (
        <Card>
          <EmptyState
            icon={<Boxes className="h-7 w-7" />}
            title="No models in the registry"
            body="Train your first model and it will appear here with full metrics and explainability."
            action={<Button onClick={() => navigate("/training")} icon={<Cpu className="h-4 w-4" />}>Go to training</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {models.map((m, i) => {
            const metric = m.task_type === "classification" ? m.metrics?.f1 : m.metrics?.r2;
            const metricKey = m.task_type === "classification" ? "F1" : "R²";
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="card card-hover group flex cursor-pointer flex-col p-5"
                onClick={() => navigate(`/registry/${m.id}`)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className={cx("flex h-10 w-10 items-center justify-center rounded-xl", m.is_deployed ? "bg-mint/15 text-mint" : "bg-accent/15 text-accent-400")}>
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-bold text-white">{m.name}</p>
                      <p className="text-[11px] text-slate-500">{m.algorithm} · {m.task_type}</p>
                    </div>
                  </div>
                  {m.is_deployed && <Badge className="bg-mint/10 text-mint border border-mint/25">PROD</Badge>}
                </div>

                <div className="mt-4 flex items-end justify-between rounded-lg bg-base-900/60 p-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{metricKey}</p>
                    <p className={cx("text-xl font-extrabold", metric >= 0.8 ? "text-mint" : metric >= 0.6 ? "text-amber" : "text-coral")}>
                      {metric != null ? fmtNum(metric, 4) : "—"}
                    </p>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <p>{m.train_rows} train</p>
                    <p>{m.test_rows} test rows</p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge className={m.status === "ready" ? "bg-mint/10 text-mint" : m.status === "deprecated" ? "bg-slate-500/10 text-slate-400" : "bg-amber/10 text-amber"}>
                    {m.status}
                  </Badge>
                  {m.automl && <Badge className="bg-accent/10 text-accent-400 border border-accent/25">AutoML</Badge>}
                  {m.hpo?.enabled && <Badge className="bg-amber/10 text-amber border border-amber/25">HPO</Badge>}
                  <span className="ml-auto text-[11px] text-slate-600">{timeAgo(m.created_at)}</span>
                </div>

                <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" className="flex-1 py-1.5 text-xs" onClick={() => navigate(`/registry/${m.id}`)} icon={<Eye className="h-3.5 w-3.5" />}>
                    Detail
                  </Button>
                  {m.status === "ready" && !m.is_deployed && (
                    <Button variant="success" className="flex-1 py-1.5 text-xs" loading={deploy.isPending} onClick={() => deploy.mutate(m.id)} icon={<Rocket className="h-3.5 w-3.5" />}>
                      Deploy
                    </Button>
                  )}
                  {m.is_deployed && (
                    <Button variant="ghost" className="flex-1 py-1.5 text-xs" loading={deprecate.isPending} onClick={() => deprecate.mutate(m.id)} icon={<TrendingDown className="h-3.5 w-3.5" />}>
                      Deprecate
                    </Button>
                  )}
                  {can("models.delete") && (
                    <button onClick={() => setDeleteTarget(m)} className="rounded-lg border border-base-600 p-2 text-slate-600 transition-colors hover:border-coral/40 hover:text-coral">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete model">
        <p className="text-sm text-slate-300">
          Delete <span className="font-bold text-white">“{deleteTarget?.name}”</span> and its predictions? This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}>Delete</Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
