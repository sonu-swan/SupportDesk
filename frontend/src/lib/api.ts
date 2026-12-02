const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const KEY = "sd_token";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export const getToken = () => (typeof window === "undefined" ? null : window.localStorage.getItem(KEY));
export const setToken = (t: string | null) =>
  t ? window.localStorage.setItem(KEY, t) : window.localStorage.removeItem(KEY);

interface Opts {
  method?: string;
  body?: unknown;
  form?: FormData;
  auth?: boolean;
}

function messageFrom(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const d = detail[0] as { loc?: string[]; msg?: string };
    return `${d.loc?.slice(-1)[0] ?? "field"}: ${d.msg ?? "invalid"}`;
  }
  return fallback;
}

export async function api<T>(path: string, o: Opts = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (o.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  if (o.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: o.method ?? (o.body !== undefined || o.form ? "POST" : "GET"),
      headers,
      body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Is the backend running?", 0);
  }
  if (res.status === 401 && o.auth !== false && token) {
    setToken(null);
    if (!/^\/(login|register)/.test(window.location.pathname)) window.location.href = "/login";
  }
  if (!res.ok) {
    let detail: unknown;
    try {
      detail = (await res.json()).detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(messageFrom(detail, `Request failed (${res.status})`), res.status);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
