import "server-only";

import { graphRead, MetaMetricUnavailableError } from "@/lib/social/analytics";
import { MetaReauthenticationRequiredError } from "@/lib/social/meta";
import type { SocialPostMetric } from "@/models/social";

interface MetricSpec {
  name: string;
  label: string;
  unit: SocialPostMetric["unit"];
  // Meta reports watch time in milliseconds.
  divisor?: number;
}

const METRICS: Record<"facebook" | "instagram", MetricSpec[]> = {
  instagram: [
    { name: "views", label: "Views", unit: "count" },
    { name: "reach", label: "Reach", unit: "count" },
    { name: "likes", label: "Likes", unit: "count" },
    { name: "comments", label: "Comments", unit: "count" },
    { name: "shares", label: "Shares", unit: "count" },
    { name: "saved", label: "Saves", unit: "count" },
    { name: "total_interactions", label: "Interactions", unit: "count" },
    { name: "profile_visits", label: "Profile visits", unit: "count" },
    { name: "follows", label: "Follows from post", unit: "count" },
    { name: "ig_reels_avg_watch_time", label: "Avg watch time", unit: "seconds", divisor: 1000 },
    { name: "ig_reels_video_view_total_time", label: "Total watch time", unit: "seconds", divisor: 1000 },
  ],
  facebook: [
    { name: "post_media_view", label: "Views", unit: "count" },
    { name: "post_total_media_view_unique", label: "Reach", unit: "count" },
    { name: "post_clicks", label: "Clicks", unit: "count" },
    { name: "post_video_avg_time_watched", label: "Avg watch time", unit: "seconds", divisor: 1000 },
    { name: "post_video_view_time", label: "Total watch time", unit: "seconds", divisor: 1000 },
  ],
};

interface InsightResponse {
  data?: { values?: { value?: unknown }[]; total_value?: { value?: unknown } }[];
}

async function readPostMetric(
  postId: string,
  spec: MetricSpec,
  platform: "facebook" | "instagram",
  token: string,
): Promise<SocialPostMetric | null> {
  const params = new URLSearchParams({ metric: spec.name });
  if (platform === "facebook") params.set("period", "lifetime");
  try {
    const result = await graphRead<InsightResponse>(`${postId}/insights`, params, token);
    const entry = result.data?.[0];
    const value = entry?.total_value?.value ?? entry?.values?.[0]?.value;
    if (typeof value !== "number") return null;
    return { label: spec.label, value: value / (spec.divisor ?? 1), unit: spec.unit };
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) throw error;
    // Each metric only exists for some post types, so unsupported ones are skipped.
    if (error instanceof MetaMetricUnavailableError) return null;
    throw error;
  }
}

export async function readPostInsights(
  platform: "facebook" | "instagram",
  postId: string,
  token: string,
): Promise<SocialPostMetric[]> {
  const results = await Promise.all(METRICS[platform].map((spec) => readPostMetric(postId, spec, platform, token)));
  return results.flatMap((metric) => (metric ? [metric] : []));
}
