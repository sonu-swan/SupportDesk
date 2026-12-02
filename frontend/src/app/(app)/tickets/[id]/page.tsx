"use client";
import clsx from "clsx";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Lock,
  RefreshCw,
  Send,
  Bot,
  Trash2,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorBox,
  HealthPill,
  PageLoader,
  PriorityTag,
  ProgressBar,
  SentimentTag,
  Select,
  Spinner,
  StatusPill,
  Tabs,
  Textarea,
  useToast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cap, fmtDate, timeAgo } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Member, Priority, Status, TeamInfo, TicketDetail, TicketEvent } from "@/lib/types";

function describe(e: TicketEvent): string {
  const d = e.data as Record<string, string | number | boolean | null>;
  switch (e.type) {
    case "ticket_created":
      return "Ticket created";
    case "ai_classified":
      return `AI classified: ${d.category} · ${cap(String(d.priority))} priority · ${d.sentiment}`;
    case "ai_draft_generated":
      return d.answerable
        ? `AI prepared a draft from ${d.sources} source(s)`
        : "AI found no relevant knowledge for a draft";
    case "ai_draft_sent":
      return d.edited ? "Agent sent the AI draft (edited)" : "Agent sent the AI draft unchanged";
    case "ai_draft_discarded":
      return "AI draft discarded";
    case "status_changed":
      return `Status: ${d.from} → ${d.to}`;
    case "priority_changed":
      return `Priority: ${d.from} → ${d.to}`;
    case "category_changed":
      return `Category: ${d.from ?? "none"} → ${d.to ?? "none"}`;
    case "assigned":
      return d.to ? "Assignee changed" : "Unassigned";
    case "reply_sent":
      return "Public reply sent";
    case "internal_note":
      return "Internal note added";
    case "customer_replied":
      return "Customer replied";
    default:
      return e.type.replace(/_/g, " ");
  }
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const toast = useToast();
  const staff = me?.user.role !== "customer";
  const t = useApi<TicketDetail>(`/tickets/${id}`, { poll: 8000 });
  const members = useApi<{ items: Member[] }>(staff ? "/team/members" : null);
  const team = useApi<TeamInfo>("/team");
  const [tab, setTab] = useState<"public" | "internal">("public");
  const [body, setBody] = useState("");
  const [fromDraft, setFromDraft] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  if (t.loading && !t.data) return <PageLoader />;
  if (t.error || !t.data) return <ErrorBox message={t.error ?? "Ticket not found"} onRetry={t.reload} />;
  const d = t.data;
  const ai = d.ai;

  const run = async (key: string, fn: () => Promise<TicketDetail>, ok?: string) => {
    setBusy(key);
    try {
      t.setData(await fn());
      if (ok) toast(ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "err");
    } finally {
      setBusy(null);
    }
  };
  const patch = (key: string, b: Record<string, unknown>, ok?: string) =>
    run(key, () => api<TicketDetail>(`/tickets/${id}`, { method: "PATCH", body: b }), ok);
  const send = () =>
    run(
      "send",
      async () => {
        const r = await api<TicketDetail>(`/tickets/${id}/messages`, {
          body: { body, kind: staff ? tab : "public", from_ai_draft: staff && tab === "public" && fromDraft },
        });
        setBody("");
        setFromDraft(false);
        return r;
      },
      tab === "internal" && staff ? "Note added" : "Reply sent"
    );
  const closed = d.status === "closed";

  const conversation = (
    <Card className="p-5">
      <div className="space-y-5">
        {d.messages.map((m) => {
          const mine = m.sender_role !== "customer";
          const internal = m.kind === "internal";
          return (
            <div key={m.id} className={clsx("flex gap-3", mine && !internal && "flex-row-reverse")}>
              <Avatar name={m.sender?.name ?? "?"} size={34} />
              <div className={clsx("max-w-[85%] min-w-0", mine && !internal && "text-right")}>
                <div
                  className="mb-1 flex items-center gap-2 text-xs text-slate-500"
                  style={{ justifyContent: mine && !internal ? "flex-end" : "flex-start" }}
                >
                  <span className="font-medium text-ink">{m.sender?.name ?? "Unknown"}</span>
                  <span>{timeAgo(m.created_at)}</span>
                  {m.ai_assisted && (
                    <Badge className="bg-brand-50 text-brand-700 ring-brand-200">
                      <Bot className="h-3 w-3" />
                      {m.ai_edited ? "AI draft, edited" : "AI draft"}
                    </Badge>
                  )}
                </div>
                <div
                  className={clsx(
                    "whitespace-pre-wrap rounded-md px-4 py-3 text-left text-sm leading-relaxed",
                    internal
                      ? "border border-amber-200 bg-amber-50 text-amber-900"
                      : mine
                        ? "bg-brand-500 text-white"
                        : "bg-slate-100 text-ink"
                  )}
                >
                  {internal && (
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-medium">
                      <Lock className="h-3 w-3" />
                      Internal note. Not visible to the customer
                    </div>
                  )}
                  {m.body}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );

  const draftPanel = staff && tab === "public" && ai && (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
        <Bot className="h-4 w-4 text-slate-500" />
        Suggested reply
        <span className="ml-auto text-xs font-normal text-slate-500">Never sent automatically</span>
      </div>
      {ai.draft_status === "ready" && ai.draft ? (
        <>
            <p className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
            {ai.draft}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ai.draft_sources.map((s) => (
              <Badge key={s.n} className="bg-white text-slate-600 ring-slate-200">
                <BookOpen className="h-3 w-3" />[{s.n}] {s.document_name}
                {s.page ? ` p.${s.page}` : ""}
              </Badge>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                setBody(ai.draft ?? "");
                setFromDraft(true);
              }}
            >
              <Wand2 className="h-3.5 w-3.5" />
              Use draft
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={busy === "regen"}
              onClick={() =>
                run(
                  "regen",
                  () => api<TicketDetail>(`/tickets/${id}/ai-draft`, { body: {} }),
                  "Draft regenerated"
                )
              }
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFromDraft(false);
                run("discard", () => api<TicketDetail>(`/tickets/${id}/ai-draft/discard`, { body: {} }));
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Discard
            </Button>
          </div>
        </>
      ) : ai.draft_status === "no_sources" ? (
        <div className="text-sm text-slate-600">
          No relevant knowledge-base content was found, so no draft was written rather than guessing. Reply
          manually, or add documentation for this topic.
          <div className="mt-2">
            <Button
              size="sm"
              variant="secondary"
              loading={busy === "regen"}
              onClick={() => run("regen", () => api<TicketDetail>(`/tickets/${id}/ai-draft`, { body: {} }))}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </Button>
          </div>
        </div>
      ) : ai.status === "pending" ? (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner className="h-4 w-4" />
          AI is analysing this ticket…
        </div>
      ) : ai.status === "off" ? (
        <p className="text-sm text-slate-600">AI assistance is turned off for this workspace.</p>
      ) : (
        <div className="text-sm text-slate-600">
          {ai.draft_status === "sent" ? "The draft for this ticket was used." : "Draft discarded."}
          <div className="mt-2">
            <Button
              size="sm"
              variant="secondary"
              loading={busy === "regen"}
              onClick={() =>
                run(
                  "regen",
                  () => api<TicketDetail>(`/tickets/${id}/ai-draft`, { body: {} }),
                  "Draft regenerated"
                )
              }
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Generate a new draft
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  const composer = closed ? (
    <Card className="p-4 text-center text-sm text-slate-500">
      This ticket is closed.
      {!staff && (
        <>
          {" "}
          <Link className="font-medium text-brand-600 hover:underline" href="/tickets/new">
            Open a new ticket
          </Link>
        </>
      )}
    </Card>
  ) : (
    <Card className="space-y-3 p-4">
      {staff && (
        <Tabs
          tabs={[
            { id: "public", label: "Public reply" },
            { id: "internal", label: "Internal note" },
          ]}
          value={tab}
          onChange={(v) => {
            setTab(v);
            if (v === "internal") setFromDraft(false);
          }}
        />
      )}
      {draftPanel}
      <Textarea
        rows={5}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={
          tab === "internal" && staff ? "Write a private note for your team…" : "Write your reply…"
        }
        className={tab === "internal" && staff ? "!border-amber-200 !bg-amber-50" : ""}
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">
          {fromDraft ? "Started from an AI draft. Edit freely before sending." : ""}
        </span>
        <Button loading={busy === "send"} disabled={!body.trim()} onClick={send}>
          <Send className="h-4 w-4" />
          {tab === "internal" && staff ? "Add note" : "Send reply"}
        </Button>
      </div>
    </Card>
  );

  const header = (
    <div>
      <Link
        href="/tickets"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Tickets
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs text-slate-400">#{String(d.number).padStart(3, "0")}</div>
          <h1 className="text-xl font-semibold tracking-tight">{d.subject}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusPill status={d.status} />
            {staff && <HealthPill health={d.health} />}
            {d.category && <Badge className="bg-slate-100 text-slate-600 ring-slate-200">{d.category}</Badge>}
          </div>
        </div>
        {staff && d.status !== "resolved" && d.status !== "closed" && (
          <Button
            variant="secondary"
            loading={busy === "resolve"}
            onClick={() => patch("resolve", { status: "resolved" }, "Marked as resolved")}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Mark resolved
          </Button>
        )}
      </div>
    </div>
  );

  if (!staff)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {header}
        {conversation}
        {composer}
      </div>
    );

  const agents = (members.data?.items ?? []).filter((m) => m.is_active);
  const aiPrio = ai?.priority as Priority | null | undefined;
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {header}
      <div className="grid gap-5 xl:grid-cols-[270px_minmax(0,1fr)_330px]">
        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <div className="text-sm font-semibold">Requester</div>
            <div className="flex items-center gap-3">
              <Avatar name={d.customer?.name ?? "?"} size={40} />
              <div className="min-w-0">
                <div className="truncate font-medium">{d.customer?.name}</div>
                <div className="truncate text-xs text-slate-500">{d.customer?.email}</div>
              </div>
            </div>
            {Object.keys(d.customer_details).length > 0 && (
              <dl className="space-y-1 text-xs">
                {Object.entries(d.customer_details).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt className="capitalize text-slate-500">{k}</dt>
                    <dd className="truncate font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
          <Card className="space-y-4 p-4">
            <div className="text-sm font-semibold">Properties</div>
            <label className="block text-xs font-medium text-slate-500">
              Assignee
              <Select
                className="mt-1 !py-2"
                value={d.assignee?.id ?? ""}
                onChange={(e) =>
                  patch("assignee", { assignee_id: e.target.value || null }, "Assignee updated")
                }
              >
                <option value="">Unassigned</option>
                {agents.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === me?.user.id ? " (you)" : ""}
                  </option>
                ))}
              </Select>
            </label>
            {d.assignee?.id !== me?.user.id && (
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => patch("assignee", { assignee_id: me?.user.id }, "Assigned to you")}
              >
                Assign to me
              </Button>
            )}
            <label className="block text-xs font-medium text-slate-500">
              Status
              <Select
                className="mt-1 !py-2"
                value={d.status}
                onChange={(e) => patch("status", { status: e.target.value as Status })}
              >
                {["open", "pending", "resolved", "closed"].map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </label>
            <div>
              <label className="block text-xs font-medium text-slate-500">
                Priority
                <Select
                  className="mt-1 !py-2"
                  value={d.priority}
                  onChange={(e) => patch("priority", { priority: e.target.value })}
                >
                  {["low", "normal", "high", "urgent"].map((s) => (
                    <option key={s} value={s}>
                      {cap(s)}
                    </option>
                  ))}
                </Select>
              </label>
              {aiPrio && (
                <div className="mt-1.5 flex items-center justify-between rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs text-brand-800">
                  <span className="flex items-center gap-1.5">
                    <Bot className="h-3 w-3" />
                    Suggests <PriorityTag priority={aiPrio} />
                  </span>
                  {aiPrio !== d.priority && (
                    <button
                      className="font-semibold underline"
                      onClick={() => patch("priority", { priority: aiPrio })}
                    >
                      Apply
                    </button>
                  )}
                </div>
              )}
              {ai?.priority_overridden && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Changed by your team from the AI suggestion.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">
                Category
                <Select
                  className="mt-1 !py-2"
                  value={d.category ?? ""}
                  onChange={(e) => patch("category", { category: e.target.value || null })}
                >
                  <option value="">None</option>
                  {(team.data?.categories ?? []).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </label>
              {ai?.category && ai.category !== d.category && (
                <div className="mt-1.5 flex items-center justify-between rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs text-brand-800">
                  <span className="flex items-center gap-1.5">
                    <Bot className="h-3 w-3" />
                    Suggests {ai.category}
                  </span>
                  <button
                    className="font-semibold underline"
                    onClick={() => patch("category", { category: ai.category })}
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              <div className="flex justify-between">
                <span>First reply due</span>
                <span className="font-medium text-ink">{fmtDate(d.first_response_due)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>First replied</span>
                <span className="font-medium text-ink">
                  {d.first_response_at ? fmtDate(d.first_response_at) : "Not yet"}
                </span>
              </div>
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {conversation}
          {composer}
        </div>

        <div className="space-y-4">
          {ai && (
            <Card className="space-y-3 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Bot className="h-4 w-4 text-slate-500" />
                Classification
              </div>
              {ai.status === "done" ? (
                <>
                  <p className="text-sm leading-relaxed text-slate-600">{ai.summary}</p>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">Sentiment</span>
                    <SentimentTag s={ai.sentiment} />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500">
                      <span>Classification confidence</span>
                      <span>{Math.round((ai.confidence ?? 0) * 100)}%</span>
                    </div>
                    <ProgressBar pct={(ai.confidence ?? 0) * 100} color="bg-brand-500" />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Model: {ai.provider}
                    {ai.provider === "mock" ? " (rule-based demo, not an LLM)" : ""}. Suggestions only; your
                    team decides.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  {ai.status === "pending"
                    ? "Analysing…"
                    : ai.status === "off"
                      ? "AI assistance is off."
                      : "AI analysis failed for this ticket."}
                </p>
              )}
              {ai.status === "done" && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === "reclass"}
                  onClick={() =>
                    run(
                      "reclass",
                      () => api<TicketDetail>(`/tickets/${id}/reclassify`, { body: {} }),
                      "Re-analysed"
                    )
                  }
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Re-analyse
                </Button>
              )}
            </Card>
          )}
          {ai && ai.draft_sources.length > 0 && (
            <Card className="space-y-3 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="h-4 w-4 text-brand-500" />
                Sources used
              </div>
              {ai.draft_sources.map((s) => (
                <div key={s.n} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-center justify-between text-sm font-medium">
                    <span>
                      [{s.n}] {s.document_name}
                    </span>
                    {s.page && <span className="text-xs text-slate-400">p.{s.page}</span>}
                  </div>
                  <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-slate-500">{s.excerpt}</p>
                  <div className="mt-1.5 text-[11px] text-slate-400">Similarity {s.score.toFixed(2)}</div>
                </div>
              ))}
            </Card>
          )}
          {!!d.customer_history?.length && (
            <Card className="space-y-2 p-4">
              <div className="text-sm font-semibold">Customer&apos;s other tickets</div>
              {d.customer_history.map((h) => (
                <Link
                  key={h.id}
                  href={`/tickets/${h.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg p-2 text-sm hover:bg-slate-50"
                >
                  <span className="truncate">
                    #{h.number} {h.subject}
                  </span>
                  <StatusPill status={h.status} />
                </Link>
              ))}
            </Card>
          )}
          <Card className="p-4">
            <div className="mb-3 text-sm font-semibold">Activity</div>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {(d.events ?? [])
                .slice()
                .reverse()
                .map((e, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand-400 ring-4 ring-white" />
                    <div className="text-slate-700">{describe(e)}</div>
                    <div className="text-xs text-slate-400">
                      {e.actor} · {timeAgo(e.created_at)}
                    </div>
                  </li>
                ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
