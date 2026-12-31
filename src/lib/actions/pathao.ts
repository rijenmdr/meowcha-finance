"use server";

import { refresh } from "next/cache";
import { parcelWeight } from "@/lib/helpers/parcel";
import { bookPathaoIfDue } from "@/lib/pathao/booking";
import { defaultItemWeight, fetchAreas, fetchCities, fetchDeliveryFee, fetchZones } from "@/lib/pathao/client";
import { getVariantWeights } from "@/lib/queries/product";
import { requireSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/server";
import { parsePathaoConsignment, parsePathaoId, parsePathaoQuote } from "@/lib/validators/pathao";
import { id as parseId } from "@/lib/validators/shared";
import type { DeliveryProviderKind } from "@/enums/delivery-provider-kind";
import type { PathaoBookingResult, PathaoLocation, PathaoQuote, PathaoQuoteInput, PathaoResult } from "@/models/pathao";

async function asResult<T>(load: () => Promise<T>): Promise<PathaoResult<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (err) {
    console.error("Pathao lookup failed", err);
    return { ok: false, error: err instanceof Error ? err.message : "Pathao lookup failed." };
  }
}

export async function getPathaoCitiesAction(): Promise<PathaoResult<PathaoLocation[]>> {
  await requireSession();
  return asResult(fetchCities);
}

export async function getPathaoZonesAction(cityId: number): Promise<PathaoResult<PathaoLocation[]>> {
  await requireSession();
  const city = parsePathaoId(cityId, "cityId");
  return asResult(() => fetchZones(city));
}

export async function getPathaoAreasAction(zoneId: number): Promise<PathaoResult<PathaoLocation[]>> {
  await requireSession();
  const zone = parsePathaoId(zoneId, "zoneId");
  return asResult(() => fetchAreas(zone));
}

export async function quotePathaoFeeAction(input: PathaoQuoteInput): Promise<PathaoResult<PathaoQuote>> {
  await requireSession();
  const { cityId, zoneId, items } = parsePathaoQuote(input);
  return asResult(async () => {
    const variantIds = items.flatMap((item) => (item.variantId ? [item.variantId] : []));
    const weights = variantIds.length > 0 ? await getVariantWeights(variantIds) : new Map<string, number>();
    const lines = items.map((item) => ({
      quantity: item.quantity,
      weightKg: item.variantId ? (weights.get(item.variantId) ?? null) : item.weightKg,
    }));
    const weightKg = parcelWeight(lines, defaultItemWeight());
    return { fee: await fetchDeliveryFee(cityId, zoneId, weightKg), weightKg };
  });
}

// The Retry button on a failed or unconfirmed booking.
export async function retryPathaoBookingAction(orderId: string): Promise<PathaoBookingResult | null> {
  await requireSession();
  const result = await bookPathaoIfDue(parseId(orderId, "orderId"), { retry: true });
  refresh();
  return result;
}

// Manual link: attaches an existing Pathao consignment to an order without
// creating a new parcel. Returns a user-facing error instead of throwing.
export async function linkPathaoConsignmentAction(orderId: string, consignmentId: string): Promise<PathaoResult<null>> {
  await requireSession();
  let order: string;
  let consignment: string;
  try {
    order = parseId(orderId, "orderId");
    consignment = parsePathaoConsignment(consignmentId);
  } catch {
    return { ok: false, error: "Enter a valid Pathao consignment ID." };
  }
  const db = getSupabase();
  const { data: row, error } = await db
    .from("orders")
    .select("id, order_status, pathao_consignment_id, delivery_providers (kind)")
    .eq("id", order)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { ok: false, error: "That order no longer exists." };
  const providerKind = (row.delivery_providers as unknown as { kind: DeliveryProviderKind } | null)?.kind ?? null;
  if (providerKind !== "pathao") return { ok: false, error: "Only orders with the Pathao delivery provider can link a Pathao parcel." };
  if (row.pathao_consignment_id) {
    return { ok: false, error: `This order is already linked to Pathao parcel ${row.pathao_consignment_id}.` };
  }
  if (row.order_status === "requested" || row.order_status === "cancelled") {
    return { ok: false, error: "Requested and cancelled orders can't be linked to a Pathao parcel." };
  }
  const { data: duplicate, error: duplicateError } = await db
    .from("orders")
    .select("order_number")
    .eq("pathao_consignment_id", consignment)
    .neq("id", order)
    .limit(1)
    .maybeSingle();
  if (duplicateError) throw new Error(duplicateError.message);
  if (duplicate) return { ok: false, error: `Pathao parcel ${consignment} is already linked to order ${duplicate.order_number}.` };
  const { error: updateError } = await db
    .from("orders")
    .update({
      pathao_consignment_id: consignment,
      pathao_status: "created",
      pathao_error: null,
      pathao_booked_at: new Date().toISOString(),
    })
    .eq("id", order);
  if (updateError) throw new Error(updateError.message);
  refresh();
  return { ok: true, data: null };
}
