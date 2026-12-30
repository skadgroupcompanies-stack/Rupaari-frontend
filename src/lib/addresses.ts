import { API_LIVE, api } from "./api";
import { getSavedAddress, type Address } from "./orders";

/** An address in the customer's address book. */
export interface SavedAddress extends Address {
  id: string;
  label: string;
  isDefault: boolean;
}
const KEY = "rupaari.addresses";
const EVT = "rupaari:addresses";
export const addressEvent = EVT;

interface ApiAddress {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  is_default: boolean;
  type: string;
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "Home");
const fromApi = (a: ApiAddress): SavedAddress => ({
  id: a.id,
  name: a.name,
  phone: a.phone,
  line1: a.line1,
  area: a.line2 || "",
  city: a.city,
  state: a.state,
  pin: a.pincode,
  country: a.country || "India",
  isDefault: a.is_default,
  label: cap(a.type || "home"),
});

type Book = Record<string, SavedAddress[]>;
const liveCache = new Map<string, SavedAddress[]>();

const read = (): Book => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Book) : {};
  } catch {
    return {};
  }
};
const write = (b: Book) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVT));
};
const same = (a: Address, b: Address) =>
  a.line1.trim().toLowerCase() === b.line1.trim().toLowerCase() &&
  a.pin.trim() === b.pin.trim() &&
  a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
const newId = () => `ad-${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;

export async function fetchAddresses(userId: string): Promise<SavedAddress[]> {
  if (!API_LIVE || !userId) return loadAddresses(userId);
  const r = await api<ApiAddress[] | { results: ApiAddress[] }>("/me/addresses");
  if (!r.ok) return liveCache.get(userId) ?? [];
  const rows = Array.isArray(r.data) ? r.data : r.data.results ?? [];
  const mapped = rows.map(fromApi);
  liveCache.set(userId, mapped);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVT));
  return mapped;
}

/** The customer's addresses. Reads DB cache when live, or browser storage in demo mode. */
export function loadAddresses(userId: string): SavedAddress[] {
  if (API_LIVE) return liveCache.get(userId) ?? [];
  const list = read()[userId];
  if (list && list.length) return list;
  const legacy = getSavedAddress();
  if (legacy && legacy.line1) return [{ ...legacy, id: "ad-legacy", label: "Home", isDefault: true }];
  return [];
}

export function saveAddresses(userId: string, list: SavedAddress[]) {
  const fixed =
    list.length && !list.some((a) => a.isDefault) ? list.map((a, i) => ({ ...a, isDefault: i === 0 })) : list;
  write({ ...read(), [userId]: fixed });
}

export async function upsertAddress(
  userId: string,
  a: Address & { id?: string; label?: string; makeDefault?: boolean },
): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    const phone = (a.phone ?? "").trim();
    if (phone.replace(/\D/g, "").length < 8) {
      return { ok: false, message: "Enter a valid delivery phone number." };
    }
    const labelRaw = (a.label || "home").toLowerCase();
    const type = ["home", "work", "other"].includes(labelRaw) ? labelRaw : "other";
    const body = {
      name: a.name.trim(),
      phone,
      line1: a.line1.trim(),
      line2: (a.area ?? "").trim(),
      city: a.city.trim(),
      state: a.state.trim(),
      pincode: a.pin.trim(),
      country: a.country || "India",
      type,
      is_default: Boolean(a.makeDefault),
    };
    const existing = a.id
      ? (liveCache.get(userId) ?? []).find((x) => x.id === a.id)
      : (liveCache.get(userId) ?? []).find((x) => same(x, a));
    const r = existing
      ? await api<ApiAddress>(`/me/addresses/${existing.id}`, { method: "PATCH", body })
      : await api<ApiAddress>("/me/addresses", { method: "POST", body });
    if (!r.ok) return { ok: false, message: r.error.message };
    await fetchAddresses(userId);
    return { ok: true };
  }

  const list = loadAddresses(userId);
  const { id, label, makeDefault, ...addr } = a;
  const hit = list.find((x) => (id ? x.id === id : same(x, addr)));
  let next: SavedAddress[];
  if (hit) next = list.map((x) => (x.id === hit.id ? { ...x, ...addr, label: label ?? x.label } : x));
  else next = [...list, { ...addr, id: newId(), label: label ?? (list.length ? "Other" : "Home"), isDefault: false }];
  if (makeDefault || !next.some((x) => x.isDefault)) {
    const target = hit?.id ?? next[next.length - 1].id;
    next = next.map((x) => ({ ...x, isDefault: x.id === target }));
  }
  saveAddresses(userId, next);
  return { ok: true };
}

export async function removeAddress(userId: string, id: string): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    const r = await api(`/me/addresses/${id}`, { method: "DELETE" });
    if (!r.ok) return { ok: false, message: r.error.message };
    await fetchAddresses(userId);
    return { ok: true };
  }
  saveAddresses(
    userId,
    loadAddresses(userId).filter((a) => a.id !== id),
  );
  return { ok: true };
}

export async function setDefaultAddress(userId: string, id: string): Promise<{ ok: boolean; message?: string }> {
  if (API_LIVE) {
    const r = await api(`/me/addresses/${id}`, { method: "PATCH", body: { is_default: true } });
    if (!r.ok) return { ok: false, message: r.error.message };
    await fetchAddresses(userId);
    return { ok: true };
  }
  saveAddresses(
    userId,
    loadAddresses(userId).map((a) => ({ ...a, isDefault: a.id === id })),
  );
  return { ok: true };
}
