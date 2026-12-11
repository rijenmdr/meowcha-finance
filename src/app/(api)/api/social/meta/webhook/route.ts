import { getSupabase } from "@/lib/supabase/server";
import { verifyMetaWebhookSignature } from "@/lib/social/meta";
import { decryptSocialToken } from "@/lib/social/token-crypto";
import { refreshParticipantProfile } from "@/lib/social/inbox-sync";

interface WebhookMessage {
  mid?: string;
  text?: string;
  is_echo?: boolean;
  is_deleted?: boolean;
}

interface WebhookEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: WebhookMessage;
}

interface WebhookEntry {
  id?: string;
  messaging?: WebhookEvent[];
}

interface WebhookPayload {
  object?: string;
  entry?: WebhookEntry[];
}

function eventDate(timestamp: number | undefined): string | null {
  if (!timestamp || !Number.isFinite(timestamp)) return null;
  const milliseconds = timestamp > 10_000_000_000 ? timestamp : timestamp * 1000;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function GET(request: Request) {
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (verifyToken && mode === "subscribe" && token === verifyToken && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_000_000) return new Response("Payload too large", { status: 413 });

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1_000_000) return new Response("Payload too large", { status: 413 });
  if (!verifyMetaWebhookSignature(rawBody, request.headers.get("x-hub-signature-256"))) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return new Response("Invalid payload", { status: 400 });
  }

  const platform = payload.object === "instagram" ? "instagram" : payload.object === "page" ? "facebook" : null;
  if (!platform || !Array.isArray(payload.entry)) return Response.json({ received: true });

  const { data: connection, error: connectionError } = await getSupabase()
    .from("social_connections")
    .select("page_id, instagram_account_id, access_token_encrypted")
    .eq("id", "meta")
    .maybeSingle();
  if (connectionError) return new Response("Unavailable", { status: 503 });
  if (!connection) return Response.json({ received: true });

  const accountId = platform === "instagram" ? connection.instagram_account_id : connection.page_id;
  const matchingEntries = payload.entry.filter((entry) => entry.id === accountId);
  if (!accountId || !matchingEntries.length) return Response.json({ received: true });

  for (const entry of matchingEntries) {
    for (const event of entry.messaging ?? []) {
      const message = event.message;
      const messageId = message?.mid;
      const sentAt = eventDate(event.timestamp);
      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      if (!messageId || !sentAt || !senderId || !recipientId) continue;

      const direction = message?.is_echo ? "outbound" : "inbound";
      const participantId = direction === "outbound" ? recipientId : senderId;
      const conversationId = `${platform}:${accountId}:${participantId}`;
      const { error } = await getSupabase().rpc("ingest_social_message", {
        p_conversation_id: conversationId,
        p_platform: platform,
        p_account_id: accountId,
        p_participant_id: participantId,
        p_external_message_id: messageId,
        p_body: message?.is_deleted ? null : (message?.text ?? null),
        p_direction: direction,
        p_sent_at: sentAt,
        p_deleted: Boolean(message?.is_deleted),
      });
      if (error) return new Response("Unavailable", { status: 503 });

      // Never fail the webhook over a profile lookup, or Meta will keep retrying the event.
      try {
        const { data: stored } = await getSupabase()
          .from("social_conversations")
          .select("participant_avatar_url")
          .eq("id", conversationId)
          .maybeSingle();
        if (stored && !stored.participant_avatar_url) {
          await refreshParticipantProfile(conversationId, platform, participantId, decryptSocialToken(connection.access_token_encrypted));
        }
      } catch (profileError) {
        console.error("Meta participant profile lookup failed", profileError);
      }
    }
  }

  return Response.json({ received: true });
}