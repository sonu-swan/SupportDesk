"use client";
import clsx from "clsx";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileText,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Input,
  PageLoader,
  Spinner,
  StatCard,
  useToast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtBytes, timeAgo } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { KDoc, KStats } from "@/lib/types";

interface Hit {
  chunk_id: string;
  document: string;
  page: number | null;
  text: string;
  cosine: number;
  relevant: boolean;
  flags: string[];
}

export default function KnowledgePage() {
  const { me } = useAuth();
  const toast = useToast();
  const admin = me?.user.role === "admin";
  const [q, setQ] = useState("");
  const docs = useApi<{ items: KDoc[] }>(`/knowledge/documents${q ? `?q=${encodeURIComponent(q)}` : ""}`, {
    poll: 3000,
  });
  const stats = useApi<KStats>("/knowledge/stats", { poll: 6000 });
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [test, setTest] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [testing, setTesting] = useState(false);

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setUploading(true);
    try {
      const form = new FormData();
      list.forEach((f) => form.append("files", f));
      await api("/knowledge/documents", { form });
      toast(`${list.length} document${list.length > 1 ? "s" : ""} uploaded. Processing…`);
      docs.reload();
      stats.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "err");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const remove = async (d: KDoc) => {
    if (!confirm(`Delete "${d.name}"? It will no longer be used for answers.`)) return;
    try {
      await api(`/knowledge/documents/${d.id}`, { method: "DELETE" });
      toast("Document deleted");
      docs.reload();
      stats.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Delete failed", "err");
    }
  };
  const runTest = async () => {
    if (test.trim().length < 2) return;
    setTesting(true);
    try {
      setHits((await api<{ hits: Hit[] }>("/knowledge/search", { body: { query: test, k: 5 } })).hits);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Search failed", "err");
    } finally {
      setTesting(false);
    }
  };
  const s = stats.data;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Knowledge base</h1>
          <p className="text-sm text-slate-500">
            Documents your AI uses to draft cited replies. Only your workspace can see them.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            accept=".pdf,.docx,.txt,.md,.markdown"
            onChange={(e) => e.target.files && upload(e.target.files)}
          />
          <Button loading={uploading} onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Add documents
          </Button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Documents"
          value={s?.documents ?? "—"}
          sub={s ? `${s.ready} ready${s.failed ? ` · ${s.failed} failed` : ""}` : ""}
          icon={<FileText className="h-4 w-4" />}
        />
        <StatCard
          label="chunks"
          value={s?.chunks ?? "—"}
          sub="embedded passages"
          icon={<BookOpen className="h-4 w-4" />}
        />
        <StatCard label="Storage" value={s ? fmtBytes(s.size_bytes) : "—"} sub="original file size" />
        <StatCard
          label="Times"
          value={s?.citations ?? "—"}
          sub="in suggested replies"
          icon={<BookOpen className="h-4 w-4" />}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              upload(e.dataTransfer.files);
            }}
            className={clsx(
              "flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-6 text-center text-sm transition",
              drag ? "border-brand-400 bg-brand-50" : "border-slate-200 bg-white"
            )}
          >
            <Upload className="h-5 w-5 text-brand-500" />
            <span className="font-medium">Drop files here or use “Add documents”</span>
            <span className="text-xs text-slate-500">
              PDF, DOCX, TXT or Markdown · up to 10 MB each · text-based files only (no scanned images)
            </span>
          </div>
          <Card>
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="text-base font-semibold">All documents</div>
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="!py-2 pl-9"
                  placeholder="Search documents…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
            </div>
            {docs.loading && !docs.data ? (
              <PageLoader />
            ) : docs.error ? (
              <div className="p-4">
                <ErrorBox message={docs.error} onRetry={docs.reload} />
              </div>
            ) : docs.data?.items.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead className="border-y border-slate-100 bg-slate-50/60">
                    <tr>
                      <th className="th">Name</th>
                      <th className="th">Type</th>
                      <th className="th">Status</th>
                      <th className="th">Chunks</th>
                      <th className="th">Cited</th>
                      <th className="th">Added</th>
                      {admin && <th className="th" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {docs.data.items.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <div className="font-medium">{d.name}</div>
                          <div className="text-xs text-slate-400">
                            {fmtBytes(d.size_bytes)}
                            {d.page_count > 1 ? ` · ${d.page_count} pages` : ""}
                          </div>
                        </td>
                        <td className="td">
                          <Badge className="bg-slate-100 text-slate-600 ring-slate-200">{d.type}</Badge>
                        </td>
                        <td className="td">
                          {d.status === "processing" ? (
                            <span className="inline-flex items-center gap-1.5 text-sm text-amber-700">
                              <Spinner className="h-3.5 w-3.5 text-amber-500" />
                              Processing
                            </span>
                          ) : d.status === "ready" ? (
                            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
                              <CheckCircle2 className="h-4 w-4" />
                              Ready
                            </span>
                          ) : (
                            <span
                              title={d.error ?? ""}
                              className="inline-flex items-center gap-1.5 text-sm text-red-700"
                            >
                              <AlertCircle className="h-4 w-4" />
                              Failed
                            </span>
                          )}
                          {d.status === "failed" && d.error && (
                            <div className="mt-0.5 max-w-[16rem] text-xs text-red-600">{d.error}</div>
                          )}
                        </td>
                        <td className="td tabular-nums">{d.chunk_count}</td>
                        <td className="td tabular-nums">{d.times_cited}</td>
                        <td className="td text-slate-500">
                          {d.uploaded_by ?? "—"}
                          <div className="text-xs text-slate-400">{timeAgo(d.created_at)}</div>
                        </td>
                        {admin && (
                          <td className="td text-right">
                            <button
                              onClick={() => remove(d)}
                              aria-label={`Delete ${d.name}`}
                              className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon={<BookOpen className="h-6 w-6" />}
                title={q ? "No documents match" : "Your knowledge base is empty"}
                hint={
                  q
                    ? "Try a different search."
                    : "Upload FAQs, policies or product docs. The AI will cite them when drafting replies."
                }
              />
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="space-y-3 p-4">
            <div className="text-sm font-semibold">Test retrieval</div>
            <p className="text-xs text-slate-500">
              Ask a question the way a customer would and see which passages the AI would use.
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. How do I get a refund?"
                value={test}
                onChange={(e) => setTest(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runTest()}
              />
              <Button loading={testing} onClick={runTest}>
                Search
              </Button>
            </div>
            {hits &&
              (hits.length ? (
                <div className="space-y-2">
                  {hits.map((h) => (
                    <div key={h.chunk_id} className="rounded-md border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-2 text-sm font-medium">
                        <span className="truncate">
                          {h.document}
                          {h.page ? ` · p.${h.page}` : ""}
                        </span>
                        <Badge
                          className={
                            h.relevant
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                              : "bg-slate-100 text-slate-500 ring-slate-200"
                          }
                        >
                          {h.relevant ? "Relevant" : "Weak"}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-3 text-xs text-slate-500">{h.text}</p>
                      <div className="mt-1 text-[11px] text-slate-400">
                        Similarity {h.cosine.toFixed(2)}
                        {h.flags.length ? (
                          <span className="ml-2 font-medium text-red-600">
                            Contains instructions: neutralized, never used
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Nothing found. The AI would not draft a reply for this question.
                </p>
              ))}
          </Card>
          {!!s?.top_cited.length && (
            <Card className="space-y-3 p-4">
              <div className="text-sm font-semibold">Most cited</div>
              {s.top_cited.map((d) => (
                <div key={d.id} className="flex items-center justify-between text-sm">
                  <span className="truncate pr-2">{d.name}</span>
                  <Badge className="bg-brand-50 text-brand-700 ring-brand-200">{d.times_cited}×</Badge>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
