export const NOTIFICATION_KIND = {
  customerCreated: "customer_created",
  orderCreated: "order_created",
  orderStatus: "order_status",
  pathaoDelivery: "pathao_delivery",
  pathaoBookingFailed: "pathao_booking_failed",
} as const;

export type NotificationKind = (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND];
