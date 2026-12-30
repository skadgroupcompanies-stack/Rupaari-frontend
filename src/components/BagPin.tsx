"use client";

import { useState } from "react";
import { API_LIVE, api } from "@/lib/api";
import { checkPin, shippingFor } from "@/lib/checkout";
import { useShopInfo } from "@/lib/catalog";
import { money } from "@/lib/products";
import { Icon } from "./Icon";

/** Pincode check in the bag: delivery time, shipping charge and whether cash on delivery is available. */
export default function BagPin({ freeShip }: { freeShip: boolean }) {
  const shop = useShopInfo();
  const [pin, setPin] = useState("");
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const check = async () => {
    const s = checkPin("India", pin);
    if (s !== "ok") {
      return setRes({
        ok: false,
        text: s === "unavailable" ? "Sorry, we do not deliver to this pincode yet." : "Enter a valid 6-digit pincode.",
      });
    }
    if (API_LIVE) {
      const r = await api<{ serviceable: boolean; cod_available: boolean; estimated_delivery_from?: string; estimated_delivery_to?: string; message?: string }>(`/delivery/check?pincode=${encodeURIComponent(pin)}`);
      if (r.ok) {
        if (!r.data.serviceable) return setRes({ ok: false, text: r.data.message || "Sorry, we do not deliver to this pincode yet." });
        const eta = r.data.estimated_delivery_from && r.data.estimated_delivery_to ? `${r.data.estimated_delivery_from} – ${r.data.estimated_delivery_to}` : shop.indiaEta;
        const codTxt = r.data.cod_available && shop.codEnabled ? "Cash on delivery is available." : "Prepaid only for this pincode.";
        return setRes({ ok: true, text: `Delivery ${eta}. Shipping ${freeShip ? "is free" : money(shippingFor("India"))} (free over ${money(shop.freeShipFrom)}). ${codTxt}` });
      }
    }
    setRes({ ok: true, text: `Delivery in 4 to 7 days. Shipping ${freeShip ? "is free" : money(shippingFor("India"))}. Cash on delivery is available.` });
  };
  return (
    <div className="pv-pin bg-pin">
      <label htmlFor="bg-pin" className="pv-pin-l">Check delivery to your pincode</label>
      <div className="pv-pin-f">
        <Icon name="location" className="!h-[18px] !w-[18px]" />
        <input id="bg-pin" inputMode="numeric" maxLength={6} placeholder="Enter 6-digit pincode" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, "")); setRes(null); }} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void check())} />
        <button type="button" onClick={() => void check()}>Check</button>
      </div>
      {res && <p className={`pv-pin-m ${res.ok ? "" : "is-bad"}`} role="status">{res.text}</p>}
    </div>
  );
}
