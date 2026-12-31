import { MAX_PARCEL_WEIGHT_KG, MIN_PARCEL_WEIGHT_KG, PATHAO_TEXT_LIMIT } from "@/constants/pathao";

// weightKg is null when a line has no known weight, which falls back to the default.
export function parcelWeight(lines: { quantity: number; weightKg: number | null }[], defaultWeightKg: number): number {
  const total = lines.reduce((sum, line) => sum + (line.weightKg ?? defaultWeightKg) * line.quantity, 0);
  return Math.max(MIN_PARCEL_WEIGHT_KG, Math.round(total * 10) / 10);
}

export function truncateText(text: string): string {
  return text.length > PATHAO_TEXT_LIMIT ? `${text.slice(0, PATHAO_TEXT_LIMIT - 1)}…` : text;
}

export function describeItems(items: { itemName: string; itemDetails: string; quantity: number }[]): string {
  return truncateText(items.map((i) => `${i.itemName}${i.itemDetails ? ` (${i.itemDetails})` : ""} × ${i.quantity}`).join(", "));
}

// Drops spacing and a +977 country code.
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[\s\-()+]/g, "");
  return digits.length === 13 && digits.startsWith("977") ? digits.slice(3) : digits;
}

// Everything wrong with a parcel that's known before asking Pathao.
export function parcelProblems(parcel: {
  name: string;
  phone: string;
  address: string;
  cityId: number | null;
  zoneId: number | null;
  areaId: number | null;
  weightKg: number;
}): string[] {
  const problems: string[] = [];
  if (!parcel.name) problems.push("Recipient name is missing.");
  if (!/^\d{10,11}$/.test(parcel.phone)) problems.push("Recipient phone must be a 10-digit number.");
  if (!parcel.address) problems.push("Delivery location (street address) is missing.");
  if (parcel.cityId === null) problems.push("City isn't selected.");
  if (parcel.zoneId === null) problems.push("Zone isn't selected.");
  if (parcel.areaId === null) problems.push("Area isn't selected.");
  if (parcel.weightKg > MAX_PARCEL_WEIGHT_KG) {
    problems.push(`The parcel is ${parcel.weightKg} kg; Pathao takes at most ${MAX_PARCEL_WEIGHT_KG} kg.`);
  }
  return problems;
}
