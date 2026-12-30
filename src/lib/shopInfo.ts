import { API_LIVE, api } from "./api";

export interface ShopInfo {
  indiaRate: number;
  indiaEta: string;
  freeShipFrom: number;
  returnWindow: number;
  giftWrapFee: number;
  codEnabled: boolean;
  codMax: number;
  codFee: number;
  supportEmail: string;
  supportPhone: string;
  supportWhatsapp: string;
}

interface ApiPublicSettings {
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

export const DEFAULT_SHOP_INFO: ShopInfo = {
  indiaRate: 250,
  indiaEta: "3 to 6 days",
  freeShipFrom: 5000,
  returnWindow: 7,
  giftWrapFee: 200,
  codEnabled: true,
  codMax: 50000,
  codFee: 150,
  supportEmail: "care@rupaari.com",
  supportPhone: "+91 98400 12345",
  supportWhatsapp: "+91 98400 12345",
};

export const SHOP_EVENT = "rupaari:shop-settings";
let shopCache: ShopInfo = DEFAULT_SHOP_INFO;

export const getShopInfo = (): ShopInfo => shopCache;

export async function refreshShopInfo(): Promise<ShopInfo> {
  if (!API_LIVE || typeof window === "undefined") return shopCache;
  const r = await api<ApiPublicSettings>("/settings");
  if (r.ok) {
    shopCache = {
      indiaRate: Math.round(r.data.default_shipping_fee_paise / 100),
      indiaEta: "3 to 6 days",
      freeShipFrom: Math.round(r.data.free_shipping_threshold_paise / 100),
      returnWindow: r.data.return_window_days,
      giftWrapFee: Math.round(r.data.gift_wrap_fee_paise / 100),
      codEnabled: r.data.cod_enabled,
      codMax: Math.round(r.data.cod_max_limit_paise / 100),
      codFee: Math.round(r.data.cod_fee_paise / 100),
      supportEmail: r.data.support_email || DEFAULT_SHOP_INFO.supportEmail,
      supportPhone: r.data.support_phone || DEFAULT_SHOP_INFO.supportPhone,
      supportWhatsapp: r.data.support_whatsapp || DEFAULT_SHOP_INFO.supportWhatsapp,
    };
    window.dispatchEvent(new Event(SHOP_EVENT));
  }
  return shopCache;
}
