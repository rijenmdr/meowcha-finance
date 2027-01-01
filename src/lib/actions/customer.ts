"use server";

import { refresh } from "next/cache";
import { scheduleNotificationPush } from "@/lib/notifications/push";
import { requireSession } from "@/lib/supabase/auth";
import { ensureDeviceId } from "@/lib/supabase/device";
import { getSupabase } from "@/lib/supabase/server";
import { id as parseId } from "@/lib/validators/shared";
import { parseCustomer } from "@/lib/validators/customer";
import { searchCustomers } from "@/lib/queries/customer";
import { searchPage } from "@/lib/validators/shared";
import type { Customer, CustomerOption } from "@/models/customer";
import type { PickerPage } from "@/models/picker";

// The customer picker searches as you type. Nothing changes, so no refresh().
export async function searchCustomersAction(search: string, page: number): Promise<PickerPage<CustomerOption>> {
  await requireSession();
  const input = searchPage(search, page);
  return searchCustomers(input.search, input.page);
}

// Prefills an order's recipient when its customer is picked.
export async function getCustomerContactAction(id: string): Promise<{ name: string; phone: string } | null> {
  await requireSession();
  const { data, error } = await getSupabase().from("customers").select("name, phone").eq("id", parseId(id)).maybeSingle();
  if (error) throw new Error(error.message);
  return data && { name: data.name, phone: data.phone ?? "" };
}

export async function saveCustomerAction(input: Customer): Promise<void> {
  await requireSession();
  const customer = parseCustomer(input);
  const deviceId = await ensureDeviceId();
  const { error } = await getSupabase(deviceId).from("customers").upsert(customer);
  if (error) throw new Error(error.message);
  refresh();
  scheduleNotificationPush();
}

export async function deleteCustomerAction(id: string): Promise<void> {
  await requireSession();
  const { error } = await getSupabase().from("customers").delete().eq("id", parseId(id));
  if (error) throw new Error(error.message);
  refresh();
}
