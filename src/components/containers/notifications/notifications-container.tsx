import { NotificationsList } from "./notifications-list";
import type { NotificationsPageData } from "@/models/notification";

export function NotificationsContainer({ data }: { data: NotificationsPageData }) {
  return <NotificationsList data={data} />;
}
