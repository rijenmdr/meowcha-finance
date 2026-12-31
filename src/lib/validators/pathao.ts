import "server-only";
import type { PathaoQuoteInput } from "@/models/pathao";
import { fail, id, num, obj, str, weight } from "./shared";

export function parsePathaoConsignment(value: unknown): string {
  const consignment = str(value, "consignmentId", { max: 100 }).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(consignment)) fail("consignmentId");
  return consignment;
}

export function parsePathaoId(value: unknown, field: string): number {
  const n = num(value, field);
  if (!Number.isInteger(n) || n < 1) fail(field);
  return n;
}

export function parsePathaoQuote(value: unknown): PathaoQuoteInput {
  const v = obj(value, "quote");
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > 200) fail("items");
  return {
    cityId: parsePathaoId(v.cityId, "cityId"),
    zoneId: parsePathaoId(v.zoneId, "zoneId"),
    items: v.items.map((raw) => {
      const item = obj(raw, "item");
      const variantId = item.variantId == null ? null : id(item.variantId, "variantId");
      return {
        variantId,
        quantity: parsePathaoId(item.quantity, "quantity"),
        weightKg: variantId === null ? weight(item.weightKg) : null,
      };
    }),
  };
}
