import { MIN_PARCEL_WEIGHT_KG } from "@/constants/pathao";
import type { OrderItem } from "@/models/order";
import type { PathaoQuoteInput, Recipient } from "@/models/pathao";

// Null until a city and zone are chosen. With no filled-in items yet, price
// the minimum parcel so the fee still shows and updates as items are added.
export function pathaoQuoteInput(recipient: Recipient, lines: OrderItem[]): PathaoQuoteInput | null {
  const { cityId, zoneId } = recipient;
  if (cityId === null || zoneId === null) return null;
  const items = lines
    .filter((line) => line.quantity > 0 && (line.variantId !== null || (line.isCustom && line.itemName !== "")))
    .map((line) => ({ variantId: line.variantId, quantity: line.quantity, weightKg: line.variantId === null ? line.weightKg : null }));
  if (items.length === 0) {
    return { cityId, zoneId, items: [{ variantId: null, quantity: 1, weightKg: MIN_PARCEL_WEIGHT_KG }] };
  }
  return { cityId, zoneId, items };
}
