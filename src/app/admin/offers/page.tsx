"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Btn, Card, Field, PageHeader, Toggle, money, toNum } from "@/components/admin/ui";
import DataTable, { type Col } from "@/components/admin/DataTable";
import { useAdmin } from "@/components/admin/AdminShell";
import { API_LIVE, api } from "@/lib/api";
import { refreshShopInfo } from "@/lib/catalog";
import { toggleAdminCoupon } from "@/lib/admin/apiLiveOps";
import { refreshAdminLive } from "@/lib/admin/useAdminData";
import type { Coupon } from "@/lib/admin/types";

const describe = (c: Pick<Coupon, "type" | "value" | "minBag" | "maxDiscount">) => {
  const min = c.minBag ? ` over ${money(Number(c.minBag))}` : "";
  if (c.type === "free_shipping") return `Free shipping on bags${min || " of any size"}`;
  const what = c.type === "percent" ? `${c.value}% off` : `${money(c.value)} off`;
  return `${what} bags${min}${c.type === "percent" && c.maxDiscount ? `, up to ${money(Number(c.maxDiscount))}` : ""}`;
};
const state = (c: Coupon) => {
  const t = new Date().toISOString().slice(0, 10);
  return !c.active ? "Inactive" : c.endsAt < t ? "Expired" : c.startsAt > t ? "Scheduled" : "Active";
};

export default function Offers() {
  const { d, role, set, log, toast } = useAdmin();
  const [free, setFree] = useState(String(d.settings.freeShipFrom));
  const [gift, setGift] = useState(String(d.settings.giftWrapPrice));
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setFree(String(d.settings.freeShipFrom));
    setGift(String(d.settings.giftWrapPrice));
  }, [d.settings.freeShipFrom, d.settings.giftWrapPrice]);

  const canEditRules = !API_LIVE || role === "owner";

  const saveRules = async () => {
    const freeRs = Number(toNum(free)) || 0;
    const giftRs = Number(toNum(gift)) || 0;
    if (API_LIVE) {
      setSavingRules(true);
      const r = await api("/admin/settings", {
        method: "PATCH",
        body: {
          free_shipping_threshold_paise: Math.round(freeRs * 100),
          gift_wrap_fee_paise: Math.round(giftRs * 100),
        },
      });
      setSavingRules(false);
      if (!r.ok) return toast(r.error.message, "err");
      await Promise.all([refreshAdminLive(), refreshShopInfo()]);
      return toast("Rules saved");
    }
    set("settings", (s) => ({ ...s, freeShipFrom: freeRs, giftWrapPrice: giftRs }));
    log("Offers", "Rules", "Updated free shipping and gift wrap");
    toast("Rules saved");
  };

  const flip = async (c: Coupon, v: boolean) => {
    if (API_LIVE) {
      const r = await toggleAdminCoupon(c.id, v);
      if (!r.ok) return toast(r.error.message, "err");
      await refreshAdminLive();
      return toast(v ? `${c.code} activated` : `${c.code} deactivated`);
    }
    set("coupons", (p) => p.map((x) => (x.id === c.id ? { ...x, active: v } : x)));
    log("Coupon", c.code, v ? "Activated" : "Deactivated");
  };

  const cols: Col<Coupon>[] = [
    { key: "code", label: "Code", sort: (c) => c.code, csv: (c) => c.code, render: (c) => (<div><Link href={`/admin/offers/coupons/${c.id}`} className="adm-link adm-mono">{c.code}</Link><small>{describe(c)}</small></div>) },
    { key: "type", label: "Type", sort: (c) => c.type, hideOnMobile: true, render: (c) => ({ percent: "Percent", flat: "Flat amount", free_shipping: "Free shipping" })[c.type] },
    { key: "dates", label: "Runs", hideOnMobile: true, csv: (c) => `${c.startsAt} to ${c.endsAt}`, render: (c) => `${c.startsAt} to ${c.endsAt}` },
    { key: "used", label: "Used", sort: (c) => c.used, className: "r", render: (c) => `${c.used}${c.usageLimit ? ` / ${c.usageLimit}` : ""}` },
    { key: "st", label: "State", sort: state, render: (c) => <Badge tone={state(c) === "Active" ? "green" : state(c) === "Scheduled" ? "blue" : state(c) === "Expired" ? "red" : "grey"}>{state(c)}</Badge> },
    { key: "on", label: "On", csv: () => "", render: (c) => <Toggle checked={c.active} onChange={(v) => void flip(c, v)} /> },
  ];
  return (
    <>
      <PageHeader title="Offers" sub="Coupons, free shipping and gift wrap." actions={<Btn href="/admin/offers/coupons/new" icon="plus">New coupon</Btn>} />
      <div className="adm-cols">
        <div>
          <h2 className="adm-card-t" style={{ marginBottom: 10 }}>Coupons</h2>
          <DataTable rows={d.coupons} cols={cols} rowKey={(c) => c.id} href={(c) => `/admin/offers/coupons/${c.id}`} exportName="coupons" emptyTitle="No coupons yet" emptyAction={<Btn href="/admin/offers/coupons/new">New coupon</Btn>} />
        </div>
        <div>
          <Card title="Shipping and gift wrap">
            <div style={{ display: "grid", gap: 14 }}>
              <Field label="Free shipping from (₹)" hint="Synced with Settings. Bag value that earns free shipping."><input className="adm-in" type="number" min={0} disabled={!canEditRules} value={free} onChange={(e) => setFree(e.target.value)} /></Field>
              <Field label="Gift wrap price per item (₹)"><input className="adm-in" type="number" min={0} disabled={!canEditRules} value={gift} onChange={(e) => setGift(e.target.value)} /></Field>
              {canEditRules ? (
                <div><Btn disabled={savingRules} onClick={() => void saveRules()}>{savingRules ? "Saving…" : "Save rules"}</Btn></div>
              ) : (
                <p className="adm-hint">Managed by the Owner in Settings.</p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
