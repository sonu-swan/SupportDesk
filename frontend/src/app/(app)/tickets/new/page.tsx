"use client";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Button, Card, ErrorBox, Field, Input, Select, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import { TeamInfo, TicketDetail } from "@/lib/types";

export default function NewTicketPage() {
  const { me } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const team = useApi<TeamInfo>("/team");
  const [f, setF] = useState({ subject: "", description: "", category: "", phone: "", reference: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const details: Record<string, string> = {};
      if (f.phone.trim()) details.phone = f.phone.trim();
      if (f.reference.trim()) details.reference = f.reference.trim();
      const t = await api<TicketDetail>("/tickets", {
        body: {
          subject: f.subject,
          description: f.description,
          category: f.category || null,
          customer_details: details,
        },
      });
      toast(`Ticket #${t.number} created`);
      router.push(`/tickets/${t.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the ticket");
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Create a ticket</h1>
      <p className="mb-6 text-sm text-slate-500">
        Tell us what&apos;s going on and our team will get back to you.
      </p>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-5">
          {error && <ErrorBox message={error} />}
          <Field label="Subject">
            <Input
              required
              minLength={3}
              maxLength={200}
              placeholder="Short summary of the problem"
              value={f.subject}
              onChange={set("subject")}
            />
          </Field>
          <Field label="Category" hint="Not sure? Leave it blank and we will work it out.">
            <Select value={f.category} onChange={set("category")}>
              <option value="">Not sure</option>
              {(team.data?.categories ?? []).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field
            label="Description"
            hint="Include what you expected, what happened, and anything you already tried."
          >
            <Textarea
              required
              minLength={10}
              maxLength={10000}
              rows={7}
              placeholder="Describe your issue in detail…"
              value={f.description}
              onChange={set("description")}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Order or account ID (optional)">
              <Input maxLength={100} value={f.reference} onChange={set("reference")} />
            </Field>
            <Field label="Phone (optional)">
              <Input maxLength={40} value={f.phone} onChange={set("phone")} />
            </Field>
          </div>
          <p className="text-xs text-slate-500">
            Your team classifies this ticket and writes the reply. Nothing is sent to{" "}
            {me?.user.name.split(" ")[0] ?? "you"} without a person reviewing it.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Submit ticket
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
