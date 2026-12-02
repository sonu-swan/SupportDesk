"use client";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect } from "react";
import AppShell from "@/components/shell";
import { PageLoader } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function AppLayout({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !me) router.replace("/login");
  }, [loading, me, router]);
  if (loading || !me)
    return (
      <div className="flex h-screen items-center justify-center">
        <PageLoader />
      </div>
    );
  return <AppShell>{children}</AppShell>;
}
