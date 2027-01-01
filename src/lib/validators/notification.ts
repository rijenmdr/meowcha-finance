import "server-only";
import { fail, id, obj, str } from "./shared";
import type { NotificationPreferences, PushSubscriptionInput } from "@/models/notification";

function bool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") fail(field);
  return value;
}

function httpEndpoint(value: unknown, field = "endpoint"): string {
  const endpoint = str(value, field, { max: 2048, required: true }).trim();
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    fail(field);
  }
  if (url.protocol !== "https:") fail(field);
  return endpoint;
}

export function parseNotificationId(value: unknown): string {
  return id(value, "notificationId");
}

export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  const v = obj(value, "preferences");
  return {
    pushEnabled: bool(v.pushEnabled, "pushEnabled"),
    customerCreated: bool(v.customerCreated, "customerCreated"),
    orderCreated: bool(v.orderCreated, "orderCreated"),
    orderStatus: bool(v.orderStatus, "orderStatus"),
    pathaoDelivery: bool(v.pathaoDelivery, "pathaoDelivery"),
    pathaoBookingFailed: bool(v.pathaoBookingFailed, "pathaoBookingFailed"),
  };
}

export function parsePushSubscription(value: unknown): PushSubscriptionInput {
  const v = obj(value, "subscription");
  const keys = obj(v.keys, "keys");
  const p256dh = str(keys.p256dh, "p256dh", { max: 500, required: true }).trim();
  const auth = str(keys.auth, "auth", { max: 500, required: true }).trim();
  if (!/^[A-Za-z0-9_=-]+$/.test(p256dh) || !/^[A-Za-z0-9_=-]+$/.test(auth)) fail("keys");
  const rawLabel = str(v.label ?? "", "label", { max: 100 }).trim();
  return {
    endpoint: httpEndpoint(v.endpoint),
    keys: { p256dh, auth },
    label: rawLabel || "Device",
  };
}

export function parsePushEndpoint(value: unknown): string {
  return httpEndpoint(value);
}
