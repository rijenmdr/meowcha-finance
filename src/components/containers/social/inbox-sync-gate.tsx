"use client";

import type { ReactNode } from "react";
import { Panel } from "@/components/shared/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useInboxSyncStore } from "@/stores/use-inbox-sync-store";

const ROW_COUNT = 6;

export function InboxSyncGate({ children }: { children: ReactNode }) {
  const syncing = useInboxSyncStore((state) => state.syncing);
  if (!syncing) return children;

  return (
    <div role="status" aria-label="Syncing messages" className="grid min-w-0 gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.7fr)]">
      <Panel className="divide-y divide-line-soft">
        {Array.from({ length: ROW_COUNT }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-3.5 py-3">
            <Skeleton className="size-9 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      </Panel>
      <Panel className="flex min-h-100 flex-col gap-3 p-4">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-12 w-3/5" />
        <Skeleton className="ml-auto h-12 w-1/2" />
        <Skeleton className="h-12 w-2/5" />
      </Panel>
    </div>
  );
}
