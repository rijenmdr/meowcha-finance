import { NotificationsContainer } from "@/components/containers/notifications/notifications-container";
import { getNotificationsPage } from "@/lib/queries/notification";
import { toSearchParams } from "@/lib/utils/search-params";

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const data = await getNotificationsPage(toSearchParams(await searchParams));

  return <NotificationsContainer data={data} />;
}
