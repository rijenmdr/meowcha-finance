import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";

export const PATHAO_DELIVERY_STATUS_LABELS: Record<PathaoDeliveryStatus, string> = {
  created: "Created",
  picked_up: "Picked up",
  in_transit: "In transit",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  partial: "Partial delivery",
  on_hold: "On hold",
  returning: "Returning",
  returned: "Returned",
  cancelled: "Cancelled",
};

export const PATHAO_DELIVERY_STATUS_CLASSES: Record<PathaoDeliveryStatus, string> = {
  created: "text-ink/60",
  picked_up: "text-ink/60",
  in_transit: "text-ink/60",
  out_for_delivery: "text-accent-700",
  delivered: "text-accent-700",
  partial: "text-accent-700",
  on_hold: "text-error",
  returning: "text-error",
  returned: "text-error",
  cancelled: "text-error",
};
