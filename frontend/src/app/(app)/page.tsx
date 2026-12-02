"use client";
import { AlertTriangle, BookOpenCheck, CheckCircle2, Clock, Inbox, Bot, Timer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Donut, Legend, VolumeChart } from "@/components/charts";
import TicketTable from "@/components/ticket-table";
import { Card, ErrorBox, PageLoader, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { CHART_COLORS, fmtHours, fmtMinutes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Analytics, Paged, TicketItem } from "@/lib/types";

const STATUS_COLORS: Record<string, string> = {
  open: "#5b5ef4",
  pending: "#f59e0b",
  resolved: "#22c55e",
  closed: "#94a3b8",
};

export default function Dashboard() {
  const { me } = useAuth();
  const router = useRouter();
  const customer = me?.user.role === "customer";
  useEffect(() => {
    if (customer) router.replace("/tickets");
  }, [customer, router]);
  const a = useApi<Analytics>(customer ? null : "/analytics/overview?days=30", { poll: 30000 });
  const t = useApi<Paged<TicketItem>>(
    customer ? null : "/tickets?status=open,pending&sort=priority&order=desc&page_size=8",
    { poll: 30000 }
  );
  if (customer) return null;
  if (a.loading) return <PageLoader />;
  if (a.error || !a.data)
    return <ErrorBox message={a.error ?? "Could not load the dashboard"} onRetry={a.reload} />;
  const d = a.data;
  const hour = new Date().getHours();
  const statusData = (["open", "pending", "resolved", "closed"] as const).map((s) => ({
    name: s[0].toUpperCase() + s.slice(1),
    value: d.by_status[s] ?? 0,
    color: STATUS_COLORS[s],
  }));
  const catData = Object.entries(d.by_category)
    .sort((x, y) => y[1] - x[1])
    .map(([name, value], i) => ({ name, value, color: CHART_COLORS[i % CHART_COLORS.length] }));
  const attention = (t.data?.items ?? []).filter((x) => x.health !== "On Track").length;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {me?.user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-slate-500">
          {me?.team.name} · last {d.days} days
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Open", d.totals.open, "tickets waiting for a reply", <Inbox key="i" className="h-4 w-4" />],
          ["Pending", d.totals.pending, "waiting on customers", <Clock key="c" className="h-4 w-4" />],
          ["Resolved", d.totals.resolved, "all time", <CheckCircle2 key="r" className="h-4 w-4" />],
          [
            "First response",
            fmtMinutes(d.avg_first_response_min),
            `target ≤ ${fmtMinutes(d.sla_first_response_minutes)}`,
            <Timer key="t" className="h-4 w-4" />,
          ],
          [
            "SLA met",
            d.sla.compliance_pct === null ? "—" : `${d.sla.compliance_pct}%`,
            `${d.sla.breached} breached`,
            <AlertTriangle key="a" className="h-4 w-4" />,
          ],
        ].map(([label, value, sub, icon]) => (
          <Card key={label as string} className="p-4">
            <div className="flex items-center justify-between text-sm text-slate-600">
              {label as string}
              <span className="text-slate-400">{icon}</span>
            </div>
            <div className="mt-1 text-3xl font-semibold tracking-tight">{value as string | number}</div>
            <div className="text-xs text-slate-500">{sub as string}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-2 text-base font-semibold">Tickets by status</div>
          <div className="grid grid-cols-2 items-center gap-2">
            <Donut data={statusData} center={d.totals.all_time} sub="Total" />
            <Legend data={statusData} />
          </div>
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3">
          <StatCard
            label="New tickets"
            value={d.totals.created}
            cur={d.totals.created}
            prev={d.totals.created_prev}
            sub={`last ${d.days} days`}
            icon={<Inbox className="h-4 w-4" />}
          />
          <StatCard
            label="Avg resolution"
            value={fmtHours(d.avg_resolution_h)}
            sub="created → resolved"
            icon={<Timer className="h-4 w-4" />}
          />
          <StatCard
            label="AI drafts sent unchanged"
            value={d.ai.unchanged_pct === null ? "—" : `${d.ai.unchanged_pct}%`}
            sub={`${d.ai.drafts_sent} AI-assisted replies`}
            icon={<Bot className="h-4 w-4" />}
          />
          <StatCard
            label="Needs attention"
            value={attention}
            sub="open tickets at SLA risk"
            icon={<AlertTriangle className="h-4 w-4" />}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <div className="mb-1 flex items-center justify-between">
            <div className="text-base font-semibold">Ticket volume</div>
            <div className="flex gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-brand-500" />
                Created
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-emerald-500" />
                Resolved
              </span>
            </div>
          </div>
          <VolumeChart data={d.volume} />
        </Card>
        <Card className="p-5 lg:col-span-2">
          <div className="mb-2 text-base font-semibold">Tickets by category</div>
          <div className="grid grid-cols-2 items-center gap-2">
            <Donut data={catData} center={d.totals.created} sub="This period" />
            <Legend data={catData} />
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <div className="text-base font-semibold">Open tickets by priority</div>
          <Link
            href="/tickets?status=open,pending"
            className="text-sm font-medium text-brand-600 hover:underline"
          >
            View all
          </Link>
        </div>
        {t.data?.items.length ? (
          <TicketTable items={t.data.items} staff />
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-slate-500">
            <BookOpenCheck className="h-8 w-8 text-slate-400" />
            No open tickets. Nice work.
          </div>
        )}
      </Card>
    </div>
  );
}
