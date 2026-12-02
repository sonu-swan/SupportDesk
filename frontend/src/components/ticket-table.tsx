"use client";
import Link from "next/link";
import { timeAgo } from "@/lib/format";
import { TicketItem } from "@/lib/types";
import { Avatar, HealthPill, PriorityTag, SentimentTag, StatusPill } from "./ui";

export default function TicketTable({ items, staff }: { items: TicketItem[]; staff: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px]">
        <thead className="border-b border-slate-100 bg-slate-50/60">
          <tr>
            <th className="th w-16">#ID</th>
            <th className="th">Subject</th>
            <th className="th">Status</th>
            {staff && <th className="th">Priority</th>}
            {staff && <th className="th">Assignee</th>}
            <th className="th">Category</th>
            {staff && <th className="th">Sentiment</th>}
            {staff ? <th className="th">Health</th> : <th className="th">Updated</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((t) => (
            <tr key={t.id} className="group transition hover:bg-brand-50/40">
              <td className="td font-mono text-xs text-slate-500">#{String(t.number).padStart(3, "0")}</td>
              <td className="td max-w-[22rem]">
                <Link
                  href={`/tickets/${t.id}`}
                  className="block truncate font-medium text-ink group-hover:text-brand-700"
                >
                  {t.subject}
                </Link>
                {staff && t.customer && (
                  <span className="text-xs text-slate-400">
                    {t.customer.name} · {timeAgo(t.created_at)}
                  </span>
                )}
              </td>
              <td className="td">
                <StatusPill status={t.status} />
              </td>
              {staff && (
                <td className="td">
                  <PriorityTag priority={t.priority} />
                </td>
              )}
              {staff && (
                <td className="td">
                  {t.assignee ? (
                    <span className="inline-flex items-center gap-2">
                      <Avatar name={t.assignee.name} size={24} />
                      <span className="text-sm">{t.assignee.name}</span>
                    </span>
                  ) : (
                    <span className="text-sm text-slate-400">Unassigned</span>
                  )}
                </td>
              )}
              <td className="td text-slate-600">{t.category ?? "—"}</td>
              {staff && (
                <td className="td">
                  <SentimentTag s={t.ai_sentiment} />
                </td>
              )}
              {staff ? (
                <td className="td">
                  <HealthPill health={t.health} />
                </td>
              ) : (
                <td className="td text-slate-500">{timeAgo(t.updated_at)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
