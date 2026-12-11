import Image from "next/image";
import { cn } from "@/lib/utils/cn";
import { collabImpact, type CollabImpactRow } from "@/lib/helpers/collab-stats";
import { fmtDate } from "@/lib/utils/format-date";
import type { SocialCollabPost, SocialInsightRow } from "@/models/social";

function formatCount(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}

function Signed({ value, suffix = "" }: { value: number; suffix?: string }) {
  return <span className={cn("font-semibold", value >= 0 ? "text-accent-700" : "text-error")}>{value >= 0 ? "+" : "−"}{formatCount(Math.abs(Math.round(value)))}{suffix}</span>;
}

function CollabRow({ row }: { row: CollabImpactRow }) {
  const { post } = row;
  const counts = [
    ["Likes", post.likes],
    ["Comments", post.comments],
    ["Shares", post.shares],
    ["Saves", post.saves],
    ["Views", post.views],
  ] as const;

  return (
    <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 border-t border-line-soft py-2 text-ink hover:text-accent-700">
      <span className="relative size-14 shrink-0 overflow-hidden bg-muted">
        {post.thumbnail ? <Image src={post.thumbnail} alt="" fill sizes="56px" unoptimized referrerPolicy="no-referrer" className="object-cover" /> : null}
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-center justify-between gap-3 text-12">
          <span className="min-w-0 truncate">{post.caption || "Untitled post"}</span>
          <span className="shrink-0 tabular-nums">{formatCount(row.interactions)} total</span>
        </span>
        <span className="flex flex-wrap gap-x-3 text-11 tabular-nums text-ink/60">
          {post.owner ? <span>By @{post.owner}</span> : null}
          <span>Posted {fmtDate(post.createdAt.slice(0, 10))}</span>
          {counts.map(([label, value]) => (value === null ? null : <span key={label}>{label} {formatCount(value)}</span>))}
        </span>
        <span className="flex flex-wrap gap-x-3 text-11 tabular-nums text-ink/60">
          <span>Account reach, 3 days after: {row.reachLift === null ? "—" : <Signed value={row.reachLift} suffix="%" />}</span>
          <span>Followers, 3+ days after: {row.followerChange === null ? "—" : <Signed value={row.followerChange} />}</span>
        </span>
      </span>
    </a>
  );
}

export function CollabPosts({ posts, rows }: { posts: SocialCollabPost[]; rows: SocialInsightRow[] }) {
  const impact = collabImpact(posts, rows);
  const lifts = impact.flatMap((row) => (row.reachLift === null ? [] : [row.reachLift]));
  const averageLift = lifts.length ? lifts.reduce((sum, value) => sum + value, 0) / lifts.length : null;

  return (
    <div className="mt-4 border-t border-line-soft pt-3">
      <div className="mb-2 flex items-baseline justify-between gap-3 text-11 font-semibold text-ink/70">
        <span>Collaboration posts (by other accounts)</span>
        <span className="font-normal text-ink/50">
          {averageLift === null ? "no reach data around these posts" : <>avg reach after collab <Signed value={averageLift} suffix="%" /></>}
        </span>
      </div>
      {impact.length ? impact.slice(0, 5).map((row) => <CollabRow key={row.post.id} row={row} />) : (
        <p className="text-11 text-ink/50">No accepted collaboration posts from other accounts yet.</p>
      )}
      <p className="mt-2 text-10 text-ink/45">Reach compares the post day and the next 2 days with days without a collab post. Account reach is shown, not the post&apos;s own reach, which Meta does not give to collaborators.</p>
    </div>
  );
}
