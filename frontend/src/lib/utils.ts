import { clsx } from "clsx";

export function cx(...parts: (string | false | null | undefined)[]) {
  return clsx(parts);
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return Number(v).toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function fmtMoney(v: number | null | undefined, currency = "$"): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${currency}${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${currency}${(v / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${currency}${(v / 1e3).toFixed(1)}K`;
  return `${currency}${v.toFixed(2)}`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  const secs = Math.floor((Date.now() - then) / 1000);
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function confColor(c: number | null | undefined): string {
  if (c === null || c === undefined) return "text-slate-400";
  if (c >= 0.8) return "text-mint";
  if (c >= 0.6) return "text-amber";
  return "text-coral";
}

export function riskColor(level: string | null | undefined): string {
  switch (level) {
    case "Low":
      return "text-mint";
    case "Medium":
      return "text-amber";
    case "High":
      return "text-coral";
    default:
      return "text-slate-400";
  }
}

export function statusBadge(status: string): { text: string; cls: string } {
  switch (status) {
    case "ready":
      return { text: "Ready", cls: "bg-mint/10 text-mint border border-mint/25" };
    case "training":
      return { text: "Training", cls: "bg-amber/10 text-amber border border-amber/25" };
    case "failed":
      return { text: "Failed", cls: "bg-coral/10 text-coral border border-coral/25" };
    case "deprecated":
      return { text: "Deprecated", cls: "bg-slate-500/10 text-slate-400 border border-slate-500/25" };
    case "deployed":
      return { text: "Deployed", cls: "bg-accent/10 text-accent-400 border border-accent/30" };
    default:
      return { text: status, cls: "bg-slate-500/10 text-slate-300 border border-slate-500/25" };
  }
}

export function gradeColor(grade: string): string {
  switch (grade) {
    case "A":
      return "text-mint";
    case "B":
      return "text-sky2";
    case "C":
      return "text-amber";
    default:
      return "text-coral";
  }
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
