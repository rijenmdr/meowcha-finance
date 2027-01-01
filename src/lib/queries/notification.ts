import "server-only";
import { NOTIFICATION_FEED_LIMIT, NOTIFICATION_PAGE_SIZE } from "@/constants/notification";
import { notificationMessage, toNotificationPayload } from "@/lib/helpers/notification-message";
import { rpc } from "@/lib/supabase/rpc";
import { getSupabase } from "@/lib/supabase/server";
import { addDays, dateInNepal, todayISO } from "@/lib/utils/date-math";
import { fmtFullDate, fmtTime } from "@/lib/utils/format-date";
import type { NotificationKind } from "@/enums/notification-kind";
import type {
  NotificationDateGroup,
  NotificationFeed,
  NotificationItem,
  NotificationListItem,
  NotificationPreferences,
  NotificationSettings,
  NotificationsPageData,
} from "@/models/notification";

interface NotificationRow {
  id: string;
  kind: NotificationKind;
  payload: unknown;
  read_at: string | null;
  origin_device_id: string | null;
  created_at: string;
}

interface NotificationFeedResult {
  unread_count: number;
  rows: NotificationRow[];
}

interface NotificationListResult {
  total: number;
  unread_count: number;
  rows: NotificationRow[];
}

interface PreferenceRow {
  push_enabled: boolean;
  customer_created: boolean;
  order_created: boolean;
  order_status: boolean;
  pathao_delivery: boolean;
  pathao_booking_failed: boolean;
}

interface SubscriptionRow {
  endpoint: string;
  label: string;
  device_id: string | null;
  created_at: string;
}

function toItem(row: NotificationRow, deviceId: string | null): NotificationItem {
  return {
    id: row.id,
    kind: row.kind,
    payload: toNotificationPayload(row.payload),
    readAt: row.read_at,
    createdAt: row.created_at,
    fromThisDevice: Boolean(deviceId && row.origin_device_id === deviceId),
  };
}

export async function getNotificationFeed(
  limit = NOTIFICATION_FEED_LIMIT,
  deviceId: string | null = null,
): Promise<NotificationFeed> {
  const result = await rpc<NotificationFeedResult>("notification_feed", { p_limit: limit });
  return {
    unreadCount: result.unread_count,
    rows: result.rows.map((row) => toItem(row, deviceId)),
  };
}

export async function getNotificationsPage(params: URLSearchParams): Promise<NotificationsPageData> {
  const unreadOnly = params.get("tab") === "unread";
  const parsedPage = Number.parseInt(params.get("page") ?? "", 10);
  let page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const fetchPage = (targetPage: number) =>
    rpc<NotificationListResult>("list_notifications", {
      p_unread: unreadOnly,
      p_limit: NOTIFICATION_PAGE_SIZE,
      p_offset: (targetPage - 1) * NOTIFICATION_PAGE_SIZE,
    });

  let result = await fetchPage(page);
  const pageCount = Math.max(1, Math.ceil(result.total / NOTIFICATION_PAGE_SIZE));
  if (page > pageCount) {
    page = pageCount;
    result = await fetchPage(page);
  }

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const groups: NotificationDateGroup[] = [];

  for (const row of result.rows) {
    const message = notificationMessage(row.kind, toNotificationPayload(row.payload), row.id);
    const item: NotificationListItem = {
      id: row.id,
      kind: row.kind,
      title: message.title,
      body: message.body,
      text: message.text,
      link: message.link,
      read: row.read_at !== null,
      createdAt: row.created_at,
      timeDisplay: fmtTime(row.created_at),
    };
    const dateKey = dateInNepal(new Date(row.created_at));
    const dateLabel = dateKey === today ? "Today" : dateKey === yesterday ? "Yesterday" : fmtFullDate(dateKey);
    const last = groups[groups.length - 1];
    if (last && last.dateKey === dateKey) last.rows.push(item);
    else groups.push({ dateKey, dateLabel, rows: [item] });
  }

  return {
    groups,
    page,
    pageCount,
    total: result.total,
    unreadCount: result.unread_count,
    unreadOnly,
  };
}

export async function getNotificationSettings(deviceId: string | null): Promise<NotificationSettings> {
  const supabase = getSupabase();
  const [preferenceResult, deviceResult] = await Promise.all([
    supabase
      .from("notification_preferences")
      .select("push_enabled, customer_created, order_created, order_status, pathao_delivery, pathao_booking_failed")
      .eq("id", "admin")
      .maybeSingle(),
    supabase.from("push_subscriptions").select("endpoint, label, device_id, created_at").order("created_at", { ascending: false }),
  ]);
  if (preferenceResult.error) throw new Error(preferenceResult.error.message);
  if (deviceResult.error) throw new Error(deviceResult.error.message);

  const row = preferenceResult.data as PreferenceRow | null;
  const preferences: NotificationPreferences = {
    pushEnabled: row?.push_enabled ?? true,
    customerCreated: row?.customer_created ?? true,
    orderCreated: row?.order_created ?? true,
    orderStatus: row?.order_status ?? true,
    pathaoDelivery: row?.pathao_delivery ?? true,
    pathaoBookingFailed: row?.pathao_booking_failed ?? true,
  };

  // Show the newest first, with a full date once it is not from today.
  const today = todayISO();
  const devices = ((deviceResult.data ?? []) as SubscriptionRow[]).map((device) => {
    const dateKey = dateInNepal(new Date(device.created_at));
    const dateLabel = dateKey === today ? "Today" : fmtFullDate(dateKey);
    return {
      endpoint: device.endpoint,
      label: device.label || "Device",
      isThisDevice: Boolean(deviceId && device.device_id === deviceId),
      addedDisplay: `${dateLabel}, ${fmtTime(device.created_at)}`,
    };
  });

  return { preferences, devices };
}
