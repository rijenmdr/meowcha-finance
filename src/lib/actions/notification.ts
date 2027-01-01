"use server";

import { refresh } from "next/cache";
import { NOTIFICATION_FEED_LIMIT } from "@/constants/notification";
import { getNotificationFeed } from "@/lib/queries/notification";
import { ensureDeviceId, getDeviceId } from "@/lib/supabase/device";
import { requireSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/server";
import {
  parseNotificationId,
  parseNotificationPreferences,
  parsePushEndpoint,
  parsePushSubscription,
} from "@/lib/validators/notification";
import type { NotificationFeed, NotificationPreferences, PushSubscriptionInput } from "@/models/notification";

export async function getNotificationFeedAction(): Promise<NotificationFeed> {
  await requireSession();
  return getNotificationFeed(NOTIFICATION_FEED_LIMIT, await getDeviceId());
}

export async function markNotificationReadAction(id: string): Promise<void> {
  await requireSession();
  const notificationId = parseNotificationId(id);
  const { error } = await getSupabase()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("read_at", null);
  if (error) throw new Error(error.message);
  refresh();
}

export async function markAllNotificationsReadAction(): Promise<void> {
  await requireSession();
  const { error } = await getSupabase()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (error) throw new Error(error.message);
  refresh();
}

export async function saveNotificationPreferencesAction(input: NotificationPreferences): Promise<void> {
  await requireSession();
  const prefs = parseNotificationPreferences(input);
  const { error } = await getSupabase()
    .from("notification_preferences")
    .upsert(
      {
        id: "admin",
        push_enabled: prefs.pushEnabled,
        customer_created: prefs.customerCreated,
        order_created: prefs.orderCreated,
        order_status: prefs.orderStatus,
        pathao_delivery: prefs.pathaoDelivery,
        pathao_booking_failed: prefs.pathaoBookingFailed,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  if (error) throw new Error(error.message);
  refresh();
}

export async function savePushSubscriptionAction(input: PushSubscriptionInput): Promise<void> {
  await requireSession();
  const subscription = parsePushSubscription(input);
  const deviceId = await ensureDeviceId();
  const now = new Date().toISOString();
  const { error } = await getSupabase()
    .from("push_subscriptions")
    .upsert(
      {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        label: subscription.label,
        device_id: deviceId,
        last_seen_at: now,
      },
      { onConflict: "endpoint" },
    );
  if (error) throw new Error(error.message);
  refresh();
}

export async function removePushSubscriptionAction(endpoint: string): Promise<void> {
  await requireSession();
  const validEndpoint = parsePushEndpoint(endpoint);
  const { error } = await getSupabase().from("push_subscriptions").delete().eq("endpoint", validEndpoint);
  if (error) throw new Error(error.message);
  refresh();
}
