export type Role = "admin" | "agent" | "customer";
export type Status = "open" | "pending" | "resolved" | "closed";
export type Priority = "low" | "normal" | "high" | "urgent";
export type Health = "On Track" | "Warning" | "Breached";

export interface UserBrief {
  id: string;
  name: string;
  email?: string;
  role?: Role;
}
export interface Me {
  user: { id: string; name: string; email: string; role: Role };
  team: { id: string; name: string; slug: string };
}

export interface TicketItem {
  id: string;
  number: number;
  subject: string;
  status: Status;
  priority: Priority;
  category: string | null;
  created_at: string;
  updated_at: string;
  assignee: UserBrief | null;
  customer: UserBrief | null;
  health?: Health;
  ai_status?: string;
  ai_sentiment?: string | null;
  ai_priority?: Priority | null;
  ai_category?: string | null;
  priority_overridden?: boolean;
  first_response_at?: string | null;
  resolved_at?: string | null;
  tags?: string[];
  first_response_due?: string;
}
export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
export interface Msg {
  id: string;
  sender: { id: string; name: string } | null;
  sender_role: Role;
  kind: "public" | "internal";
  body: string;
  created_at: string;
  ai_assisted?: boolean;
  ai_edited?: boolean;
}
export interface DraftSource {
  n: number;
  document_id: string;
  document_name: string;
  page: number | null;
  excerpt: string;
  score: number;
}
export interface AiBlock {
  status: string;
  category: string | null;
  sentiment: string | null;
  priority: Priority | null;
  summary: string | null;
  confidence: number | null;
  provider: string | null;
  draft: string | null;
  draft_status: "none" | "ready" | "no_sources" | "sent" | "discarded";
  draft_sources: DraftSource[];
  draft_at: string | null;
  priority_overridden: boolean;
}
export interface TicketEvent {
  type: string;
  data: Record<string, unknown>;
  created_at: string;
  actor: string;
}
export interface TicketDetail extends TicketItem {
  description: string;
  customer_details: Record<string, string>;
  messages: Msg[];
  events?: TicketEvent[];
  ai?: AiBlock;
  customer_history?: { id: string; number: number; subject: string; status: Status; created_at: string }[];
}
export interface TicketStats {
  total: number;
  open: number;
  pending: number;
  resolved: number;
  closed: number;
  created_last_7d: number;
  created_prev_7d: number;
}
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  is_active: boolean;
  presence: "online" | "idle" | "offline";
  created_at: string;
}
export interface Notice {
  id: string;
  type: string;
  title: string;
  body: string;
  ticket_id: string | null;
  read: boolean;
  created_at: string;
}
export interface KDoc {
  id: string;
  name: string;
  filename: string;
  type: string;
  size_bytes: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  chunk_count: number;
  page_count: number;
  times_cited: number;
  created_at: string;
  uploaded_by: string | null;
}
export interface KStats {
  documents: number;
  chunks: number;
  size_bytes: number;
  ready: number;
  processing: number;
  failed: number;
  citations: number;
  top_cited: { id: string; name: string; times_cited: number }[];
}
export interface TeamInfo {
  id: string;
  name: string;
  slug: string;
  categories?: string[];
  settings?: {
    sla_first_response_minutes: number;
    sla_resolution_hours: number;
    ai_enabled: boolean;
    auto_draft: boolean;
    categories: string[];
  };
  members?: Record<string, number>;
  tickets?: number;
}
export interface Analytics {
  days: number;
  sla_first_response_minutes: number;
  totals: {
    all_time: number;
    created: number;
    created_prev: number;
    open: number;
    pending: number;
    resolved: number;
    closed: number;
  };
  avg_first_response_min: number | null;
  avg_resolution_h: number | null;
  avg_first_response_prev_min: number | null;
  sla: { met: number; breached: number; compliance_pct: number | null };
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  by_priority: Record<string, number>;
  by_sentiment: Record<string, number>;
  first_response_by_priority: { priority: Priority; avg_min: number | null; count: number }[];
  volume: { date: string; created: number; resolved: number }[];
  agents: {
    id: string;
    name: string;
    assigned: number;
    resolved: number;
    open_now: number;
    avg_first_response_min: number | null;
    avg_resolution_h: number | null;
    sla_met_pct: number | null;
  }[];
  ai: {
    classified: number;
    drafts_generated: number;
    drafts_sent: number;
    sent_unchanged: number;
    sent_edited: number;
    unchanged_pct: number | null;
    priority_overrides: number;
    override_pct: number | null;
  };
}
export interface AuditItem {
  id: number;
  type: string;
  actor: string;
  ticket_id: string | null;
  ticket_number: number | null;
  data: Record<string, unknown>;
  created_at: string;
}
