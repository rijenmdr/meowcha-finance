import "server-only";
import { MIN_PARCEL_WEIGHT_KG, PATHAO_DELIVERY_TYPE_NORMAL, PATHAO_ITEM_TYPE_PARCEL } from "@/constants/pathao";
import type { PathaoLocation, PathaoOrderInfo } from "@/models/pathao";
import { networkReason, PathaoError } from "./error";
import { getPathaoToken } from "./token";

const TIMEOUT_MS = 15_000;

interface PathaoBody {
  type?: string;
  message?: string;
  errors?: Record<string, string[] | string>;
  data?: unknown;
}

export interface PathaoParcel {
  merchantOrderId: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  cityId: number;
  zoneId: number;
  areaId: number;
  specialInstruction: string | null;
  quantity: number;
  weightKg: number;
  description: string;
  amountToCollect: number;
}

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new PathaoError(`${name} is not set.`);
  return value;
}

export function defaultItemWeight(): number {
  const weight = Number(process.env.PATHAO_DEFAULT_ITEM_WEIGHT);
  return weight > 0 ? weight : MIN_PARCEL_WEIGHT_KG;
}

async function send(url: string, token: string, payload: unknown): Promise<Response> {
  try {
    return await fetch(url, {
      method: payload === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", Authorization: `Bearer ${token}` },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new PathaoError(`Pathao didn't answer (${networkReason(err, TIMEOUT_MS)}).`, true);
  }
}

function errorMessage(body: PathaoBody | null, status: number): string {
  const details = Object.values(body?.errors ?? {}).flat().join(" ");
  return [body?.message ?? `Pathao returned HTTP ${status}.`, details].filter(Boolean).join(" ").slice(0, 500);
}

// GET without a payload, POST with one. Resolves to the response's data field.
async function request(path: string, payload?: unknown): Promise<unknown> {
  const url = `${env("PATHAO_API_URL")}${path}`;
  let token = await getPathaoToken();
  let response = await send(url, token, payload);
  if (response.status === 401) {
    token = await getPathaoToken(token);
    response = await send(url, token, payload);
  }
  const body = (await response.json().catch(() => null)) as PathaoBody | null;
  if (!response.ok || body?.type === "error") {
    throw new PathaoError(errorMessage(body, response.status), response.status >= 500);
  }
  return body?.data;
}

// Accepts the list as data or data.data.
function toLocations(data: unknown, idKey: string, nameKey: string): PathaoLocation[] {
  const list = Array.isArray(data) ? data : (data as { data?: unknown } | undefined)?.data;
  if (!Array.isArray(list)) throw new PathaoError("Pathao sent an unexpected list.");
  return list.map((row: Record<string, unknown>) => ({ id: Number(row[idKey]), name: String(row[nameKey]) }));
}

export async function fetchCities(): Promise<PathaoLocation[]> {
  return toLocations(await request("/v2/city-list"), "city_id", "city_name");
}

export async function fetchZones(cityId: number): Promise<PathaoLocation[]> {
  return toLocations(await request(`/v2/cities/${cityId}/zone-list`), "zone_id", "zone_name");
}

export async function fetchAreas(zoneId: number): Promise<PathaoLocation[]> {
  return toLocations(await request(`/v2/zones/${zoneId}/area-list`), "area_id", "area_name");
}

export async function fetchDeliveryFee(cityId: number, zoneId: number, weightKg: number): Promise<number> {
  const data = (await request("/v2/merchant/price-plan", {
    store_id: env("PATHAO_STORE_ID"),
    item_type: PATHAO_ITEM_TYPE_PARCEL,
    delivery_type: PATHAO_DELIVERY_TYPE_NORMAL,
    item_weight: weightKg,
    recipient_city: cityId,
    recipient_zone: zoneId,
  })) as { final_price?: number; price?: number } | undefined;
  const fee = Number(data?.final_price ?? data?.price);
  if (!Number.isFinite(fee)) throw new PathaoError("Pathao sent no price.");
  return fee;
}

function optionalText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export async function fetchPathaoOrderInfo(consignmentId: string): Promise<PathaoOrderInfo> {
  const data = (await request(`/v2/orders/${encodeURIComponent(consignmentId)}/info`)) as
    | {
        consignment_id?: unknown;
        order_status?: unknown;
        order_status_slug?: unknown;
        invoice_id?: unknown;
        payment_status?: unknown;
        updated_at?: unknown;
      }
    | undefined;
  if (!data) throw new PathaoError("Pathao sent no order info.");
  return {
    consignmentId: optionalText(data.consignment_id) ?? consignmentId,
    orderStatus: optionalText(data.order_status),
    orderStatusSlug: optionalText(data.order_status_slug),
    invoiceId: optionalText(data.invoice_id),
    paymentStatus: optionalText(data.payment_status),
    updatedAt: optionalText(data.updated_at),
  };
}

export async function createPathaoOrder(parcel: PathaoParcel): Promise<{ consignmentId: string; deliveryFee: number | null }> {
  const data = (await request("/v2/orders", {
    store_id: Number(env("PATHAO_STORE_ID")),
    merchant_order_id: parcel.merchantOrderId,
    recipient_name: parcel.recipientName,
    recipient_phone: parcel.recipientPhone,
    recipient_address: parcel.recipientAddress,
    recipient_city: parcel.cityId,
    recipient_zone: parcel.zoneId,
    recipient_area: parcel.areaId,
    delivery_type: PATHAO_DELIVERY_TYPE_NORMAL,
    item_type: PATHAO_ITEM_TYPE_PARCEL,
    special_instruction: parcel.specialInstruction ?? undefined,
    item_quantity: parcel.quantity,
    item_weight: String(parcel.weightKg),
    item_description: parcel.description,
    amount_to_collect: parcel.amountToCollect,
  })) as { consignment_id?: string; delivery_fee?: number } | undefined;
  if (!data?.consignment_id) throw new PathaoError("Pathao sent no consignment ID.", true);
  return { consignmentId: String(data.consignment_id), deliveryFee: data.delivery_fee == null ? null : Number(data.delivery_fee) };
}
