"use client";
import clsx from "clsx";
import { BellOff, CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Empty, ErrorBox, PageLoader } from "@/components/ui";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Notice } from "@/lib/types";

export default function NotificationsPage() {
  const router = useRouter();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, error, loading, reload } = useApi<{ unread: number; items: Notice[] }>(
    `/notifications?limit=100${unreadOnly ? "&unread_only=true" : ""}`,
    { poll: 20000 }
  );
  const open = async (n: Notice) => {
    if (!n.read)
      await api(`/notifications/${n.id}/read`, { method: "POST", body: {} }).catch(() => undefined);
    if (n.ticket_id) router.push(`/tickets/${n.ticket_id}`);
    else reload();
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-500">{data ? `${data.unread} unread` : ""}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setUnreadOnly(!unreadOnly)}>
            {unreadOnly ? "Show all" : "Unread only"}
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              await api("/notifications/read-all", { method: "POST", body: {} });
              reload();
            }}
          >
            <CheckCheck className="h-4 w-4" />
            Mark all as read
          </Button>
        </div>
      </div>
      <Card>
        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <div className="p-4">
            <ErrorBox message={error} onRetry={reload} />
          </div>
        ) : data?.items.length ? (
          <ul className="divide-y divide-slate-100">
            {data.items.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => open(n)}
                  className={clsx(
                    "flex w-full items-start gap-3 p-4 text-left transition hover:bg-slate-50",
                    !n.read && "bg-brand-50/40"
                  )}
                >
                  <span
                    className={clsx(
                      "mt-2 h-2 w-2 shrink-0 rounded-full",
                      n.read ? "bg-slate-200" : "bg-brand-500"
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{n.title}</span>
                    <span className="block truncate text-sm text-slate-500">{n.body}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{timeAgo(n.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            icon={<BellOff className="h-6 w-6" />}
            title="You're all caught up"
            hint="New replies, assignments and urgent tickets will show up here."
          />
        )}
      </Card>
    </div>
  );
}
