import { sizesFor, type Product } from "./products";

export const MAX_QTY = 10;

export function canBuy(product: Product | undefined, qty: number, size?: string, colour?: string) {
  if (!product || product.inStock === false || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return false;
  const sizes = sizesFor(product);
  if (sizes.length ? !sizes.some(s => s.label === size && s.available) : !!size) return false;
  const options = product.colours ?? [];
  if (options.length) return options.some(c => c.name === colour && c.inStock);
  return !colour;
}
