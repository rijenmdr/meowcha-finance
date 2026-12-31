import "server-only";
import { orderTotals } from "@/lib/helpers/order-totals";
import { roundMoney } from "@/lib/utils/format-money";
import type { OrderStatus } from "@/enums/order-status";
import type { LinkedRequestDraft, OrderDraft, OrderItem, OrderPayment } from "@/models/order";
import type { Recipient } from "@/models/pathao";
import { parsePathaoId } from "./pathao";
import { date, fail, id, num, obj, str, weight } from "./shared";

// What the editor may save. "cancelled" only comes from cancelOrderAction.
const SAVE_ORDER_STATUSES: readonly OrderStatus[] = ["requested", "processing", "ready_for_delivery", "out_for_delivery", "delivered"];

// The table's one-click steps never enter or leave a request, or cancel.
const STEP_ORDER_STATUSES: readonly OrderStatus[] = ["processing", "ready_for_delivery", "out_for_delivery", "delivered"];

export function parseOrderStatus(value: unknown): OrderStatus {
  if (!STEP_ORDER_STATUSES.includes(value as OrderStatus)) fail("status");
  return value as OrderStatus;
}

// A variant may appear twice on an order: once from stock and once merged in
// from a request. The DB's unique index rejects any other repeat.
function parseItems(value: unknown): OrderItem[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) fail("items");
  const items = value.map((raw): OrderItem => {
    const item = obj(raw, "item");
    const quantity = num(item.quantity, "quantity");
    if (!Number.isInteger(quantity) || quantity < 1) fail("quantity");
    const itemName = str(item.itemName, "itemName", { max: 200 }).trim();
    if (itemName === "") fail("itemName");
    const variantId = item.variantId == null || item.variantId === "" ? null : id(item.variantId, "variantId");
    const isCustom = item.isCustom === true;
    if (isCustom !== (variantId === null)) fail("variantId");
    return {
      id: id(item.id),
      variantId,
      isCustom,
      itemName,
      itemDetails: str(item.itemDetails, "itemDetails", { max: 500 }).trim(),
      quantity,
      subTotal: roundMoney(num(item.subTotal, "subTotal")),
      weightKg: isCustom ? weight(item.weightKg) : null,
    };
  });
  if (new Set(items.map((i) => i.id)).size !== items.length) fail("items");
  return items;
}

// Booking checks these are complete; saving only checks their shape.
function parseRecipient(value: unknown): Recipient {
  const v = obj(value, "recipient");
  const text = (raw: unknown, field: string, max: number) => (raw == null ? "" : str(raw, field, { max }).trim());
  const place = (rawId: unknown, rawName: unknown, field: string) => {
    if (rawId == null) return { id: null, name: null };
    return { id: parsePathaoId(rawId, `${field}Id`), name: text(rawName, `${field}Name`, 100) };
  };
  const city = place(v.cityId, v.cityName, "city");
  const zone = place(v.zoneId, v.zoneName, "zone");
  const area = place(v.areaId, v.areaName, "area");
  return {
    name: text(v.name, "recipientName", 100),
    phone: text(v.phone, "recipientPhone", 20),
    cityId: city.id,
    cityName: city.name,
    zoneId: zone.id,
    zoneName: zone.name,
    areaId: area.id,
    areaName: area.name,
  };
}

// Totals and payment status are recomputed rather than trusted, matching what
// the DB derives, so the returned order is exactly what save_order() stores.
// orderNumber is left out: the DB assigns it and ignores any sent value.
export function parseOrder(value: unknown): OrderDraft {
  const v = obj(value, "order");
  if (!SAVE_ORDER_STATUSES.includes(v.status as OrderStatus)) fail("status");
  const items = parseItems(v.items);
  const deliveryCharge = roundMoney(num(v.deliveryCharge, "deliveryCharge"));
  const amountPaid = roundMoney(num(v.amountPaid, "amountPaid"));
  const totals = orderTotals(items, deliveryCharge, amountPaid);
  if (amountPaid > totals.totalPrice) fail("amountPaid");
  return {
    id: id(v.id),
    customerId: id(v.customerId, "customerId"),
    orderDate: date(v.orderDate, "orderDate"),
    status: v.status as OrderStatus,
    items,
    deliveryCharge,
    deliveryLocation: v.deliveryLocation != null && String(v.deliveryLocation).trim() !== "" ? str(v.deliveryLocation, "deliveryLocation", { max: 500 }) : null,
    deliveryProviderId: v.deliveryProviderId != null && v.deliveryProviderId !== "" ? id(v.deliveryProviderId, "deliveryProviderId") : null,
    paymentMethodId: v.paymentMethodId != null && v.paymentMethodId !== "" ? id(v.paymentMethodId, "paymentMethodId") : null,
    // save_order only stores it on a new request, and never overwrites it.
    requestedDate: v.requestedDate != null && v.requestedDate !== "" ? date(v.requestedDate, "requestedDate") : null,
    note: v.note != null && String(v.note).trim() !== "" ? str(v.note, "note", { max: 2000 }).trim() : null,
    // save_order only reads it on a new request, and copies the rest from that order.
    parentOrderId: v.parentOrderId != null && v.parentOrderId !== "" ? id(v.parentOrderId, "parentOrderId") : null,
    recipient: parseRecipient(v.recipient),
    amountPaid,
    ...totals,
  };
}

export function parseParentOrderSearch(search: unknown, page: unknown): { search: string; page: number } {
  const p = num(page, "page");
  if (!Number.isInteger(p) || p < 1 || p > 1000) fail("page");
  return { search: str(search, "search", { max: 100 }).trim(), page: p };
}

export function parseLinkedRequest(value: unknown): LinkedRequestDraft {
  const v = obj(value, "request");
  return { id: id(v.id), items: parseItems(v.items) };
}

export function parseOrderPayment(value: unknown): OrderPayment {
  const v = obj(value, "payment");
  const amount = roundMoney(num(v.amount, "amount"));
  if (amount <= 0) fail("amount");
  return {
    id: id(v.id),
    date: date(v.date, "date"),
    amount,
    categoryId: id(v.categoryId, "categoryId"),
    channelId: v.channelId != null && v.channelId !== "" ? id(v.channelId, "channelId") : null,
  };
}
