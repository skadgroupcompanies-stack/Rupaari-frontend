// Admin panel <-> backend. Turns the admin form's product (AdminProduct + StockRow) into the backend's
// product, colour/size variants, stock and pictures, and back. Used only when NEXT_PUBLIC_API_URL is set.
import { api, apiAll, mediaUrl, type ApiResult } from "@/lib/api";
import { refreshApiCatalog, toTone, toWeave } from "@/lib/catalog";
import { KURTI_SIZES, weaveFilters, type CategorySlug, type OccasionSlug } from "@/lib/products";
import { FABRICS } from "@/lib/kurti";
import type { AdminCollection, AdminProduct, ProductImage, ProductStatus, ProductVariant, StockRow } from "./types";

/* ---------- backend shapes ---------- */
interface ApiVariantA { id: string; sku: string; color_name: string; color_hex: string; size: string; mrp: number; price: number; gst_rate: number; hsn_code: string; on_hand: number; reserved: number; reorder_level: number }
interface ApiMediaA { id: string; url: string | null; color_name: string; alt_text: string; sort_order: number; is_primary: boolean }
interface ApiAdminProduct {
  id: string; slug: string; title: string; product_type: "saree" | "kurti"; short_line: string; description: string; story: string; status: ProductStatus;
  fabric: string; fabric_category: string; weave: string; region: string; zari_type: string; border: string; pallu: string; motifs: string; occasions: string[];
  style: string; neck: string; sleeve: string; kurti_length: string; primary_color: string; weight_g: number | null; length_m: number | null; blouse_included: boolean;
  care: string; silk_mark: boolean; handloom_mark: boolean; gi_tag: boolean; weaver_cluster: string; stock_model: AdminProduct["stockModel"]; lead_time_days: number;
  seo_title: string; seo_description: string; collection_slugs: string[]; variants: ApiVariantA[]; media: ApiMediaA[]; updated_at: string;
}

/* ---------- option mapping (the admin form has more choices than the database) ---------- */
const NECK_API: Record<string, string> = { v: "v_neck", high: "high_neck", "potli-button": "potli_button", slit: "slit_neck", collar: "mandarin" };
const NECK_OK = new Set(["round", "v_neck", "square", "boat", "mandarin", "sweetheart", "keyhole", "notch", "high_neck", "angrakha", "potli_button", "slit_neck", "embroidered", "cowl", "scoop", "other"]);
const SLEEVE_API: Record<string, string> = { "three-quarter": "3_4_sleeves", long: "full", "cold-shoulder": "cold_shoulder" };
const SLEEVE_OK = new Set(["sleeveless", "cap", "short", "half", "elbow", "3_4_sleeves", "full", "puff", "bell", "bishop", "balloon", "flared", "cold_shoulder", "cape", "other"]);
const STYLE_OK = new Set(["anarkali", "a-line", "straight", "kaftan", "peplum", "chikankari", "jacket-cape", "corset", "tunic", "angrakha-anarkali"]);
const LENGTH_OK = new Set(["cropped", "short", "hip", "knee", "below_knee", "below-knee", "calf", "ankle", "floor", "high-low", "asymmetric", "layered", "slit"]);
const FABRIC_OK = new Set(["cotton", "silk", "rayon", "georgette", "chiffon", "crepe", "muslin", "modal", "linen", "velvet", "organza", "satin", "jacquard", "polyester"]);
const OCC: OccasionSlug[] = ["wedding", "festive", "office", "gifting"];
const rev = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k]));
const NECK_BACK = rev(NECK_API);
const SLEEVE_BACK = rev(SLEEVE_API);

const pick = (v: string | undefined, map: Record<string, string>, ok: Set<string>) => {
  if (!v) return "";
  const m = map[v] ?? v;
  return ok.has(m) ? m : "other";
};
const code = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "X";
const zariOut = (t: string) => (!t.trim() ? "" : /imitation|metallic/i.test(t) ? "imitation" : /tested|copper/i.test(t) ? "tested" : "real");
const ZARI_BACK: Record<string, string> = { real: "Pure zari (silver and gold wire)", tested: "Tested zari", imitation: "Imitation zari" };

/* ---------- admin product -> backend ---------- */
const coloursOf = (p: AdminProduct) => [
  { name: p.colourName.trim() || "Default", hex: p.colourHex, soldOut: !!p.colourSoldOut, images: p.images },
  ...(p.variants ?? []).map((v: ProductVariant) => ({ name: v.name.trim() || "Colour", hex: "", soldOut: v.soldOut, images: v.images })),
];

export function toApiProduct(p: AdminProduct, stock: StockRow | undefined, status: ProductStatus, collectionSlugs: string[]) {
  const kurti = p.category === "kurtis";
  const cols = coloursOf(p);
  const base = p.sku.trim() || p.slug.toUpperCase();
  const gone = !!p.soldOut;
  const variants = kurti
    ? cols.flatMap((c) =>
        (p.sizes.length ? p.sizes : ["REGULAR"]).map((size) => {
          const sold = gone || c.soldOut || p.soldOutSizes.includes(size);
          return { sku: `${base}-${code(c.name)}-${size}`, color_name: c.name, color_hex: c.hex, size, price: p.price, mrp: p.mrp || p.price, gst_rate: p.gstRate, hsn_code: p.hsn, on_hand: sold ? 0 : stock?.sizes?.[size] ?? 0, reorder_level: stock?.reorder ?? 0 };
        }),
      )
    : cols.map((c, i) => {
        const sold = gone || c.soldOut;
        const qty = p.stockModel === "one_of_one" ? (stock?.onHand ?? 1) : p.stockModel === "made_to_order" ? 0 : stock?.onHand ?? 0;
        return { sku: i === 0 ? base : `${base}-${code(c.name)}`, color_name: c.name, color_hex: c.hex, size: "", price: p.price, mrp: p.mrp || p.price, gst_rate: p.gstRate, hsn_code: p.hsn, on_hand: sold ? 0 : qty, reorder_level: stock?.reorder ?? 0 };
      });
  const group = FABRICS.find((g) => g.slug === p.fabricGroup);
  return {
    title: p.name.trim(),
    slug: p.slug,
    product_type: kurti ? "kurti" : "saree",
    short_line: p.shortLine,
    description: p.description,
    story: p.story,
    status,
    fabric: kurti ? p.fabricType ? group?.types.find((t) => t.slug === p.fabricType)?.label ?? p.fabricType : group?.label ?? "" : "Silk",
    fabric_category: kurti ? (FABRIC_OK.has(p.fabricType ?? "") ? p.fabricType : FABRIC_OK.has(p.fabricGroup ?? "") ? p.fabricGroup : "") : "silk",
    weave: p.weave ? weaveFilters.find((w) => w.slug === p.weave)?.label ?? p.weave : "",
    region: p.region,
    zari_type: zariOut(p.zariType),
    border: p.border,
    pallu: p.pallu,
    motifs: p.motifs,
    occasions: [...p.occasions, ...(p.wearTags ?? [])],
    style: STYLE_OK.has(p.style ?? "") ? p.style : "",
    neck: pick(p.neck, NECK_API, NECK_OK),
    sleeve: pick(p.sleeve, SLEEVE_API, SLEEVE_OK),
    kurti_length: LENGTH_OK.has(p.length ?? "") ? p.length : p.length ? "other" : "",
    primary_color: p.colourName.trim(),
    weight_g: p.weightG === "" ? null : p.weightG,
    length_m: p.lengthM === "" ? null : p.lengthM,
    blouse_included: p.blouse,
    care: p.care,
    silk_mark: p.silkMark,
    handloom_mark: p.handloomMark,
    gi_tag: p.giTag,
    weaver_cluster: p.weaverCluster,
    stock_model: p.stockModel,
    lead_time_days: p.leadTimeDays === "" ? 0 : p.leadTimeDays,
    seo_title: p.seoTitle,
    seo_description: p.seoDescription,
    collection_slugs: collectionSlugs,
    variants,
  };
}

/* ---------- backend -> admin product ---------- */
export function fromApiProduct(a: ApiAdminProduct, id = a.id): { product: AdminProduct; stock: StockRow } {
  const kurti = a.product_type === "kurti";
  const vs = a.variants;
  const names: string[] = [];
  vs.forEach((v) => !names.includes(v.color_name) && names.push(v.color_name));
  const main = names[0] ?? a.primary_color ?? "";
  const imgs = (colour: string, first: boolean): ProductImage[] =>
    a.media
      .filter((m) => m.url && (m.color_name === colour || (first && !m.color_name)))
      .sort((x, y) => x.sort_order - y.sort_order)
      .map((m) => ({ src: m.url as string, alt: m.alt_text, primary: m.is_primary }));
  const avail = (v: ApiVariantA) => v.on_hand - v.reserved > 0;
  const ofColour = (c: string) => vs.filter((v) => v.color_name === c);
  const sizes = KURTI_SIZES.filter((s) => vs.some((v) => v.size === s));
  const first = vs[0];
  const prices = vs.map((v) => v.price).filter((n) => n > 0);
  const price = prices.length ? Math.min(...prices) : 0;
  const mrp = first && first.mrp > price ? first.mrp : "";
  const fabricGroup = kurti ? (a.fabric_category && ["cotton", "silk", "rayon", "georgette", "chiffon"].includes(a.fabric_category) ? a.fabric_category : a.fabric_category ? "other" : undefined) : undefined;
  const base = kurti ? (first?.sku.split("-").slice(0, -2).join("-") ?? "") : (first?.sku ?? "");
  const product: AdminProduct = {
    id,
    slug: a.slug,
    name: a.title,
    shortLine: a.short_line,
    description: a.description,
    story: a.story,
    status: a.status,
    category: (kurti ? "kurtis" : "sarees") as CategorySlug,
    collection: a.collection_slugs[0] ?? "",
    weave: toWeave(`${a.weave} ${a.region}`),
    region: a.region,
    zariType: ZARI_BACK[a.zari_type] ?? "",
    border: a.border,
    pallu: a.pallu,
    motifs: a.motifs,
    occasions: a.occasions.filter((o): o is OccasionSlug => (OCC as string[]).includes(o)),
    wearTags: a.occasions.filter((o) => !(OCC as string[]).includes(o)),
    care: a.care,
    silkMark: a.silk_mark,
    handloomMark: a.handloom_mark,
    giTag: a.gi_tag,
    weaverCluster: a.weaver_cluster,
    weightG: a.weight_g ?? "",
    lengthM: a.length_m ?? "",
    blouse: a.blouse_included,
    images: imgs(main, true),
    sku: base,
    colourName: main,
    colourHex: first?.color_hex ?? "#680f1a",
    colourSoldOut: ofColour(main).length > 0 && !ofColour(main).some(avail),
    variants: names.slice(1).map((n, i) => ({ id: `${a.id}-v${i}`, name: n, images: imgs(n, false), soldOut: !ofColour(n).some(avail) })),
    style: a.style || undefined,
    neck: a.neck ? (NECK_BACK[a.neck] ?? a.neck) : undefined,
    sleeve: a.sleeve ? (SLEEVE_BACK[a.sleeve] ?? a.sleeve) : undefined,
    length: a.kurti_length || undefined,
    fabricGroup,
    fabricType: kurti && a.fabric_category && !["cotton", "silk", "rayon", "georgette", "chiffon"].includes(a.fabric_category) ? a.fabric_category : undefined,
    soldOut: false,
    mrp,
    price,
    gstRate: first?.gst_rate ?? 5,
    hsn: first?.hsn_code ?? "5007",
    stockModel: a.stock_model,
    leadTimeDays: a.lead_time_days || "",
    sizes,
    soldOutSizes: sizes.filter((s) => !vs.filter((v) => v.size === s).some(avail)),
    tone: toTone(a.primary_color),
    seoTitle: a.seo_title,
    seoDescription: a.seo_description,
    updatedAt: a.updated_at,
  };
  const maxOf = (f: (v: ApiVariantA) => number) => vs.reduce((m, v) => Math.max(m, f(v)), 0);
  const stock: StockRow = kurti
    ? { id, onHand: 0, reserved: 0, reorder: first?.reorder_level ?? 0, sizes: Object.fromEntries(sizes.map((s) => [s, Math.max(0, ...vs.filter((v) => v.size === s).map((v) => v.on_hand))])) }
    : { id, onHand: maxOf((v) => v.on_hand), reserved: maxOf((v) => v.reserved), reorder: first?.reorder_level ?? 0 };
  if (kurti) {
    stock.onHand = Object.values(stock.sizes ?? {}).reduce((x, y) => x + y, 0);
    stock.reserved = sizes.reduce((sum, s) => sum + Math.max(0, ...vs.filter((v) => v.size === s).map((v) => v.reserved)), 0);
  }
  return { product, stock };
}

/* ---------- collections ---------- */
interface ApiAdminCollection { id: string; slug: string; title: string; story: string; hero_url: string | null; sort_order: number; is_active: boolean; category: string; tone: string; seo_title: string; seo_description: string; product_ids: string[] }
const colSlug = new Map<string, string>(); // admin collection id -> its slug on the server

const fromApiCollection = (c: ApiAdminCollection): AdminCollection => ({
  id: c.slug,
  title: c.title,
  story: c.story,
  tone: (["wine", "burgundy", "gold", "taupe", "ivory"].includes(c.tone) ? c.tone : "burgundy") as AdminCollection["tone"],
  heroImage: mediaUrl(c.hero_url) ?? "",
  category: (["sarees", "kurtis", "gift-craft"].includes(c.category) ? c.category : "sarees") as CategorySlug,
  active: c.is_active,
  seoTitle: c.seo_title,
  seoDescription: c.seo_description,
  products: c.product_ids,
});

/** Saves one collection (details, products in order, hero picture). Run after the products are saved. */
export async function pushCollection(c: AdminCollection, position: number): Promise<ApiResult<AdminCollection>> {
  const slug = colSlug.get(c.id);
  const productIds = c.products.map((id) => known.get(id)?.uuid ?? id);
  const body = { title: c.title, story: c.story, is_active: c.active, category: c.category ?? "sarees", tone: c.tone, seo_title: c.seoTitle, seo_description: c.seoDescription, sort_order: position, product_ids: productIds, remove_hero: !c.heroImage };
  const saved = slug ? await api<ApiAdminCollection>(`/admin/collections/${encodeURIComponent(slug)}`, { method: "PATCH", body }) : await api<ApiAdminCollection>("/admin/collections", { method: "POST", body: { ...body, slug: c.id } });
  if (!saved.ok) return saved;
  colSlug.set(c.id, saved.data.slug);
  let latest = saved.data;
  if (c.heroImage.startsWith("data:")) {
    const form = new FormData();
    form.append("file", await dataUrlToBlob(c.heroImage), `${saved.data.slug}-hero.jpg`);
    const up = await api<ApiAdminCollection>(`/admin/collections/${encodeURIComponent(saved.data.slug)}/hero`, { method: "POST", body: form });
    if (!up.ok) return up;
    latest = up.data;
  }
  refreshApiCatalog();
  return { ok: true, data: { ...fromApiCollection(latest), id: c.id } };
}

export async function removeCollection(id: string): Promise<ApiResult<null>> {
  const slug = colSlug.get(id);
  if (!slug) return { ok: true, data: null };
  const r = await api(`/admin/collections/${encodeURIComponent(slug)}`, { method: "DELETE" });
  if (!r.ok) return r;
  colSlug.delete(id);
  refreshApiCatalog();
  return { ok: true, data: null };
}

/* ---------- loading ---------- */
export async function loadLive(): Promise<ApiResult<{ products: AdminProduct[]; stock: StockRow[]; collections: AdminCollection[] }>> {
  const [pr, co] = await Promise.all([apiAll<ApiAdminProduct>("/admin/products"), apiAll<ApiAdminCollection>("/admin/collections")]);
  if (!pr.ok) return pr;
  const pairs = pr.data.map((a) => fromApiProduct(a));
  const products = pairs.map((x) => x.product);
  const collections = (co.ok ? co.data : []).map(fromApiCollection);
  collections.forEach((c) => colSlug.set(c.id, c.id));
  pairs.forEach(({ product }) => known.set(product.id, { uuid: product.id, status: product.status }));
  return { ok: true, data: { products, stock: pairs.map((x) => x.stock), collections } };
}

/* ---------- saving ---------- */
const known = new Map<string, { uuid: string; status: ProductStatus }>(); // admin id -> server id and status

async function dataUrlToBlob(u: string): Promise<Blob> {
  return (await fetch(u)).blob();
}

/** Makes the server's pictures match the admin's list: uploads new ones, deletes removed ones, keeps order and primary. */
async function syncImages(uuid: string, p: AdminProduct, server: ApiMediaA[]): Promise<ApiResult<null>> {
  const groups: { colour: string; images: ProductImage[] }[] = coloursOf(p).map((c) => ({ colour: c.name, images: c.images }));
  const keep = new Set<string>();
  for (const g of groups) {
    for (let i = 0; i < g.images.length; i++) {
      const img = g.images[i];
      const same = server.find((m) => m.url === img.src && !keep.has(m.id));
      if (same) {
        keep.add(same.id);
        if (same.sort_order !== i || same.is_primary !== img.primary || same.alt_text !== (img.alt || same.alt_text) || same.color_name !== g.colour) {
          const r = await api(`/admin/media/${same.id}`, { method: "PATCH", body: { sort_order: i, is_primary: img.primary, alt_text: img.alt || undefined, color_name: g.colour } });
          if (!r.ok) return r;
        }
      } else if (img.src.startsWith("data:")) {
        const form = new FormData();
        form.append("file", await dataUrlToBlob(img.src), `${p.slug || "photo"}-${i + 1}.jpg`);
        form.append("alt_text", img.alt || "");
        form.append("color_name", g.colour);
        form.append("sort_order", String(i));
        form.append("is_primary", img.primary ? "true" : "false");
        const up = await api(`/admin/products/${uuid}/media`, { method: "POST", body: form });
        if (!up.ok) return up.error.status === 401 ? up : { ok: false, error: { ...up.error, message: `A picture could not be uploaded. ${up.error.message}` } };
      }
    }
  }
  for (const m of server) {
    if (!keep.has(m.id) && m.url) {
      const r = await api(`/admin/media/${m.id}`, { method: "DELETE" });
      if (!r.ok) return r;
    }
  }
  return { ok: true, data: null };
}

/** Saves one product (fields, colours/sizes, stock, pictures) and returns what the database now holds. */
export async function pushProduct(p: AdminProduct, stock: StockRow | undefined): Promise<ApiResult<{ product: AdminProduct; stock: StockRow }>> {
  const k = known.get(p.id);
  const collection = p.collection ? [p.collection] : [];
  // A product can only go live once it has a picture, so publish after the pictures are uploaded.
  const first = toApiProduct(p, stock, p.status === "live" && k?.status !== "live" ? (k?.status ?? "draft") : p.status, collection);
  const saved = k ? await api<ApiAdminProduct>(`/admin/products/${k.uuid}`, { method: "PATCH", body: first }) : await api<ApiAdminProduct>("/admin/products", { method: "POST", body: first });
  if (!saved.ok) return saved;
  const uuid = saved.data.id;
  known.set(p.id, { uuid, status: saved.data.status });
  const pics = await syncImages(uuid, p, saved.data.media);
  if (!pics.ok) return pics;
  if (p.status === "live" && saved.data.status !== "live") {
    const live = await api<ApiAdminProduct>(`/admin/products/${uuid}`, { method: "PATCH", body: { status: "live" } });
    if (!live.ok) return live;
  }
  const fresh = await api<ApiAdminProduct>(`/admin/products/${uuid}`);
  if (!fresh.ok) return fresh;
  known.set(p.id, { uuid, status: fresh.data.status });
  refreshApiCatalog();
  return { ok: true, data: fromApiProduct(fresh.data, p.id) };
}

export async function removeProduct(id: string): Promise<ApiResult<null>> {
  const k = known.get(id);
  if (!k) return { ok: true, data: null };
  const r = await api(`/admin/products/${k.uuid}`, { method: "DELETE" });
  if (r.ok) {
    known.delete(id);
    refreshApiCatalog();
    return { ok: true, data: null };
  }
  return r;
}
