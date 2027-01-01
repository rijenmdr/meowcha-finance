import "server-only";
import { after } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { notificationMessage, toNotificationPayload } from "@/lib/helpers/notification-message";
import { rpc } from "@/lib/supabase/rpc";
import { getSupabase } from "@/lib/supabase/server";
import type { NotificationKind } from "@/enums/notification-kind";
import type { NotificationPreferences } from "@/models/notification";

interface ClaimedNotification {
  id: string;
  kind: NotificationKind;
  payload: unknown;
  origin_device_id: string | null;
  created_at: string;
}

interface SubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  device_id: string | null;
}

interface PreferenceRow {
  push_enabled: boolean;
  customer_created: boolean;
  order_created: boolean;
  order_status: boolean;
  pathao_delivery: boolean;
  pathao_booking_failed: boolean;
}

function toPreferences(row: PreferenceRow | null): NotificationPreferences {
  return {
    pushEnabled: row?.push_enabled ?? true,
    customerCreated: row?.customer_created ?? true,
    orderCreated: row?.order_created ?? true,
    orderStatus: row?.order_status ?? true,
    pathaoDelivery: row?.pathao_delivery ?? true,
    pathaoBookingFailed: row?.pathao_booking_failed ?? true,
  };
}

let vapidConfigured = false;
let missingConfigLogged = false;

function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || (adminEmail ? `mailto:${adminEmail}` : "");
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

async function sendPush(subscription: SubscriptionRow, payload: string): Promise<void> {
  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      payload,
      { TTL: 24 * 60 * 60 },
    );
  } catch (err) {
    const statusCode = typeof err === "object" && err !== null && "statusCode" in err ? Number(err.statusCode) : 0;
    if (statusCode === 404 || statusCode === 410) {
      const { error } = await getSupabase().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
      if (error) console.error("Failed to remove expired push subscription", error.message);
      return;
    }
    console.error(`Push notification failed (${statusCode || "unknown status"})`, err instanceof Error ? err.message : err);
  }
}

async function dispatchPendingNotifications(): Promise<void> {
  const config = vapidConfig();
  if (!config) {
    if (!missingConfigLogged) {
      missingConfigLogged = true;
      console.error(
        "Web Push is not configured; set NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (or ADMIN_EMAIL).",
      );
    }
    return;
  }
  if (!vapidConfigured) {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
    vapidConfigured = true;
  }

  const claimed = await rpc<ClaimedNotification[]>("claim_pending_notifications", { p_limit: 50 });
  if (claimed.length === 0) return;

  const supabase = getSupabase();
  const [preferenceResult, subscriptionResult] = await Promise.all([
    supabase.from("notification_preferences").select("*").eq("id", "admin").maybeSingle(),
    supabase.from("push_subscriptions").select("endpoint, p256dh, auth, device_id"),
  ]);
  if (preferenceResult.error) {
    console.error("Could not load notification preferences for push", preferenceResult.error.message);
    return;
  }
  if (subscriptionResult.error) {
    console.error("Could not load push subscriptions", subscriptionResult.error.message);
    return;
  }

  const preferences = toPreferences(preferenceResult.data as PreferenceRow | null);
  const subscriptions = (subscriptionResult.data ?? []) as SubscriptionRow[];
  if (subscriptions.length === 0) return;

  const sends: Promise<void>[] = [];
  for (const notification of claimed) {
    const message = notificationMessage(notification.kind, toNotificationPayload(notification.payload), notification.id);
    if (!preferences.pushEnabled || !preferences[message.preference]) continue;
    const body = JSON.stringify({
      id: notification.id,
      title: message.title,
      body: message.body,
      link: message.link,
      tag: message.tag,
    });
    for (const subscription of subscriptions) {
      if (notification.origin_device_id && subscription.device_id === notification.origin_device_id) continue;
      sends.push(sendPush(subscription, body));
    }
  }
  await Promise.all(sends);
}

// Best-effort, after the response: in-app rows are already committed in Postgres.
export function scheduleNotificationPush(): void {
  after(async () => {
    try {
      await dispatchPendingNotifications();
    } catch (err) {
      console.error("Push notification dispatch failed", err);
    }
  });
}
