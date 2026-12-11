import "server-only";

import { getSupabase } from "@/lib/supabase/server";
import { decryptSocialToken } from "@/lib/social/token-crypto";
import { MetaReauthenticationRequiredError } from "@/lib/social/meta";

interface MetaParticipant {
  id?: string;
  name?: string;
}

interface MetaMessage {
  id?: string;
  message?: string;
  created_time?: string;
  from?: MetaParticipant;
  to?: { data?: MetaParticipant[] };
}

interface MetaConversation {
  id?: string;
  participants?: { data?: MetaParticipant[] };
  updated_time?: string;
}

interface MetaList<T> {
  data?: T[];
  paging?: { cursors?: { after?: string }; next?: string };
}

interface MetaProfile {
  name?: string;
  username?: string;
  profile_pic?: string;
}

const PAGE_SIZE = 25;
const MAX_CONVERSATIONS = 100;

const apiVersion = process.env.META_GRAPH_API_VERSION ?? "v27.0";

async function graphRead<T>(path: string, params: URLSearchParams, token: string): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path}`);
  url.search = params.toString();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = result && typeof result === "object" && "error" in result
      ? (result as { error?: { code?: number; message?: string } }).error
      : undefined;
    if (error?.code === 190) throw new MetaReauthenticationRequiredError();
    throw new Error(`Meta inbox history unavailable: ${error?.message ?? response.status}`);
  }
  return result as T;
}

function parseDate(value: string | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Profile fields are best effort: Meta withholds them for users who haven't granted access.
export async function refreshParticipantProfile(
  conversationId: string,
  platform: "facebook" | "instagram",
  participantId: string,
  pageAccessToken: string,
): Promise<void> {
  let profile: MetaProfile;
  try {
    profile = await graphRead<MetaProfile>(
      participantId,
      new URLSearchParams({ fields: platform === "instagram" ? "name,username,profile_pic" : "name,profile_pic" }),
      pageAccessToken,
    );
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) throw error;
    return;
  }

  const update: { participant_name?: string; participant_avatar_url?: string } = {};
  const name = profile.name ?? profile.username;
  if (name) update.participant_name = name;
  if (profile.profile_pic) update.participant_avatar_url = profile.profile_pic;
  if (!Object.keys(update).length) return;
  const { error } = await getSupabase().from("social_conversations").update(update).eq("id", conversationId);
  if (error) throw new Error(error.message);
}

async function listConversations(
  pageId: string,
  apiPlatform: "messenger" | "instagram",
  token: string,
  limit: number,
): Promise<MetaConversation[]> {
  const found: MetaConversation[] = [];
  let after: string | undefined;
  while (found.length < limit) {
    const params = new URLSearchParams({ platform: apiPlatform, fields: "id,participants,updated_time", limit: String(PAGE_SIZE) });
    if (after) params.set("after", after);
    const page = await graphRead<MetaList<MetaConversation>>(`${pageId}/conversations`, params, token);
    found.push(...(page.data ?? []));
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return found.slice(0, limit);
}

export async function importMetaInboxHistory(
  pageId: string,
  instagramAccountId: string,
  pageAccessToken: string,
  options: { conversationLimit?: number; markRead?: boolean } = {},
): Promise<void> {
  const supabase = getSupabase();
  const conversationLimit = Math.min(Math.max(options.conversationLimit ?? 50, 1), MAX_CONVERSATIONS);
  for (const [platform, accountId, apiPlatform] of [
    ["facebook", pageId, "messenger"],
    ["instagram", instagramAccountId, "instagram"],
  ] as const) {
    const conversations = await listConversations(pageId, apiPlatform, pageAccessToken, conversationLimit);

    for (const conversation of conversations) {
      if (!conversation.id) continue;
      const participants = conversation.participants?.data ?? [];
      const customer = participants.find((participant) => participant.id !== accountId);
      if (!customer?.id) continue;

      const messages = await graphRead<MetaList<MetaMessage>>(
        `${conversation.id}/messages`,
        new URLSearchParams({ fields: "id,message,created_time,from,to", limit: "20" }),
        pageAccessToken,
      );
      const orderedMessages = [...(messages.data ?? [])].sort((left, right) =>
        (parseDate(left.created_time) ?? "").localeCompare(parseDate(right.created_time) ?? ""),
      );
      const localConversationId = `${platform}:${accountId}:${customer.id}`;

      for (const message of orderedMessages) {
        if (!message.id || !message.from?.id) continue;
        const isOutbound = message.from.id === accountId;
        const sentAt = parseDate(message.created_time);
        if (!sentAt) continue;
        const { error } = await supabase.rpc("ingest_social_message", {
          p_conversation_id: localConversationId,
          p_platform: platform,
          p_account_id: accountId,
          p_participant_id: customer.id,
          p_external_message_id: message.id,
          p_body: message.message ?? null,
          p_direction: isOutbound ? "outbound" : "inbound",
          p_sent_at: sentAt,
          p_deleted: false,
        });
        if (error) throw new Error(error.message);
      }

      if (options.markRead) {
        const { error: conversationError } = await supabase
          .from("social_conversations")
          .update({ status: "read", unread_count: 0 })
          .eq("id", localConversationId);
        if (conversationError) throw new Error(conversationError.message);
      }

      if (customer.name) {
        await supabase.from("social_conversations").update({ participant_name: customer.name }).eq("id", localConversationId);
      }
      await refreshParticipantProfile(localConversationId, platform, customer.id, pageAccessToken);
    }
  }
}

export async function syncMetaInbox(): Promise<void> {
  const supabase = getSupabase();
  const { data: connection, error } = await supabase
    .from("social_connections")
    .select("page_id, instagram_account_id, access_token_encrypted, status")
    .eq("id", "meta")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!connection || connection.status !== "connected" || !connection.instagram_account_id) {
    throw new Error("Connect Meta before syncing messages");
  }

  try {
    await importMetaInboxHistory(
      connection.page_id,
      connection.instagram_account_id,
      decryptSocialToken(connection.access_token_encrypted),
      { conversationLimit: 30 },
    );
  } catch (syncError) {
    if (syncError instanceof MetaReauthenticationRequiredError) {
      await supabase.from("social_connections").update({ status: "reconnect_required" }).eq("id", "meta");
    }
    throw syncError;
  }
}