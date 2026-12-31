import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";
import type { PathaoOrderInfo, PathaoWebhookUpdate } from "@/models/pathao";
import { dateInNepal } from "@/lib/utils/date-math";

export type ParsedPathaoWebhook =
  | { kind: "handshake" }
  | { kind: "ignored" }
  | { kind: "event"; update: PathaoWebhookUpdate };

const EVENT_DELIVERY_STATUS: Record<string, PathaoDeliveryStatus> = {
  "order.created": "created",
  "order.pickup-requested": "created",
  "order.assigned-for-pickup": "created",
  "order.picked": "picked_up",
  "order.pickup-failed": "on_hold",
  "order.delivery-failed": "on_hold",
  "order.on-hold": "on_hold",
  "order.pickup-cancelled": "cancelled",
  "order.cancelled": "cancelled",
  "order.at-the-sorting-hub": "in_transit",
  "order.in-transit": "in_transit",
  "order.received-at-last-mile-hub": "in_transit",
  "order.assigned-for-delivery": "out_for_delivery",
  "order.delivered": "delivered",
  "order.partial-delivery": "partial",
  "order.return-id-created": "returning",
  "order.return-in-transit": "returning",
  "order.paid-return": "returning",
  "order.returned": "returning",
  "order.exchanged": "returning",
  "order.returned-to-merchant": "returned",
};

// Matches both webhook slugs (e.g. order.in-transit) and the display labels
// /v2/orders/{id}/info returns (e.g. "On the Way To Delivery Hub").
const SLUG_DELIVERY_STATUS: Record<string, PathaoDeliveryStatus> = {
  pending: "created",
  created: "created",
  "order-created": "created",
  "pickup-requested": "created",
  "new-order-pickup-requested": "created",
  "assigned-for-pickup": "created",
  picked: "picked_up",
  "picked-up": "picked_up",
  "received-at-pickup-hub": "picked_up",
  "pickup-failed": "on_hold",
  "delivery-failed": "on_hold",
  "on-hold": "on_hold",
  hold: "on_hold",
  "pickup-cancelled": "cancelled",
  cancelled: "cancelled",
  canceled: "cancelled",
  "at-the-sorting-hub": "in_transit",
  "in-transit": "in_transit",
  "on-the-way-to-delivery-hub": "in_transit",
  "on-the-way-to-central-processing": "in_transit",
  "on-the-way-to-sorting-hub": "in_transit",
  "received-at-last-mile-hub": "in_transit",
  "ready-for-delivery": "in_transit",
  "assigned-for-delivery": "out_for_delivery",
  "out-for-delivery": "out_for_delivery",
  delivered: "delivered",
  "partial-delivery": "partial",
  partial: "partial",
  "return-id-created": "returning",
  "return-in-transit": "returning",
  "paid-return": "returning",
  returning: "returning",
  return: "returning",
  exchanged: "returning",
  returned: "returning",
  "returned-to-merchant": "returned",
};

function text(value: unknown, max = 255): string | null {
  const raw = typeof value === "number" && Number.isFinite(value) ? String(value) : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function slug(value: unknown): string | null {
  const raw = text(value, 80);
  if (!raw) return null;
  return raw.toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
}

function money(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 1e9) return null;
  return Math.round(n * 100) / 100;
}

function eventDate(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 10_000_000_000 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return eventDate(Number(raw));
  // Pathao's MySQL timestamps are Bangladesh local time with no offset.
  const date = new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw) ? `${raw.replace(" ", "T")}+06:00` : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function deliveryStatusFromText(value: unknown): PathaoDeliveryStatus | null {
  return SLUG_DELIVERY_STATUS[slug(value) ?? ""] ?? null;
}

function deliveryStatusFor(eventName: string, payload: Record<string, unknown>): PathaoDeliveryStatus | null {
  if (eventName === "order.paid") return null;
  if (eventName === "order.updated") return deliveryStatusFromText(payload.order_status ?? payload.status);
  return EVENT_DELIVERY_STATUS[eventName] ?? null;
}

function appStatusFor(status: PathaoDeliveryStatus | null): OrderStatus | null {
  if (status === "in_transit" || status === "out_for_delivery") return "out_for_delivery";
  if (status === "delivered" || status === "partial") return "delivered";
  if (status === "cancelled") return "cancelled";
  return null;
}

// apply_pathao_webhook reads snake_case jsonb keys, so translate the normalized
// camelCase update at the RPC boundary.
export function pathaoWebhookRpcPayload(update: PathaoWebhookUpdate): Record<string, unknown> {
  return {
    event: update.event,
    consignment_id: update.consignmentId,
    order_number: update.orderNumber,
    delivery_status: update.deliveryStatus,
    app_status: update.appStatus,
    delivery_fee: update.deliveryFee,
    collected_amount: update.collectedAmount,
    invoice_id: update.invoiceId,
    paid: update.paid,
    collect_cod: update.collectCod,
    event_at: update.eventAt,
    payment_date: update.paymentDate,
  };
}

export function parsePathaoWebhook(raw: string): ParsedPathaoWebhook | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  const eventName = text(payload.event, 80)?.toLowerCase();
  if (!eventName) return null;
  if (eventName === "webhook_integration") return { kind: "handshake" };

  const consignmentId = text(payload.consignment_id ?? payload.consignmentId, 100);
  const orderNumber = text(payload.merchant_order_id ?? payload.order_number ?? payload.merchantOrderId, 100);
  if (!consignmentId && !orderNumber) return { kind: "ignored" };

  const deliveryStatus = deliveryStatusFor(eventName, payload);
  const eventAt = eventDate(payload.timestamp) ?? eventDate(payload.updated_at) ?? new Date();
  const collectedAmount = money(payload.collected_amount);
  const isCodEvent =
    eventName === "order.delivered" ||
    eventName === "order.partial-delivery" ||
    deliveryStatus === "delivered" ||
    deliveryStatus === "partial";

  const update: PathaoWebhookUpdate = {
    event: eventName,
    consignmentId,
    orderNumber,
    deliveryStatus,
    appStatus: appStatusFor(deliveryStatus),
    deliveryFee: money(payload.delivery_fee),
    collectedAmount,
    invoiceId: text(payload.invoice_id ?? payload.invoiceId, 120),
    paid: eventName === "order.paid",
    collectCod: Boolean(isCodEvent && collectedAmount && collectedAmount > 0),
    eventAt: eventAt.toISOString(),
    paymentDate: dateInNepal(eventAt),
  };
  return { kind: "event", update };
}

// Turns a status lookup into the same normalized update webhook events use.
export function pathaoOrderUpdate(info: PathaoOrderInfo, orderNumber: string | null): PathaoWebhookUpdate {
  const deliveryStatus = deliveryStatusFromText(info.orderStatusSlug) ?? deliveryStatusFromText(info.orderStatus);
  const eventAt = eventDate(info.updatedAt) ?? new Date();
  return {
    event: "order.sync",
    consignmentId: info.consignmentId,
    orderNumber,
    deliveryStatus,
    appStatus: appStatusFor(deliveryStatus),
    deliveryFee: null,
    collectedAmount: null,
    invoiceId: info.invoiceId,
    paid: false,
    collectCod: false,
    eventAt: eventAt.toISOString(),
    paymentDate: dateInNepal(eventAt),
  };
}
