import type { Metadata } from "next";
import { ReactNode } from "react";
import Providers from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "SupportDesk AI",
  description: "Ticket queue, knowledge-base drafts, and human review before anything is sent",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-canvas font-sans text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
