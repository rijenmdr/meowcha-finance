"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getSocialPostInsightsAction } from "@/lib/actions/social";
import { fmtDate } from "@/lib/utils/format-date";
import type { SocialPost, SocialPostInsightsResult, SocialPostMetric } from "@/models/social";

const SKELETON_KEYS = [0, 1, 2, 3, 4, 5];

function formatMetric({ value, unit }: SocialPostMetric) {
  if (unit === "seconds") return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value)}s`;
  return new Intl.NumberFormat("en-IN").format(value);
}

function MetricGrid({ metrics }: { metrics: SocialPostMetric[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
      {metrics.map((metric) => (
        <div key={metric.label} className="border-l border-line-soft pl-2.5">
          <div className="text-10 text-ink/55">{metric.label}</div>
          <div className="font-condensed text-20 font-semibold tabular-nums">{formatMetric(metric)}</div>
        </div>
      ))}
    </div>
  );
}

export function PostInsightsDialog({ platform, post }: { platform: "facebook" | "instagram"; post: SocialPost }) {
  const [result, setResult] = useState<SocialPostInsightsResult | null>(null);
  const [pending, startTransition] = useTransition();

  function load() {
    setResult(null);
    startTransition(async () => {
      setResult(await getSocialPostInsightsAction(platform, post.id));
    });
  }

  const published: SocialPostMetric[] = [
    ...(post.likes !== undefined ? [{ label: platform === "facebook" ? "Reactions" : "Likes", value: post.likes, unit: "count" as const }] : []),
    ...(post.comments !== undefined ? [{ label: "Comments", value: post.comments, unit: "count" as const }] : []),
    ...(typeof post.shares === "number" ? [{ label: "Shares", value: post.shares, unit: "count" as const }] : []),
  ];

  return (
    <Dialog onOpenChange={(open) => { if (open) load(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="icon-sm" aria-label="View post insights" className="shrink-0">
          <ChartNoAxesColumnIcon strokeWidth={1.5} />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Post insights</DialogTitle>
          <DialogDescription>
            {platform === "facebook" ? "Facebook" : "Instagram"}{post.createdAt ? ` · Posted ${fmtDate(post.createdAt.slice(0, 10))}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-start gap-3">
          <span className="relative size-16 shrink-0 overflow-hidden bg-muted">
            {post.thumbnail ? <Image src={post.thumbnail} alt="" fill sizes="64px" unoptimized referrerPolicy="no-referrer" className="object-cover" /> : null}
          </span>
          <p className="line-clamp-4 min-w-0 text-13 text-ink/80">{post.caption || "Untitled post"}</p>
        </div>

        {published.length > 0 && <MetricGrid metrics={published} />}

        <div className="space-y-2 border-t border-line-soft pt-3">
          <div className="text-11 font-semibold text-ink/70">Meta insights</div>
          {pending || !result ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-hidden>
              {SKELETON_KEYS.map((key) => <Skeleton key={key} className="h-9 w-full" />)}
            </div>
          ) : !result.metrics ? (
            <p role="alert" className="text-12 text-error">{result.error}</p>
          ) : result.metrics.length ? (
            <MetricGrid metrics={result.metrics} />
          ) : (
            <p className="text-12 text-ink/55">Meta returned no insights for this post.</p>
          )}
        </div>

        <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="text-12 text-accent-700 hover:underline">Open post</a>
      </DialogContent>
    </Dialog>
  );
}
