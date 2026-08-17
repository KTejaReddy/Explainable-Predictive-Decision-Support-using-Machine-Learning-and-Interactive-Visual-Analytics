import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Download, FileText, FilePlus2, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select, Spinner, Tabs, useToast } from "../components/ui";
import { downloadText, fmtNum, timeAgo } from "../lib/utils";

function MiniMarkdown({ md }: { md: string }) {
  const lines = md.split("\n");
  return (
    <div className="markdown-body">
      {lines.map((l, i) => {
        if (l.startsWith("# ")) return <h1 key={i}>{l.slice(2)}</h1>;
        if (l.startsWith("## ")) return <h2 key={i}>{l.slice(3)}</h2>;
        if (l.startsWith("|")) {
          const cells = l.split("|").filter((c) => c.trim() !== "").map((c) => c.trim());
          const isHeader = l.includes("---");
          if (isHeader) return null;
          return (
            <table key={i}>
              <tbody>
                <tr>
                  {cells.map((c, j) => (
                    <td key={j} className={j === 0 ? "font-semibold text-slate-200" : ""}>{c}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          );
        }
        if (l.startsWith("- ")) return <li key={i}>{l.slice(2)}</li>;
        if (l.startsWith("```")) return null;
        if (l.startsWith("---")) return <hr key={i} className="my-3 border-base-700" />;
        if (l.trim() === "") return <div key={i} className="h-2" />;
        return <p key={i}>{l.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\*(.*?)\*/g, "<em>$1</em>")}</p>;
      })}
    </div>
  );
}

export default function Reports() {
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("model");
  const [modelId, setModelId] = useState("");
  const [scenarioId, setScenarioId] = useState("");
  const [predictionId, setPredictionId] = useState("");
  const [title, setTitle] = useState("");
  const [viewing, setViewing] = useState<any>(null);
  const [tab, setTab] = useState("library");

  const { data: reports } = useQuery<any[]>({ queryKey: ["reports"], queryFn: () => api.get("/reports") });
  const { data: models } = useQuery<any[]>({ queryKey: ["models"], queryFn: () => api.get("/models") });
  const { data: scenarios } = useQuery<any[]>({ queryKey: ["scenarios"], queryFn: () => api.get("/scenarios") });
  const { data: predictions } = useQuery<any[]>({ queryKey: ["predictions"], queryFn: () => api.get("/predictions?limit=50") });

  const generate = useMutation({
    mutationFn: () =>
      api.post("/reports/generate", {
        kind,
        title: title || undefined,
        model_id: kind === "model" ? Number(modelId) : undefined,
        scenario_id: kind === "scenario" ? Number(scenarioId) : undefined,
        prediction_id: kind === "prediction" ? Number(predictionId) : undefined,
        payload: { title: title || "Platform Report", blocks: [] },
      }),
    onSuccess: (r: any) => {
      show(`Report "${r.title}" generated`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["reports"] });
      setViewing(r);
      setTab("library");
    },
    onError: (e: any) => show(e.detail || "Generation failed", "error"),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/reports/${id}`),
    onSuccess: () => {
      show("Report deleted");
      qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Reports</h1>
          <p className="mt-1 text-sm text-slate-500">Professional Markdown documents for models, predictions, scenarios and the platform.</p>
        </div>
        <Button onClick={() => setOpen(true)} icon={<FilePlus2 className="h-4 w-4" />}>Generate report</Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Report library" />
          <div className="divide-y divide-base-700/60">
            {!reports?.length && <p className="p-5 text-xs text-slate-500">No reports yet — generate one from a model, scenario or prediction.</p>}
            {reports?.map((r, i) => (
              <motion.div key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-3 px-4 py-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-base-800 text-accent-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setViewing(r)}>
                  <p className="truncate text-sm font-semibold text-white hover:text-accent-400">{r.title}</p>
                  <p className="text-[11px] text-slate-500">{r.kind} · {timeAgo(r.created_at)}</p>
                </div>
                <Badge className="bg-base-800 text-slate-400">{r.kind}</Badge>
                <button onClick={() => downloadText(`${r.title.replace(/\s+/g, "-").toLowerCase()}.md`, r.markdown)} className="rounded-md p-1.5 text-slate-500 hover:bg-base-800 hover:text-white" title="Download .md">
                  <Download className="h-4 w-4" />
                </button>
                <button onClick={() => remove.mutate(r.id)} className="rounded-md p-1.5 text-slate-600 hover:text-coral">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-1">
          {viewing ? (
            <div className="max-h-[560px] overflow-y-auto p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">{viewing.title}</h3>
                <button onClick={() => downloadText(`${viewing.title.replace(/\s+/g, "-").toLowerCase()}.md`, viewing.markdown)} className="rounded-md bg-base-800 p-1.5 text-slate-400 hover:text-white">
                  <Download className="h-4 w-4" />
                </button>
              </div>
              <MiniMarkdown md={viewing.markdown} />
            </div>
          ) : (
            <div className="p-5">
              <EmptyState icon={<FileText className="h-6 w-6" />} title="Select a report to preview" body="Click any report in the library to preview it here, or download as Markdown." />
            </div>
          )}
        </Card>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Generate report">
        <div className="space-y-4">
          <Field label="Report type">
            <Select value={kind} onChange={setKind} options={[
              { value: "model", label: "Model performance report" },
              { value: "scenario", label: "Scenario impact report" },
              { value: "prediction", label: "Prediction explanation report" },
              { value: "general", label: "General platform report" },
            ]} />
          </Field>
          {kind === "model" && (
            <Field label="Model">
              <select className="input" value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <option value="">Select model…</option>
                {models?.map((m) => <option key={m.id} value={m.id}>{m.name} (v{m.version})</option>)}
              </select>
            </Field>
          )}
          {kind === "scenario" && (
            <Field label="Scenario">
              <select className="input" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
                <option value="">Select scenario…</option>
                {scenarios?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          )}
          {kind === "prediction" && (
            <Field label="Prediction">
              <select className="input" value={predictionId} onChange={(e) => setPredictionId(e.target.value)}>
                <option value="">Select prediction…</option>
                {predictions?.slice(0, 30).map((p) => <option key={p.id} value={p.id}>#{p.id} — {String(p.prediction)} ({p.model_name})</option>)}
              </select>
            </Field>
          )}
          <Field label="Title (optional)">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="auto-generated" />
          </Field>
          <Button className="w-full" loading={generate.isPending} disabled={kind === "model" && !modelId || kind === "scenario" && !scenarioId || kind === "prediction" && !predictionId} onClick={() => generate.mutate()}>
            Generate
          </Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
