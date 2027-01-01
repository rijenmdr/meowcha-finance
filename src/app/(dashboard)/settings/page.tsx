import { SettingsContainer } from "@/components/containers/settings/settings-container";
import { getNotificationSettings } from "@/lib/queries/notification";
import { getDeviceId } from "@/lib/supabase/device";

export default async function SettingsPage() {
  const deviceId = await getDeviceId();
  const data = await getNotificationSettings(deviceId);

  return <SettingsContainer data={data} />;
}
