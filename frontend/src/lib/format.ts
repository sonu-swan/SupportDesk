export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "—";
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
export const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

export function fmtMinutes(m: number | null | undefined): string {
  if (m === null || m === undefined) return "—";
  if (m < 60) return `${Math.round(m)}m`;
  const h = Math.floor(m / 60),
    r = Math.round(m % 60);
  return r ? `${h}h ${r}m` : `${h}h`;
}
export const fmtHours = (h: number | null | undefined) =>
  h === null || h === undefined ? "—" : fmtMinutes(h * 60);
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
export function deltaPct(cur: number, prev: number): { pct: number; up: boolean } | null {
  if (!prev) return null;
  const pct = Math.round(((cur - prev) / prev) * 100);
  return { pct: Math.abs(pct), up: pct >= 0 };
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const STATUS_STYLE: Record<string, string> = {
  open: "bg-blue-50 text-blue-700 ring-blue-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  closed: "bg-slate-100 text-slate-600 ring-slate-200",
};
export const HEALTH_STYLE: Record<string, string> = {
  "On Track": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Warning: "bg-amber-50 text-amber-700 ring-amber-200",
  Breached: "bg-red-50 text-red-700 ring-red-200",
};
export const SENTIMENT_STYLE: Record<string, string> = {
  positive: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  neutral: "bg-slate-100 text-slate-600 ring-slate-200",
  negative: "bg-red-50 text-red-700 ring-red-200",
};
export const CHART_COLORS = ["#5b5ef4", "#0f172a", "#64748b", "#94a3b8", "#4743e8", "#334155"];
