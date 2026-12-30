// Where the storefront gets its products.
//  - With NEXT_PUBLIC_API_URL set: the live catalogue from the RUPAARI backend (GET /api/v1/products).
//  - Without it: products published in the admin (saved in this browser), as before.
import { useEffect, useState, useSyncExternalStore } from "react";
import { API_LIVE, api, apiAll, mediaUrl } from "./api";
import { catalogueHook, KURTI_SIZES, products, SAMPLE_IDS, setCatalogue, type CategorySlug, type OccasionSlug, type Product, type ProductColour, type WeaveSlug } from "./products";
import type { Tone } from "./content";
import type { AdminProduct, StockRow } from "./admin/types";
import { fabricGroupLabel, fabricTypeLabel } from "./kurti";

const KEY = "rupaari.admin.";
const EVENT = "rupaari:admin";

const read = <T,>(k: string): T | null => {
  try {
    const raw = window.localStorage.getItem(KEY + k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const toProduct = (a: AdminProduct, base: Product | undefined, stock: StockRow | undefined): Product => {
  const available = stock ? Math.max(0, stock.onHand - stock.reserved) : 1;
  const gal = (imgs: AdminProduct["images"]) => [...imgs].sort((x, y) => Number(!!y.primary) - Number(!!x.primary)).map((i) => ({ src: i.src, alt: i.alt || undefined }));
  const image = a.images.find((i) => i.primary)?.src ?? a.images[0]?.src;
  const colours: ProductColour[] = [];
  const main = a.colourName.trim();
  if (main) colours.push({ name: main, image, gallery: gal(a.images), inStock: !a.colourSoldOut });
  (a.variants ?? []).forEach((v) => {
    const nm = v.name.trim();
    if (!nm || colours.some((c) => c.name.toLowerCase() === nm.toLowerCase())) return;
    colours.push({ name: nm, image: v.images.find((i) => i.primary)?.src ?? v.images[0]?.src, gallery: gal(v.images), inStock: !v.soldOut });
  });
  const stocked = a.stockModel === "made_to_order" ? true : available > 0;
  const inStock = !a.soldOut && stocked && (colours.length ? colours.some((c) => c.inStock) : true);
  const mrp = a.mrp === "" ? undefined : Number(a.mrp) || undefined;
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    weave: a.weave,
    occasions: a.occasions,
    price: a.price,
    mrp,
    badge: base ? base.badge : "New",
    fresh: base?.fresh,
    inStock,
    soldOutSizes: a.soldOutSizes,
    tone: a.tone,
    blurb: a.shortLine || a.description || base?.blurb || "",
    fabric: (a.category === "kurtis" && (fabricTypeLabel(a.fabricGroup, a.fabricType) ?? fabricGroupLabel(a.fabricGroup))) || base?.fabric || (a.category === "gift-craft" ? "Paper and ribbon" : "Silk"),
    kurti: a.category === "kurtis" ? { style: a.style || undefined, neck: a.neck || undefined, sleeve: a.sleeve || undefined, length: a.length || undefined, fabricGroup: a.fabricGroup || undefined, fabricType: a.fabricType || undefined, wear: a.wearTags ?? [] } : undefined,
    image,
    gallery: gal(a.images),
    colours: colours.length ? colours : undefined,
    details: {
      description: a.description || undefined,
      story: a.story || undefined,
      region: a.region || undefined,
      zariType: a.zariType || undefined,
      border: a.border || undefined,
      pallu: a.pallu || undefined,
      motifs: a.motifs || undefined,
      weaverCluster: a.weaverCluster || undefined,
      care: a.care || undefined,
      weightG: a.weightG === "" ? undefined : Number(a.weightG) || undefined,
      lengthM: a.lengthM === "" ? undefined : Number(a.lengthM) || undefined,
      blouse: a.blouse,
      marks: [a.silkMark && "Silk Mark", a.handloomMark && "Handloom Mark", a.giTag && "GI tag"].filter(Boolean) as string[],
      colour: a.colourName || undefined,
    },
  };
};

/* ---------- live catalogue from the backend ---------- */
interface ApiMedia { id?: string; file: string; type?: string; color_name?: string; alt_text?: string; sort_order?: number; is_primary?: boolean }
interface ApiVariant { id: string; color_name?: string; size?: string; in_stock?: boolean }
interface ApiProduct {
  id: string;
  slug: string;
  title: string;
  product_type: string;
  short_line?: string;
  description?: string;
  story?: string;
  fabric?: string;
  fabric_category?: string;
  weave?: string;
  region?: string;
  style?: string;
  neck?: string;
  sleeve?: string;
  kurti_length?: string;
  primary_color?: string;
  zari_type?: string;
  border?: string;
  pallu?: string;
  motifs?: string;
  occasions?: string[];
  weight_g?: number | string | null;
  length_m?: number | string | null;
  blouse_included?: boolean;
  care?: string;
  silk_mark?: boolean;
  handloom_mark?: boolean;
  gi_tag?: boolean;
  weaver_cluster?: string;
  is_in_stock?: boolean;
  created_at?: string;
  // list only
  primary_image?: { url: string; alt_text?: string } | null;
  min_price_paise?: number;
  min_mrp_paise?: number;
  // detail only
  media?: ApiMedia[];
  media_by_color?: Record<string, ApiMedia[]>;
  variants?: ApiVariant[];
}

const WEAVES: [RegExp, WeaveSlug][] = [
  [/kanji?[ec]?vara?m|kanchi/i, "kanjivaram"], [/mysore/i, "mysore"], [/kasavu|kerala/i, "kasavu"], [/gadwal/i, "gadwal"],
  [/dharmavaram/i, "dharmavaram"], [/pochampa|ikat/i, "pochampally"], [/uppada/i, "uppada"], [/venkatagiri/i, "venkatagiri"],
];
export const toWeave = (w?: string): WeaveSlug | undefined => WEAVES.find(([re]) => re.test(w ?? ""))?.[1];
const OCCASION: Record<string, OccasionSlug> = {
  wedding: "wedding", bridal: "wedding", reception: "wedding", wedding_guest: "wedding", haldi: "wedding",
  festive: "festive", festive_wear: "festive", puja: "festive", diwali: "festive", party_wear: "festive", evening: "festive",
  gifting: "gifting", office: "office",
  office_wear: "office", business_wear: "office", formal_wear: "office", daily_wear: "office", comfortable_wear: "office",
};
const toOccasions = (o?: string[]): OccasionSlug[] => [...new Set((o ?? []).map((x) => OCCASION[x]).filter(Boolean))];
export const toTone = (c?: string): Tone => {
  const v = (c ?? "").toLowerCase();
  if (/ivory|white|cream|off.?white|pearl/.test(v)) return "ivory";
  if (/wine|maroon|plum|purple|navy|black|cobalt|blue/.test(v)) return "wine";
  if (/gold|yellow|saffron|mustard|orange|mango/.test(v)) return "gold";
  if (/red|crimson|ruby|burgundy|pink|magenta|rose|rani/.test(v)) return "burgundy";
  return "taupe";
};
const ZARI: Record<string, string> = { real: "Pure zari (silver and gold wire)", tested: "Tested zari", imitation: "Imitation zari" };
const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n > 0 ? n : undefined;
};
const cap = (v?: string) => (v ? v[0].toUpperCase() + v.slice(1) : "");
const hy = (v?: string) => (v ? v.toLowerCase().replace(/_/g, "-") : undefined);
const KURTI_FABRICS = ["cotton", "silk", "rayon", "georgette", "chiffon"];
const toImgs = (m: ApiMedia[] = []) =>
  m.filter((x) => (x.type ?? "image") === "image" && x.file).sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary) || (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((x) => ({ src: mediaUrl(x.file)!, alt: x.alt_text || undefined }));

const mapApiProduct = (a: ApiProduct): Product => {
  const category: CategorySlug = a.product_type === "kurti" ? "kurtis" : "sarees";
  const price = (a.min_price_paise ?? 0) / 100;
  const mrpRaw = (a.min_mrp_paise ?? 0) / 100;
  const detail = !!a.variants;
  const flat = detail ? toImgs(a.media) : [];
  const image = mediaUrl(a.primary_image?.url) ?? flat[0]?.src;
  // minimum price/MRP come from the list; the detail has per-variant prices
  const vPrices = (a.variants as (ApiVariant & { price_paise?: number; mrp_paise?: number })[] | undefined) ?? [];
  const minPrice = vPrices.length ? Math.min(...vPrices.map((v) => v.price_paise ?? Infinity)) / 100 : price;
  const minMrp = vPrices.length ? Math.min(...vPrices.map((v) => v.mrp_paise ?? Infinity)) / 100 : mrpRaw;
  const finalPrice = Number.isFinite(minPrice) ? minPrice : price;
  const finalMrp = Number.isFinite(minMrp) ? minMrp : mrpRaw;

  const byColour = a.media_by_color ?? {};
  const colourNames: string[] = [];
  const addColour = (n?: string) => {
    const t = (n ?? "").trim();
    if (t && t.toLowerCase() !== "default" && !colourNames.some((c) => c.toLowerCase() === t.toLowerCase())) colourNames.push(t);
  };
  Object.keys(byColour).forEach(addColour);
  (a.variants ?? []).forEach((v) => addColour(v.color_name));
  if (detail && !colourNames.length) addColour(a.primary_color);
  const colours: ProductColour[] = detail
    ? colourNames.map((n) => {
        const key = Object.keys(byColour).find((k) => k.toLowerCase() === n.toLowerCase());
        const own = toImgs(key ? byColour[key] : []);
        const gallery = own.length ? own : toImgs(byColour["default"]).length ? toImgs(byColour["default"]) : flat;
        const vs = (a.variants ?? []).filter((v) => (v.color_name ?? "").toLowerCase() === n.toLowerCase());
        return { name: n, image: gallery[0]?.src, gallery, inStock: vs.length ? vs.some((v) => v.in_stock) : true };
      })
    : [];

  let soldOutSizes: string[] | undefined;
  if (detail && category === "kurtis") {
    soldOutSizes = KURTI_SIZES.filter((label) => !(a.variants ?? []).some((v) => (v.size ?? "").toUpperCase() === label && v.in_stock));
  }
  const fresh = a.created_at ? Date.now() - new Date(a.created_at).getTime() < 30 * 86_400_000 : false;
  const fabricGroup = KURTI_FABRICS.includes(a.fabric_category ?? "") ? a.fabric_category : a.fabric_category ? "other" : undefined;
  const marks = [a.silk_mark && "Silk Mark", a.handloom_mark && "Handloom Mark", a.gi_tag && "GI tag"].filter(Boolean) as string[];

  return {
    id: a.slug,
    name: a.title,
    category,
    weave: toWeave(`${a.weave ?? ""} ${a.region ?? ""}`),
    occasions: toOccasions(a.occasions),
    price: finalPrice,
    mrp: finalMrp > finalPrice ? finalMrp : undefined,
    badge: fresh ? "New" : undefined,
    fresh,
    inStock: a.is_in_stock !== false,
    soldOutSizes,
    tone: toTone(a.primary_color),
    blurb: a.short_line || a.description || "",
    fabric: a.fabric || cap(a.fabric_category) || (category === "kurtis" ? "Cotton" : "Silk"),
    image,
    gallery: flat.length ? flat : image ? [{ src: image, alt: a.primary_image?.alt_text || undefined }] : undefined,
    colours: colours.length ? colours : undefined,
    kurti: category === "kurtis" ? { style: hy(a.style), neck: hy(a.neck)?.replace(/-neck$/, ""), sleeve: ({ "3-4-sleeves": "three-quarter", full: "long" } as Record<string, string>)[hy(a.sleeve) ?? ""] ?? hy(a.sleeve), length: hy(a.kurti_length), fabricGroup, wear: [] } : undefined,
    details: detail
      ? {
          description: a.description || undefined,
          story: a.story || undefined,
          region: a.region || undefined,
          zariType: a.zari_type ? ZARI[a.zari_type] ?? a.zari_type : undefined,
          border: a.border || undefined,
          pallu: a.pallu || undefined,
          motifs: a.motifs || undefined,
          weaverCluster: a.weaver_cluster || undefined,
          care: a.care || undefined,
          weightG: num(a.weight_g),
          lengthM: num(a.length_m),
          blouse: a.blouse_included,
          marks,
          colour: a.primary_color || undefined,
        }
      : undefined,
  };
};

const apiProducts = new Map<string, Product>();
const detailLoaded = new Set<string>();
let listLoad: Promise<boolean> | null = null;
const changed = () => {
  dirty = true;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
};
/** Loads every live product once. Resolves true when the catalogue is in, false when the server could not be reached. */
let generation = 0; // bumped by refreshApiCatalog, so a slow older response can never overwrite newer data
export const catalogReady = (): Promise<boolean> => {
  if (!API_LIVE || typeof window === "undefined") return Promise.resolve(true);
  const mine = generation;
  listLoad ??= apiAll<ApiProduct>("/products").then((r) => {
    if (mine !== generation) return false; // superseded by a newer refresh
    if (!r.ok) {
      listLoad = null; // try again next time
      return false;
    }
    r.data.forEach((a) => {
      const m = mapApiProduct(a);
      // keep the richer version when the detail page was opened first
      if (!detailLoaded.has(m.id)) apiProducts.set(m.id, m);
    });
    changed();
    return true;
  });
  return listLoad;
};
/** Forget what was loaded, so the next page shows products that were just added or changed in the admin panel. */
export function refreshApiCatalog() {
  if (!API_LIVE) return;
  generation++;
  listLoad = null;
  detailLoaded.clear();
  apiProducts.clear();
  changed();
  void catalogReady();
}
/** Loads one product with all pictures, colours, sizes and details. */
export async function loadProduct(slug: string): Promise<void> {
  if (!API_LIVE || detailLoaded.has(slug)) return;
  const mine = generation;
  const r = await api<ApiProduct>(`/products/${encodeURIComponent(slug)}`);
  if (!r.ok || mine !== generation) return;
  detailLoaded.add(slug);
  apiProducts.set(slug, mapApiProduct(r.data));
  changed();
}
/** Product page: fetch the full product once the page is open. */
export function useApiProduct(id: string) {
  useEffect(() => {
    void loadProduct(id);
  }, [id]);
}

let cache: Product[] = products;
let dirty = true;
const rebuild = (): Product[] => {
  if (API_LIVE) {
    const live = [...apiProducts.values()];
    setCatalogue(live, []);
    return live;
  }
  // Old saved data may still hold the built-in sample products: never show them.
  const admin = read<AdminProduct[]>("products")?.filter((a) => !SAMPLE_IDS.has(a.id)) ?? null;
  if (!admin) {
    setCatalogue([], []);
    return products;
  }
  const stock = read<StockRow[]>("stock") ?? [];
  const live = admin.filter((a) => a.status === "live");
  const liveIds = new Set(live.map((a) => a.id));
  const mapped = live.map((a) => toProduct(a, products.find((p) => p.id === a.id), stock.find((s) => s.id === a.id)));
  // Built-in products the admin has set to draft or archived are hidden; built-in ones it has never seen stay.
  const hide = admin.filter((a) => !liveIds.has(a.id)).map((a) => a.id);
  setCatalogue(mapped, hide);
  const kept = products.filter((p) => !liveIds.has(p.id) && !hide.includes(p.id));
  const byId = new Map(mapped.map((m) => [m.id, m]));
  return [
    ...mapped.filter((m) => !products.some((p) => p.id === m.id)), // brand-new products first
    ...products.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)!),
    ...kept,
  ];
};
const snapshot = (): Product[] => {
  if (dirty) {
    dirty = false;
    cache = rebuild();
  }
  return cache;
};
catalogueHook.refresh = () => {
  if (dirty && typeof window !== "undefined") snapshot();
};
const mark = () => { dirty = true; };
if (typeof window !== "undefined") {
  window.addEventListener("storage", mark);
  window.addEventListener(EVENT, mark);
  snapshot();
  void catalogReady();
}
const subscribe = (cb: () => void) => {
  const h = () => { mark(); cb(); };
  mark();
  window.addEventListener("storage", h);
  window.addEventListener(EVENT, h);
  return () => {
    window.removeEventListener("storage", h);
    window.removeEventListener(EVENT, h);
  };
};

/** Every product to show on the store. Server render and first paint use the built-in list, so there is no mismatch. */
export const useCatalog = (): Product[] => useSyncExternalStore(subscribe, snapshot, () => products);

/** Shipping and returns facts from the backend settings (with defaults until loaded). */
export interface ShopInfo { indiaRate: number; indiaEta: string; freeShipFrom: number; returnWindow: number }
export function useShopInfo(): ShopInfo {
  const [info, setInfo] = useState<ShopInfo>({ indiaRate: 250, indiaEta: "3 to 6 days", freeShipFrom: 5000, returnWindow: 7 });
  useEffect(() => {
    if (API_LIVE) {
      void api<{ default_shipping_fee_paise: number; free_shipping_threshold_paise: number; return_window_days: number }>("/settings").then((r) => {
        if (!r.ok) return;
        setInfo({
          indiaRate: Math.round(r.data.default_shipping_fee_paise / 100),
          indiaEta: "3 to 6 days",
          freeShipFrom: Math.round(r.data.free_shipping_threshold_paise / 100),
          returnWindow: r.data.return_window_days,
        });
      });
      return;
    }
    const raw = read<{ zones?: { countries: string; rate: number; eta: string }[]; freeShipFrom?: number; returnWindow?: number }>("settings");
    if (!raw) return;
    const z = raw.zones?.find((x) => x.countries.toLowerCase().split(",").map((c) => c.trim()).includes("india"));
    setInfo({ indiaRate: z ? Number(z.rate) : 150, indiaEta: z?.eta || "3 to 6 days", freeShipFrom: Number(raw.freeShipFrom) || 0, returnWindow: Number(raw.returnWindow) || 7 });
  }, []);
  return info;
}
