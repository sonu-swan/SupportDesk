import { LifeBuoy } from "lucide-react";
import { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4 lg:p-10">
      <div className="grid w-full max-w-6xl overflow-hidden rounded-lg bg-white p-3 shadow-pop lg:grid-cols-2">
        <div className="flex flex-col justify-center px-6 py-10 sm:px-14">{children}</div>
        <div className="relative hidden overflow-hidden rounded-md bg-brand-600 p-10 text-white lg:flex lg:flex-col">
          <div className="flex items-center gap-2 text-lg font-semibold">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-white/15">
              <LifeBuoy className="h-5 w-5" />
            </span>
            SupportDesk
          </div>
          <h2 className="mt-16 text-4xl font-semibold leading-tight">
            Classify tickets and draft replies from your docs.
          </h2>
          <p className="mt-4 max-w-md text-brand-100">
            Agents review sources, edit the draft, and send. Replies are never sent without a person.
          </p>
          <div className="mt-auto rounded-md border border-white/20 bg-brand-700 p-4">
            <div className="mb-3 text-xs font-medium text-brand-100">Example ticket</div>
            <div className="space-y-2.5">
              <div className="rounded-md bg-white p-3 text-sm text-slate-700">
                <b className="text-slate-900">Charged twice for my subscription</b>
                <div className="mt-1.5 text-[11px] text-slate-500">Urgent · Billing</div>
              </div>
              <div className="rounded-md bg-brand-800 p-3 text-xs leading-relaxed text-white/95">
                Draft: refunds for duplicate charges are processed immediately. Source: Refund policy.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
