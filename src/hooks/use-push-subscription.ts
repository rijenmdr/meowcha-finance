"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { removePushSubscriptionAction, savePushSubscriptionAction } from "@/lib/actions/notification";
import {
  getCurrentPushSubscription,
  pushPermission,
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
  type PushPermissionState,
} from "@/lib/utils/push-client";
import type { NotificationSettingsDevice } from "@/models/notification";

export interface PushSubscriptionControls {
  ready: boolean;
  supported: boolean;
  permission: PushPermissionState;
  subscribed: boolean;
  busy: boolean;
  enable: () => Promise<string | null>;
  disable: () => Promise<string | null>;
  removeDevice: (device: NotificationSettingsDevice) => Promise<string | null>;
}

export function usePushSubscription(): PushSubscriptionControls {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<PushPermissionState>("unsupported");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  const sync = useCallback(async () => {
    const isSupported = pushSupported();
    const nextPermission = pushPermission();
    const subscription = isSupported ? await getCurrentPushSubscription() : null;
    setSupported(isSupported);
    setPermission(nextPermission);
    setSubscribed(subscription !== null);
    setReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const isSupported = pushSupported();
      const nextPermission = pushPermission();
      const subscription = isSupported ? await getCurrentPushSubscription() : null;
      if (cancelled) return;
      setSupported(isSupported);
      setPermission(nextPermission);
      setSubscribed(subscription !== null);
      setReady(true);
    }
    void load();
    function onVisibilityChange() {
      if (document.visibilityState === "visible") void sync();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [sync]);

  const enable = useCallback(async (): Promise<string | null> => {
    setBusy(true);
    try {
      const input = await subscribeToPush();
      try {
        await savePushSubscriptionAction(input);
      } catch (err) {
        await unsubscribeFromPush().catch(() => undefined);
        throw err;
      }
      await sync();
      router.refresh();
      return null;
    } catch (err) {
      console.error("Failed to enable push notifications", err);
      await sync();
      return err instanceof Error ? err.message : "Couldn't enable push notifications.";
    } finally {
      setBusy(false);
    }
  }, [router, sync]);

  const disable = useCallback(async (): Promise<string | null> => {
    setBusy(true);
    try {
      const subscription = await getCurrentPushSubscription();
      if (subscription) await removePushSubscriptionAction(subscription.endpoint);
      await unsubscribeFromPush();
      await sync();
      router.refresh();
      return null;
    } catch (err) {
      console.error("Failed to disable push notifications", err);
      return err instanceof Error ? err.message : "Couldn't disable push notifications.";
    } finally {
      setBusy(false);
    }
  }, [router, sync]);

  const removeDevice = useCallback(
    async (device: NotificationSettingsDevice): Promise<string | null> => {
      setBusy(true);
      try {
        await removePushSubscriptionAction(device.endpoint);
        if (device.isThisDevice) await unsubscribeFromPush();
        await sync();
        router.refresh();
        return null;
      } catch (err) {
        console.error("Failed to remove push device", err);
        return err instanceof Error ? err.message : "Couldn't remove that device.";
      } finally {
        setBusy(false);
      }
    },
    [router, sync],
  );

  return { ready, supported, permission, subscribed, busy, enable, disable, removeDevice };
}
