import type { NotificationKind } from "@/enums/notification-kind";
import type { NotificationPayload } from "@/models/notification";

export const DEVICE_COOKIE = "meowcha_device_id";

export const NOTIFICATION_POLL_INTERVAL_MS = 20_000;
export const NOTIFICATION_FEED_LIMIT = 20;
export const NOTIFICATION_DROPDOWN_LIMIT = 8;
export const NOTIFICATION_PAGE_SIZE = 20;

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  customer_created: "New customer",
  order_created: "New order",
  order_status: "Order status",
  pathao_delivery: "Pathao delivery",
  pathao_booking_failed: "Pathao booking failure",
};

export interface NotificationPreferenceOption {
  key: Exclude<keyof import("@/models/notification").NotificationPreferences, "pushEnabled">;
  label: string;
  description: string;
}

export const NOTIFICATION_PREFERENCE_OPTIONS: NotificationPreferenceOption[] = [
  { key: "customerCreated", label: "New customers", description: "A customer is added." },
  { key: "orderCreated", label: "New orders", description: "An order or request is created." },
  { key: "orderStatus", label: "Order status updates", description: "An order changes status." },
  { key: "pathaoDelivery", label: "Pathao delivery updates", description: "A Pathao parcel is booked or moves through delivery." },
  { key: "pathaoBookingFailed", label: "Pathao booking failures", description: "A Pathao booking fails." },
];

// Repeated status/Pathao updates for one order replace the previous OS
// notification, so a phone shows only the latest state of that order.
export function notificationTag(kind: NotificationKind, payload: NotificationPayload, notificationId: string): string {
  if (kind === "customer_created") {
    return payload.customerId ? `customer-${payload.customerId}` : `notification-${notificationId}`;
  }
  return payload.orderId ? `order-${payload.orderId}` : `notification-${notificationId}`;
}
