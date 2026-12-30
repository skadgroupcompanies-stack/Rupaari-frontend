import { useCallback, useEffect, useRef, useState } from "react";
import { ADMIN_AUTH_EXPIRED, API_LIVE, api, clearTokens } from "@/lib/api";
import { loadOrders, orderEvent, saveOrders } from "@/lib/orders";
import { loadLive, pushCollection, pushProduct, removeCollection, removeProduct } from "./apiAdmin";
import {
  fetchAdminCoupons,
  fetchAdminCustomers,
  fetchAdminLiveSettings,
  fetchAdminOrders,
  fetchInventoryLedger,
} from "./apiLiveOps";
import { seedBanners, seedCollections, seedKurtiCollections, seedCoupons, seedCustMeta, seedLedger, seedOrders, seedProducts, seedSettings, seedStock, seedTeam } from "./seed";
import { SAMPLE_IDS } from "@/lib/products";
import { emptySite } from "@/lib/siteContent";
import type { AdminSession, AuditEntry, Data, Settings } from "./types";

const P = "rupaari.admin.";
export const ADMIN_EVENT = "rupaari:admin";

function readKey<T>(key: string, seed: () => T): T {
  try {
    const raw = localStorage.getItem(P + key);
    if (raw !== null) return JSON.parse(raw) as T;
  } catch {
    /* fall through to the seed */
  }
  const v = seed();
  try {
    localStorage.setItem(P + key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
  return v;
}
const writeKey = (key: string, v: unknown): boolean => {
  try {
    localStorage.setItem(P + key, JSON.stringify(v));
    return true;
  } catch {
    return false; // storage full: usually a very large image
  }
};

export const readSession = (): AdminSession | null => {
  try {
    const raw = localStorage.getItem(P + "session");
    return raw ? (JSON.parse(raw) as AdminSession) : null;
  } catch {
    return null;
  }
};
export const writeSession = (s: AdminSession | null) => {
  if (!s && API_LIVE) {
    void api("/auth/logout", { method: "POST", body: {}, retry: false, scope: "admin" });
    clearTokens("admin");
  }
  try {
    if (s) localStorage.setItem(P + "session", JSON.stringify(s));
    else localStorage.removeItem(P + "session");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(ADMIN_EVENT));
};

/** First visit: add demo orders next to any real orders placed on this device. */
export function loadDemoOrders(force = false) {
  const flag = P + "seeded";
  if (!force && localStorage.getItem(flag)) return;
  const { orders, meta } = seedOrders();
  const existing = loadOrders().filter((o) => !orders.some((d) => d.id === o.id));
  saveOrders([...existing, ...orders].sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()));
  const cur = (() => {
    try {
      return JSON.parse(localStorage.getItem(P + "meta") || "{}") as Data["meta"];
    } catch {
      return {} as Data["meta"];
    }
  })();
  writeKey("meta", { ...cur, ...meta });
  localStorage.setItem(flag, "1");
}

export function resetDemo() {
  ["products", "stock", "ledger", "collections", "banners", "coupons", "custMeta", "meta", "settings", "team", "audit", "site", "kurtiCols", "samplesGone", "seeded"].forEach((k) => localStorage.removeItem(P + k));
  const demoIds = new Set(seedOrders().orders.map((o) => o.id));
  saveOrders(loadOrders().filter((o) => !demoIds.has(o.id)));
  loadDemoOrders(true);
  window.dispatchEvent(new Event(ADMIN_EVENT));
}

/** Older saved data has no kurti collections: add them once so kurtis can be placed in a collection. */
function loadCollections(): Data["collections"] {
  const cols = readKey("collections", seedCollections);
  try {
    if (!localStorage.getItem(P + "kurtiCols")) {
      localStorage.setItem(P + "kurtiCols", "1");
      if (!cols.some((c) => c.category === "kurtis")) {
        const next = [...cols, ...seedKurtiCollections()];
        writeKey("collections", next);
        return next;
      }
    }
  } catch {
    /* ignore */
  }
  return cols;
}

/** One time: take the old built-in sample products out of data saved by an earlier version. */
function purgeSamples() {
  try {
    if (localStorage.getItem(P + "samplesGone")) return;
    localStorage.setItem(P + "samplesGone", "1");
    const get = <T,>(k: string): T | null => { const r = localStorage.getItem(P + k); return r ? (JSON.parse(r) as T) : null; };
    const prods = get<Data["products"]>("products");
    if (prods) writeKey("products", prods.filter((p) => !SAMPLE_IDS.has(p.id)));
    const stock = get<Data["stock"]>("stock");
    if (stock) writeKey("stock", stock.filter((r) => !SAMPLE_IDS.has(r.id)));
    const cols = get<Data["collections"]>("collections");
    if (cols) writeKey("collections", cols.map((c) => ({ ...c, products: c.products.filter((id) => !SAMPLE_IDS.has(id)) })));
  } catch {
    /* ignore */
  }
}

/* ---------- live backend: store data comes from PostgreSQL ---------- */
const DEFAULT_LIVE_SETTINGS: Settings = {
  zones: [{ id: "z-in", name: "India", countries: "India", rate: 250, eta: "3 to 6 days" }],
  codEnabled: true,
  codMax: 50000,
  codPins: "",
  returnWindow: 7,
  returnReasons: ["Item arrived damaged", "Wrong item received", "Not as described", "Colour differs from the photographs", "Other"],
  refundLimit: 25000,
  freeShipFrom: 5000,
  giftWrapPrice: 200,
  templates: [],
};

type Live = {
  products: Data["products"];
  stock: Data["stock"];
  collections: Data["collections"];
  orders: Data["orders"];
  meta: Data["meta"];
  coupons: Data["coupons"];
  custMeta: Data["custMeta"];
  ledger: Data["ledger"];
  settings: Data["settings"];
};
let live: Live | null = null;
export const SYNC_EVENT = "rupaari:admin-sync";
const say = (ok: boolean, message: string) => window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { ok, message } }));

async function refreshLive() {
  const [catRes, ordRes, cpRes, custRes, ledRes, setRes] = await Promise.all([
    loadLive(),
    fetchAdminOrders(),
    fetchAdminCoupons(),
    fetchAdminCustomers(),
    fetchInventoryLedger(),
    fetchAdminLiveSettings(),
  ]);
  if (!catRes.ok && catRes.error.status !== 401 && catRes.error.status !== 403) {
    say(false, catRes.error.message);
  }
  const prev = live;
  live = {
    products: catRes.ok ? catRes.data.products : (prev?.products ?? []),
    stock: catRes.ok ? catRes.data.stock : (prev?.stock ?? []),
    collections: catRes.ok ? catRes.data.collections : (prev?.collections ?? []),
    orders: ordRes.ok ? ordRes.data.orders : (prev?.orders ?? []),
    meta: ordRes.ok ? ordRes.data.meta : (prev?.meta ?? {}),
    coupons: cpRes.ok ? cpRes.data : (prev?.coupons ?? []),
    custMeta: custRes.ok ? custRes.data : (prev?.custMeta ?? []),
    ledger: ledRes.ok ? ledRes.data : (prev?.ledger ?? []),
    settings: setRes.ok ? setRes.data : (prev?.settings ?? DEFAULT_LIVE_SETTINGS),
  };
  window.dispatchEvent(new Event(ADMIN_EVENT));
}
export const refreshAdminLive = refreshLive;
/** If the sign-in cookie is gone or belongs to a customer, drop the saved admin session so the login page shows. */
async function checkLogin() {
  const r = await api<{ role: string | null }>("/me/", { scope: "admin" });
  // A slow or sleeping server (network error, 5xx) is not a reason to sign anyone out: only a clear "not signed in" is.
  if (!r.ok && r.error.status !== 401 && r.error.status !== 403) return true;
  if (!r.ok || !r.data.role) {
    clearTokens("admin");
    try {
      localStorage.removeItem(P + "session");
    } catch {
      /* ignore */
    }
    live = null;
    window.dispatchEvent(new Event(ADMIN_EVENT));
    return false;
  }
  return true;
}

function loadAll(): Data {
  if (!API_LIVE) {
    purgeSamples();
    loadDemoOrders();
    return {
      products: readKey("products", seedProducts),
      stock: readKey("stock", seedStock),
      ledger: readKey("ledger", seedLedger),
      collections: loadCollections(),
      banners: readKey("banners", seedBanners),
      coupons: readKey("coupons", seedCoupons),
      custMeta: readKey("custMeta", seedCustMeta),
      meta: readKey("meta", () => ({}) as Data["meta"]),
      settings: readKey("settings", seedSettings),
      team: readKey("team", seedTeam),
      audit: readKey("audit", () => [] as AuditEntry[]),
      site: readKey("site", emptySite),
      orders: loadOrders(),
    };
  }
  return {
    products: live?.products ?? [],
    stock: live?.stock ?? [],
    ledger: live?.ledger ?? [],
    collections: live?.collections ?? [],
    banners: [],
    coupons: live?.coupons ?? [],
    custMeta: live?.custMeta ?? [],
    meta: live?.meta ?? {},
    settings: live?.settings ?? DEFAULT_LIVE_SETTINGS,
    team: [],
    audit: readKey("audit", () => [] as AuditEntry[]),
    site: emptySite(),
    orders: live?.orders ?? [],
  };
}

export type SetFn = <K extends keyof Data>(key: K, next: Data[K] | ((prev: Data[K]) => Data[K])) => boolean;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useAdminData() {
  const [d, setD] = useState<Data | null>(null);
  const ref = useRef<Data | null>(null);
  const queue = useRef<{ save: Set<string>; drop: Set<string>; cols: Set<string>; dropCols: Set<string>; timer: ReturnType<typeof setTimeout> | null; busy: boolean }>({ save: new Set(), drop: new Set(), cols: new Set(), dropCols: new Set(), timer: null, busy: false });

  /** Sends queued product changes to the backend, one at a time, then shows what the database now holds. */
  const flush = useCallback(async () => {
    const q = queue.current;
    if (q.busy) return;
    q.busy = true;
    q.timer = null;
    let failed = false;
    try {
      for (const id of [...q.drop]) {
        q.drop.delete(id);
        const r = await removeProduct(id);
        if (!r.ok) {
          failed = true;
          say(false, r.error.message);
        }
      }
      for (const id of [...q.save]) {
        q.save.delete(id);
        const cur = ref.current;
        const p = cur?.products.find((x) => x.id === id);
        if (!cur || !p) continue;
        const sentStock = cur.stock.find((s) => s.id === id);
        const r = await pushProduct(p, sentStock);
        if (!r.ok) {
          failed = true;
          if (r.error.status === 401) {
            say(false, "Your admin sign-in has ended, so this was not saved. Please sign in again and repeat it.");
            writeSession(null);
            continue;
          }
          say(false, r.error.message);
          continue;
        }
        live = {
          ...(live ?? {
            products: [],
            stock: [],
            collections: [],
            orders: [],
            meta: {},
            coupons: [],
            custMeta: [],
            ledger: [],
            settings: DEFAULT_LIVE_SETTINGS,
          }),
          products: (ref.current?.products ?? []).map((x) => (x.id === id ? r.data.product : x)),
          stock: (ref.current?.stock ?? []).some((x) => x.id === id) ? (ref.current?.stock ?? []).map((x) => (x.id === id ? r.data.stock : x)) : [...(ref.current?.stock ?? []), r.data.stock],
          collections: ref.current?.collections ?? [],
        };
        window.dispatchEvent(new Event(ADMIN_EVENT));
      }
      for (const id of [...q.dropCols]) {
        q.dropCols.delete(id);
        const r = await removeCollection(id);
        if (!r.ok) {
          failed = true;
          say(false, r.error.message);
        }
      }
      for (const id of [...q.cols]) {
        q.cols.delete(id);
        const cur = ref.current;
        const idx = cur?.collections.findIndex((x) => x.id === id) ?? -1;
        if (!cur || idx < 0) continue;
        const r = await pushCollection(cur.collections[idx], idx);
        if (!r.ok) {
          failed = true;
          if (r.error.status === 401) {
            say(false, "Your admin sign-in has ended, so this was not saved. Please sign in again and repeat it.");
            writeSession(null);
          } else say(false, r.error.message);
          continue;
        }
        live = {
          ...(live ?? {
            products: [],
            stock: [],
            collections: [],
            orders: [],
            meta: {},
            coupons: [],
            custMeta: [],
            ledger: [],
            settings: DEFAULT_LIVE_SETTINGS,
          }),
          products: ref.current?.products ?? [],
          stock: ref.current?.stock ?? [],
          collections: (ref.current?.collections ?? []).map((x) => (x.id === id ? r.data : x)),
        };
        window.dispatchEvent(new Event(ADMIN_EVENT));
      }
      if (!failed) say(true, "Saved to the store database");
      else await refreshLive(); // show what the database really holds
    } finally {
      q.busy = false;
      if (q.save.size || q.drop.size || q.cols.size || q.dropCols.size) q.timer = setTimeout(flush, 300);
    }
  }, []);

  useEffect(() => {
    const read = () => {
      ref.current = loadAll();
      setD(ref.current);
    };
    if (API_LIVE)
      void checkLogin().then((ok) => {
        if (ok) void refreshLive();
      });
    const onFocus = () => {
      if (!API_LIVE) return;
      const q = queue.current;
      if (!q.busy && q.save.size === 0 && q.drop.size === 0 && q.cols.size === 0 && q.dropCols.size === 0) {
        void refreshLive();
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") onFocus();
    };
    read();
    // Any request the server refuses as "not signed in" (and could not renew) sends the admin to the login page.
    const expired = () => {
      if (!API_LIVE) return;
      clearTokens("admin");
      try {
        localStorage.removeItem(P + "session");
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new Event(ADMIN_EVENT));
    };
    window.addEventListener(ADMIN_AUTH_EXPIRED, expired);
    window.addEventListener(ADMIN_EVENT, read);
    window.addEventListener(orderEvent, read);
    window.addEventListener("storage", read);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(ADMIN_AUTH_EXPIRED, expired);
      window.removeEventListener(ADMIN_EVENT, read);
      window.removeEventListener(orderEvent, read);
      window.removeEventListener("storage", read);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const set: SetFn = useCallback((key, next) => {
    const cur = ref.current;
    if (!cur) return false;
    const value = typeof next === "function" ? (next as (p: Data[typeof key]) => Data[typeof key])(cur[key]) : next;
    if (key === "orders") {
      if (!API_LIVE) saveOrders(value as Data["orders"]);
      else if (live) live = { ...live, orders: value as Data["orders"] };
    } else if (API_LIVE && (key === "products" || key === "stock" || key === "collections" || key === "meta" || key === "coupons" || key === "custMeta" || key === "ledger" || key === "settings")) {
      live = {
        ...(live ?? {
          products: cur.products,
          stock: cur.stock,
          collections: cur.collections,
          orders: cur.orders,
          meta: cur.meta,
          coupons: cur.coupons,
          custMeta: cur.custMeta,
          ledger: cur.ledger,
          settings: cur.settings,
        }),
        [key]: value,
      };
    } else if (!writeKey(key as string, value)) return false;
    ref.current = { ...cur, [key]: value };
    setD(ref.current);
    if (API_LIVE && key === "collections") {
      const q = queue.current;
      const prev = (cur.collections ?? []).map((x, i) => JSON.stringify({ ...x, _i: i }));
      const next = (value as Data["collections"]);
      next.forEach((n, i) => {
        if (!prev.includes(JSON.stringify({ ...n, _i: i }))) q.cols.add(n.id);
      });
      cur.collections.forEach((o) => {
        if (!next.some((n) => n.id === o.id)) {
          q.cols.delete(o.id);
          q.dropCols.add(o.id);
        }
      });
      if (q.timer) clearTimeout(q.timer);
      q.timer = setTimeout(flush, 500);
    }
    if (API_LIVE && (key === "products" || key === "stock")) {
      const q = queue.current;
      const prev = cur[key] as { id: string }[];
      const next = value as { id: string }[];
      next.forEach((n) => {
        const old = prev.find((x) => x.id === n.id);
        if (!old || !same(old, n)) q.save.add(n.id);
      });
      if (key === "products") prev.forEach((o) => !next.some((n) => n.id === o.id) && (q.save.delete(o.id), q.drop.add(o.id)));
      if (q.timer) clearTimeout(q.timer);
      q.timer = setTimeout(flush, 500);
    }
    return true;
  }, [flush]);

  return { d, set };
}
