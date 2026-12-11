"use client";

import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { syncSocialInboxAction } from "@/lib/actions/social";
import { notify } from "@/stores/use-confirm-store";
import { useInboxSyncStore } from "@/stores/use-inbox-sync-store";

export function SyncMessagesButton() {
  const [isPending, startTransition] = useTransition();

  // The gate that shows the skeleton lives elsewhere, so the pending state is shared through a store.
  useEffect(() => {
    useInboxSyncStore.getState().setSyncing(isPending);
    return () => useInboxSyncStore.getState().setSyncing(false);
  }, [isPending]);

  function sync() {
    startTransition(async () => {
      try {
        await syncSocialInboxAction();
      } catch {
        await notify({ title: "Could not sync messages", description: "Check the Meta connection and try again." });
      }
    });
  }

  return (
    <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={sync}>
      {isPending ? "Syncing…" : "Sync messages"}
    </Button>
  );
}
