"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { markNotificationReadAction } from "@/lib/actions/notification";

// A notification click from the service worker opens the target with
// ?notification=<id>. Mark it read and remove the param from the URL.
export function useOpenNotification(onMarkRead?: (id: string) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const handledId = useRef<string | null>(null);

  useEffect(() => {
    const id = searchParams.get("notification");
    if (!id) {
      handledId.current = null;
      return;
    }
    if (handledId.current === id) return;
    handledId.current = id;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("notification");
    const query = params.toString();
    router.replace(pathname + (query ? `?${query}` : ""), { scroll: false });

    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return;
    onMarkRead?.(id);
    void markNotificationReadAction(id).catch((err) => console.error("Failed to mark notification read", err));
  }, [searchParams, pathname, router, onMarkRead]);
}
