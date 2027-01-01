import { NOTIFICATION_KIND_LABELS, notificationTag } from "@/constants/notification";
import { ORDER_STATUS_LABELS } from "@/constants/order-status";
import { PATHAO_DELIVERY_STATUS_LABELS } from "@/constants/pathao-delivery-status";
import { fmtMoney } from "@/lib/utils/format-money";
import type { NotificationKind } from "@/enums/notification-kind";
import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";
import type { NotificationPayload, NotificationPreferenceKey } from "@/models/notification";

export interface NotificationMessage {
  title: string;
  body: string;
  text: string;
  link: string;
  tag: string;
  preference: NotificationPreferenceKey;
}

const NOTIFICATION_PREFERENCE: Record<NotificationKind, NotificationPreferenceKey> = {
  customer_created: "customerCreated",
  order_created: "orderCreated",
  order_status: "orderStatus",
  pathao_delivery: "pathaoDelivery",
  pathao_booking_failed: "pathaoBookingFailed",
};

function textValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

// The SQL triggers write payloads with snake_case keys; the app works in camelCase.
export function toNotificationPayload(raw: unknown): NotificationPayload {
  const value = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const payload: NotificationPayload = {};

  const customerId = textValue(value.customer_id);
  if (customerId) payload.customerId = customerId;
  const customerName = textValue(value.customer_name);
  if (customerName) payload.customerName = customerName;
  const orderId = textValue(value.order_id);
  if (orderId) payload.orderId = orderId;
  const orderNumber = textValue(value.order_number);
  if (orderNumber) payload.orderNumber = orderNumber;
  const totalPrice = numberValue(value.total_price);
  if (totalPrice !== undefined) payload.totalPrice = totalPrice;
  const status = textValue(value.status);
  if (status) payload.status = status as OrderStatus;
  const deliveryStatus = textValue(value.delivery_status);
  if (deliveryStatus) payload.deliveryStatus = deliveryStatus as PathaoDeliveryStatus;
  const orderStatus = textValue(value.order_status);
  if (orderStatus) payload.orderStatus = orderStatus as OrderStatus;
  if (value.collected_amount === null || value.collected_amount === undefined) {
    payload.collectedAmount = null;
  } else {
    payload.collectedAmount = numberValue(value.collected_amount) ?? null;
  }
  const reason = textValue(value.reason);
  if (reason) payload.reason = reason;

  return payload;
}

function orderStatusLabel(status: string | undefined): string {
  if (!status) return "updated";
  return status in ORDER_STATUS_LABELS ? ORDER_STATUS_LABELS[status as OrderStatus] : status;
}

function pathaoStatusLabel(status: string | undefined): string {
  if (!status) return "Updated";
  return status in PATHAO_DELIVERY_STATUS_LABELS ? PATHAO_DELIVERY_STATUS_LABELS[status as PathaoDeliveryStatus] : status;
}

export function notificationMessage(kind: NotificationKind, payload: NotificationPayload, notificationId: string): NotificationMessage {
  const orderNumber = payload.orderNumber || "order";
  const link = payload.orderId ? `/orders/${payload.orderId}` : "/orders";
  const tag = notificationTag(kind, payload, notificationId);
  const preference = NOTIFICATION_PREFERENCE[kind];

  if (kind === "customer_created") {
    const name = payload.customerName || "New customer";
    return {
      title: "New customer",
      body: name,
      text: `New customer — ${name}`,
      link: "/customers",
      tag,
      preference,
    };
  }

  if (kind === "order_created") {
    const customer = payload.customerName || "Unknown customer";
    const total = fmtMoney(payload.totalPrice ?? 0);
    const title = `New order ${payload.orderNumber ?? ""}`.trim();
    return {
      title,
      body: `${customer} · ${total}`,
      text: `${title} — ${customer} · ${total}`,
      link,
      tag,
      preference,
    };
  }

  if (kind === "order_status") {
    const text = `${orderNumber} is now ${orderStatusLabel(payload.status)}`;
    return { title: text, body: "", text, link, tag, preference };
  }

  if (kind === "pathao_delivery") {
    const status = payload.deliveryStatus ?? "created";
    const title = `Pathao: ${orderNumber} is ${pathaoStatusLabel(status)}`;
    const showCollected = (status === "delivered" || status === "partial") && payload.collectedAmount != null;
    const body = showCollected ? `Collected ${fmtMoney(payload.collectedAmount ?? 0)}` : "";
    return {
      title,
      body,
      text: body ? `${title} · ${body}` : title,
      link,
      tag,
      preference,
    };
  }

  const title = `Pathao booking failed for ${orderNumber}`;
  const body = payload.reason || "Booking failed";
  return {
    title,
    body,
    text: `${title} — ${body}`,
    link,
    tag,
    preference,
  };
}

// Re-exported so server code can log the event category without importing labels separately.
export function notificationKindLabel(kind: NotificationKind): string {
  return NOTIFICATION_KIND_LABELS[kind];
}
