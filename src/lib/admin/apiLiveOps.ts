// Back-office live database operations: orders, fulfilment, shipments, returns, customers, coupons, ledger & consultations.
import { api, type ApiResult } from "@/lib/api";
import { toTone } from "@/lib/catalog";
import { STAGES, type Address, type Order, type OrderItem, type PayMethod, type ReturnInfo, type ReturnStatus } from "@/lib/orders";
import type { Coupon, CustMeta, OrderMeta, Settings, StockMovement } from "./types";

/* ---------- backend payload shapes ---------- */
export interface ApiAdminOrderItem {
  id: string;
  variant: string;
  product_id: string;
  product_slug: string;
  title_snapshot: string;
  sku: string;
  qty: number;
  unit_price: number;
  color_name: string;
  size: string;
  stock_model: string;
  image_snapshot: string | null;
  gift_wrap: boolean;
  gift_message: string;
}
export interface ApiAdminReturn {
  id: string;
  return_no?: string;
  order_id?: string;
  order_no?: string;
  item: string | { id: string; product_id: string; product_slug: string; title: string; sku: string; color_name: string; size: string; qty: number; unit_price_paise: number; image: string | null };
  type: "return" | "exchange";
  desired_size?: string;
  reason_code?: string;
  reason?: string;
  notes?: string;
  details?: string;
  photos: string[];
  status: string;
  inspection_result?: string;
  inspection_notes?: string;
  resolution?: string;
  pickup_date?: string | null;
  picked_up_at?: string | null;
  received_at?: string | null;
  inspected_at?: string | null;
  resolved_at?: string | null;
  created_at: string;
}
export interface ApiAdminOrder {
  id: string;
  order_no: string;
  customer_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_contact: string;
  status: string;
  payment_status: string;
  payment_method: PayMethod;
  fulfilment_status: string;
  subtotal: number;
  discount: number;
  shipping: number;
  cod_fee: number;
  tax: number;
  total: number;
  coupon_code: string;
  shipping_address: { name?: string; line1?: string; line2?: string; city?: string; state?: string; pincode?: string; country?: string; phone?: string };
  gift_wrap: boolean;
  notes: string;
  staff_notes: { at: string; by: string; text: string }[];
  cancelled_at: string | null;
  cancellation_reason: string;
  placed_at: string | null;
  created_at: string;
  delivered_at: string | null;
  invoice_number: string | null;
  shipment: { id: string; courier: string; awb: string; status: string; shipped_at: string; delivered_at: string | null } | null;
  items: ApiAdminOrderItem[];
  events: { id: string; type: string; from_status: string; to_status: string; actor_type: string; actor: string; payload: Record<string, unknown>; created_at: string }[];
  returns: ApiAdminReturn[];
}

const ORDER_STAGE: Record<string, number> = {
  pending_payment: 0,
  confirmed: 0,
  packed: 1,
  shipped: 2,
  out_for_delivery: 3,
  delivered: 4,
  closed: 4,
  return_requested: 4,
  return_approved: 4,
  return_rejected: 4,
};

const RET_STATUS: Record<string, ReturnStatus> = {
  requested: "requested",
  approved: "approved",
  pickup_scheduled: "picked-up",
  in_transit: "picked-up",
  received: "received",
  inspected: "received",
  resolved: "refunded",
};

const EVENT_LABEL: Record<string, string> = {
  confirmed: "Confirmed",
  packed: "Packed",
  shipped: "Shipped",
  out_for_delivery: STAGES[3],
  delivered: "Delivered",
  cancelled: "Cancelled",
  return_requested: "Return: Requested",
  return_approved: "Return: Approved",
  return_rejected: "Return: Rejected",
};

export function mapAdminOrder(a: ApiAdminOrder): { order: Order; meta: OrderMeta } {
  const addr = a.shipping_address ?? {};
  const cancelled = a.status === "cancelled";
  const stage = cancelled ? 0 : (ORDER_STAGE[a.status] ?? 0);
  const returnsByItem = new Map<string, ApiAdminReturn>();
  (a.returns ?? []).forEach((r) => {
    const itemId = typeof r.item === "string" ? r.item : r.item.id;
    returnsByItem.set(itemId, r);
  });

  const rejectedReturns: NonNullable<OrderMeta["rejectedReturns"]> = [];
  const items: OrderItem[] = a.items.map((i) => {
    const ret = returnsByItem.get(i.id);
    const mappedStatus = ret ? RET_STATUS[ret.status] : undefined;
    if (ret && ret.status === "rejected") {
      rejectedReturns.push({
        itemKey: `${i.product_id || i.product_slug}|${i.size ?? ""}`,
        at: ret.inspected_at || ret.created_at,
        note: ret.inspection_notes || "",
        reason: ret.reason_code || ret.reason || "",
        by: "Staff",
      });
    }
    const retInfo: ReturnInfo | undefined =
      ret && mappedStatus
        ? {
            serverId: ret.id,
            kind: ret.type,
            status: mappedStatus,
            reason: ret.reason_code || ret.reason || "",
            details: ret.notes || ret.details || "",
            photos: ret.photos || [],
            requestedAt: ret.created_at,
            ...(mappedStatus !== "requested"
              ? { pickupDate: ret.pickup_date || new Date(new Date(ret.created_at).getTime() + 2 * 86_400_000).toISOString() }
              : {}),
            ...(ret.picked_up_at ? { pickedUpAt: ret.picked_up_at } : {}),
            ...(ret.received_at || ret.inspected_at ? { receivedAt: ret.received_at || ret.inspected_at || undefined } : {}),
            ...(ret.resolved_at ? { refundedAt: ret.resolved_at } : {}),
          }
        : undefined;
    return {
      id: i.product_id || i.product_slug,
      serverItemId: i.id,
      name: i.title_snapshot,
      price: i.unit_price / 100,
      qty: i.qty,
      colour: i.color_name || "Default",
      ...(i.size ? { size: i.size } : {}),
      tone: toTone(i.color_name),
      ...(i.stock_model === "made_to_order" || ret?.status === "rejected" ? { nonReturnable: true } : {}),
      ...(retInfo ? { return: retInfo } : {}),
    };
  });

  const order: Order = {
    id: a.order_no,
    serverId: a.id,
    placedAt: a.placed_at ?? a.created_at,
    stage,
    ...(cancelled ? { cancelled: true } : {}),
    ...(a.delivered_at ? { deliveredAt: a.delivered_at } : {}),
    items,
    address: {
      name: addr.name || a.customer_name || "",
      line1: addr.line1 || "",
      area: addr.line2 || "",
      pin: addr.pincode || "",
      city: addr.city || "",
      state: addr.state || "",
      country: addr.country || "India",
      phone: addr.phone || a.customer_phone || "",
    },
    contact: a.customer_contact || a.customer_email || a.customer_phone || "",
    ...(a.customer_id ? { userId: a.customer_id } : {}),
    payment: a.payment_method,
    subtotal: a.subtotal / 100,
    shipping: Math.max(0, (a.shipping + a.cod_fee) / 100),
    total: a.total / 100,
    ...(a.discount > 0 ? { discount: a.discount / 100 } : {}),
    ...(a.coupon_code ? { coupon: a.coupon_code } : {}),
    ...(a.gift_wrap ? { gift: a.notes || "Gift wrap requested" } : {}),
  };

  const timeline = (a.events ?? [])
    .filter((ev) => ev.type !== "staff_note")
    .map((ev) => {
      let label = EVENT_LABEL[ev.to_status] || ev.to_status || ev.type;
      if (ev.type === "order_created" || ev.type === "order_created_manual") label = "Order placed";
      else if (ev.type === "refund_recorded") label = "Refund recorded";
      else if (ev.type === "address_edited") label = "Address edited";
      else if (ev.type === "return_picked_up") label = "Return: Picked up";
      else if (ev.type === "return_received") label = "Return: Received";
      const p = ev.payload || {};
      const note =
        ev.type === "status_changed" && p.courier && p.tracking
          ? `${String(p.courier)} ${String(p.tracking)}`
          : typeof p.reason === "string"
            ? p.reason
            : typeof p.note === "string"
              ? p.note
              : undefined;
      return { at: ev.created_at, label, by: ev.actor || ev.actor_type || "System", note };
    });

  const cancelEv = [...timeline].reverse().find((t) => t.label === "Cancelled");
  const meta: OrderMeta = {
    id: order.id,
    notes: a.staff_notes ?? [],
    timeline,
    ...(cancelled && a.cancelled_at
      ? { cancelled: { at: a.cancelled_at, reason: a.cancellation_reason || "Cancelled", by: cancelEv?.by || "Staff" } }
      : {}),
    ...(a.payment_status === "refunded" ? { refunded: true } : {}),
    ...(a.shipment
      ? { courier: a.shipment.courier, tracking: a.shipment.awb, shippedAt: a.shipment.shipped_at }
      : {}),
    ...(rejectedReturns.length ? { rejectedReturns } : {}),
  };

  return { order, meta };
}

/* ---------- Orders & Shipments ---------- */
export async function fetchAdminOrders(): Promise<ApiResult<{ orders: Order[]; meta: Record<string, OrderMeta> }>> {
  const r = await api<ApiAdminOrder[]>("/admin/orders");
  if (!r.ok) return r;
  const orders: Order[] = [];
  const meta: Record<string, OrderMeta> = {};
  for (const row of r.data) {
    const mapped = mapAdminOrder(row);
    orders.push(mapped.order);
    meta[mapped.order.id] = mapped.meta;
  }
  return { ok: true, data: { orders, meta } };
}

export const packAdminOrder = (idOrNo: string) => api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/pack`, { method: "POST", body: {} });
export const shipAdminOrder = (idOrNo: string, courier: string, tracking: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/ship`, { method: "POST", body: { courier, tracking } });
export const bulkShipAdminOrders = (orderIds: string[], courier: string) =>
  api<{ status: string; count: number; shipments: { order_id: string; order_no: string; awb: string; courier: string }[] }>("/admin/shipments/bulk", {
    method: "POST",
    body: { order_ids: orderIds, courier },
  });
export const outForDeliveryAdminOrder = (idOrNo: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/out-for-delivery`, { method: "POST", body: {} });
export const deliverAdminOrder = (idOrNo: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/deliver`, { method: "POST", body: {} });
export const cancelAdminOrder = (idOrNo: string, reason: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/cancel`, { method: "POST", body: { reason } });
export const refundAdminOrder = (idOrNo: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/refund`, { method: "POST", body: {} });
export const editAdminOrderAddress = (idOrNo: string, addr: Address) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/address`, {
    method: "PATCH",
    body: { name: addr.name, line1: addr.line1, line2: addr.area, city: addr.city, state: addr.state, pincode: addr.pin, country: addr.country, phone: addr.phone ?? "" },
  });
export const addAdminOrderNote = (idOrNo: string, text: string) =>
  api<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(idOrNo)}/notes`, { method: "POST", body: { text } });
export const createManualAdminOrder = (body: {
  email: string;
  shipping_address: { name: string; phone: string; line1: string; line2: string; city: string; state: string; pincode: string; country: string };
  items: { product_id: string; size?: string; qty: number }[];
  payment: PayMethod;
  gift?: string;
}) => api<ApiAdminOrder>("/admin/orders", { method: "POST", body });

/* ---------- Returns ---------- */
export const approveAdminReturn = (returnId: string) => api(`/admin/returns/${returnId}/approve`, { method: "POST", body: {} });
export const rejectAdminReturn = (returnId: string, note: string) => api(`/admin/returns/${returnId}/reject`, { method: "POST", body: { note } });
export const pickupAdminReturn = (returnId: string) => api(`/admin/returns/${returnId}/pickup`, { method: "POST", body: {} });
export const receiveAdminReturn = (returnId: string) => api(`/admin/returns/${returnId}/receive`, { method: "POST", body: {} });
export const refundAdminReturn = (returnId: string, result: "accepted" | "damaged", notes: string) =>
  api(`/admin/returns/${returnId}/refund`, { method: "POST", body: { result, notes } });

/* ---------- Inventory & Ledger ---------- */
interface ApiMove {
  id: string;
  at: string;
  product_id: string;
  size: string | null;
  type: StockMovement["type"];
  qty: number;
  by: string;
  note: string;
}
export async function fetchInventoryLedger(): Promise<ApiResult<StockMovement[]>> {
  const r = await api<ApiMove[]>("/admin/inventory/ledger");
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((m) => ({
      id: m.id,
      at: m.at,
      productId: m.product_id,
      ...(m.size ? { size: m.size } : {}),
      type: m.type,
      qty: m.qty,
      by: m.by,
      ...(m.note ? { note: m.note } : {}),
    })),
  };
}
export const moveAdminStock = (body: { product_id: string; size?: string; mode: "receive" | "adjust"; qty: number; note?: string }) =>
  api("/admin/inventory/move", { method: "POST", body });

/* ---------- Customers & DPDP ---------- */
export interface ApiAdminCustomer {
  id: string;
  name: string;
  email: string;
  phone: string;
  contact: string;
  country: string;
  orders_count: number;
  spent_paise: number;
  last_order_at: string | null;
  consent: { email: boolean; sms: boolean; whatsapp: boolean; at: string | null };
  notes: { at: string; by: string; text: string }[];
  addresses?: { id: string; name: string; phone: string; line1: string; line2: string; city: string; state: string; pincode: string; country: string; type: string; is_default: boolean }[];
}
export async function fetchAdminCustomers(): Promise<ApiResult<CustMeta[]>> {
  const r = await api<ApiAdminCustomer[]>("/admin/customers");
  if (!r.ok) return r;
  return {
    ok: true,
    data: r.data.map((c) => ({
      id: (c.contact || c.id).toLowerCase(),
      serverId: c.id,
      name: c.name,
      country: c.country || "India",
      ordersCount: c.orders_count,
      spentRupees: Math.round(c.spent_paise / 100),
      lastOrderAt: c.last_order_at ?? undefined,
      notes: c.notes ?? [],
      consent: { email: c.consent.email, sms: c.consent.sms, whatsapp: c.consent.whatsapp, at: c.consent.at || "" },
    })),
  };
}
export const fetchAdminCustomerDetail = (idOrEmail: string) => api<ApiAdminCustomer>(`/admin/customers/${encodeURIComponent(idOrEmail)}`);
export const addAdminCustomerNote = (idOrEmail: string, text: string) =>
  api<ApiAdminCustomer>(`/admin/customers/${encodeURIComponent(idOrEmail)}/notes`, { method: "POST", body: { text } });
export const toggleAdminCustomerConsent = (idOrEmail: string, channel: "email" | "sms" | "whatsapp", granted: boolean) =>
  api<ApiAdminCustomer>(`/admin/customers/${encodeURIComponent(idOrEmail)}/consent`, { method: "PATCH", body: { channel, granted } });
export const exportAdminCustomerData = (idOrEmail: string) => api(`/admin/customers/${encodeURIComponent(idOrEmail)}/export`);
export const eraseAdminCustomerData = (idOrEmail: string) =>
  api(`/admin/customers/${encodeURIComponent(idOrEmail)}/erase`, { method: "POST", body: {} });

/* ---------- Offers / Coupons ---------- */
interface ApiAdminCoupon {
  id: string;
  code: string;
  type: Coupon["type"];
  value: number;
  min_bag: number | "";
  max_discount: number | "";
  starts_at: string;
  ends_at: string;
  usage_limit: number | "";
  per_customer_limit: number | "";
  active: boolean;
  used: number;
}
const mapCoupon = (c: ApiAdminCoupon): Coupon => ({
  id: c.id,
  code: c.code,
  type: c.type,
  value: c.value,
  minBag: c.min_bag,
  maxDiscount: c.max_discount,
  startsAt: c.starts_at,
  endsAt: c.ends_at,
  usageLimit: c.usage_limit,
  perCustomerLimit: c.per_customer_limit,
  active: c.active,
  used: c.used,
});
export async function fetchAdminCoupons(): Promise<ApiResult<Coupon[]>> {
  const r = await api<ApiAdminCoupon[]>("/admin/coupons");
  if (!r.ok) return r;
  return { ok: true, data: r.data.map(mapCoupon) };
}
export async function saveAdminCoupon(c: Coupon, isNew: boolean): Promise<ApiResult<Coupon>> {
  const body = {
    code: c.code,
    type: c.type,
    value: c.value,
    min_bag: c.minBag === "" ? 0 : c.minBag,
    max_discount: c.maxDiscount === "" ? null : c.maxDiscount,
    starts_at: c.startsAt,
    ends_at: c.endsAt,
    usage_limit: c.usageLimit === "" ? 0 : c.usageLimit,
    per_customer_limit: c.perCustomerLimit === "" ? 0 : c.perCustomerLimit,
    active: c.active,
  };
  const r = isNew
    ? await api<ApiAdminCoupon>("/admin/coupons", { method: "POST", body })
    : await api<ApiAdminCoupon>(`/admin/coupons/${c.id}`, { method: "PATCH", body });
  if (!r.ok) return r;
  return { ok: true, data: mapCoupon(r.data) };
}
export const toggleAdminCoupon = (id: string, active: boolean) => api<ApiAdminCoupon>(`/admin/coupons/${id}`, { method: "PATCH", body: { active } });
export const deleteAdminCoupon = (id: string) => api(`/admin/coupons/${id}`, { method: "DELETE" });

/* ---------- Live Settings & Dashboard & Consultations ---------- */
export async function fetchAdminLiveSettings(): Promise<ApiResult<Settings>> {
  const r = await api<{
    return_window_days: number;
    free_shipping_threshold_paise: number;
    default_shipping_fee_paise: number;
    gift_wrap_fee_paise: number;
    cod_enabled: boolean;
    cod_max_limit_paise: number;
  }>("/settings");
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      zones: [{ id: "z-in", name: "India", countries: "India", rate: Math.round(r.data.default_shipping_fee_paise / 100), eta: "3 to 6 days" }],
      codEnabled: r.data.cod_enabled,
      codMax: Math.round(r.data.cod_max_limit_paise / 100),
      codPins: "",
      returnWindow: r.data.return_window_days,
      returnReasons: ["Item arrived damaged", "Wrong item received", "Not as described", "Colour differs from the photographs", "Other"],
      refundLimit: 25000,
      freeShipFrom: Math.round(r.data.free_shipping_threshold_paise / 100),
      giftWrapPrice: Math.round(r.data.gift_wrap_fee_paise / 100),
      templates: [],
    },
  };
}

export interface AdminDashboardSummary {
  today_sales_paise: number;
  today_orders_count: number;
  to_pack_count: number;
  in_transit_count: number;
  returns_pending_count: number;
  low_stock_count: number;
  cancelled_30d_count: number;
  draft_products_count: number;
  new_messages_count: number;
  pending_consultations_count: number;
  top_selling_sarees: { title_snapshot: string; sku: string; total_qty: number; total_rev: number }[];
  sales_30d: { date: string; label: string; sales_paise: number }[];
  total_30d_paise: number;
}
export const fetchAdminDashboardSummary = () => api<AdminDashboardSummary>("/admin/dashboard");

export interface AdminConsultation {
  id: string;
  customer_name: string;
  phone: string;
  email: string;
  contact: string;
  preferred_slot: string | null;
  slot_label: string;
  channel: string;
  occasion: string;
  budget_range: string;
  notes: string;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  created_at: string;
}
export const fetchAdminConsultations = () => api<AdminConsultation[]>("/admin/consultations");
export const updateAdminConsultation = (id: string, body: { status?: AdminConsultation["status"]; notes?: string }) =>
  api<AdminConsultation>(`/admin/consultations/${id}`, { method: "PATCH", body });
