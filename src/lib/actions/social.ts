"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/server";
import { decryptSocialToken, encryptSocialToken } from "@/lib/social/token-crypto";
import { MetaReauthenticationRequiredError, sendMetaTextReply, subscribeMetaPage, type MetaPageAsset } from "@/lib/social/meta";
import { syncMetaAnalytics } from "@/lib/social/analytics";
import { readPostInsights } from "@/lib/social/post-insights";
import { importMetaInboxHistory, syncMetaInbox } from "@/lib/social/inbox-sync";
import type { SocialPostInsightsResult } from "@/models/social";

export async function selectMetaPageAction(formData: FormData): Promise<void> {
  await requireSession();
  const pageId = formData.get("pageId");
  if (typeof pageId !== "string" || !/^\d{5,30}$/.test(pageId)) {
    throw new Error("Choose a valid Meta Page");
  }

  const supabase = getSupabase();
  const { data: attempt, error: attemptError } = await supabase
    .from("social_oauth_attempts")
    .select("payload_encrypted, expires_at")
    .eq("id", "meta")
    .maybeSingle();
  if (attemptError) throw new Error(attemptError.message);
  if (!attempt || new Date(attempt.expires_at).getTime() <= Date.now()) {
    throw new Error("Meta connection expired. Connect again.");
  }

  const pages = JSON.parse(decryptSocialToken(attempt.payload_encrypted)) as MetaPageAsset[];
  const page = pages.find((candidate) => candidate.id === pageId && candidate.instagram_business_account?.id);
  if (!page?.instagram_business_account) throw new Error("That Page is not available for this connection");

  const { error: saveError } = await supabase.from("social_connections").upsert(
    {
      id: "meta",
      page_id: page.id,
      page_name: page.name,
      instagram_account_id: page.instagram_business_account.id,
      instagram_username: page.instagram_business_account.username ?? null,
      access_token_encrypted: encryptSocialToken(page.access_token),
      status: "connected",
    },
    { onConflict: "id" },
  );
  if (saveError) throw new Error(saveError.message);

  const { error: deleteError } = await supabase.from("social_oauth_attempts").delete().eq("id", "meta");
  if (deleteError) throw new Error(deleteError.message);
  try {
    await subscribeMetaPage(page.id, page.access_token);
    await importMetaInboxHistory(page.id, page.instagram_business_account.id, page.access_token, { markRead: true });
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) {
      await supabase.from("social_connections").update({ status: "reconnect_required" }).eq("id", "meta");
    }
    console.error("Meta inbox setup failed", error);
  }
  refresh();
}

export async function disconnectMetaAction(): Promise<void> {
  await requireSession();
  const supabase = getSupabase();
  const { error: conversationsError } = await supabase.from("social_conversations").delete().neq("id", "");
  if (conversationsError) throw new Error(conversationsError.message);

  const { error: connectionError } = await supabase.from("social_connections").delete().eq("id", "meta");
  if (connectionError) throw new Error(connectionError.message);

  const { error: attemptError } = await supabase.from("social_oauth_attempts").delete().eq("id", "meta");
  if (attemptError) throw new Error(attemptError.message);
  refresh();
}

export async function updateSocialConversationAction(formData: FormData): Promise<void> {
  await requireSession();
  const conversationId = formData.get("conversationId");
  const status = formData.get("status");
  if (typeof conversationId !== "string" || conversationId.length > 200) throw new Error("Invalid conversation");
  if (status !== "read" && status !== "resolved") throw new Error("Invalid conversation status");

  const { error } = await getSupabase()
    .from("social_conversations")
    .update({ status, unread_count: 0 })
    .eq("id", conversationId);
  if (error) throw new Error(error.message);
  refresh();
}

export async function replyToSocialAction(formData: FormData): Promise<void> {
  await requireSession();
  const conversationId = formData.get("conversationId");
  const rawBody = formData.get("body");
  if (typeof conversationId !== "string" || conversationId.length > 200) throw new Error("Invalid conversation");
  if (typeof rawBody !== "string") throw new Error("Enter a reply");
  const body = rawBody.trim();
  if (!body || Buffer.byteLength(body, "utf8") > 1000) throw new Error("Reply must be 1 to 1000 UTF-8 bytes");

  const supabase = getSupabase();
  const [{ data: conversation, error: conversationError }, { data: connection, error: connectionError }] = await Promise.all([
    supabase
      .from("social_conversations")
      .select("id, platform, account_id, participant_id, last_customer_message_at")
      .eq("id", conversationId)
      .maybeSingle(),
    supabase
      .from("social_connections")
      .select("page_id, instagram_account_id, access_token_encrypted, status")
      .eq("id", "meta")
      .maybeSingle(),
  ]);
  if (conversationError) throw new Error(conversationError.message);
  if (connectionError) throw new Error(connectionError.message);
  if (!conversation || !connection || connection.status !== "connected") throw new Error("Reconnect Meta before replying");
  const expectedAccountId = conversation.platform === "facebook" ? connection.page_id : connection.instagram_account_id;
  if (conversation.account_id !== expectedAccountId) throw new Error("Conversation account mismatch");

  const lastCustomerAt = conversation.last_customer_message_at
    ? new Date(conversation.last_customer_message_at).getTime()
    : 0;
  const replyWindowAge = Date.now() - lastCustomerAt;
  if (!lastCustomerAt || replyWindowAge < 0 || replyWindowAge > 24 * 60 * 60 * 1000) {
    throw new Error("Meta's 24-hour reply window has closed");
  }

  let externalMessageId: string;
  try {
    externalMessageId = await sendMetaTextReply(
      connection.page_id,
      conversation.participant_id,
      body,
      decryptSocialToken(connection.access_token_encrypted),
    );
  } catch (error) {
    if (error instanceof MetaReauthenticationRequiredError) {
      await supabase.from("social_connections").update({ status: "reconnect_required" }).eq("id", "meta");
      refresh();
    }
    throw error;
  }

  const { error: saveError } = await supabase.rpc("ingest_social_message", {
    p_conversation_id: conversation.id,
    p_platform: conversation.platform,
    p_account_id: conversation.account_id,
    p_participant_id: conversation.participant_id,
    p_external_message_id: externalMessageId,
    p_body: body,
    p_direction: "outbound",
    p_sent_at: new Date().toISOString(),
    p_deleted: false,
  });
  if (saveError) console.error("Could not store Meta reply", saveError.message);
  refresh();
}

export async function refreshSocialAnalyticsAction(): Promise<void> {
  await requireSession();
  await syncMetaAnalytics();
  refresh();
}

export async function syncSocialInboxAction(): Promise<void> {
  await requireSession();
  await syncMetaInbox();
  refresh();
}

export async function getSocialPostInsightsAction(platform: string, postId: string): Promise<SocialPostInsightsResult> {
  await requireSession();
  if (platform !== "facebook" && platform !== "instagram") return { error: "Invalid platform" };
  if (typeof postId !== "string" || !/^[\w-]{5,80}$/.test(postId)) return { error: "Invalid post" };

  const supabase = getSupabase();
  const { data: connection, error } = await supabase
    .from("social_connections")
    .select("access_token_encrypted, status")
    .eq("id", "meta")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!connection || connection.status !== "connected") return { error: "Reconnect Meta to load post insights" };

  try {
    const metrics = await readPostInsights(platform, postId, decryptSocialToken(connection.access_token_encrypted));
    return { metrics };
  } catch (readError) {
    if (readError instanceof MetaReauthenticationRequiredError) {
      await supabase.from("social_connections").update({ status: "reconnect_required" }).eq("id", "meta");
      refresh();
      return { error: "Reconnect Meta to load post insights" };
    }
    console.error("Meta post insights failed", readError);
    return { error: "Could not load insights from Meta" };
  }
}