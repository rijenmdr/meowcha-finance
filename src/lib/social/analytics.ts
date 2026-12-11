import "server-only";

import { getSupabase } from "@/lib/supabase/server";
import { decryptSocialToken } from "@/lib/social/token-crypto";
import { todayISO } from "@/lib/utils/date-math";
import { MetaReauthenticationRequiredError } from "@/lib/social/meta";

interface MetricValue {
  value?: number;
  end_time?: string;
}

interface MetaMetric {
  name: string;
  values?: MetricValue[];
  total_value?: { value?: number };
}

interface TopPost {
  id: string;
  caption: string;
  permalink: string;
  interactions: number;
  likes: number;
  comments: number;
  shares: number | null;
  thumbnail: string;
  createdAt: string;
}

interface CollabPost {
  id: string;
  caption: string;
  permalink: string;
  thumbnail: string;
  owner: string;
  createdAt: string;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  views: number | null;
}

interface DailyRow {
  platform: "facebook" | "instagram";
  day: string;
  followers: number | null;
  reach: number | null;
  impressions: number | null;
  engagement: number | null;
  top_posts: TopPost[];
  collab_stats: CollabPost[] | null;
}

export class MetaMetricUnavailableError extends Error {}

const apiVersion = process.env.META_GRAPH_API_VERSION ?? "v27.0";

export async function graphRead<T>(path: string, params: URLSearchParams, token: string): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path}`);
  url.search = params.toString();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorCode = result && typeof result === "object" && "error" in result
      ? (result as { error?: { code?: number } }).error?.code
      : undefined;
    if (errorCode === 190) throw new MetaReauthenticationRequiredError();
    throw new MetaMetricUnavailableError("Meta metric unavailable");
  }
  return result as T;
}

function valueRows(metrics: MetaMetric[], metricName: string, fallbackDay: string): Map<string, number> {
  const metric = metrics.find((item) => item.name === metricName);
  const values = new Map<string, number>();
  for (const point of metric?.values ?? []) {
    if (typeof point.value !== "number") continue;
    const day = point.end_time?.slice(0, 10) ?? fallbackDay;
    values.set(day, point.value);
  }
  if (metric?.total_value && typeof metric.total_value.value === "number") {
    values.set(fallbackDay, metric.total_value.value);
  }
  return values;
}

function ensureDay(rows: Map<string, DailyRow>, platform: DailyRow["platform"], day: string): DailyRow {
  let row = rows.get(day);
  if (!row) {
    row = { platform, day, followers: null, reach: null, impressions: null, engagement: null, top_posts: [], collab_stats: null };
    rows.set(day, row);
  }
  return row;
}

async function readMetric(
  accountId: string,
  metric: string,
  platform: DailyRow["platform"],
  since: number,
  until: number,
  token: string,
): Promise<MetaMetric[]> {
  const params = new URLSearchParams({ metric, period: "day", since: String(since), until: String(until) });
  if (platform === "instagram") params.set("metric_type", metric === "reach" ? "time_series" : "total_value");
  try {
    const result = await graphRead<{ data?: MetaMetric[] }>(`${accountId}/insights`, params, token);
    return result.data ?? [];
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) throw error;
    if (error instanceof MetaMetricUnavailableError) return [];
    throw error;
  }
}

async function readFollowers(accountId: string, token: string): Promise<number | null> {
  try {
    const result = await graphRead<{ followers_count?: number }>(
      accountId,
      new URLSearchParams({ fields: "followers_count" }),
      token,
    );
    return typeof result.followers_count === "number" ? result.followers_count : null;
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) throw error;
    if (error instanceof MetaMetricUnavailableError) return null;
    throw error;
  }
}

// Only Meta CDN images are stored, since the URL is rendered in the browser.
const IMAGE_HOST = /(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com)$/;
const PERMALINK_HOST = /(^|\.)(instagram|facebook)\.com$/;

function safeImageUrl(value: unknown): string {
  try {
    const parsed = new URL(String(value ?? ""));
    return parsed.protocol === "https:" && IMAGE_HOST.test(parsed.hostname) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

async function readRecentPosts(
  platform: DailyRow["platform"],
  accountId: string,
  token: string,
): Promise<TopPost[]> {
  try {
    const fields = platform === "instagram"
      ? "id,caption,permalink,timestamp,like_count,comments_count,media_type,media_url,thumbnail_url"
      : "id,message,story,permalink_url,created_time,full_picture,reactions.summary(true).limit(0),comments.summary(true).limit(0),shares";
    const result = await graphRead<{ data?: Record<string, unknown>[] }>(
      platform === "instagram" ? `${accountId}/media` : `${accountId}/posts`,
      new URLSearchParams({ fields, limit: "25" }),
      token,
    );
    const posts = (result.data ?? [])
      .map((post) => {
        const rawLink = String(post.permalink ?? post.permalink_url ?? "");
        const permalink = rawLink.startsWith("/") ? `https://www.facebook.com${rawLink}` : rawLink;
        let safePermalink = "";
        try {
          const parsed = new URL(permalink);
          if (parsed.protocol === "https:" && PERMALINK_HOST.test(parsed.hostname)) {
            safePermalink = parsed.toString();
          }
        } catch {
          safePermalink = "";
        }
        const likes = Number(post.like_count ?? (post.reactions as { summary?: { total_count?: number } } | undefined)?.summary?.total_count ?? 0);
        const comments = Number(post.comments_count ?? (post.comments as { summary?: { total_count?: number } } | undefined)?.summary?.total_count ?? 0);
        const shares = platform === "facebook" ? Number((post.shares as { count?: number } | undefined)?.count ?? 0) : null;
        return {
          id: String(post.id ?? ""),
          caption: String(post.caption ?? post.message ?? post.story ?? "").slice(0, 180),
          permalink: safePermalink,
          interactions: likes + comments + (shares ?? 0),
          likes,
          comments,
          shares,
          thumbnail: safeImageUrl(post.thumbnail_url ?? post.media_url ?? post.full_picture),
          createdAt: String(post.timestamp ?? post.created_time ?? ""),
        };
      })
      .filter((post) => post.id && post.permalink);
    return posts;
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) throw error;
    if (error instanceof MetaMetricUnavailableError) return [];
    throw error;
  }
}

async function readOptional<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof MetaMetricUnavailableError) return fallback;
    throw error;
  }
}

function topByInteractions(posts: TopPost[], count: number): TopPost[] {
  return [...posts].sort((left, right) => right.interactions - left.interactions).slice(0, count);
}

function countOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

// Posts other accounts own where we accepted the collaboration; the owner may hide some counts, hence the nulls.
async function readCollaborativeMedia(accountId: string, token: string): Promise<CollabPost[]> {
  const fields = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,username,like_count,comments_count,total_like_count,total_comments_count,shares_count,saved_count,total_views_count";
  const result = await readOptional(
    () => graphRead<{ data?: Record<string, unknown>[] }>(`${accountId}/collaborative_media`, new URLSearchParams({ fields, limit: "25" }), token),
    { data: [] },
  );
  return (result.data ?? []).flatMap((media) => {
    let permalink = "";
    try {
      const parsed = new URL(String(media.permalink ?? ""));
      if (parsed.protocol === "https:" && PERMALINK_HOST.test(parsed.hostname)) permalink = parsed.toString();
    } catch {
      permalink = "";
    }
    if (!media.id || !permalink) return [];
    return [{
      id: String(media.id),
      caption: String(media.caption ?? "").slice(0, 180),
      permalink,
      thumbnail: safeImageUrl(media.thumbnail_url ?? media.media_url),
      owner: String(media.username ?? ""),
      createdAt: String(media.timestamp ?? ""),
      likes: countOrNull(media.total_like_count) ?? countOrNull(media.like_count),
      comments: countOrNull(media.total_comments_count) ?? countOrNull(media.comments_count),
      shares: countOrNull(media.shares_count),
      saves: countOrNull(media.saved_count),
      views: countOrNull(media.total_views_count),
    }];
  });
}

async function collectPlatform(
  platform: DailyRow["platform"],
  accountId: string,
  connectionDate: string,
  token: string,
): Promise<DailyRow[]> {
  const today = todayISO();
  const start = new Date(`${connectionDate}T00:00:00Z`).getTime();
  const since = Math.floor(Math.max(start, Date.now() - 29 * 86400000) / 1000);
  const until = Math.floor(Date.now() / 1000);
  const metrics = platform === "instagram"
    ? ["reach", "views", "total_interactions"]
    : ["page_total_media_view_unique", "page_media_view", "page_post_engagements"];
  const rows = new Map<string, DailyRow>();

  const [metricResults, followers, posts, collabPosts] = await Promise.all([
    Promise.all(metrics.map((metricName) => readMetric(accountId, metricName, platform, since, until, token))),
    readFollowers(accountId, token),
    readRecentPosts(platform, accountId, token),
    platform === "instagram" ? readCollaborativeMedia(accountId, token) : Promise.resolve(null),
  ]);

  metrics.forEach((metricName, index) => {
    for (const [day, value] of valueRows(metricResults[index], metricName, today)) {
      const row = ensureDay(rows, platform, day);
      if (metricName === "reach" || metricName === "page_total_media_view_unique") row.reach = value;
      if (metricName === "views" || metricName === "page_media_view") row.impressions = value;
      if (metricName === "total_interactions" || metricName === "page_post_engagements") row.engagement = value;
    }
  });

  const todayRow = ensureDay(rows, platform, today);
  todayRow.followers = followers;
  todayRow.top_posts = topByInteractions(posts, 5);
  todayRow.collab_stats = collabPosts;
  return [...rows.values()];
}

export async function syncMetaAnalytics(): Promise<void> {
  const supabase = getSupabase();
  const { data: connection, error } = await supabase
    .from("social_connections")
    .select("page_id, instagram_account_id, access_token_encrypted, status, connected_at")
    .eq("id", "meta")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!connection || connection.status !== "connected" || !connection.instagram_account_id) {
    throw new Error("Connect Meta before syncing analytics");
  }

  const token = decryptSocialToken(connection.access_token_encrypted);
  const connectedOn = connection.connected_at.slice(0, 10);
  let rows: DailyRow[];
  try {
    rows = await Promise.all([
      collectPlatform("facebook", connection.page_id, connectedOn, token),
      collectPlatform("instagram", connection.instagram_account_id, connectedOn, token),
    ]).then((platformRows) => platformRows.flat());
  } catch (syncError) {
    if (syncError instanceof MetaReauthenticationRequiredError) {
      await supabase.from("social_connections").update({ status: "reconnect_required" }).eq("id", "meta");
    }
    throw syncError;
  }

  const { error: saveError } = await supabase.from("social_daily_insights").upsert(rows, { onConflict: "platform,day" });
  if (saveError) throw new Error(saveError.message);
  const { error: updateError } = await supabase
    .from("social_connections")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", "meta");
  if (updateError) throw new Error(updateError.message);
}