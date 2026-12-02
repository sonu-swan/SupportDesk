"use client";
import clsx from "clsx";
import {
  BarChart3,
  Bell,
  BookOpen,
  CheckCheck,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Settings,
  Ticket,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { Notice } from "@/lib/types";
import { Avatar } from "./ui";

const STAFF_NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tickets", label: "Tickets", icon: Ticket },
  { href: "/knowledge", label: "Knowledge Base", icon: BookOpen },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];
const ADMIN_NAV = [
  { href: "/team", label: "Team", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];
const CUSTOMER_NAV = [
  { href: "/tickets", label: "My Tickets", icon: Ticket },
  { href: "/tickets/new", label: "New Ticket", icon: PlusCircle },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { me, logout } = useAuth();
  const path = usePathname();
  if (!me) return null;
  const role = me.user.role;
  const groups =
    role === "customer"
      ? [{ title: "Support", items: CUSTOMER_NAV }]
      : [
          { title: "Menu", items: STAFF_NAV },
          ...(role === "admin" ? [{ title: "Workspace", items: ADMIN_NAV }] : []),
        ];
  const active = (h: string) =>
    h === "/"
      ? path === "/"
      : h === "/tickets"
        ? path === "/tickets" || (path.startsWith("/tickets/") && path !== "/tickets/new")
        : path.startsWith(h);
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-500 text-white">
          <LifeBuoy className="h-5 w-5" />
        </span>
        <div className="leading-tight">
          <div className="font-semibold">SupportDesk</div>
          <div className="max-w-[9rem] truncate text-xs text-slate-500">{me.team.name}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {g.title}
            </div>
            <div className="space-y-1">
              {g.items.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  className={clsx(
                    "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition",
                    active(href)
                      ? "bg-brand-50 text-brand-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-ink"
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  {label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="m-3 flex items-center gap-3 rounded-md bg-slate-50 p-3">
        <Avatar name={me.user.name} size={36} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{me.user.name}</div>
          <div className="text-xs capitalize text-slate-500">{me.user.role}</div>
        </div>
        <button
          onClick={logout}
          title="Sign out"
          className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-red-600"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { data, reload } = useApi<{ unread: number; items: Notice[] }>("/notifications?limit=8", {
    poll: 20000,
  });
  const go = async (n: Notice) => {
    setOpen(false);
    if (!n.read) {
      await api(`/notifications/${n.id}/read`, { method: "POST", body: {} }).catch(() => undefined);
      reload();
    }
    if (n.ticket_id) router.push(`/tickets/${n.ticket_id}`);
  };
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative rounded-md border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-50"
      >
        <Bell className="h-[18px] w-[18px]" />
        {!!data?.unread && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[22rem] rounded-lg border border-slate-200 bg-white p-3 shadow-pop">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="font-semibold">Notifications</span>
              <button
                onClick={async () => {
                  await api("/notifications/read-all", { method: "POST", body: {} });
                  reload();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            </div>
            <div className="max-h-96 space-y-1 overflow-y-auto">
              {data?.items.length ? (
                data.items.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => go(n)}
                    className={clsx(
                      "flex w-full gap-2.5 rounded-md p-2.5 text-left hover:bg-slate-50",
                      !n.read && "bg-brand-50/50"
                    )}
                  >
                    <span
                      className={clsx(
                        "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                        n.read ? "bg-transparent" : "bg-brand-500"
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{n.title}</span>
                      <span className="block truncate text-xs text-slate-500">{n.body}</span>
                      <span className="text-[11px] text-slate-400">{timeAgo(n.created_at)}</span>
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-8 text-center text-sm text-slate-500">You&apos;re all caught up.</p>
              )}
            </div>
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="mt-2 block rounded-md border border-slate-200 py-2 text-center text-sm font-medium hover:bg-slate-50"
            >
              Go to notification center
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  return (
    <div className="flex h-screen overflow-hidden">
      <div className="hidden lg:block">
        <Sidebar />
      </div>
      {drawer && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="relative">
            <Sidebar onNavigate={() => setDrawer(false)} />
            <button
              onClick={() => setDrawer(false)}
              className="absolute right-2 top-4 rounded-lg p-1.5 text-slate-400"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setDrawer(false)} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-8">
          <button
            className="rounded-md border border-slate-200 p-2.5 lg:hidden"
            onClick={() => setDrawer(true)}
            aria-label="Open menu"
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>
          <form
            className="relative max-w-md flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(`/tickets?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search tickets by subject, details or #number…"
              className="input bg-slate-50 !py-2 pl-10"
            />
          </form>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
