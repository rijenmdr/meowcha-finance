import Image from "next/image";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Panel } from "@/components/shared/panel";
import { SocialAnalyticsSection } from "./social-analytics-section";
import { CollabPosts } from "./collab-posts";
import { PostInsightsDialog } from "./post-insights-dialog";
import type { getSocialAnalyticsPage } from "@/lib/queries/social";
import { fmtDate } from "@/lib/utils/format-date";

type SocialAnalyticsData = Awaited<ReturnType<typeof getSocialAnalyticsPage>>;

function formatCount(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}

function Count({ value }: { value: number | null }) {
  return <span>{value === null ? "—" : formatCount(value)}</span>;
}

export function SocialAnalyticsContainer({ data }: { data: SocialAnalyticsData }) {
  const latestFacebook = [...data.insights].reverse().find((row) => row.platform === "facebook");
  const latestInstagram = [...data.insights].reverse().find((row) => row.platform === "instagram");

  return (
    <SocialAnalyticsSection canRefresh={data.connection?.status === "connected"}>
      {!data.connection ? (
        <Panel className="p-4 text-13 text-ink/55">
          Connect a social account to collect metrics. <Link href="/social/connections" className="text-accent-700 underline">Go to connections</Link>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {([
            ["Facebook Page", "facebook", latestFacebook, "Views"],
            [`Instagram${data.connection.instagram_username ? ` @${data.connection.instagram_username}` : ""}`, "instagram", latestInstagram, "Views"],
          ] as const).map(([label, platform, latest, impressionLabel]) => (
            <Panel key={platform} className="p-4">
              <div className="mb-3 flex items-baseline justify-between gap-3"><h3 className="font-condensed text-17 font-semibold">{label}</h3>{latest && <span className="text-10 text-ink/50">{fmtDate(latest.day)}</span>}</div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { metric: "Followers", value: latest?.followers ?? null },
                  { metric: "Reach", value: latest?.reach ?? null },
                  { metric: impressionLabel, value: latest?.impressions ?? null },
                  { metric: "Engagement", value: latest?.engagement ?? null },
                ].map(({ metric, value }) => (
                  <div key={metric} className="border-l border-line-soft pl-2.5"><div className="text-10 text-ink/55">{metric}</div><div className="font-condensed text-20 font-semibold"><Count value={value} /></div></div>
                ))}
              </div>
              <div className="mt-4 border-t border-line-soft pt-3">
                <div className="mb-2 flex items-baseline justify-between text-11 font-semibold text-ink/70"><span>Top posts</span><span className="font-normal text-ink/50">by total interactions</span></div>
                {latest?.top_posts.length ? latest.top_posts.map((post) => (
                  <div key={post.id} className="flex items-center gap-2 border-t border-line-soft">
                  <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-3 py-2 text-ink hover:text-accent-700">
                    <span className="relative size-14 shrink-0 overflow-hidden bg-muted">
                      {post.thumbnail ? (
                        // Unoptimized: signed Meta CDN URLs expire and would otherwise need a proxy allowlist.
                        <Image src={post.thumbnail} alt="" fill sizes="56px" unoptimized referrerPolicy="no-referrer" className="object-cover" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-center justify-between gap-3 text-12">
                        <span className="min-w-0 truncate">{post.caption || "Untitled post"}</span>
                        <span className="shrink-0 tabular-nums">{formatCount(post.interactions)} total</span>
                      </span>
                      <span className="flex flex-wrap gap-x-3 text-11 tabular-nums text-ink/60">
                        {post.likes !== undefined ? <span>{platform === "facebook" ? "Reactions" : "Likes"} {formatCount(post.likes)}</span> : null}
                        {post.comments !== undefined ? <span>Comments {formatCount(post.comments)}</span> : null}
                        {typeof post.shares === "number" ? <span>Shares {formatCount(post.shares)}</span> : null}
                        {post.createdAt ? <span>Posted {fmtDate(post.createdAt.slice(0, 10))}</span> : null}
                      </span>
                    </span>
                  </a>
                  <PostInsightsDialog platform={platform} post={post} />
                  </div>
                )) : <p className="text-11 text-ink/50">No eligible posts returned.</p>}
              </div>
              {Array.isArray(latest?.collab_stats) ? <CollabPosts posts={latest.collab_stats} rows={data.insights.filter((row) => row.platform === platform)} /> : null}
              <div className="mt-4 border-t border-line-soft pt-3">
                <div className="mb-2 text-11 font-semibold text-ink/70">30-day history</div>
                <div className="max-h-52 overflow-y-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead className="pl-0">Day</TableHead><TableHead>Followers</TableHead><TableHead>Reach</TableHead><TableHead>{impressionLabel}</TableHead><TableHead className="pr-0">Engagement</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {data.insights.filter((row) => row.platform === platform).slice(-30).reverse().map((row) => (
                        <TableRow key={row.day}><TableCell className="pl-0">{fmtDate(row.day)}</TableCell><TableCell><Count value={row.followers} /></TableCell><TableCell><Count value={row.reach} /></TableCell><TableCell><Count value={row.impressions} /></TableCell><TableCell className="pr-0"><Count value={row.engagement} /></TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
      {data.connection && data.insights.length === 0 && <p className="mt-2 text-12 text-ink/55">No analytics have been collected yet. Meta availability depends on account permissions and metric eligibility.</p>}
    </SocialAnalyticsSection>
  );
}
