import { addDays } from "@/lib/utils/date-math";
import type { SocialCollabPost, SocialInsightRow } from "@/models/social";

// Days after a collab post (post day included) whose account reach counts as the post's effect.
const EFFECT_DAYS = 2;
// Days to wait after a post before a follower snapshot counts as "after".
const FOLLOWER_LAG_DAYS = 3;

export interface CollabImpactRow {
  post: SocialCollabPost;
  interactions: number;
  reachLift: number | null;
  followerChange: number | null;
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function postInteractions(post: SocialCollabPost): number {
  return (post.likes ?? 0) + (post.comments ?? 0) + (post.shares ?? 0) + (post.saves ?? 0);
}

function postDay(post: SocialCollabPost): string {
  return post.createdAt.slice(0, 10);
}

function windowDays(day: string): string[] {
  return Array.from({ length: EFFECT_DAYS + 1 }, (_, offset) => addDays(day, offset));
}

// Compares account reach right after each collab post with reach on days no collab post touched.
export function collabImpact(posts: SocialCollabPost[], rows: SocialInsightRow[]): CollabImpactRow[] {
  const reachByDay = new Map<string, number>();
  for (const row of rows) if (row.reach !== null) reachByDay.set(row.day, row.reach);
  const snapshots = rows.filter((row) => row.followers !== null).sort((left, right) => left.day.localeCompare(right.day));

  const dated = posts.filter((post) => post.createdAt);
  const collabDays = new Set(dated.flatMap((post) => windowDays(postDay(post))));
  const baseline = mean([...reachByDay].filter(([day]) => !collabDays.has(day)).map(([, reach]) => reach));

  return dated.map((post) => {
    const day = postDay(post);
    const windowReach = mean(windowDays(day).flatMap((d) => (reachByDay.has(d) ? [reachByDay.get(d) as number] : [])));
    const before = [...snapshots].reverse().find((row) => row.day <= day);
    const after = snapshots.find((row) => row.day >= addDays(day, FOLLOWER_LAG_DAYS));
    return {
      post,
      interactions: postInteractions(post),
      reachLift: windowReach !== null && baseline ? ((windowReach - baseline) / baseline) * 100 : null,
      followerChange: before && after ? (after.followers as number) - (before.followers as number) : null,
    };
  });
}
