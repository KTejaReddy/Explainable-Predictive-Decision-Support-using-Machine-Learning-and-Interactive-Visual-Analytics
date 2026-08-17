import React, { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Database, FileJson, FileSpreadsheet, FileText, Plus, Trash2, UploadCloud } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Alert, Badge, Button, Card, EmptyState, Input, Modal, Spinner, Table, Td, useToast } from "../components/ui";
import { cx, fmtNum, gradeColor, statusBadge, timeAgo } from "../lib/utils";

export default function Datasets() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const { data: datasets, isLoading } = useQuery<any[]>({
    queryKey: ["datasets"],
    queryFn: () => api.get("/datasets"),
  });

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a file first");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", name || file.name.replace(/\.[^.]+$/, ""));
      fd.append("description", description);
      return api.upload<any>("/datasets/upload", fd);
    },
    onSuccess: (ds) => {
      show(`Dataset "${ds.name}" uploaded and profiled`);
      setUploadOpen(false);
      setFile(null);
      setName("");
      setDescription("");
      qc.invalidateQueries({ queryKey: ["datasets"] });
      navigate(`/datasets/${ds.id}`);
    },
    onError: (e: any) => show(e.detail || "Upload failed", "error"),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/datasets/${id}`),
    onSuccess: () => {
      show("Dataset deleted");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["datasets"] });
    },
    onError: (e: any) => show(e.detail || "Delete failed", "error"),
  });

  const iconFor = (fmt: string) =>
    fmt === "csv" ? <FileText className="h-4 w-4" /> : fmt === "xlsx" ? <FileSpreadsheet className="h-4 w-4" /> : <FileJson className="h-4 w-4" />;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Datasets</h1>
          <p className="mt-1 text-sm text-slate-500">Upload, profile and clean your data — then train models on it.</p>
        </div>
        {can("datasets.create") && (
          <Button onClick={() => setUploadOpen(true)} icon={<Plus className="h-4 w-4" />}>
            Upload dataset
          </Button>
        )}
      </div>

      {isLoading ? (
        <Spinner label="Loading datasets…" />
      ) : !datasets?.length ? (
        <Card>
          <EmptyState
            icon={<Database className="h-7 w-7" />}
            title="No datasets yet"
            body="Upload a CSV, Excel or JSON file. The platform will profile it, flag quality issues and prepare it for modelling."
            action={
              <Button onClick={() => setUploadOpen(true)} icon={<UploadCloud className="h-4 w-4" />}>
                Upload your first dataset
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <Table
            headers={["Dataset", "Rows", "Columns", "Quality", "Status", "Target", "Uploaded", ""]}
            empty="No datasets"
          >
            {datasets.map((d, i) => (
              <motion.tr
                key={d.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className="cursor-pointer transition-colors hover:bg-base-800/50"
                onClick={() => navigate(`/datasets/${d.id}`)}
              >
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-base-800 text-sky2">{iconFor(d.file_format)}</div>
                    <div>
                      <p className="font-semibold text-white">{d.name}</p>
                      <p className="text-[11px] text-slate-500">{d.original_filename}</p>
                    </div>
                  </div>
                </Td>
                <Td mono>{fmtNum(d.row_count, 0)}</Td>
                <Td mono>{d.col_count}</Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <span className={cx("text-sm font-bold", gradeColor(d.profile?.grade))}>{d.profile?.quality_score ?? "—"}</span>
                    {d.profile?.grade && <Badge className={d.profile.grade === "A" ? "bg-mint/10 text-mint" : d.profile.grade === "B" ? "bg-sky2/10 text-sky2" : "bg-amber/10 text-amber"}>{d.profile.grade}</Badge>}
                  </div>
                </Td>
                <Td><Badge className={statusBadge(d.status).cls}>{statusBadge(d.status).text}</Badge></Td>
                <Td><span className="font-mono text-xs text-slate-400">{d.target_column || "—"}</span></Td>
                <Td className="text-xs text-slate-500">{timeAgo(d.created_at)}</Td>
                <td className="td" onClick={(e) => e.stopPropagation()}>
                  {can("datasets.delete") && (
                    <button onClick={() => setDeleteTarget({ id: d.id, name: d.name })} className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-coral/10 hover:text-coral">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </motion.tr>
            ))}
          </Table>
        </Card>
      )}

      {/* Upload modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload dataset">
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) setFile(f);
            }}
            onClick={() => fileInput.current?.click()}
            className={cx(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-all",
              dragOver ? "border-accent bg-accent/10" : "border-base-600 hover:border-accent/50 hover:bg-base-800/50"
            )}
          >
            <UploadCloud className={cx("h-8 w-8", dragOver ? "text-accent-400" : "text-slate-600")} />
            <p className="text-sm font-semibold text-slate-300">{file ? file.name : "Drag & drop or click to browse"}</p>
            <p className="text-xs text-slate-500">CSV · Excel · JSON — up to 200 MB</p>
            <input ref={fileInput} type="file" accept=".csv,.xlsx,.json" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <Input placeholder="Dataset name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          {upload.isError && <Alert kind="error">{(upload.error as any)?.detail || "Upload failed"}</Alert>}
          <Button className="w-full" loading={upload.isPending} disabled={!file} onClick={() => upload.mutate()}>
            Upload & profile
          </Button>
        </div>
      </Modal>

      {/* Delete modal */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete dataset">
        <p className="text-sm text-slate-300">
          Delete <span className="font-bold text-white">“{deleteTarget?.name}”</span>? This also removes any models trained on it.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}>
            Delete permanently
          </Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
