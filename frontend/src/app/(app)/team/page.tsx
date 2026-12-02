"use client";
import clsx from "clsx";
import { UserPlus } from "lucide-react";
import { FormEvent, useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorBox,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  Tabs,
  useToast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cap, fmtDate } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Member, Role } from "@/lib/types";

const PRESENCE: Record<string, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-400",
  offline: "bg-red-400",
};

export default function TeamPage() {
  const { me } = useAuth();
  const toast = useToast();
  const admin = me?.user.role === "admin";
  const [tab, setTab] = useState<"staff" | "customers">("staff");
  const m = useApi<{ items: Member[] }>(
    admin ? `/team/members${tab === "customers" ? "?role=customer" : ""}` : null,
    { poll: 30000 }
  );
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", role: "agent" as Role, password: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!admin)
    return (
      <Card className="mx-auto max-w-xl p-8 text-center text-sm text-slate-500">
        Only workspace admins can manage the team.
      </Card>
    );
  const update = async (u: Member, body: Record<string, unknown>) => {
    try {
      await api(`/team/members/${u.id}`, { method: "PATCH", body });
      toast("Member updated");
      m.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Update failed", "err");
    }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/team/members", { body: f });
      toast("Member added");
      setOpen(false);
      setF({ name: "", email: "", role: "agent", password: "" });
      m.reload();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Could not add member");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Manage team</h1>
          <p className="text-sm text-slate-500">Manage members and what they are allowed to do.</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Add member
        </Button>
      </div>
      <Card>
        <div className="px-4 pt-2">
          <Tabs
            tabs={[
              { id: "staff", label: "Admins & agents" },
              { id: "customers", label: "Customers" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
        {m.loading && !m.data ? (
          <PageLoader />
        ) : m.error ? (
          <div className="p-4">
            <ErrorBox message={m.error} onRetry={m.reload} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-slate-100 bg-slate-50/60">
                <tr>
                  <th className="th">Member</th>
                  <th className="th">Joined</th>
                  <th className="th">Status</th>
                  <th className="th">Role</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.data?.items.map((u) => (
                  <tr key={u.id} className={clsx(!u.is_active && "opacity-60")}>
                    <td className="td">
                      <span className="flex items-center gap-3">
                        <Avatar name={u.name} size={36} />
                        <span>
                          <span className="block font-medium">
                            {u.name}
                            {u.id === me?.user.id && (
                              <span className="ml-1.5 text-xs text-slate-400">(you)</span>
                            )}
                          </span>
                          <span className="text-xs text-slate-500">{u.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="td text-slate-500">{fmtDate(u.created_at)}</td>
                    <td className="td">
                      {u.is_active ? (
                        <span className="inline-flex items-center gap-2 text-sm">
                          <i className={`h-2 w-2 rounded-full ${PRESENCE[u.presence]}`} />
                          {cap(u.presence)}
                        </span>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-600 ring-slate-200">Deactivated</Badge>
                      )}
                    </td>
                    <td className="td">
                      <Select
                        className="!w-32 !py-1.5"
                        value={u.role}
                        disabled={u.id === me?.user.id}
                        onChange={(e) => update(u, { role: e.target.value })}
                      >
                        <option value="admin">Admin</option>
                        <option value="agent">Agent</option>
                        <option value="customer">Customer</option>
                      </Select>
                    </td>
                    <td className="td text-right">
                      {u.id !== me?.user.id && (
                        <Button
                          size="sm"
                          variant={u.is_active ? "danger" : "secondary"}
                          onClick={() => update(u, { is_active: !u.is_active })}
                        >
                          {u.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!m.data?.items.length && (
                  <tr>
                    <td colSpan={5} className="td py-10 text-center text-slate-500">
                      No {tab === "customers" ? "customers" : "members"} yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a team member"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-member" loading={busy}>
              Add Member
            </Button>
          </>
        }
      >
        <form id="add-member" onSubmit={add} className="space-y-4">
          {err && <ErrorBox message={err} />}
          <Field label="Full name">
            <Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              required
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Role">
            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
              <option value="customer">Customer</option>
            </Select>
          </Field>
          <Field label="Temporary password" hint="Share it securely.">
            <Input
              type="password"
              required
              minLength={8}
              maxLength={72}
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
