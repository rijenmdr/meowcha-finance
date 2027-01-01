import "server-only";
import { pathaoOrderUpdate, pathaoWebhookRpcPayload } from "@/lib/helpers/pathao-webhook";
import { rpc } from "@/lib/supabase/rpc";
import type { PathaoOrderInfo } from "@/models/pathao";
import { fetchPathaoOrderInfo } from "./client";

// Applies Pathao's latest parcel state through the same RPC as webhook events,
// so manual links and missed webhooks catch up.
export async function syncPathaoOrder(
  orderNumber: string,
  consignmentId: string,
  deviceId?: string | null,
): Promise<PathaoOrderInfo> {
  const info = await fetchPathaoOrderInfo(consignmentId);
  const update = pathaoOrderUpdate(info, orderNumber);
  await rpc("apply_pathao_webhook", { p_payload: pathaoWebhookRpcPayload(update) }, deviceId);
  return info;
}
