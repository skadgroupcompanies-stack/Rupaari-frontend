import { PAY_LABEL, type Order } from "./orders";
import { money } from "./products";
import { WHATSAPP } from "./site";

const number = WHATSAPP.replace(/\D/g, "");
export const hasWhatsApp = number.length >= 10;
export const waLink = (text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

/** Message the customer sends to the shop after ordering. */
export function orderForShop(o: Order): string {
  const a = o.address;
  return [
    `Hi RUPAARI, I have placed order #${o.id}.`,
    "",
    ...o.items.map((it) => `• ${it.name} (${it.colour}${it.size ? `, Size ${it.size}` : ""}) × ${it.qty}`),
    "",
    `Total: ${money(o.total)}`,
    `Payment method: ${PAY_LABEL[o.payment]}`,
    `Contact: ${a.phone || o.contact}`,
    `Address: ${[a.name, a.line1, a.area, a.city, a.state, a.pin, a.country].filter(Boolean).join(", ")}`,
    ...(o.gift ? [`Gift: ${o.gift}`] : []),
  ].join("\n");
}