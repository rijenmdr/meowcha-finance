import { parsePathaoWebhook, pathaoWebhookRpcPayload } from "@/lib/helpers/pathao-webhook";
import { scheduleNotificationPush } from "@/lib/notifications/push";
import { verifyPathaoWebhookSecret, webhookResponse, webhookSecretConfigured } from "@/lib/pathao/webhook";
import { getSupabase } from "@/lib/supabase/server";

const MAX_BODY_BYTES = 256 * 1024;

export async function GET() {
  return webhookResponse("Method not allowed", 405);
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return webhookResponse("Payload too large", 413);

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) return webhookResponse("Payload too large", 413);
  if (!webhookSecretConfigured()) {
    console.error("PATHAO_WEBHOOK_SECRET is not set; rejecting Pathao webhook");
    return webhookResponse("Unavailable", 503);
  }
  if (!verifyPathaoWebhookSecret(request.headers.get("x-pathao-signature"))) {
    return webhookResponse("Unauthorized", 401);
  }

  const parsed = parsePathaoWebhook(rawBody);
  if (!parsed) return webhookResponse("Invalid payload", 400);
  if (parsed.kind !== "event") return webhookResponse("Accepted", 202);

  const { error } = await getSupabase().rpc("apply_pathao_webhook", {
    p_payload: pathaoWebhookRpcPayload(parsed.update),
  });
  if (error) {
    console.error("Pathao webhook failed", error);
    return webhookResponse("Unavailable", 503);
  }
  scheduleNotificationPush();
  return webhookResponse("Accepted", 202);
}
