"use client";
import clsx from "clsx";
import { Building2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AuthLayout from "@/components/auth-layout";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { registerTeam, registerCustomer, me, loading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"team" | "customer">("team");
  const [f, setF] = useState({ team_name: "", team_slug: "", name: "", email: "", password: "" });
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!loading && me) router.replace(me.user.role === "customer" ? "/tickets" : "/");
  }, [loading, me, router]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  const lookup = async () => {
    setWorkspace(null);
    if (f.team_slug.trim().length < 2) return;
    try {
      setWorkspace(
        (
          await api<{ name: string }>(`/auth/workspace/${encodeURIComponent(f.team_slug.trim())}`, {
            auth: false,
          })
        ).name
      );
    } catch {
      setWorkspace("");
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "team")
        await registerTeam({ team_name: f.team_name, name: f.name, email: f.email, password: f.password });
      else
        await registerCustomer({
          team_slug: f.team_slug.trim(),
          name: f.name,
          email: f.email,
          password: f.password,
        });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout>
      <h1 className="text-3xl font-semibold tracking-tight">Create an account</h1>
      <p className="mt-1.5 text-sm text-slate-500">Each company has its own workspace and data.</p>
      <div className="mt-6 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
        {(
          [
            ["team", "Set up my company", Building2],
            ["customer", "I'm a customer", UserRound],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setMode(id);
              setError(null);
            }}
            className={clsx(
              "flex items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition",
              mode === id ? "bg-white text-ink shadow-sm" : "text-slate-500"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {error && <ErrorBox message={error} />}
        {mode === "team" ? (
          <Field label="Company name">
            <Input
              required
              minLength={2}
              placeholder="Acme Inc."
              value={f.team_name}
              onChange={set("team_name")}
            />
          </Field>
        ) : (
          <Field
            label="Workspace code"
            hint={
              workspace
                ? `✓ ${workspace}`
                : workspace === ""
                  ? "No workspace found with that code"
                  : "Ask your support provider for their workspace code"
            }
          >
            <Input
              required
              placeholder="e.g. acme-cloud"
              value={f.team_slug}
              onChange={set("team_slug")}
              onBlur={lookup}
            />
          </Field>
        )}
        <Field label="Your name">
          <Input required placeholder="Jane Doe" value={f.name} onChange={set("name")} />
        </Field>
        <Field label="Email">
          <Input
            type="email"
            required
            placeholder="you@company.com"
            value={f.email}
            onChange={set("email")}
          />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <Input
            type="password"
            required
            minLength={8}
            maxLength={72}
            value={f.password}
            onChange={set("password")}
          />
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          {mode === "team" ? "Create workspace" : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
