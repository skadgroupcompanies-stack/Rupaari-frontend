// Real orders through the RUPAARI backend: put the bag in the database, reserve stock, confirm cash on delivery
// (SMS code) or pay online (Razorpay), then read the customer's orders back. Used only when NEXT_PUBLIC_API_URL is set.
import { api, type ApiResult } from "./api";
import { toTone } from "./catalog";
import type { Address, Order, PayMethod } from "./orders";

interface ApiVariant { id: string; color_name: string; size: string; in_stock?: boolean }
interface ApiOrderItem { id: string; product_slug: string; title_snapshot: string; qty: number; unit_price: number; color_name: string; size: string }
interface ApiOrder {
  id: string; order_no: string; status: string; payment_status: string; subtotal: number; discount: number; total: number; gift_wrap: boolean;
  shipping_address: { name?: string; line1?: string; line2?: string; city?: string; state?: string; pincode?: string; phone?: string };
  placed_at: string | null; created_at: string; items: ApiOrderItem[];
}

const STAGE: Record<string, number> = { pending_payment: 0, confirmed: 0, packed: 1, shipped: 2, out_for_delivery: 3, delivered: 4, closed: 4, return_requested: 4, return_approved: 4, return_rejected: 4 };

/** Backend order -> the order card the storefront pages already know how to show. */
export function mapOrder(o: ApiOrder, userId: string): Order | null {
  const cancelled = o.status === "cancelled";
  const stage = cancelled ? 0 : STAGE[o.status];
  if (stage === undefined) return null; // draft, expired, or failed orders are not shown as orders
  const a = o.shipping_address ?? {};
  const subtotal = o.subtotal / 100;
  const discount = o.discount / 100;
  return {
    id: o.order_no,
    serverId: o.id,
    placedAt: o.placed_at ?? o.created_at,
    stage,
    ...(cancelled ? { cancelled: true } : {}),
    items: o.items.map((i) => ({ id: i.product_slug, name: i.title_snapshot, price: i.unit_price / 100, qty: i.qty, colour: i.color_name, tone: toTone(i.color_name), ...(i.size ? { size: i.size } : {}) })),
    address: { name: a.name ?? "", line1: a.line1 ?? "", area: a.line2 ?? "", pin: a.pincode ?? "", city: a.city ?? "", state: a.state ?? "", country: "India", phone: a.phone },
    contact: userId,
    userId,
    payment: o.payment_status.startsWith("cod") ? "cod" : "upi",
    subtotal,
    // delivery, cash-on-delivery fee and GST: everything between the items and the total
    shipping: Math.max(0, o.total / 100 - subtotal + discount),
    total: o.total / 100,
    ...(discount > 0 ? { discount } : {}),
    ...(o.gift_wrap ? { gift: "Gift wrap requested" } : {}),
  };
}

export async function fetchMyOrders(userId: string): Promise<ApiResult<Order[]>> {
  const r = await api<ApiOrder[]>("/orders/?expand=1");
  if (!r.ok) return r;
  return { ok: true, data: r.data.map((o) => mapOrder(o, userId)).filter((o): o is Order => o !== null) };
}

/** Emails a 6-digit code to confirm a cash-on-delivery order. */
export async function sendCodCode(_deliveryPhone?: string): Promise<{ ok: boolean; message?: string }> {
  const me = await api<{ email: string | null }>("/me/");
  const email = me.ok && me.data.email ? me.data.email.trim() : "";
  if (!email) return { ok: false, message: "An email address on your account is required to confirm COD orders." };
  const r = await api("/auth/otp/request", { method: "POST", body: { email }, retry: false });
  return r.ok ? { ok: true } : { ok: false, message: r.error.message };
}

export interface PlaceArgs {
  userId: string;
  lines: { slug: string; colour?: string; size?: string; qty: number }[];
  addr: Address;
  pay: PayMethod;
  code?: string;
  gift: { on: boolean; message: string };
}
type Fail = { ok: false; message: string };

const pickVariant = (vs: ApiVariant[], colour?: string, size?: string) => {
  const sized = vs.filter((v) => !size || v.size.toUpperCase() === size.toUpperCase());
  const byColour = sized.filter((v) => !colour || v.color_name.toLowerCase() === colour.toLowerCase());
  const pool = byColour.length ? byColour : sized;
  return pool.find((v) => v.in_stock !== false) ?? pool[0];
};

declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, f: () => void) => void };
  }
}
const loadRazorpay = () =>
  new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

/** The order created on the server for the attempt in progress. A retry (wrong code, closed payment window) reuses it, so stock is not reserved twice. */
let pending: { key: string; orderId: string } | null = null;

/** Places a real order. Returns the saved order, or a message that is safe to show the customer. */
export async function placeLiveOrder(a: PlaceArgs): Promise<{ ok: true; order: Order } | Fail> {
  if (!deliveryPhone(a)) return { ok: false, message: "Add a phone number in the delivery address first." };
  if (a.addr.country !== "India") return { ok: false, message: "We deliver within India for now. Please choose an Indian address." };
  const key = JSON.stringify([a.userId, a.lines, a.addr, a.gift, a.pay === "cod"]);
  if (pending && pending.key !== key) {
    // the bag or address changed: release the stock held for the earlier attempt
    void api(`/orders/${pending.orderId}/cancel`, { method: "POST", body: { reason: "Checkout changed" } });
    pending = null;
  }
  const resumed = pending;
  const orderId = resumed ? resumed.orderId : await createServerOrder(a, key);
  if (typeof orderId !== "string") return orderId;
  return confirmServerOrder(a, orderId);
}

/** The phone in the address; a mobile-number sign-in can stand in for it, an email cannot. */
const deliveryPhone = (a: PlaceArgs) => a.addr.phone?.trim() || (a.userId.includes("@") ? "" : a.userId);

async function createServerOrder(a: PlaceArgs, key: string): Promise<string | Fail> {
  // 1. The server bag must hold exactly what is in the shopper's bag.
  const bag = await api<{ items: { id: string }[] }>("/bag/");
  if (!bag.ok) return { ok: false, message: bag.error.message };
  for (const it of bag.data.items) await api(`/bag/items/${it.id}`, { method: "DELETE" });
  for (const l of a.lines) {
    const prod = await api<{ variants: ApiVariant[] }>(`/products/${encodeURIComponent(l.slug)}`);
    if (!prod.ok) return { ok: false, message: "One of the items in your bag is no longer available." };
    const v = pickVariant(prod.data.variants, l.colour, l.size);
    if (!v) return { ok: false, message: "One of the items in your bag is no longer available." };
    const add = await api("/bag/items", { method: "POST", body: { variant_id: v.id, qty: l.qty, gift_wrap: a.gift.on, gift_message: a.gift.on ? a.gift.message : "" } });
    if (!add.ok) return { ok: false, message: add.error.message };
  }

  // 2. Reserve the stock and create the order.
  const address = { name: a.addr.name, phone: deliveryPhone(a), line1: a.addr.line1, line2: a.addr.area, city: a.addr.city, state: a.addr.state, pincode: a.addr.pin, is_cod: a.pay === "cod" };
  const start = await api<{ order_id: string }>("/checkout/start", { method: "POST", body: { shipping_address: address }, headers: { "Idempotency-Key": crypto.randomUUID() } });
  if (!start.ok) return { ok: false, message: start.error.message };
  pending = { key, orderId: start.data.order_id };
  return start.data.order_id;
}

async function confirmServerOrder(a: PlaceArgs, orderId: string): Promise<{ ok: true; order: Order } | Fail> {
  // 3. Confirm: cash on delivery with the SMS code, or online payment.
  if (a.pay === "cod") {
    const cod = await api("/checkout/cod/otp", { method: "POST", body: { order_id: orderId, otp: a.code ?? "" } });
    if (!cod.ok) return { ok: false, message: cod.error.message };
  } else {
    const pay = await api<{ provider_order_id: string; amount: number; key_id: string }>("/checkout/pay", { method: "POST", body: { order_id: orderId } });
    if (!pay.ok) return { ok: false, message: pay.error.message };
    const verify = (ids: { razorpay_payment_id: string; razorpay_signature: string }) =>
      api("/payments/verify", { method: "POST", body: { order_id: orderId, razorpay_order_id: pay.data.provider_order_id, method: a.pay, ...ids }, headers: { "Idempotency-Key": crypto.randomUUID() } });
    if (pay.data.provider_order_id.startsWith("order_mock_")) {
      // The server is in sandbox mode (no Razorpay keys): there is no payment window, so confirm with the test signature.
      const r = await verify({ razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: "valid_mock_sig" });
      if (!r.ok) return { ok: false, message: r.error.message };
    } else {
      if (!(await loadRazorpay()) || !window.Razorpay) return { ok: false, message: "The payment window could not be opened. Check your connection and try again." };
      const paid = await new Promise<{ razorpay_payment_id: string; razorpay_signature: string } | null>((resolve) => {
        const rz = new window.Razorpay!({
          key: pay.data.key_id,
          order_id: pay.data.provider_order_id,
          amount: pay.data.amount,
          currency: "INR",
          name: "RUPAARI",
          prefill: { contact: deliveryPhone(a), name: a.addr.name },
          handler: (res: { razorpay_payment_id: string; razorpay_signature: string }) => resolve(res),
          modal: { ondismiss: () => resolve(null) },
        });
        rz.on("payment.failed", () => resolve(null));
        rz.open();
      });
      if (!paid) return { ok: false, message: "The payment was not completed. You have not been charged for an order that failed." };
      const r = await verify(paid);
      if (!r.ok) return { ok: false, message: r.error.message };
    }
  }

  pending = null;
  const detail = await api<ApiOrder>(`/orders/${orderId}`);
  if (!detail.ok) return { ok: false, message: "Your order was placed, but we could not load it. Please check My orders." };
  const order = mapOrder(detail.data, a.userId);
  return order ? { ok: true, order } : { ok: false, message: "Your order is being processed. Please check My orders in a minute." };
}
