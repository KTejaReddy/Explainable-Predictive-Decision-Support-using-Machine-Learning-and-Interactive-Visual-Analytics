import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, X } from "lucide-react";
import { cx } from "../lib/utils";

/* ---------------------------------- Card --------------------------------- */
export function Card({
  className,
  children,
  hover,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { hover?: boolean }) {
  return (
    <div className={cx("card", hover && "card-hover", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-base-700/70 px-5 py-4">
      <div>
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* --------------------------------- Button -------------------------------- */
type BtnVariant = "primary" | "ghost" | "danger" | "success" | "subtle";
export function Button({
  variant = "primary",
  loading,
  icon,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  loading?: boolean;
  icon?: React.ReactNode;
}) {
  const variantCls: Record<BtnVariant, string> = {
    primary: "btn-primary",
    ghost: "btn-ghost",
    danger: "btn-danger",
    success: "btn bg-mint/15 text-mint border border-mint/30 hover:bg-mint/25",
    subtle: "btn bg-transparent text-slate-400 hover:bg-base-800 hover:text-white",
  };
  return (
    <button className={cx(variantCls[variant], className)} disabled={rest.disabled || loading} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

/* --------------------------------- Badge --------------------------------- */
export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cx("badge", className)}>{children}</span>;
}

/* --------------------------------- Inputs -------------------------------- */
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx("input", props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx("input min-h-[90px]", props.className)} />;
}

export function Select({
  options,
  value,
  onChange,
  className,
  placeholder,
}: {
  options: { value: string; label: string }[];
  value?: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
}) {
  return (
    <div className={cx("relative", className)}>
      <select
        className="input appearance-none pr-8"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 text-sm text-slate-300"
    >
      <span
        className={cx(
          "relative h-5 w-9 rounded-full transition-colors",
          checked ? "bg-accent" : "bg-base-600"
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all",
            checked ? "left-[18px]" : "left-0.5"
          )}
        />
      </span>
      {label && <span>{label}</span>}
    </button>
  );
}

/* --------------------------------- Modal --------------------------------- */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className={cx(
              "card max-h-[88vh] w-full overflow-y-auto border-base-600 bg-base-850 shadow-2xl",
              wide ? "max-w-4xl" : "max-w-lg"
            )}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-base-700 px-5 py-4">
              <h3 className="text-sm font-bold text-white">{title}</h3>
              <button onClick={onClose} className="rounded-md p-1 text-slate-500 hover:bg-base-700 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------------------------- Tabs --------------------------------- */
export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: string; label: string; icon?: React.ReactNode }[];
  active: string;
  onChange: (k: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-base-900/70 p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={cx(
            "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all",
            active === t.key ? "bg-accent text-white shadow" : "text-slate-400 hover:bg-base-800 hover:text-slate-200"
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------- Table --------------------------------- */
export function Table({
  headers,
  children,
  empty,
}: {
  headers: React.ReactNode[];
  children: React.ReactNode;
  empty?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="border-b border-base-700 bg-base-900/50">
          <tr>
            {headers.map((h, i) => (
              <th key={i} className="th">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-base-700/60">{children}</tbody>
      </table>
      {empty && (
        <div className="py-12 text-center text-sm text-slate-500">{empty}</div>
      )}
    </div>
  );
}

export function Td({ children, className, mono }: { children?: React.ReactNode; className?: string; mono?: boolean }) {
  return <td className={cx("td", mono && "font-mono text-xs", className)}>{children}</td>;
}

/* ------------------------------ Stat card -------------------------------- */
export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = "text-accent-400",
  delay = 0,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.35 }}
      className="card card-hover p-5"
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-extrabold text-white">{value}</p>
          {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
        </div>
        {icon && <div className={cx("rounded-lg bg-base-800 p-2.5", accent)}>{icon}</div>}
      </div>
    </motion.div>
  );
}

/* ------------------------------- Progress -------------------------------- */
export function ProgressBar({ value, className, barClass }: { value: number; className?: string; barClass?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-base-700", className)}>
      <motion.div
        className={cx("h-full rounded-full bg-accent", barClass)}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      />
    </div>
  );
}

export function Gauge({ value, label, color }: { value: number; label: string; color?: string }) {
  const pct = Math.min(100, Math.max(0, value * 100));
  const c = color || (pct >= 80 ? "#34d399" : pct >= 60 ? "#fbbf24" : "#fb7185");
  return (
    <div className="relative flex h-32 w-32 items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="#1b2133" strokeWidth="10" />
        <motion.circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke={c}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={2 * Math.PI * 52}
          initial={{ strokeDashoffset: 2 * Math.PI * 52 }}
          animate={{ strokeDashoffset: 2 * Math.PI * 52 * (1 - pct / 100) }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-2xl font-extrabold" style={{ color: c }}>
          {pct.toFixed(0)}%
        </div>
        <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      </div>
    </div>
  );
}

/* -------------------------------- Spinner -------------------------------- */
export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-base-600 border-t-accent" />
      {label && <p className="text-xs text-slate-500">{label}</p>}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
      {icon && <div className="mb-1 rounded-2xl bg-base-800 p-4 text-slate-500">{icon}</div>}
      <p className="text-sm font-semibold text-slate-300">{title}</p>
      {body && <p className="max-w-sm text-xs text-slate-500">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* -------------------------------- Alerts --------------------------------- */
export function Alert({ kind, children }: { kind: "error" | "success" | "info" | "warn"; children: React.ReactNode }) {
  const cls = {
    error: "border-coral/30 bg-coral/10 text-coral",
    success: "border-mint/30 bg-mint/10 text-mint",
    info: "border-sky2/30 bg-sky2/10 text-sky2",
    warn: "border-amber/30 bg-amber/10 text-amber",
  }[kind];
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className={cx("rounded-lg border px-4 py-3 text-sm", cls)}>
      {children}
    </motion.div>
  );
}

/* ------------------------------- Toast hook ------------------------------ */
export function useToast() {
  const [toast, setToast] = useState<{ msg: string; kind: "success" | "error" } | null>(null);
  const show = (msg: string, kind: "success" | "error" = "success") => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  };
  const node = (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className={cx(
            "fixed bottom-6 right-6 z-[100] max-w-sm rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur",
            toast.kind === "success" ? "border-mint/30 bg-base-850 text-mint" : "border-coral/30 bg-base-850 text-coral"
          )}
        >
          {toast.msg}
        </motion.div>
      )}
    </AnimatePresence>
  );
  return { toast: node, show };
}
