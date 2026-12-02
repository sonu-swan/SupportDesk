"use client";
import { Copy, Plus, Bot, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Button,
  Card,
  ErrorBox,
  Field,
  Input,
  PageLoader,
  Select,
  Tabs,
  Toggle,
  useToast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { AuditItem, TeamInfo } from "@/lib/types";

type Tab = "workspace" | "sla" | "audit";

function describeAudit(a: AuditItem): string {
  const d = a.data as Record<string, string | number | boolean | string[] | null>;
  const t = a.ticket_number ? ` on #${a.ticket_number}` : "";
  switch (a.type) {
    case "team_created":
      return `created the workspace “${d.team}”`;
    case "member_added":
      return `added ${d.member} as ${d.role}`;
    case "member_updated":
      return `updated ${d.member}`;
    case "settings_updated":
      return `changed settings (${(d.changed as string[] | undefined)?.join(", ")})`;
    case "document_uploaded":
      return `uploaded “${d.document}”`;
    case "document_deleted":
      return `deleted “${d.document}”`;
    case "ticket_created":
      return `created ticket${t}`;
    case "status_changed":
      return `changed status ${d.from} → ${d.to}${t}`;
    case "priority_changed":
      return `changed priority ${d.from} → ${d.to}${t}`;
    case "assigned":
      return `changed the assignee${t}`;
    case "reply_sent":
      return `sent a reply${t}`;
    case "ai_classified":
      return `AI classified the ticket${t}`;
    case "ai_draft_generated":
      return `AI prepared a draft${t}`;
    case "ai_draft_sent":
      return `sent an AI draft${d.edited ? " (edited)" : ""}${t}`;
    default:
      return a.type.replace(/_/g, " ") + t;
  }
}

export default function SettingsPage() {
  const { me } = useAuth();
  const toast = useToast();
  const admin = me?.user.role === "admin";
  const [tab, setTab] = useState<Tab>("workspace");
  const team = useApi<TeamInfo>(admin ? "/team" : null);
  const [type, setType] = useState("");
  const audit = useApi<{ items: AuditItem[] }>(
    admin && tab === "audit" ? `/audit?limit=200${type ? `&type=${type}` : ""}` : null
  );
  const [f, setF] = useState({
    name: "",
    sla_first_response_minutes: 120,
    sla_resolution_hours: 48,
    ai_enabled: true,
    auto_draft: true,
    categories: [] as string[],
  });
  const [newCat, setNewCat] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = team.data;
    if (t?.settings) setF({ name: t.name, ...t.settings });
  }, [team.data]);
  if (!admin)
    return (
      <Card className="mx-auto max-w-xl p-8 text-center text-sm text-slate-500">
        Only workspace admins can change settings.
      </Card>
    );
  if (team.loading && !team.data) return <PageLoader />;
  if (team.error || !team.data)
    return <ErrorBox message={team.error ?? "Could not load settings"} onRetry={team.reload} />;
  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api("/team/settings", { method: "PATCH", body });
      toast("Settings saved");
      team.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save", "err");
    } finally {
      setBusy(false);
    }
  };
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500">
          Workspace details, service levels, AI behaviour and the audit trail.
        </p>
      </div>
      <Tabs
        tabs={[
          { id: "workspace", label: "Workspace" },
          { id: "sla", label: "SLA & AI" },
          { id: "audit", label: "Audit trail" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "workspace" && (
        <div className="space-y-6">
          <Card className="space-y-4 p-6">
            <div>
              <div className="text-base font-semibold">Workspace details</div>
              <div className="text-sm text-slate-500">Basic information about your company.</div>
            </div>
            <Field label="Workspace name">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field
              label="Workspace code"
              hint="Customers enter this when they register, so their tickets land in your workspace."
            >
              <div className="flex gap-2">
                <Input readOnly value={team.data.slug} />
                <Button
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(team.data!.slug);
                    toast("Code copied");
                  }}
                >
                  <Copy className="h-4 w-4" />
                  Copy
                </Button>
              </div>
            </Field>
            <p className="text-xs text-slate-500">
              Customer sign-up page: <span className="font-mono">{origin}/register</span>
            </p>
            <Button loading={busy} onClick={() => save({ name: f.name })}>
              Save
            </Button>
          </Card>
          <Card className="space-y-4 p-6">
            <div>
              <div className="text-base font-semibold">Ticket categories</div>
              <div className="text-sm text-slate-500">
                Customers pick from these, and the AI suggests one. Renaming does not change existing tickets.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {f.categories.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-sm text-ink"
                >
                  {c}
                  <button
                    aria-label={`Remove ${c}`}
                    onClick={() => setF({ ...f, categories: f.categories.filter((x) => x !== c) })}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Add a category"
                value={newCat}
                maxLength={40}
                onChange={(e) => setNewCat(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newCat.trim()) {
                    setF({ ...f, categories: [...new Set([...f.categories, newCat.trim()])] });
                    setNewCat("");
                  }
                }}
              />
              <Button
                variant="secondary"
                onClick={() => {
                  if (newCat.trim()) {
                    setF({ ...f, categories: [...new Set([...f.categories, newCat.trim()])] });
                    setNewCat("");
                  }
                }}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
            <Button
              loading={busy}
              disabled={!f.categories.length}
              onClick={() => save({ categories: f.categories })}
            >
              Save categories
            </Button>
          </Card>
        </div>
      )}

      {tab === "sla" && (
        <div className="space-y-6">
          <Card className="space-y-4 p-6">
            <div>
              <div className="text-base font-semibold">Service levels</div>
              <div className="text-sm text-slate-500">Used for the Health column and SLA analytics.</div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First response target (minutes)">
                <Input
                  type="number"
                  min={5}
                  max={10080}
                  value={f.sla_first_response_minutes}
                  onChange={(e) => setF({ ...f, sla_first_response_minutes: Number(e.target.value) })}
                />
              </Field>
              <Field label="Resolution target (hours)">
                <Input
                  type="number"
                  min={1}
                  max={720}
                  value={f.sla_resolution_hours}
                  onChange={(e) => setF({ ...f, sla_resolution_hours: Number(e.target.value) })}
                />
              </Field>
            </div>
            <Button
              loading={busy}
              onClick={() =>
                save({
                  sla_first_response_minutes: f.sla_first_response_minutes,
                  sla_resolution_hours: f.sla_resolution_hours,
                })
              }
            >
              Save service levels
            </Button>
          </Card>
          <Card className="space-y-5 p-6">
            <div className="flex items-center gap-2 text-base font-semibold">
              <Bot className="h-4 w-4 text-slate-500" />
              Classification and drafts
            </div>
            {[
              [
                "ai_enabled",
                "Enable AI assistance",
                "Classifies tickets (category, sentiment, suggested priority, summary) and can draft replies.",
              ],
              [
                "auto_draft",
                "Prepare a draft reply automatically",
                "Drafts are written from your knowledge base with citations. They are never sent to customers automatically.",
              ],
            ].map(([k, l, h]) => (
              <div key={k} className="flex items-start justify-between gap-6">
                <div>
                  <div className="font-medium">{l}</div>
                  <div className="text-sm text-slate-500">{h}</div>
                </div>
                <Toggle
                  checked={f[k as "ai_enabled" | "auto_draft"]}
                  disabled={k === "auto_draft" && !f.ai_enabled}
                  onChange={(v) => {
                    setF({ ...f, [k]: v });
                    save({ [k]: v });
                  }}
                />
              </div>
            ))}
            <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-500">
              AI priority is only a suggestion. Agents can change it at any time, and their choice is never
              overwritten.
            </p>
          </Card>
        </div>
      )}

      {tab === "audit" && (
        <Card>
          <div className="flex items-center justify-between p-4">
            <div className="text-base font-semibold">Audit trail</div>
            <Select
              className="!w-auto"
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="Filter"
            >
              <option value="">All events</option>
              <option value="member_added">Members added</option>
              <option value="settings_updated">Settings changes</option>
              <option value="status_changed">Status changes</option>
              <option value="priority_changed">Priority changes</option>
              <option value="ai_draft_sent">AI drafts sent</option>
              <option value="document_uploaded">Document uploads</option>
            </Select>
          </div>
          {audit.loading && !audit.data ? (
            <PageLoader />
          ) : audit.error ? (
            <div className="p-4">
              <ErrorBox message={audit.error} onRetry={audit.reload} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead className="border-y border-slate-100 bg-slate-50/60">
                  <tr>
                    <th className="th">When</th>
                    <th className="th">Who</th>
                    <th className="th">What</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.data?.items.map((a) => (
                    <tr key={a.id}>
                      <td className="td whitespace-nowrap text-slate-500">{fmtDate(a.created_at)}</td>
                      <td className="td font-medium">{a.actor}</td>
                      <td className="td text-slate-600">{describeAudit(a)}</td>
                    </tr>
                  ))}
                  {!audit.data?.items.length && (
                    <tr>
                      <td colSpan={3} className="td py-10 text-center text-slate-500">
                        No events yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
