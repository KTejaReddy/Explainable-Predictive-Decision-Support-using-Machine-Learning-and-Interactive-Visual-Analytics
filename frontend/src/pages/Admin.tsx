import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Activity, Flag, Plus, ScrollText, Shield, Trash2, Users } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select, Spinner, Table, Td, Toggle, useToast } from "../components/ui";
import { BarV, PieV } from "../components/charts";
import { ROLE_COLORS, ROLE_LABELS } from "../lib/permissions";
import { cx, fmtNum, timeAgo } from "../lib/utils";

const ROLE_OPTIONS = [
  { value: "admin", label: "Administrator" },
  { value: "data_scientist", label: "Data Scientist" },
  { value: "business_analyst", label: "Business Analyst" },
  { value: "executive", label: "Executive" },
];

export default function Admin() {
  const qc = useQueryClient();
  const { toast, show } = useToast();
  const [tab, setTab] = useState("users");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", full_name: "", role: "business_analyst", password: "" });

  const { data: users } = useQuery<any[]>({ queryKey: ["admin-users"], queryFn: () => api.get("/admin/users") });
  const { data: audit } = useQuery<any[]>({ queryKey: ["admin-audit"], queryFn: () => api.get("/admin/audit?limit=100") });
  const { data: stats } = useQuery<any>({ queryKey: ["admin-stats"], queryFn: () => api.get("/admin/stats") });
  const { data: flags } = useQuery<Record<string, { enabled: boolean; description: string }>>({ queryKey: ["admin-flags"], queryFn: () => api.get("/admin/flags") });

  const createUser = useMutation({
    mutationFn: () => api.post("/admin/users", form),
    onSuccess: () => {
      show("User created");
      setCreateOpen(false);
      setForm({ username: "", email: "", full_name: "", role: "business_analyst", password: "" });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
    },
    onError: (e: any) => show(e.detail || "Create failed", "error"),
  });

  const updateUser = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => api.put(`/admin/users/${id}`, data),
    onSuccess: () => {
      show("User updated");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: any) => show(e.detail || "Update failed", "error"),
  });

  const deleteUser = useMutation({
    mutationFn: (id: number) => api.del(`/admin/users/${id}`),
    onSuccess: () => {
      show("User deleted");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
    },
    onError: (e: any) => show(e.detail || "Delete failed", "error"),
  });

  const setFlag = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => api.put(`/admin/flags/${key}`, { enabled, description: flags?.[key]?.description || "" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-flags"] }),
  });

  const tabs = [
    { key: "users", label: "Users", icon: <Users className="h-3.5 w-3.5" /> },
    { key: "audit", label: "Audit Log", icon: <ScrollText className="h-3.5 w-3.5" /> },
    { key: "flags", label: "Feature Flags", icon: <Flag className="h-3.5 w-3.5" /> },
    { key: "stats", label: "Platform Stats", icon: <Activity className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 p-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Admin Panel</h1>
          <p className="mt-1 text-sm text-slate-500">Users, roles, audit trail, feature flags and platform health. Administrators only.</p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-coral/25 bg-coral/10 px-3 py-2 text-xs font-semibold text-coral">
          <Shield className="h-4 w-4" /> Restricted area
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg bg-base-900/70 p-1">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={cx("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all", tab === t.key ? "bg-accent text-white shadow" : "text-slate-400 hover:bg-base-800 hover:text-slate-200")}>
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === "users" && (
        <Card>
          <CardHeader title={`User management (${users?.length || 0})`} subtitle="Create accounts, change roles, suspend access" action={<Button onClick={() => setCreateOpen(true)} icon={<Plus className="h-4 w-4" />}>New user</Button>} />
          <Table headers={["User", "Role", "Status", "Activity", "Last login", "Actions"]} empty="No users">
            {users?.map((u) => (
              <tr key={u.id} className="hover:bg-base-800/40">
                <Td>
                  <div className="flex items-center gap-3">
                    <div className={cx("flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold", ROLE_COLORS[u.role] || "bg-base-700 text-white")}>
                      {u.username.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-semibold text-white">{u.full_name || u.username}</p>
                      <p className="text-[11px] text-slate-500">{u.username} · {u.email}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <Select value={u.role} onChange={(v) => updateUser.mutate({ id: u.id, data: { role: v } })} options={ROLE_OPTIONS} className="w-40" />
                </Td>
                <Td>
                  <Toggle checked={u.is_active} onChange={(v) => updateUser.mutate({ id: u.id, data: { is_active: v } })} label={u.is_active ? "Active" : "Suspended"} />
                </Td>
                <Td className="text-xs text-slate-500">{u.datasets} datasets · {u.models} models · {u.predictions} predictions</Td>
                <Td className="text-xs text-slate-500">{timeAgo(u.last_login)}</Td>
                <Td>
                  <button onClick={() => deleteUser.mutate(u.id)} className="rounded-md p-1.5 text-slate-600 hover:text-coral" title="Delete user">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === "audit" && (
        <Card>
          <CardHeader title="Audit trail" subtitle="Every sensitive action, who did it, when" />
          <div className="max-h-[560px] overflow-y-auto">
            <Table headers={["Time", "User", "Action", "Resource", "Detail", "IP"]} empty="No audit entries yet.">
              {audit?.map((a) => (
                <tr key={a.id} className="hover:bg-base-800/40">
                  <Td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(a.created_at)}</Td>
                  <Td className="font-semibold text-slate-200">{a.username}</Td>
                  <Td><Badge className="bg-accent/10 text-accent-400 border border-accent/25">{a.action}</Badge></Td>
                  <Td className="text-xs text-slate-500">{a.resource_type}{a.resource_id ? ` #${a.resource_id}` : ""}</Td>
                  <Td className="max-w-xs truncate font-mono text-[10px] text-slate-500">{JSON.stringify(a.detail)}</Td>
                  <Td className="font-mono text-[10px] text-slate-600">{a.ip}</Td>
                </tr>
              ))}
            </Table>
          </div>
        </Card>
      )}

      {tab === "flags" && (
        <Card>
          <CardHeader title="Feature flags" subtitle="Toggle platform capabilities without redeploys" />
          <div className="divide-y divide-base-700/60">
            {flags && Object.entries(flags).map(([key, f]) => (
              <div key={key} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="text-sm font-bold text-white">{key}</p>
                  <p className="text-xs text-slate-500">{f.description}</p>
                </div>
                <Toggle checked={f.enabled} onChange={(v) => setFlag.mutate({ key, enabled: v })} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "stats" && (
        <div className="space-y-6">
          {stats && (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {[
                { label: "Users", value: stats.users },
                { label: "Datasets", value: stats.datasets },
                { label: "Models", value: stats.models },
                { label: "Predictions", value: stats.predictions },
                { label: "Scenarios", value: stats.scenarios },
                { label: "Reports", value: stats.reports },
                { label: "AI providers", value: `${stats.active_providers}/${stats.ai_providers} active` },
                { label: "Inference calls", value: stats.inference_calls },
              ].map((s, i) => (
                <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.label}</p>
                  <p className="mt-1.5 text-2xl font-extrabold text-white">{fmtNum(s.value, 0)}</p>
                </motion.div>
              ))}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Models by algorithm" />
              <div className="p-4">
                {stats?.models_by_algorithm && Object.keys(stats.models_by_algorithm).length ? (
                  <BarV data={Object.entries(stats.models_by_algorithm).map(([k, v]) => ({ name: k, count: v }))} dataKey="count" xKey="name" color="#38bdf8" height={220} />
                ) : <EmptyState title="No models" />}
              </div>
            </Card>
            <Card>
              <CardHeader title="Model status distribution" />
              <div className="p-4">
                {stats?.model_status ? (
                  <PieV data={Object.entries(stats.model_status).map(([k, v]) => ({ name: k, value: Number(v) }))} />
                ) : <EmptyState title="No models" />}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Create user modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create user">
        <div className="space-y-4">
          <Field label="Username">
            <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Full name">
            <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <Select value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={ROLE_OPTIONS} />
            </Field>
            <Field label="Initial password">
              <Input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="auto: ChangeMe123!" />
            </Field>
          </div>
          <Button className="w-full" loading={createUser.isPending} disabled={!form.username} onClick={() => createUser.mutate()}>
            Create user
          </Button>
        </div>
      </Modal>
      {toast}
    </div>
  );
}
