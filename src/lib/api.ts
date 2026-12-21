// Client for the RUPAARI Django API (Rupaari-Backend). Set NEXT_PUBLIC_API_URL (for example http://localhost:8000)
// to turn the live backend on. Leave it unset and the store keeps running in its browser-only demo mode.
//
// Sign-in uses the httpOnly cookies the backend sets, so no token is ever kept in JavaScript.
// The live store server. NEXT_PUBLIC_API_URL overrides it; set it to an empty value to run the browser-only demo.
const DEFAULT_API = "https://rupaari-backend.onrender.com";
const RAW = (process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API).trim().replace(/\/+$/, "");

/** True when a backend address is configured. */
export const API_LIVE = RAW !== "";
/** Origin of the backend, used for media files. */
export const API_ORIGIN = RAW;
const V1 = `${RAW}/api/v1`;

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** Turns a /media/... path from the backend into a full address; leaves full addresses alone. */
export const mediaUrl = (u?: string | null): string | undefined => {
  if (!u) return undefined;
  return /^(https?:|data:)/i.test(u) ? u : `${API_ORIGIN}${u.startsWith("/") ? "" : "/"}${u}`;
};

/** Pulls a readable sentence out of the different error shapes the backend returns. */
function messageFrom(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const b = body as Record<string, unknown>;
  const pick = (v: unknown): string | undefined => {
    if (typeof v === "string") return v;
    if (Array.isArray(v) && v.length) return pick(v[0]);
    if (v && typeof v === "object") {
      const first = Object.values(v as Record<string, unknown>)[0];
      return pick(first);
    }
    return undefined;
  };
  // The backend puts the useful sentence in `details` for form errors ("Validation failed." is only the headline).
  return pick(b.details) ?? pick(b.message) ?? pick(b.detail) ?? pick(b.error) ?? pick(body) ?? fallback;
}

let refreshing: Promise<boolean> | null = null;
/** Trades the refresh cookie for a new access cookie. Several callers share one request. */
function refresh(): Promise<boolean> {
  refreshing ??= fetch(`${V1}/auth/token/refresh`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

interface Opts {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** set false for sign-in style calls that must not trigger a token refresh on 401 */
  retry?: boolean;
}

/** Calls /api/v1{path}. Never throws: network and server problems come back as { ok: false }. */
export async function api<T>(path: string, opts: Opts = {}): Promise<ApiResult<T>> {
  if (!API_LIVE) return { ok: false, error: { status: 0, code: "not_configured", message: "The store server isn't connected yet." } };
  const { method = "GET", body, headers = {}, retry = true } = opts;
  const send = () =>
    fetch(`${V1}${path}`, {
      method,
      credentials: "include",
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  try {
    let res = await send();
    if (res.status === 401 && retry && (await refresh())) res = await send();
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    if (res.ok) return { ok: true, data: json as T };
    const code = json && typeof json === "object" && typeof (json as { code?: unknown }).code === "string" ? (json as { code: string }).code : `http_${res.status}`;
    return { ok: false, error: { status: res.status, code, message: messageFrom(json, res.status >= 500 ? "Something went wrong on our side. Please try again." : "That didn't work."), details: json } };
  } catch {
    return { ok: false, error: { status: 0, code: "network", message: "We couldn't reach the store server. Check your connection and try again." } };
  }
}

/** Fetches every page of a paginated list endpoint (DRF { count, next, results }). */
export async function apiAll<T>(path: string, pageSize = 100, maxPages = 20): Promise<ApiResult<T[]>> {
  const out: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let page = 1; page <= maxPages; page++) {
    const r = await api<{ results: T[]; next: string | null } | T[]>(`${path}${sep}page_size=${pageSize}&page=${page}`);
    if (!r.ok) return r;
    if (Array.isArray(r.data)) return { ok: true, data: r.data };
    out.push(...r.data.results);
    if (!r.data.next) break;
  }
  return { ok: true, data: out };
}
