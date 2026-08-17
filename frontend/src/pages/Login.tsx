import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Activity, ArrowRight, Lock, ShieldCheck, Sparkles, User } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Alert, Button, Field, Input } from "../components/ui";

const DEMO_ACCOUNTS = [
  { label: "Admin", user: "admin", desc: "Full platform control" },
  { label: "Scientist", user: "scientist", desc: "ML & explainability" },
  { label: "Analyst", user: "analyst", desc: "Predictions & scenarios" },
  { label: "Executive", user: "executive", desc: "Decision dashboard" },
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("Decision@123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/");
    } catch (err: any) {
      setError(err.detail || err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-base-950">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-accent/20 blur-[140px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 h-[500px] w-[500px] rounded-full bg-sky2/10 blur-[140px]" />

      {/* Left brand panel */}
      <div className="relative hidden flex-1 flex-col justify-between p-12 lg:flex">
        <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-sky2 shadow-xl shadow-accent/30">
            <Activity className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-lg font-extrabold tracking-tight text-white">Decision Intelligence Platform</p>
            <p className="text-xs text-slate-500">Explainable Predictive Decision Support</p>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <h1 className="max-w-lg text-4xl font-extrabold leading-tight tracking-tight text-white">
            Turn predictions into <span className="gradient-text">explainable decisions</span>.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
            Train models, understand <em className="text-sky2 not-italic">why</em> every prediction happens with SHAP &amp; LIME,
            simulate what-if scenarios, estimate business impact and get AI-assisted recommendations — all in one platform.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {["SHAP · LIME", "AutoML · HPO", "Scenario Simulation", "AI Assistant", "RBAC Security"].map((f) => (
              <span key={f} className="rounded-full border border-base-700 bg-base-850/60 px-3 py-1.5 text-xs font-medium text-slate-300">
                {f}
              </span>
            ))}
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="flex items-center gap-4 text-[11px] text-slate-600">
          <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-mint" /> Enterprise-grade security</span>
          <span className="h-3 w-px bg-base-700" />
          <span>Final Year B.Tech CSE · Research Project</span>
        </motion.div>
      </div>

      {/* Right form panel */}
      <div className="relative flex w-full items-center justify-center p-6 lg:w-[480px] lg:border-l lg:border-base-700/60">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-sky2">
              <Activity className="h-6 w-6 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold text-white">Decision Intelligence</h1>
          </div>

          <h2 className="text-xl font-bold text-white">Welcome back</h2>
          <p className="mt-1 text-sm text-slate-500">Sign in to your workspace</p>

          {error && <div className="mt-4"><Alert kind="error">{error}</Alert></div>}

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Username">
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <Input value={username} onChange={(e) => setUsername(e.target.value)} className="pl-9" autoFocus />
              </div>
            </Field>
            <Field label="Password">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" />
              </div>
            </Field>
            <Button type="submit" loading={loading} className="w-full py-2.5">
              Sign in <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-8">
            <p className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-slate-600">
              <Sparkles className="h-3.5 w-3.5" /> Demo accounts
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.user}
                  onClick={() => {
                    setUsername(acc.user);
                    setPassword("Decision@123");
                  }}
                  className="rounded-lg border border-base-700 bg-base-850/70 p-3 text-left transition-all hover:border-accent/50 hover:bg-base-800"
                >
                  <p className="text-sm font-bold text-white">{acc.label}</p>
                  <p className="text-[11px] text-slate-500">{acc.user} · {acc.desc}</p>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-600">All demo accounts use password <code className="rounded bg-base-800 px-1 py-0.5 font-mono">Decision@123</code></p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
