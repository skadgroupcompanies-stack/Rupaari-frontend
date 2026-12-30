import { API_LIVE } from "@/lib/api";
import { emptyMeta, entry } from "@/lib/admin/orders";
import {
  addAdminOrderNote,
  cancelAdminOrder,
  deliverAdminOrder,
  editAdminOrderAddress,
  outForDeliveryAdminOrder,
  packAdminOrder,
  refundAdminOrder,
  shipAdminOrder,
} from "@/lib/admin/apiLiveOps";
import { refreshAdminLive } from "@/lib/admin/useAdminData";
import { STAGES, type Address, type Order } from "@/lib/orders";
import type { OrderMeta } from "@/lib/admin/types";
import { useAdmin } from "./AdminShell";

/** Every order status change goes through here so the timeline, audit log and the database stay in step. */
export function useOrderActions() {
  const { set, session, log, toast, d } = useAdmin();

  const patch = (o: Order, orderPatch: Partial<Order>, label: string, metaPatch: Partial<OrderMeta> = {}, note?: string) => {
    set("orders", (prev) => prev.map((x) => (x.id === o.id ? { ...x, ...orderPatch } : x)));
    set("meta", (prev) => {
      const m = prev[o.id] ?? emptyMeta(o.id);
      return { ...prev, [o.id]: { ...m, ...metaPatch, timeline: [...m.timeline, entry(label, session.name, note)] } };
    });
    log("Order", o.id, label, note);
  };

  const runLive = async (fn: () => Promise<{ ok: boolean; error?: { message: string } }>, okMsg: string) => {
    const r = await fn();
    if (!r.ok) {
      toast(r.error?.message || "Action failed.", "err");
      return false;
    }
    await refreshAdminLive();
    toast(okMsg);
    return true;
  };

  return {
    pack: (o: Order) => {
      if (API_LIVE) return void runLive(() => packAdminOrder(o.serverId || o.id), `${o.id} marked as packed`);
      patch(o, { stage: 1 }, "Packed", { packCheck: { sku: true, quality: true, photo: true } });
      toast(`${o.id} marked as packed`);
    },
    ship: (o: Order, courier: string, tracking: string) => {
      if (API_LIVE) return void runLive(() => shipAdminOrder(o.serverId || o.id, courier, tracking), `${o.id} marked as shipped`);
      patch(o, { stage: 2 }, "Shipped", { courier, tracking, shippedAt: new Date().toISOString() }, `${courier} ${tracking}`);
      toast(`${o.id} marked as shipped`);
    },
    outForDelivery: (o: Order) => {
      if (API_LIVE) return void runLive(() => outForDeliveryAdminOrder(o.serverId || o.id), `${o.id} is out for delivery`);
      patch(o, { stage: 3 }, STAGES[3]);
      toast(`${o.id} is out for delivery`);
    },
    deliver: (o: Order) => {
      if (API_LIVE) return void runLive(() => deliverAdminOrder(o.serverId || o.id), `${o.id} marked as delivered`);
      patch(o, { stage: 4, deliveredAt: new Date().toISOString() }, "Delivered");
      toast(`${o.id} marked as delivered`);
    },
    cancel: (o: Order, reason: string) => {
      if (API_LIVE) return void runLive(() => cancelAdminOrder(o.serverId || o.id, reason), `${o.id} cancelled`);
      patch(o, {}, "Cancelled", { cancelled: { at: new Date().toISOString(), reason, by: session.name } }, reason);
      toast(`${o.id} cancelled`);
    },
    markRefunded: (o: Order) => {
      if (API_LIVE) return void runLive(() => refundAdminOrder(o.serverId || o.id), "Refund recorded");
      patch(o, {}, "Refund recorded", { refunded: true });
      toast("Refund recorded");
    },
    saveAddress: (o: Order, address: Address) => {
      if (API_LIVE) return void runLive(() => editAdminOrderAddress(o.serverId || o.id, address), "Address updated");
      patch(o, { address }, "Address edited");
      toast("Address updated");
    },
    addNote: (o: Order, text: string) => {
      if (API_LIVE) return void runLive(() => addAdminOrderNote(o.serverId || o.id, text), "Note saved");
      set("meta", (prev) => {
        const m = prev[o.id] ?? emptyMeta(o.id);
        return { ...prev, [o.id]: { ...m, notes: [{ at: new Date().toISOString(), by: session.name, text }, ...m.notes] } };
      });
      log("Order", o.id, "Note added");
    },
    meta: (id: string) => d.meta[id],
  };
}
