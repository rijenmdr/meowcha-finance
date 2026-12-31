export const PATHAO_DELIVERY_STATUS = {
  created: "created",
  picked_up: "picked_up",
  in_transit: "in_transit",
  out_for_delivery: "out_for_delivery",
  delivered: "delivered",
  partial: "partial",
  on_hold: "on_hold",
  returning: "returning",
  returned: "returned",
  cancelled: "cancelled",
} as const;

export type PathaoDeliveryStatus = (typeof PATHAO_DELIVERY_STATUS)[keyof typeof PATHAO_DELIVERY_STATUS];
