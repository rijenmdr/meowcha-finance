import "server-only";

import { getSupabase } from "@/lib/supabase/server";
import { decryptSocialToken } from "@/lib/social/token-crypto";
import { isMetaConfigured, type MetaPageAsset } from "@/lib/social/meta";
import type { SocialInsightRow } from "@/models/social";
import type { SocialPlatform } from "@/enums/social-platform";

async function getConnection() {
  const { data, error } = await getSupabase()
    .from("social_connections")
    .select("page_id, page_name, instagram_account_id, instagram_username, status, connected_at")
    .eq("id", "meta")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function getSocialConnectionsPage() {
  const connection = await getConnection();

  let pageChoices: Pick<MetaPageAsset, "id" | "name" | "instagram_business_account">[] = [];
  // Read the pending attempt even when a connection exists, so Reconnect can pick a page again.
  const { data: attempt, error: attemptError } = await getSupabase()
    .from("social_oauth_attempts")
    .select("payload_encrypted, expires_at")
    .eq("id", "meta")
    .maybeSingle();
  if (attemptError) throw new Error(attemptError.message);

  if (attempt && new Date(attempt.expires_at).getTime() > Date.now()) {
    const assets = JSON.parse(decryptSocialToken(attempt.payload_encrypted)) as MetaPageAsset[];
    pageChoices = assets.map(({ id, name, instagram_business_account }) => ({ id, name, instagram_business_account }));
  }

  return { meta: { configured: isMetaConfigured(), connection, pageChoices } };
}

export async function getSocialInboxPage(options: { status?: string; platform?: SocialPlatform; conversationId?: string } = {}) {
  const supabase = getSupabase();
  const connection = await getConnection();

  let conversations: {
    id: string;
    platform: SocialPlatform;
    participant_id: string;
    participant_name: string;
    participant_avatar_url: string | null;
    last_message_at: string;
    last_customer_message_at: string | null;
    unread_count: number;
    status: "unread" | "read" | "resolved";
    reply_window_open: boolean;
  }[] = [];
  let messages: { id: string; body: string | null; direction: "inbound" | "outbound"; sent_at: string; deleted_at: string | null }[] = [];

  if (connection) {
    let conversationQuery = supabase
      .from("social_conversations")
      .select("id, platform, participant_id, participant_name, participant_avatar_url, last_message_at, last_customer_message_at, unread_count, status")
      .order("last_message_at", { ascending: false })
      .limit(200);
    if (options.status === "unread") conversationQuery = conversationQuery.gt("unread_count", 0);
    if (options.status === "resolved") conversationQuery = conversationQuery.eq("status", "resolved");
    if (options.platform) conversationQuery = conversationQuery.eq("platform", options.platform);
    const { data: conversationRows, error: conversationsError } = await conversationQuery;
    if (conversationsError) throw new Error(conversationsError.message);
    const now = Date.now();
    conversations = (conversationRows ?? []).map((conversation) => ({
      ...conversation,
      reply_window_open: Boolean(
        conversation.last_customer_message_at &&
          now - new Date(conversation.last_customer_message_at).getTime() <= 24 * 60 * 60 * 1000,
      ),
    }));

    if (options.conversationId && conversations.some((item) => item.id === options.conversationId)) {
      const { data: messageRows, error: messagesError } = await supabase
        .from("social_messages")
        .select("id, body, direction, sent_at, deleted_at")
        .eq("conversation_id", options.conversationId)
        .order("sent_at", { ascending: false })
        .limit(60);
      if (messagesError) throw new Error(messagesError.message);
      messages = (messageRows ?? []).reverse();
    }
  }

  return { connection, conversations, messages };
}

export async function getSocialAnalyticsPage() {
  const connection = await getConnection();

  let insights: SocialInsightRow[] = [];
  if (connection) {
    const { data, error } = await getSupabase()
      .from("social_daily_insights")
      .select("platform, day, followers, reach, impressions, engagement, top_posts, collab_stats")
      .order("day", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    insights = (data ?? []).reverse();
  }

  return { connection, insights };
}

export async function hasSocialConnection(): Promise<boolean> {
  return (await getConnection()) !== null;
}

export async function getSocialUnreadCount(): Promise<number> {
  const { count, error } = await getSupabase()
    .from("social_conversations")
    .select("id", { count: "exact", head: true })
    .gt("unread_count", 0);
  if (error) throw new Error(error.message);
  return count ?? 0;
}