import type { NotificationSettings as NotificationSettingsData } from "@/models/notification";
import { NotificationSettings } from "./notification-settings";

export function SettingsContainer({ data }: { data: NotificationSettingsData }) {
  return (
    <div className="max-w-3xl">
      <NotificationSettings data={data} />
    </div>
  );
}
