import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Save, User2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ROLE_COLORS, ROLE_LABELS } from "../lib/permissions";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, useToast } from "../components/ui";
import { cx, fmtDate } from "../lib/utils";

export default function Settings() {
  const { user, refresh } = useAuth();
  const { toast, show } = useToast();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPass, setSavingPass] = useState(false);
  const [error, setError] = useState("");

  const { data: settings } = useQuery<Record<string, any>>({ queryKey: ["app-settings"], queryFn: () => api.get("/admin/settings") });

  const saveProfile = async () => {
    setSavingProfile(true);
    setError("");
    try {
      await api.put("/auth/me", { full_name: fullName, email });
      await refresh();
      show("Profile updated");
    } catch (e: any) {
      setError(e.detail || "Update failed");
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (newPass !== confirmPass) {
      setError("New passwords do not match");
      return;
    }
    setSavingPass(true);
    setError("");
    try {
      await api.post("/auth/change-password", { current_password: curPass, new_password: newPass });
      show("Password changed");
      setCurPass("");
      setNewPass("");
      setConfirmPass("");
    } catch (e: any) {
      setError(e.detail || "Password change failed");
    } finally {
      setSavingPass(false);
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Your profile, security and platform preferences.</p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <Card>
        <CardHeader title="Profile" action={<User2 className="h-4 w-4 text-slate-500" />} />
        <div className="flex items-center gap-4 px-5 pt-5">
          <div className={cx("flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-extrabold", ROLE_COLORS[user.role] || "bg-base-700 text-white")}>
            {user.username.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <p className="text-lg font-bold text-white">{user.full_name || user.username}</p>
            <Badge className={cx("mt-1", ROLE_COLORS[user.role])}>{ROLE_LABELS[user.role]}</Badge>
          </div>
        </div>
        <div className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </Field>
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 text-xs text-slate-500 sm:grid-cols-2">
            <p>Username: <span className="font-mono text-slate-300">{user.username}</span></p>
            <p>Member since: <span className="font-mono text-slate-300">{fmtDate((user as any).created_at)}</span></p>
          </div>
          <Button loading={savingProfile} onClick={saveProfile} icon={<Save className="h-4 w-4" />}>
            Save profile
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Change password" action={<KeyRound className="h-4 w-4 text-slate-500" />} />
        <div className="space-y-4 p-5">
          <Field label="Current password">
            <Input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New password" hint="Minimum 8 characters">
              <Input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
            </Field>
            <Field label="Confirm new password">
              <Input type="password" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
            </Field>
          </div>
          <Button loading={savingPass} onClick={savePassword} icon={<Save className="h-4 w-4" />}>
            Update password
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Organization" subtitle="Managed by administrators" />
        <div className="grid gap-3 p-5 text-sm sm:grid-cols-2">
          <p className="flex justify-between rounded-lg bg-base-900/60 px-4 py-3"><span className="text-slate-500">Organization</span><span className="font-semibold text-white">{settings?.organization_name?.value || "—"}</span></p>
          <p className="flex justify-between rounded-lg bg-base-900/60 px-4 py-3"><span className="text-slate-500">Currency</span><span className="font-semibold text-white">{settings?.currency?.value || "—"}</span></p>
          <p className="flex justify-between rounded-lg bg-base-900/60 px-4 py-3"><span className="text-slate-500">Impact population default</span><span className="font-semibold text-white">{settings?.impact_default_population?.value || "—"}</span></p>
        </div>
      </Card>
      {toast}
    </div>
  );
}
