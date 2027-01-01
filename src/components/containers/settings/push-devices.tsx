"use client";

import { Trash2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared/panel";
import { usePushSubscription } from "@/hooks/use-push-subscription";
import { confirm, notify } from "@/stores/use-confirm-store";
import type { NotificationSettingsDevice } from "@/models/notification";

export function PushDevices({ devices }: { devices: NotificationSettingsDevice[] }) {
  const push = usePushSubscription();
  // A device removed from another browser loses its server row even though its
  // browser subscription may still exist, so require both sides to be present.
  const activeHere = push.subscribed && devices.some((device) => device.isThisDevice);

  async function handleEnable() {
    const error = await push.enable();
    if (error) void notify({ title: "Couldn't enable push notifications", description: error });
  }

  async function handleDisable() {
    const error = await push.disable();
    if (error) void notify({ title: "Couldn't turn off push notifications", description: error });
  }

  async function handleRemove(device: NotificationSettingsDevice) {
    const confirmed = await confirm({
      title: device.isThisDevice ? "Remove this device?" : `Remove ${device.label}?`,
      description: device.isThisDevice
        ? "This device will stop receiving push notifications."
        : "That device will stop receiving push notifications until it is enabled again.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;
    const error = await push.removeDevice(device);
    if (error) void notify({ title: "Couldn't remove that device", description: error });
  }

  return (
    <Panel className="p-5">
      <h2 className="mb-1 font-condensed text-17 font-semibold">Push devices</h2>
      <p className="mb-4 text-12 text-ink/60">
        Each browser or installed app has its own subscription. Removing a device stops its push notifications.
      </p>

      <div className="mb-5 border border-line p-3.5">
        {!push.ready ? (
          <p className="text-12 text-ink/55">Checking this device…</p>
        ) : activeHere ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-13 font-semibold">Push is on for this device</div>
              <p className="text-11 text-ink/60">You&apos;ll get alerts here when the app is closed.</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleDisable()} disabled={push.busy}>
              Turn off on this device
            </Button>
          </div>
        ) : !push.supported ? (
          <p className="text-12 text-ink/60">
            Push notifications aren&apos;t available on this device. On iPhone, add the dashboard to your Home Screen first.
          </p>
        ) : push.permission === "denied" ? (
          <p className="text-12 text-ink/60">
            Notifications are blocked in this browser&apos;s settings. Allow notifications for this site, then enable them
            here again.
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-13 font-semibold">Push is off for this device</div>
              <p className="text-11 text-ink/60">Enable push to get alerts here when the app is closed.</p>
            </div>
            <Button type="button" size="sm" onClick={() => void handleEnable()} disabled={push.busy}>
              Enable on this device
            </Button>
          </div>
        )}
      </div>

      <h3 className="mb-2 font-condensed text-13 font-semibold tracking-wide text-ink/70 uppercase">Subscribed devices</h3>
      {devices.length === 0 ? (
        <p className="text-12 text-ink/55">No devices are subscribed yet.</p>
      ) : (
        <ul className="divide-y divide-line-soft border-y border-line-soft">
          {devices.map((device) => (
            <li key={device.endpoint} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-13 font-medium">
                  <span className="break-words">{device.label}</span>
                  {device.isThisDevice && <Badge variant="secondary">This device</Badge>}
                </div>
                <div className="text-11 text-ink/55">Added {device.addedDisplay}</div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handleRemove(device)}
                disabled={push.busy}
                aria-label={`Remove ${device.label}`}
              >
                <Trash2Icon aria-hidden strokeWidth={1.5} />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
