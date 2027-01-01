"use client";

import { useState } from "react";
import { Panel } from "@/components/shared/panel";
import { NOTIFICATION_PREFERENCE_OPTIONS } from "@/constants/notification";
import { saveNotificationPreferencesAction } from "@/lib/actions/notification";
import { notify } from "@/stores/use-confirm-store";
import type { NotificationPreferenceKey, NotificationPreferences, NotificationSettings as NotificationSettingsData } from "@/models/notification";
import { NotificationSwitchRow } from "./notification-switch-row";
import { PushDevices } from "./push-devices";

export function NotificationSettings({ data }: { data: NotificationSettingsData }) {
  const [preferences, setPreferences] = useState<NotificationPreferences>(data.preferences);
  const [saving, setSaving] = useState(false);

  async function updatePreference(key: NotificationPreferenceKey, value: boolean) {
    if (saving) return;
    const previous = preferences;
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    setSaving(true);
    try {
      await saveNotificationPreferencesAction(next);
    } catch (err) {
      console.error("Failed to save notification preferences", err);
      setPreferences(previous);
      void notify({
        title: "Couldn't save notification preferences",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4.5">
      <Panel className="p-5">
        <h2 className="mb-1 font-condensed text-17 font-semibold">Notifications</h2>
        <p className="mb-4 text-12 text-ink/60">
          In-app notifications are always recorded. These switches only control which events send push notifications to
          subscribed devices.
        </p>
        <NotificationSwitchRow
          label="Push notifications"
          description="Send push notifications to subscribed devices. Turn off to mute all device notifications while keeping the in-app feed."
          checked={preferences.pushEnabled}
          onChange={(checked) => void updatePreference("pushEnabled", checked)}
          disabled={saving}
        />
        <div className="mt-4 flex flex-col gap-3.5 border-t border-line-soft pt-4">
          {NOTIFICATION_PREFERENCE_OPTIONS.map((option) => (
            <NotificationSwitchRow
              key={option.key}
              label={option.label}
              description={option.description}
              checked={preferences[option.key]}
              onChange={(checked) => void updatePreference(option.key, checked)}
              disabled={saving}
            />
          ))}
        </div>
      </Panel>
      <PushDevices devices={data.devices} />
    </div>
  );
}
