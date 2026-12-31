import { PATHAO_UNCONFIRMED_AFTER_MS } from "@/constants/pathao";
import type { DeliveryProviderKind } from "@/enums/delivery-provider-kind";
import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";
import type { PathaoStatus } from "@/enums/pathao-status";
import type { PathaoState } from "@/models/pathao";

const NOTHING: PathaoState = {
  consignmentId: null,
  failed: false,
  unconfirmed: false,
  error: null,
  canBook: false,
  canLink: false,
  deliveryStatus: null,
  statusUpdatedAt: null,
  invoiceId: null,
  paidAt: null,
  collectedAmount: null,
};

// Booking problems only matter while the order is still waiting to be booked;
// a consignment id stays visible whatever happens to the order afterwards.
export function pathaoState(order: {
  orderStatus: OrderStatus;
  providerKind: DeliveryProviderKind | null;
  status: PathaoStatus | null;
  consignmentId: string | null;
  error: string | null;
  attemptedAt: string | null;
  deliveryStatus: PathaoDeliveryStatus | null;
  statusUpdatedAt: string | null;
  invoiceId: string | null;
  paidAt: string | null;
  collectedAmount: number | null;
}): PathaoState {
  if (order.consignmentId) {
    return {
      ...NOTHING,
      consignmentId: order.consignmentId,
      deliveryStatus: order.deliveryStatus,
      statusUpdatedAt: order.statusUpdatedAt,
      invoiceId: order.invoiceId,
      paidAt: order.paidAt,
      collectedAmount: order.collectedAmount,
    };
  }
  if (order.providerKind !== "pathao" || order.orderStatus === "requested" || order.orderStatus === "cancelled") return NOTHING;
  const canLink = true;
  if (order.orderStatus !== "ready_for_delivery") return { ...NOTHING, canLink };
  const unconfirmed = order.status === "pending";
  const stale = !order.attemptedAt || Date.now() - Date.parse(order.attemptedAt) > PATHAO_UNCONFIRMED_AFTER_MS;
  return {
    ...NOTHING,
    consignmentId: null,
    failed: order.status === "failed",
    unconfirmed,
    error: order.error,
    canBook: !unconfirmed || stale,
    canLink,
  };
}
