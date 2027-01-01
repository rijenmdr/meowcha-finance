"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { NOTIFICATION_POLL_INTERVAL_MS } from "@/constants/notification";
import { getNotificationFeedAction } from "@/lib/actions/notification";
import { notificationMessage } from "@/lib/helpers/notification-message";
import type { NotificationFeed } from "@/models/notification";

// Keeps the bell's feed fresh while the tab is visible. Events from this
// device update the badge but never toast; events from other devices or
// background work (Pathao webhooks) toast.
export function useNotificationFeed(initialFeed: NotificationFeed) {
  const [feed, setFeed] = useState(initialFeed);
  const [lastInitialFeed, setLastInitialFeed] = useState(initialFeed);
  const knownIds = useRef(new Set(initialFeed.rows.map((row) => row.id)));
  const inFlight = useRef(false);

  // A refresh from the server (after an own action) replaces the feed without
  // toasting; polling owns updates in between.
  if (initialFeed !== lastInitialFeed) {
    setLastInitialFeed(initialFeed);
    setFeed(initialFeed);
  }

  useEffect(() => {
    knownIds.current = new Set(initialFeed.rows.map((row) => row.id));
  }, [initialFeed]);

  const poll = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const next = await getNotificationFeedAction();
      const fresh = next.rows.filter((row) => !knownIds.current.has(row.id)).reverse();
      knownIds.current = new Set(next.rows.map((row) => row.id));
      for (const row of fresh) {
        if (row.fromThisDevice) continue;
        const message = notificationMessage(row.kind, row.payload, row.id);
        toast(message.title, { description: message.body || undefined, duration: 7000 });
      }
      setFeed(next);
    } catch (err) {
      console.error("Notification poll failed", err);
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, NOTIFICATION_POLL_INTERVAL_MS);
    function onVisibilityChange() {
      if (document.visibilityState === "visible") void poll();
    }
    function onFocus() {
      void poll();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
    };
  }, [poll]);

  const markReadLocal = useCallback((id: string) => {
    setFeed((current) => {
      const target = current.rows.find((row) => row.id === id);
      if (!target || target.readAt) return current;
      const readAt = new Date().toISOString();
      return {
        unreadCount: Math.max(0, current.unreadCount - 1),
        rows: current.rows.map((row) => (row.id === id ? { ...row, readAt } : row)),
      };
    });
  }, []);

  return { feed, markReadLocal };
}
