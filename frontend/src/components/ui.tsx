"use client";
import clsx from "clsx";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Minus,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { createContext, forwardRef, ReactNode, useCallback, useContext, useState } from "react";
import { cap, deltaPct, HEALTH_STYLE, initials, SENTIMENT_STYLE, STATUS_STYLE } from "@/lib/format";
import { Health, Priority, Status } from "@/lib/types";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={clsx("rounded-lg border border-slate-200 bg-white shadow-card", className)}>
      {children}
    </div>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
};
export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...p
}: BtnProps) {
  const v = {
    primary: "bg-brand-500 text-white hover:bg-brand-600",
    secondary: "bg-white text-ink border border-slate-200 hover:bg-slate-50",
    ghost: "text-slate-600 hover:bg-slate-100",
    danger: "bg-red-50 text-red-700 hover:bg-red-100 border border-red-200",
  }[variant];
  return (
    <button
      {...p}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-md font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        v,
        className
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...p },
  ref
) {
  return <input ref={ref} {...p} className={clsx("input", className)} />;
});
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={clsx("input resize-y", className)} />;
}
export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...p}
      className={clsx(
        "input appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2214%22 height=%2214%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2394a3b8%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_12px_center] bg-no-repeat pr-9",
        className
      )}
    >
      {children}
    </select>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        className
      )}
    >
      {children}
    </span>
  );
}
export const StatusPill = ({ status }: { status: Status }) => (
  <Badge className={STATUS_STYLE[status]}>{cap(status)}</Badge>
);
export const HealthPill = ({ health }: { health?: Health }) =>
  health ? (
    <Badge className={HEALTH_STYLE[health]}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {health}
    </Badge>
  ) : null;
export const SentimentTag = ({ s }: { s?: string | null }) =>
  s ? (
    <Badge className={SENTIMENT_STYLE[s] ?? SENTIMENT_STYLE.neutral}>{cap(s)}</Badge>
  ) : (
    <span className="text-slate-300">—</span>
  );
export function PriorityTag({ priority }: { priority: Priority }) {
  const m = {
    urgent: [ArrowUp, "text-red-600"],
    high: [ArrowUp, "text-orange-500"],
    normal: [Minus, "text-slate-400"],
    low: [ArrowDown, "text-sky-500"],
  }[priority];
  const Icon = m[0];
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <Icon className={clsx("h-4 w-4", m[1])} />
      {cap(priority)}
    </span>
  );
}
const AVATAR_BG = ["bg-brand-600", "bg-slate-700", "bg-brand-800", "bg-slate-500", "bg-brand-500", "bg-ink"];
export function Avatar({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  const bg = AVATAR_BG[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_BG.length];
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={clsx(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white",
        bg,
        className
      )}
    >
      {initials(name)}
    </span>
  );
}
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("h-5 w-5 animate-spin text-brand-500", className)} />;
}
export function PageLoader() {
  return (
    <div className="flex h-64 items-center justify-center">
      <Spinner className="h-7 w-7" />
    </div>
  );
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-ink">
      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" /> <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-medium underline">
          Retry
        </button>
      )}
    </div>
  );
}
export function Empty({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {icon && <div className="mb-1 text-slate-400">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {hint && <p className="max-w-sm text-sm text-slate-500">{hint}</p>}
      {action}
    </div>
  );
}
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={clsx(
            "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition",
            value === t.id
              ? "border-brand-500 text-brand-700"
              : "border-transparent text-slate-500 hover:text-ink"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
export function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50",
        checked ? "bg-brand-500" : "bg-slate-300"
      )}
    >
      <span
        className={clsx(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-150",
          checked ? "left-[22px]" : "left-0.5"
        )}
      />
    </button>
  );
}
export function ProgressBar({ pct, color = "bg-brand-500" }: { pct: number; color?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={clsx("h-full rounded-full", color)}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}
export function StatCard({
  label,
  value,
  icon,
  cur,
  prev,
  invert,
  sub,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  cur?: number;
  prev?: number;
  invert?: boolean;
  sub?: string;
}) {
  const d = cur !== undefined && prev !== undefined ? deltaPct(cur, prev) : null;
  const good = d ? (invert ? !d.up : d.up) : true;
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight text-ink">{value}</div>
      <div className="mt-1 flex items-center gap-1.5 text-xs">
        {d ? (
          <span
            className={clsx(
              "inline-flex items-center gap-0.5 font-medium",
              good ? "text-emerald-600" : "text-red-600"
            )}
          >
            {d.up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {d.pct}%
          </span>
        ) : null}
        <span className="text-slate-400">{sub ?? (d ? "vs previous period" : "")}</span>
      </div>
    </Card>
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-pop"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4">{children}</div>
        {footer && <div className="mt-6 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

interface Toast {
  id: number;
  msg: string;
  kind: "ok" | "err";
}
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={clsx(
              "flex max-w-sm items-center gap-2 rounded-md px-4 py-3 text-sm text-white shadow-pop",
              t.kind === "ok" ? "bg-slate-900" : "bg-red-600"
            )}
          >
            {t.kind === "ok" ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4" />
            )}
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
