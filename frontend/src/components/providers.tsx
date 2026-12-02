"use client";
import { ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";
import { ToastProvider } from "./ui";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  );
}
