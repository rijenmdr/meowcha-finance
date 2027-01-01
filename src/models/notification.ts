import type { NotificationKind } from "@/enums/notification-kind";
import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";

export interface NotificationPayload {
  customerId?: string;
  customerName?: string;
  orderId?: string;
  orderNumber?: string;
  totalPrice?: number;
  status?: OrderStatus;
  deliveryStatus?: PathaoDeliveryStatus;
  orderStatus?: OrderStatus;
  collectedAmount?: number | null;
  reason?: string;
}

export interface NotificationRecord {
  id: string;
  kind: NotificationKind;
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
  originDeviceId: string | null;
}

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
  fromThisDevice: boolean;
}

export interface NotificationFeed {
  unreadCount: number;
  rows: NotificationItem[];
}

export interface NotificationListItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  text: string;
  link: string;
  read: boolean;
  createdAt: string;
  timeDisplay: string;
}

export interface NotificationDateGroup {
  dateKey: string;
  dateLabel: string;
  rows: NotificationListItem[];
}

export interface NotificationsPageData {
  groups: NotificationDateGroup[];
  page: number;
  pageCount: number;
  total: number;
  unreadCount: number;
  unreadOnly: boolean;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  customerCreated: boolean;
  orderCreated: boolean;
  orderStatus: boolean;
  pathaoDelivery: boolean;
  pathaoBookingFailed: boolean;
}

export type NotificationPreferenceKey = keyof NotificationPreferences;

export interface NotificationSettingsDevice {
  endpoint: string;
  label: string;
  isThisDevice: boolean;
  addedDisplay: string;
}

export interface NotificationSettings {
  preferences: NotificationPreferences;
  devices: NotificationSettingsDevice[];
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  label: string;
}
