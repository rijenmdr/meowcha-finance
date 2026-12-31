import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";

// Who an order's parcel goes to. The street address is the order's deliveryLocation.
export interface Recipient {
  name: string;
  phone: string;
  cityId: number | null;
  cityName: string | null;
  zoneId: number | null;
  zoneName: string | null;
  areaId: number | null;
  areaName: string | null;
}

// What a row or the editor shows about an order's Pathao booking.
export interface PathaoState {
  consignmentId: string | null;
  failed: boolean;
  unconfirmed: boolean; // sent, or being sent, with no answer recorded
  error: string | null;
  canBook: boolean;
  canLink: boolean;
  deliveryStatus: PathaoDeliveryStatus | null;
  statusUpdatedAt: string | null;
  invoiceId: string | null;
  paidAt: string | null;
  collectedAmount: number | null;
}

export interface PathaoLinkTarget {
  orderId: string;
  orderNumber: string;
}

// What GET /v2/orders/{consignment_id}/info reports about a parcel.
export interface PathaoOrderInfo {
  consignmentId: string;
  orderStatus: string | null;
  orderStatusSlug: string | null;
  invoiceId: string | null;
  paymentStatus: string | null;
  updatedAt: string | null;
}

// One Pathao webhook event, normalized for apply_pathao_webhook.
export interface PathaoWebhookUpdate {
  event: string;
  consignmentId: string | null;
  orderNumber: string | null;
  deliveryStatus: PathaoDeliveryStatus | null;
  appStatus: OrderStatus | null;
  deliveryFee: number | null;
  collectedAmount: number | null;
  invoiceId: string | null;
  paid: boolean;
  collectCod: boolean;
  eventAt: string;
  paymentDate: string;
}

export type PathaoBookingResult =
  | { outcome: "created"; orderNumber: string; consignmentId: string }
  | { outcome: "failed" | "unconfirmed"; orderNumber: string; message: string };

export interface PathaoLocation {
  id: number;
  name: string;
}

export interface PathaoQuoteInput {
  cityId: number;
  zoneId: number;
  items: { variantId: string | null; quantity: number; weightKg: number | null }[];
}

export interface PathaoQuote {
  fee: number;
  weightKg: number;
}

// Errors are returned, not thrown: Next hides thrown messages in production.
export type PathaoResult<T> = { ok: true; data: T } | { ok: false; error: string };
