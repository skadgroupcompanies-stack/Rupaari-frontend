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

/* ---------- sign-in tokens ----------
 * The backend sets httpOnly cookies when someone signs in. Browsers often refuse those between two different sites
 * (the shop on rupaari.com and the server on onrender.com), so the tokens it also returns are kept and sent as an
 * "Authorization" header. Either way of signing in works; the header is what makes it reliable. */
export type AuthScope = "shop" | "admin";
const TOKENS = "rupaari.tokens";
const ADMIN_TOKENS = "rupaari.admin.tokens";
const tokenKey = (admin: boolean) => (admin ? ADMIN_TOKENS : TOKENS);
const isAdminScope = (path: string, scope?: AuthScope) => {
  if (scope) return scope === "admin";
  if (path.startsWith("/admin")) return true;
  return typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
};
interface Tokens { access: string; refresh: string }
function readTokens(admin = false): Tokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(tokenKey(admin)) || "null") as Tokens | null;
    return t && t.access ? t : null;
  } catch {
    return null;
  }
}
function saveTokens(t: Tokens | null, admin = false) {
  try {
    const key = tokenKey(admin);
    if (t) localStorage.setItem(key, JSON.stringify(t));
    else localStorage.removeItem(key);
  } catch {
    /* private mode: the cookie still works where the browser allows it */
  }
}
/** Clears stored tokens for a scope without hitting /auth/logout. */
export const clearTokens = (scope: AuthScope = "shop") => saveTokens(null, scope === "admin");
/** Fired when a storefront or admin request is refused because nobody is signed in and the sign-in could not be renewed. */
export const AUTH_EXPIRED = "rupaari:auth-expired";
export const ADMIN_AUTH_EXPIRED = "rupaari:admin-auth-expired";
const SIGN_IN_PATHS = new Set(["/auth/login", "/auth/register", "/auth/otp/verify", "/auth/google"]);

const refreshing: Record<AuthScope, Promise<boolean> | null> = { shop: null, admin: null };
/** Trades the refresh token for a new access token. Several callers in the same scope share one request. */
function refresh(admin = false): Promise<boolean> {
  const scope: AuthScope = admin ? "admin" : "shop";
  refreshing[scope] ??= fetch(`${V1}/auth/token/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: readTokens(admin)?.refresh }),
  })
    .then(async (r) => {
      if (!r.ok) {
        saveTokens(null, admin);
        return false;
      }
      const j = (await r.json().catch(() => null)) as Partial<Tokens> | null;
      if (j?.access) saveTokens({ access: j.access, refresh: j.refresh ?? readTokens(admin)?.refresh ?? "" }, admin);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing[scope] = null;
    });
  return refreshing[scope]!;
}

interface Opts {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** set false for sign-in style calls that must not trigger a token refresh on 401 */
  retry?: boolean;
  /** separates storefront ("shop") and back-office ("admin") JWT storage so signing into one never logs out the other */
  scope?: AuthScope;
}

/** Calls /api/v1{path}. Never throws: network and server problems come back as { ok: false }. */
export async function api<T>(path: string, opts: Opts = {}): Promise<ApiResult<T>> {
  if (!API_LIVE) return { ok: false, error: { status: 0, code: "not_configured", message: "The store server isn't connected yet." } };
  const { method = "GET", body, headers = {}, retry = true, scope } = opts;
  const admin = isAdminScope(path, scope);
  const outBody = path === "/auth/logout" && readTokens(admin) ? { refresh: readTokens(admin)!.refresh } : body;
  const send = () => {
    const tk = readTokens(admin);
    return fetch(`${V1}${path}`, {
      method,
      credentials: "include",
      // a FormData body (picture upload) is sent as it is; the browser adds the multipart boundary itself
      headers: { Accept: "application/json", ...(outBody !== undefined && !(outBody instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...(tk ? { Authorization: `Bearer ${tk.access}` } : {}), ...headers },
      body: outBody === undefined ? undefined : outBody instanceof FormData ? outBody : JSON.stringify(outBody),
    });
  };
  try {
    let res = await send();
    if (res.status === 401 && retry && (await refresh(admin))) res = await send();
    // Still not signed in after trying to renew: tell the app (only within the matching scope).
    if (res.status === 401 && retry && typeof window !== "undefined") window.dispatchEvent(new Event(admin ? ADMIN_AUTH_EXPIRED : AUTH_EXPIRED));
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    if (res.ok) {
      const j = json as Partial<Tokens> | null;
      if (SIGN_IN_PATHS.has(path) && j?.access && j.refresh) saveTokens({ access: j.access, refresh: j.refresh }, admin);
      if (path === "/auth/logout") saveTokens(null, admin);
      return { ok: true, data: json as T };
    }
    if (res.status === 401) return { ok: false, error: { status: 401, code: "not_authenticated", message: "Please sign in to continue.", details: json } };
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

/** Fetches an authenticated text/HTML endpoint (such as the GST tax invoice). */
export async function apiText(path: string, scope: AuthScope = "shop"): Promise<string | null> {
  if (!API_LIVE) return null;
  const admin = isAdminScope(path, scope);
  const send = () => {
    const tk = readTokens(admin);
    return fetch(`${V1}${path}`, {
      credentials: "include",
      headers: { Accept: "text/html,application/xhtml+xml,*/*", ...(tk ? { Authorization: `Bearer ${tk.access}` } : {}) },
    });
  };
  try {
    let res = await send();
    if (res.status === 401 && (await refresh(admin))) res = await send();
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}
