"use client";

import { useEffect, useState } from "react";
import { Btn, Card, Field, PageHeader, Tabs, Toggle, money, toNum } from "@/components/admin/ui";
import { useAdmin } from "@/components/admin/AdminShell";
import { API_LIVE, api } from "@/lib/api";

type Tab = "shipping" | "cod" | "returns" | "support";

interface LiveSettings {
  return_window_days: number;
  free_shipping_threshold_paise: number;
  default_shipping_fee_paise: number;
  gift_wrap_fee_paise: number;
  cod_enabled: boolean;
  cod_max_limit_paise: number;
  cod_fee_paise: number;
  support_email: string;
  support_phone: string;
  support_whatsapp: string;
}

const DEFAULTS: LiveSettings = {
  return_window_days: 7,
  free_shipping_threshold_paise: 500000,
  default_shipping_fee_paise: 25000,
  gift_wrap_fee_paise: 20000,
  cod_enabled: true,
  cod_max_limit_paise: 5000000,
  cod_fee_paise: 15000,
  support_email: "care@rupaari.com",
  support_phone: "+91 98400 12345",
  support_whatsapp: "+91 98400 12345",
};

export default function SettingsPage() {
  const { d, set, log, toast } = useAdmin();
  const [live, setLive] = useState<LiveSettings>(DEFAULTS);
  const [tab, setTab] = useState<Tab>("shipping");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!API_LIVE) return;
    void api<LiveSettings>("/admin/settings").then((r) => {
      if (r.ok) {
        setLive(r.data);
        setDirty(false);
      }
    });
  }, []);

  const up = (patch: Partial<LiveSettings>) => {
    setLive((x) => ({ ...x, ...patch }));
    setDirty(true);
  };

  const save = async () => {
    if (API_LIVE) {
      setBusy(true);
      const r = await api<LiveSettings>("/admin/settings", { method: "PATCH", body: live });
      setBusy(false);
      if (!r.ok) return toast(r.error.message, "err");
      setLive(r.data);
    } else {
      set("settings", {
        ...d.settings,
        codEnabled: live.cod_enabled,
        codMax: Math.round(live.cod_max_limit_paise / 100),
        returnWindow: live.return_window_days,
        freeShipFrom: Math.round(live.free_shipping_threshold_paise / 100),
        giftWrapPrice: Math.round(live.gift_wrap_fee_paise / 100),
      });
    }
    log("Settings", tab, "Updated");
    setDirty(false);
    toast("Settings saved");
  };

  return (
    <>
      <PageHeader title="Settings" sub="Owner only. Changes apply directly to the live store." />
      <Tabs<Tab>
        tabs={[
          { id: "shipping", label: "Shipping & Gift Wrap" },
          { id: "cod", label: "Cash on delivery" },
          { id: "returns", label: "Returns" },
          { id: "support", label: "Support Contacts" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "shipping" && (
        <Card title="India shipping & gift wrap">
          <div style={{ display: "grid", gap: 16, maxWidth: 520 }}>
            <Field label="Standard India shipping fee (₹)">
              <input
                className="adm-in"
                type="number"
                min={0}
                value={Math.round(live.default_shipping_fee_paise / 100)}
                onChange={(e) => up({ default_shipping_fee_paise: (Number(toNum(e.target.value)) || 0) * 100 })}
              />
            </Field>
            <Field label="Free shipping threshold (₹)" hint="Orders at or above this value qualify for free shipping.">
              <input
                className="adm-in"
                type="number"
                min={0}
                value={Math.round(live.free_shipping_threshold_paise / 100)}
                onChange={(e) => up({ free_shipping_threshold_paise: (Number(toNum(e.target.value)) || 0) * 100 })}
              />
            </Field>
            <Field label="Gift wrap fee per item (₹)">
              <input
                className="adm-in"
                type="number"
                min={0}
                value={Math.round(live.gift_wrap_fee_paise / 100)}
                onChange={(e) => up({ gift_wrap_fee_paise: (Number(toNum(e.target.value)) || 0) * 100 })}
              />
            </Field>
          </div>
        </Card>
      )}

      {tab === "cod" && (
        <Card title="Cash on delivery">
          <div style={{ display: "grid", gap: 16, maxWidth: 520 }}>
            <Toggle checked={live.cod_enabled} onChange={(v) => up({ cod_enabled: v })} label="Offer cash on delivery (India only)" />
            <Field label="Maximum order value (₹)" hint={`Orders above ${money(Math.round(live.cod_max_limit_paise / 100))} must pay online.`}>
              <input
                className="adm-in"
                type="number"
                min={0}
                value={Math.round(live.cod_max_limit_paise / 100)}
                onChange={(e) => up({ cod_max_limit_paise: (Number(toNum(e.target.value)) || 0) * 100 })}
              />
            </Field>
            <Field label="COD handling fee (₹)">
              <input
                className="adm-in"
                type="number"
                min={0}
                value={Math.round(live.cod_fee_paise / 100)}
                onChange={(e) => up({ cod_fee_paise: (Number(toNum(e.target.value)) || 0) * 100 })}
              />
            </Field>
          </div>
        </Card>
      )}

      {tab === "returns" && (
        <Card title="Returns">
          <div style={{ display: "grid", gap: 16, maxWidth: 520 }}>
            <Field label="Return window (days from delivery)">
              <input
                className="adm-in"
                type="number"
                min={0}
                value={live.return_window_days}
                onChange={(e) => up({ return_window_days: Number(toNum(e.target.value)) || 0 })}
              />
            </Field>
          </div>
        </Card>
      )}

      {tab === "support" && (
        <Card title="Customer support details">
          <div style={{ display: "grid", gap: 16, maxWidth: 520 }}>
            <Field label="Support email">
              <input className="adm-in" type="email" value={live.support_email} onChange={(e) => up({ support_email: e.target.value })} />
            </Field>
            <Field label="Support phone">
              <input className="adm-in" value={live.support_phone} onChange={(e) => up({ support_phone: e.target.value })} />
            </Field>
            <Field label="Support WhatsApp">
              <input className="adm-in" value={live.support_whatsapp} onChange={(e) => up({ support_whatsapp: e.target.value })} />
            </Field>
          </div>
        </Card>
      )}

      <div className="adm-savebar">
        {dirty && <span className="adm-hint">You have unsaved changes.</span>}
        <span className="adm-grow" />
        <Btn onClick={save} disabled={!dirty || busy}>{busy ? "Saving…" : "Save settings"}</Btn>
      </div>
    </>
  );
}
