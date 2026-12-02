"use client";
import { Clock, Gauge, Inbox, ShieldCheck, Bot, Timer } from "lucide-react";
import { useState } from "react";
import { Donut, Legend, VolumeChart } from "@/components/charts";
import { Avatar, Card, ErrorBox, PageLoader, ProgressBar, Select, StatCard } from "@/components/ui";
import { cap, CHART_COLORS, fmtHours, fmtMinutes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Analytics } from "@/lib/types";

const PRIO_DOT: Record<string, string> = {
  urgent: "bg-red-500",
  high: "bg-orange-500",
  normal: "bg-amber-400",
  low: "bg-slate-400",
};
const toSlices = (o: Record<string, number>) =>
  Object.entries(o)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value], i) => ({ name: cap(name), value, color: CHART_COLORS[i % CHART_COLORS.length] }));

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const {
    data: d,
    error,
    loading,
    reload,
  } = useApi<Analytics>(`/analytics/overview?days=${days}`, { poll: 60000 });
  if (loading && !d) return <PageLoader />;
  if (error || !d) return <ErrorBox message={error ?? "Could not load analytics"} onRetry={reload} />;
  const target = d.sla_first_response_minutes;
  const sentiment = Object.entries(d.by_sentiment).map(([name, value]) => ({
    name: cap(name),
    value,
    color: { positive: "#22c55e", neutral: "#9ac3fd", negative: "#f71b1b" }[name] ?? "#5b5ef4",
  }));
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-slate-500">
            Response times, resolution times and how well AI assistance is working.
          </p>
        </div>
        <Select
          className="!w-auto"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          aria-label="Date range"
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Tickets created"
          value={d.totals.created}
          cur={d.totals.created}
          prev={d.totals.created_prev}
          icon={<Inbox className="h-4 w-4" />}
        />
        <StatCard
          label="Avg first response"
          value={fmtMinutes(d.avg_first_response_min)}
          cur={d.avg_first_response_min ?? undefined}
          prev={d.avg_first_response_prev_min ?? undefined}
          invert
          icon={<Timer className="h-4 w-4" />}
        />
        <StatCard
          label="Avg resolution time"
          value={fmtHours(d.avg_resolution_h)}
          sub="created → resolved"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="First-reply SLA met"
          value={d.sla.compliance_pct === null ? "—" : `${d.sla.compliance_pct}%`}
          sub={`${d.sla.breached} breached · target ${fmtMinutes(target)}`}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-baseline justify-between">
            <div className="text-base font-semibold">First response time by priority</div>
            <div className="text-xs text-slate-500">Target ≤ {fmtMinutes(target)}</div>
          </div>
          <div className="space-y-4">
            {d.first_response_by_priority.map((r) => {
              const ok = r.avg_min !== null && r.avg_min <= target;
              return (
                <div key={r.priority} className="grid grid-cols-[5.5rem_1fr_6rem] items-center gap-3 text-sm">
                  <span className="flex items-center gap-2">
                    <i className={`h-2.5 w-2.5 rounded-full ${PRIO_DOT[r.priority]}`} />
                    {cap(r.priority)}
                  </span>
                  <div className="relative h-3 rounded-full bg-slate-100">
                    {r.avg_min !== null && (
                      <div
                        className={`h-full rounded-full ${ok ? "bg-emerald-500" : "bg-red-500"}`}
                        style={{ width: `${Math.min(100, (r.avg_min / (target * 2)) * 100)}%` }}
                      />
                    )}
                    <span
                      className="absolute -top-1 bottom-[-4px] left-1/2 w-px bg-slate-400"
                      title="Target"
                    />
                  </div>
                  <span
                    className={`text-right font-medium ${r.avg_min === null ? "text-slate-400" : ok ? "text-emerald-600" : "text-red-600"}`}
                  >
                    {r.avg_min === null ? "No data" : fmtMinutes(r.avg_min)}
                    <span className="ml-1 text-xs font-normal text-slate-400">({r.count})</span>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-slate-400">
            The vertical line marks your SLA target. Bars to its right missed it.
          </p>
        </Card>
        <Card className="p-5">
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
          <VolumeChart data={d.volume} height={230} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {[
          ["By category", toSlices(d.by_category)],
          ["By priority", toSlices(d.by_priority)],
          ["Customer sentiment (AI)", sentiment],
        ].map(([title, data]) => (
          <Card key={title as string} className="p-5">
            <div className="mb-2 text-base font-semibold">{title as string}</div>
            <div className="grid grid-cols-2 items-center gap-2">
              <Donut data={data as never} height={160} />
              <Legend data={data as never} />
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="px-5 pt-5 text-base font-semibold">Agent performance</div>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full min-w-[720px]">
            <thead className="border-y border-slate-100 bg-slate-50/60">
              <tr>
                <th className="th">Agent</th>
                <th className="th">Assigned</th>
                <th className="th">Resolved</th>
                <th className="th">Open now</th>
                <th className="th">Avg response</th>
                <th className="th">Avg resolution</th>
                <th className="th w-48">SLA met</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.agents.map((a) => (
                <tr key={a.id}>
                  <td className="td">
                    <span className="flex items-center gap-2.5 font-medium">
                      <Avatar name={a.name} size={28} />
                      {a.name}
                    </span>
                  </td>
                  <td className="td tabular-nums">{a.assigned}</td>
                  <td className="td tabular-nums font-medium">{a.resolved}</td>
                  <td className="td tabular-nums">{a.open_now}</td>
                  <td className="td">{fmtMinutes(a.avg_first_response_min)}</td>
                  <td className="td">{fmtHours(a.avg_resolution_h)}</td>
                  <td className="td">
                    {a.sla_met_pct === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <ProgressBar
                          pct={a.sla_met_pct}
                          color={
                            a.sla_met_pct >= 80
                              ? "bg-emerald-500"
                              : a.sla_met_pct >= 60
                                ? "bg-amber-400"
                                : "bg-red-500"
                          }
                        />
                        <span className="w-10 text-xs tabular-nums text-slate-500">{a.sla_met_pct}%</span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2 text-base font-semibold">
          <Bot className="h-4 w-4 text-slate-500" />
          Drafts and classification
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Tickets classified", d.ai.classified, ""],
            ["Drafts generated", d.ai.drafts_generated, ""],
            ["AI-assisted replies sent", d.ai.drafts_sent, `${d.ai.sent_edited} edited by agents`],
            [
              "Sent unchanged",
              d.ai.unchanged_pct === null ? "—" : `${d.ai.unchanged_pct}%`,
              "agent accepted as written",
            ],
            [
              "Priority overridden",
              d.ai.override_pct === null ? "—" : `${d.ai.override_pct}%`,
              `${d.ai.priority_overrides} changed by agents`,
            ],
          ].map(([l, v, s]) => (
            <div key={l as string} className="rounded-md bg-slate-50 p-4">
              <div className="text-sm text-slate-500">{l as string}</div>
              <div className="mt-1 text-2xl font-semibold">{v as string | number}</div>
              <div className="text-xs text-slate-400">{s as string}</div>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
          <Gauge className="h-3.5 w-3.5" />
          “Sent unchanged” and “Priority overridden” show how much your team trusts the AI. Neither is an
          accuracy score.
        </p>
      </Card>
    </div>
  );
}
