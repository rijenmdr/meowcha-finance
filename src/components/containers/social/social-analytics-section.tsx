"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "@/components/shared/panel";
import { refreshSocialAnalyticsAction } from "@/lib/actions/social";

const PANEL_KEYS = [0, 1];
const METRIC_KEYS = [0, 1, 2, 3];
const POST_ROW_KEYS = [0, 1, 2];

function AnalyticsSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-hidden>
      {PANEL_KEYS.map((key) => (
        <Panel key={key} className="space-y-4 p-4">
          <Skeleton className="h-5 w-40" />
          <div className="grid grid-cols-2 gap-2">
            {METRIC_KEYS.map((cell) => (
              <div key={cell} className="space-y-1.5 border-l border-line-soft pl-2.5">
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="h-6 w-20" />
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-line-soft pt-3">
            <Skeleton className="h-3 w-16" />
            {POST_ROW_KEYS.map((row) => <Skeleton key={row} className="h-4 w-full" />)}
          </div>
          <div className="space-y-2 border-t border-line-soft pt-3">
            <Skeleton className="h-3 w-24" />
            {METRIC_KEYS.map((row) => <Skeleton key={row} className="h-4 w-full" />)}
          </div>
        </Panel>
      ))}
    </div>
  );
}

export function SocialAnalyticsSection({ canRefresh, children }: { canRefresh: boolean; children: React.ReactNode }) {
  const [pending, startTransition] = useTransition();

  return (
    <section aria-label="Analytics" aria-busy={pending}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="text-12 text-ink/55">Metrics stay separate by platform</div>
        {canRefresh && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => startTransition(async () => { await refreshSocialAnalyticsAction(); })}
          >
            {pending ? "Refreshing…" : "Refresh analytics"}
          </Button>
        )}
      </div>
      {pending ? <AnalyticsSkeleton /> : children}
    </section>
  );
}
