import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

// Pathao's merchant panel expects this header on every webhook response.
const PATHAO_RESPONSE_SECRET = "f3992ecc-59da-4cbe-a049-a13da2018d51";
const PATHAO_RESPONSE_SECRET_HEADER = "X-Pathao-Merchant-Webhook-Integration-Secret";

export function webhookSecretConfigured(): boolean {
  return Boolean(process.env.PATHAO_WEBHOOK_SECRET?.trim());
}

// Pathao echoes the merchant-configured secret in X-PATHAO-Signature; it is not
// an HMAC. Hash both sides first so timingSafeEqual works for any length.
export function verifyPathaoWebhookSecret(provided: string | null): boolean {
  const expected = process.env.PATHAO_WEBHOOK_SECRET?.trim();
  if (!expected || !provided) return false;
  const a = createHash("sha256").update(provided.trim()).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function webhookResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      [PATHAO_RESPONSE_SECRET_HEADER]: PATHAO_RESPONSE_SECRET,
    },
  });
}
