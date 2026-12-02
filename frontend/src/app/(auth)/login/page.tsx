"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import AuthLayout from "@/components/auth-layout";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const DEMO = process.env.NEXT_PUBLIC_DEMO === "true";

export default function LoginPage() {
  const { login, me, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!loading && me) router.replace(me.user.role === "customer" ? "/tickets" : "/");
  }, [loading, me, router]);
  const attempt = async (em: string, pw: string) => {
    setBusy(true);
    setError(null);
    try {
      await login(em, pw);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    attempt(email, password);
  };
  return (
    <AuthLayout>
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1.5 text-sm text-slate-500">Use the email on your SupportDesk workspace.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {error && <ErrorBox message={error} />}
        <Field label="Email">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Don&apos;t have an account?{" "}
        <Link href="/register" className="font-medium text-brand-600 hover:underline">
          Register
        </Link>
      </p>
      {DEMO && (
        <div className="mt-8 rounded-md border border-slate-200 p-4 text-sm">
          <div className="mb-2 font-medium">
            Demo accounts <span className="font-normal text-slate-500">(local demo data only)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ["Admin", "admin@acme-cloud.io"],
              ["Agent", "ava@acme-cloud.io"],
              ["Customer", "jordan@customer-mail.io"],
            ].map(([l, em]) => (
              <Button
                key={l}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => attempt(em, "Demo@12345")}
              >
                {l}
              </Button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
