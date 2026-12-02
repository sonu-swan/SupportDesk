"use client";
import { ChevronLeft, ChevronRight, Inbox, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import TicketTable from "@/components/ticket-table";
import { Button, Card, Empty, ErrorBox, PageLoader, Select, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import { Paged, TeamInfo, TicketItem, TicketStats } from "@/lib/types";

function TicketsView() {
  const { me } = useAuth();
  const staff = me?.user.role !== "customer";
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(q);
  const [f, setF] = useState({
    status: params.get("status") ?? "",
    priority: "",
    category: "",
    assignee: "",
    sort: "created_at:desc",
  });
  const [page, setPage] = useState(1);
  useEffect(() => {
    setQ(params.get("q") ?? "");
  }, [params]);
  useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);
  const [sort, order] = f.sort.split(":");
  const qs = new URLSearchParams({ page: String(page), page_size: "15", sort, order });
  if (debounced.trim()) qs.set("q", debounced.trim());
  (["status", "priority", "category"] as const).forEach((k) => f[k] && qs.set(k, f[k]));
  if (f.assignee && staff) qs.set("assignee_id", f.assignee);
  const list = useApi<Paged<TicketItem>>(`/tickets?${qs}`, { poll: 20000 });
  const stats = useApi<TicketStats>("/tickets/stats", { poll: 20000 });
  const team = useApi<TeamInfo>("/team");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value });
    setPage(1);
  };
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;
  const s = stats.data;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{staff ? "Tickets" : "My tickets"}</h1>
          <p className="text-sm text-slate-500">
            {staff
              ? "Everything your customers have asked, in one place."
              : "Track your requests and reply to our team."}
          </p>
        </div>
        <Link href="/tickets/new">
          <Button>
            <Plus className="h-4 w-4" />
            New ticket
          </Button>
        </Link>
      </div>
      {s && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total tickets"
            value={s.total}
            cur={s.created_last_7d}
            prev={s.created_prev_7d}
            sub="new this week vs last"
          />
          <StatCard label="Open" value={s.open} sub="waiting for a reply" />
          <StatCard label="Pending" value={s.pending} sub="waiting on customer" />
          <StatCard label="Resolved" value={s.resolved + s.closed} sub="resolved or closed" />
        </div>
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-10"
              placeholder="Search tickets by subject, details or #number…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select className="!w-auto" value={f.status} onChange={set("status")} aria-label="Status">
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="pending">Pending</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </Select>
          {staff && (
            <Select className="!w-auto" value={f.priority} onChange={set("priority")} aria-label="Priority">
              <option value="">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </Select>
          )}
          <Select className="!w-auto" value={f.category} onChange={set("category")} aria-label="Category">
            <option value="">All categories</option>
            {(team.data?.categories ?? []).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          {staff && (
            <Select className="!w-auto" value={f.assignee} onChange={set("assignee")} aria-label="Assignee">
              <option value="">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </Select>
          )}
          <Select className="!w-auto" value={f.sort} onChange={set("sort")} aria-label="Sort">
            <option value="created_at:desc">Newest first</option>
            <option value="created_at:asc">Oldest first</option>
            <option value="priority:desc">Highest priority</option>
            <option value="updated_at:desc">Recently updated</option>
          </Select>
        </div>
        {list.loading && !list.data ? (
          <PageLoader />
        ) : list.error ? (
          <div className="p-4">
            <ErrorBox message={list.error} onRetry={list.reload} />
          </div>
        ) : list.data?.items.length ? (
          <>
            <TicketTable items={list.data.items} staff={staff} />
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
              <span>
                Showing {(page - 1) * list.data.page_size + 1}–
                {Math.min(page * list.data.page_size, list.data.total)} of {list.data.total}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span>
                  Page {page} of {pages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <Empty
            icon={<Inbox className="h-6 w-6" />}
            title="No tickets match"
            hint={
              debounced || f.status || f.priority || f.category || f.assignee
                ? "Try clearing a filter or search term."
                : "Create the first ticket to get started."
            }
            action={
              <Link href="/tickets/new">
                <Button size="sm">New ticket</Button>
              </Link>
            }
          />
        )}
      </Card>
    </div>
  );
}

export default function TicketsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <TicketsView />
    </Suspense>
  );
}
