import "server-only";
import { PATHAO_UNCONFIRMED_AFTER_MS } from "@/constants/pathao";
import { describeItems, normalizePhone, parcelProblems, parcelWeight, truncateText } from "@/lib/helpers/parcel";
import { rpc } from "@/lib/supabase/rpc";
import { getSupabase } from "@/lib/supabase/server";
import type { PathaoBookingResult } from "@/models/pathao";
import { createPathaoOrder, defaultItemWeight, type PathaoParcel } from "./client";
import { PathaoError } from "./error";

interface BookingOrder {
  order_number: string;
  order_status: string;
  total_price: number;
  amount_paid: number;
  note: string | null;
  delivery_location: string | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  recipient_city_id: number | null;
  recipient_zone_id: number | null;
  recipient_area_id: number | null;
  pathao_consignment_id: string | null;
  customers: { name: string; phone: string | null } | null;
  delivery_providers: { kind: string } | null;
  order_items: {
    quantity: number;
    item_name: string;
    item_details: string;
    weight_kg: number | null;
    product_variants: { products: { weight_kg: number } } | null;
  }[];
}

async function loadOrder(orderId: string, deviceId?: string | null): Promise<BookingOrder | null> {
  const { data, error } = await getSupabase(deviceId)
    .from("orders")
    .select(
      "order_number, order_status, total_price, amount_paid, note, delivery_location, recipient_name, recipient_phone, recipient_city_id, recipient_zone_id, recipient_area_id, pathao_consignment_id, customers (name, phone), delivery_providers (kind), order_items (quantity, item_name, item_details, weight_kg, product_variants (products (weight_kg)))",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as unknown as BookingOrder | null;
}

async function claimOrder(orderId: string, retry: boolean, deviceId?: string | null): Promise<boolean> {
  return rpc<boolean>(
    "claim_pathao_booking",
    {
      p_id: orderId,
      p_retry: retry,
      p_unconfirmed_seconds: PATHAO_UNCONFIRMED_AFTER_MS / 1000,
    },
    deviceId,
  );
}

async function saveBooking(orderId: string, patch: Record<string, unknown>, deviceId?: string | null) {
  const { error } = await getSupabase(deviceId).from("orders").update(patch).eq("id", orderId);
  if (error) throw new Error(error.message);
}

// Throws with every local problem, before anything is sent.
function buildParcel(order: BookingOrder): PathaoParcel {
  const items = order.order_items.map((item) => ({
    itemName: item.item_name,
    itemDetails: item.item_details,
    quantity: item.quantity,
    weightKg: item.weight_kg ?? item.product_variants?.products.weight_kg ?? null,
  }));
  const parcel = {
    name: (order.recipient_name || order.customers?.name || "").trim(),
    phone: normalizePhone(order.recipient_phone || order.customers?.phone || ""),
    address: (order.delivery_location ?? "").trim(),
    cityId: order.recipient_city_id,
    zoneId: order.recipient_zone_id,
    areaId: order.recipient_area_id,
    weightKg: parcelWeight(items, defaultItemWeight()),
  };
  const problems = parcelProblems(parcel);
  if (problems.length > 0) throw new PathaoError(problems.join(" "));
  return {
    merchantOrderId: order.order_number,
    recipientName: parcel.name,
    recipientPhone: parcel.phone,
    recipientAddress: parcel.address,
    cityId: parcel.cityId!,
    zoneId: parcel.zoneId!,
    areaId: parcel.areaId!,
    specialInstruction: order.note ? truncateText(order.note) : null,
    quantity: items.reduce((sum, item) => sum + item.quantity, 0),
    weightKg: parcel.weightKg,
    description: describeItems(items),
    amountToCollect: Math.max(0, Math.round(order.total_price - order.amount_paid)),
  };
}

async function recordFailure(orderId: string, orderNumber: string, err: unknown, deviceId?: string | null): Promise<PathaoBookingResult> {
  console.error(`Pathao booking failed for ${orderNumber}`, err);
  const unconfirmed = err instanceof PathaoError && err.unconfirmed;
  const reason = err instanceof Error ? err.message : "Booking failed.";
  const message = unconfirmed ? `${reason} Check the Pathao panel for ${orderNumber} before retrying.` : reason;
  // An unconfirmed booking stays 'pending', so saving the order again won't send a second one.
  await saveBooking(orderId, { pathao_status: unconfirmed ? "pending" : "failed", pathao_error: message }, deviceId);
  return { outcome: unconfirmed ? "unconfirmed" : "failed", orderNumber, message };
}

async function sendBooking(orderId: string, order: BookingOrder, deviceId?: string | null): Promise<PathaoBookingResult> {
  const orderNumber = order.order_number;
  let booked;
  try {
    booked = await createPathaoOrder(buildParcel(order));
  } catch (err) {
    return recordFailure(orderId, orderNumber, err, deviceId);
  }
  try {
    await saveBooking(
      orderId,
      {
        pathao_status: "created",
        pathao_error: null,
        pathao_consignment_id: booked.consignmentId,
        pathao_delivery_fee: booked.deliveryFee,
        pathao_booked_at: new Date().toISOString(),
      },
      deviceId,
    );
  } catch (err) {
    console.error(`Pathao consignment ${booked.consignmentId} for ${orderNumber} wasn't saved`, err);
    return { outcome: "unconfirmed", orderNumber, message: `Booked as ${booked.consignmentId}, but that couldn't be saved. Don't retry.` };
  }
  return { outcome: "created", orderNumber, consignmentId: booked.consignmentId };
}

// Books the order with Pathao if it's waiting to be: a Pathao order that is
// ready for delivery and has no consignment. Resolves to null when there was
// nothing to do, and never throws, because the order itself is already saved.
export async function bookPathaoIfDue(
  orderId: string,
  { retry = false, deviceId = null }: { retry?: boolean; deviceId?: string | null } = {},
): Promise<PathaoBookingResult | null> {
  try {
    const order = await loadOrder(orderId, deviceId);
    if (!order || order.delivery_providers?.kind !== "pathao") return null;
    if (order.order_status !== "ready_for_delivery" || order.pathao_consignment_id) return null;
    if (!(await claimOrder(orderId, retry, deviceId))) return null;
    return await sendBooking(orderId, order, deviceId);
  } catch (err) {
    console.error("Pathao booking couldn't run", err);
    return { outcome: "failed", orderNumber: "", message: "The order is saved, but the Pathao booking couldn't run. Retry from the order." };
  }
}
