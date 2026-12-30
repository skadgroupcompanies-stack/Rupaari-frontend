// Accounts. With NEXT_PUBLIC_API_URL set, sign-in, sign-up and password reset go to the RUPAARI backend
// (email + emailed code + password; older mobile-number accounts can still sign in; the backend keeps the login in httpOnly cookies).
// Without it, the old browser-only demo accounts are used.
// NOTE: demo passwords are hashed with SHA-256 only so they are never stored as plain text in the demo.
import { API_LIVE, AUTH_EXPIRED, api, clearTokens } from "./api";
import { DEMO, sendCode } from "./checkout";
import { emptyIdent, type Ident } from "./identity";

export interface User {
  name: string;
  /** email or +country-code mobile number */
  id: string;
}
/** Extra details a customer can keep on their profile. */
export interface Profile {
  /** the other way to reach them: a mobile number when they sign in by email, an email when they use a mobile */
  altContact?: string;
  dob?: string;
  gender?: string;
}
interface Stored extends User {
  hash: string;
  profile?: Profile;
}

const USERS = "rupaari.users";
const SESSION = "rupaari.session";
export const SESSION_EVENT = "rupaari:session";
const NOT_LIVE = { ok: false as const, message: "Accounts aren't connected yet." };

export type Provider = "google" | "apple" | "facebook";
const readUsers = (): Stored[] => {
  try {
    const v = JSON.parse(localStorage.getItem(USERS) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const writeUsers = (u: Stored[]) => {
  try {
    localStorage.setItem(USERS, JSON.stringify(u));
  } catch {
    /* storage unavailable */
  }
};
async function hash(id: string, password: string) {
  const data = new TextEncoder().encode(`rupaari:${id}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- live backend ---------- */
interface ApiUser {
  id: string;
  phone: string | null;
  email: string | null;
  full_name: string;
  role?: string | null;
}
const isEmailId = (id: string) => id.includes("@");
const idBody = (id: string) => (isEmailId(id) ? { email: id } : { phone: id });
/** `known` is what the customer signed in with. It is kept, so saved addresses and orders stay linked to it. */
const toUser = (u: ApiUser, known?: string): User => ({
  name: u.full_name?.trim() || "Customer",
  id: known && (known === u.phone || known === u.email) ? known : u.email || u.phone || "",
});
const PROFILE_KEY = (id: string) => `rupaari.profile.${id}`;

/** Starting value for the sign-in forms: email first. */
export const authIdent = (): Ident => emptyIdent();

/** Asks the backend to send a 6-digit code. Used by sign-up and password reset. */
export async function sendOtp(id: string): Promise<{ ok: boolean; message?: string }> {
  if (!API_LIVE) return sendCode(id);
  const r = await api<{ status: string }>("/auth/otp/request", { method: "POST", body: idBody(id), retry: false, scope: "shop" });
  return r.ok ? { ok: true } : { ok: false, message: r.error.message };
}

/** Checks the saved sign-in against the server once per page load, so an expired login is not shown as signed in. */
let synced = false;
async function syncSession() {
  if (synced || !API_LIVE || typeof window === "undefined") return;
  synced = true;
  if (!getSession()) return;
  const r = await api<ApiUser>("/me/", { scope: "shop" });
  if (r.ok && r.data.role) {
    clearTokens("shop");
    signOutLocal(); // the token belongs to a back-office account, which is not a shop login
  } else if (r.ok) {
    const u = toUser(r.data, getSession()?.id);
    const remembered = !!localStorage.getItem(SESSION);
    setSession(u, remembered);
  } else if (r.error.status === 401 || r.error.status === 403) {
    clearTokens("shop");
    signOutLocal();
  }
}

export const isPassword = (v: string) => v.length >= 8;

export function getSession(): User | null {
  try {
    const raw = sessionStorage.getItem(SESSION) || localStorage.getItem(SESSION);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}
function setSession(u: User, remember: boolean) {
  try {
    sessionStorage.removeItem(SESSION);
    localStorage.removeItem(SESSION);
    (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify(u));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}
function signOutLocal() {
  try {
    sessionStorage.removeItem(SESSION);
    localStorage.removeItem(SESSION);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}
export function signOut() {
  if (API_LIVE) void api("/auth/logout", { method: "POST", body: {}, retry: false, scope: "shop" });
  clearTokens("shop");
  signOutLocal();
}
if (typeof window !== "undefined") {
  void syncSession();
  window.addEventListener(AUTH_EXPIRED, () => {
    clearTokens("shop");
    signOutLocal();
  });
}

/** Demo only. With the backend, the server says "already exists" when the account is created. */
export const idTaken = (id: string) => !API_LIVE && readUsers().some((u) => u.id === id);

export async function signIn(id: string, password: string, remember: boolean): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    const r = await api<{ user: ApiUser }>("/auth/login", { method: "POST", body: { ...idBody(id), password }, retry: false, scope: "shop" });
    if (!r.ok) return { ok: false, message: r.error.status === 401 || r.error.status === 400 ? `${isEmailId(id) ? "Email" : "Mobile number"} or password is incorrect.` : r.error.message };
    setSession(toUser(r.data.user, id), remember);
    return { ok: true };
  }
  if (!DEMO) return NOT_LIVE;
  await wait(500);
  const h = await hash(id, password);
  const u = readUsers().find((x) => x.id === id && x.hash === h);
  if (!u) return { ok: false, message: "Email, mobile number or password is incorrect." };
  setSession({ name: u.name, id: u.id }, remember);
  return { ok: true };
}

/** Creates the account. With the backend, `otp` is the 6-digit code that was emailed. */
export async function createAccount(name: string, id: string, password: string, otp = "", phone = ""): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    if (!isEmailId(id)) return { ok: false, message: "Please sign up with your email address." };
    const r = await api<{ user: ApiUser }>("/auth/register", { method: "POST", body: { email: id, otp, full_name: name, password, ...(phone ? { phone } : {}) }, retry: false, scope: "shop" });
    if (!r.ok) return { ok: false, message: r.error.message };
    if (phone) {
      try {
        localStorage.setItem(PROFILE_KEY(id), JSON.stringify({ altContact: phone })); // shown on My profile
      } catch {
        /* ignore */
      }
    }
    setSession(toUser(r.data.user, id), true);
    return { ok: true };
  }
  if (!DEMO) return NOT_LIVE;
  if (idTaken(id)) return { ok: false, message: "An account with these details already exists. Try signing in." };
  const users = readUsers();
  users.push({ name, id, hash: await hash(id, password) });
  writeUsers(users);
  setSession({ name, id }, true);
  return { ok: true };
}

/** Sets a new password. With the backend, `otp` is the 6-digit code that was sent. */
export async function resetPassword(id: string, password: string, otp = ""): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    const r = await api<{ status: string }>("/auth/password/reset", { method: "POST", body: { ...idBody(id), otp, new_password: password }, retry: false });
    return r.ok ? { ok: true } : { ok: false, message: r.error.message };
  }
  if (!DEMO) return NOT_LIVE;
  const users = readUsers();
  const u = users.find((x) => x.id === id);
  if (u) {
    u.hash = await hash(id, password);
    writeUsers(users);
  }
  return { ok: true }; // same answer whether or not the number has an account
}

/**
 * Google / Apple / Facebook. Real sign-in needs an OAuth app for each provider (and a backend to exchange the code).
 * Demo mode signs in as a guest so the flow can be reviewed.
 */
export async function signInWithProvider(provider: Provider): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) return { ok: false, message: "Social sign-in isn't set up yet. Please use your email." };
  if (!DEMO) return { ok: false, message: "Social sign-in isn't connected yet." };
  await wait(600);
  setSession({ name: "Guest", id: `guest@${provider}.demo` }, true);
  return { ok: true };
}

/** Only follow same-site paths from ?next= */
export const safeNext = (n: string | null, fallback = "/account") => (n && n.startsWith("/") && !n.startsWith("//") ? n : fallback);

/* ---------- profile ---------- */
export const getProfile = (id: string): Profile => {
  if (API_LIVE) {
    try {
      return JSON.parse(localStorage.getItem(PROFILE_KEY(id)) || "{}") as Profile;
    } catch {
      return {};
    }
  }
  return readUsers().find((u) => u.id === id)?.profile ?? {};
};
/** The change-password box is hidden with the backend: it has no "change password" call yet (use Forgot password). */
export const hasPassword = (id: string) => !API_LIVE && readUsers().some((u) => u.id === id);

/** Saves the name and extra details, and keeps the signed-in session in step. */
export async function updateProfile(id: string, name: string, profile: Profile): Promise<{ ok: boolean; message?: string }> {
  if (!name.trim()) return { ok: false, message: "Enter your name." };
  if (API_LIVE) {
    const body: Record<string, unknown> = { full_name: name.trim() };
    if (id.includes("@") && profile.altContact !== undefined) {
      body.phone = profile.altContact.trim() || null;
    }
    const r = await api<ApiUser>("/me/", { method: "PATCH", body, scope: "shop" });
    if (!r.ok) return { ok: false, message: r.error.message };
    try {
      localStorage.setItem(PROFILE_KEY(id), JSON.stringify(profile));
      const store = sessionStorage.getItem(SESSION) ? sessionStorage : localStorage;
      store.setItem(SESSION, JSON.stringify({ name: name.trim(), id }));
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(SESSION_EVENT));
    return { ok: true };
  }
  const users = readUsers();
  const u = users.find((x) => x.id === id);
  if (u) {
    u.name = name.trim();
    u.profile = profile;
    writeUsers(users);
  }
  try {
    const store = sessionStorage.getItem(SESSION) ? sessionStorage : localStorage;
    store.setItem(SESSION, JSON.stringify({ name: name.trim(), id }));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
  return { ok: true };
}

export async function changePassword(id: string, current: string, next: string): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) return { ok: false, message: "To change your password, sign out and use Forgot password." };
  if (!DEMO) return NOT_LIVE;
  const users = readUsers();
  const u = users.find((x) => x.id === id);
  if (!u) return { ok: false, message: "This account signed in with Google, Apple or Facebook, so there is no password to change." };
  if (u.hash !== (await hash(id, current))) return { ok: false, message: "Your current password is not right." };
  if (!isPassword(next)) return { ok: false, message: "Use at least 8 characters for the new password." };
  u.hash = await hash(id, next);
  writeUsers(users);
  return { ok: true };
}
