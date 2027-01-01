import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
const deviceClients = new Map<string, SupabaseClient>();
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

function requiredEnv() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  }
  return { url, serviceRoleKey };
}

// Uses the service role key and is only ever imported from server-only
// modules (lib/queries, lib/actions), so it intentionally bypasses Row Level
// Security — the dashboard already gates every route behind the single-admin
// Supabase session (see src/proxy.ts).
//
// Passing the browser's device id adds the x-origin-device-id header, which
// notification triggers stamp onto the rows they create so push can skip the
// device that performed the action.
export function getSupabase(deviceId?: string | null): SupabaseClient {
  const validDeviceId = deviceId && DEVICE_ID_PATTERN.test(deviceId) ? deviceId : null;
  if (!validDeviceId) {
    if (client) return client;
    const { url, serviceRoleKey } = requiredEnv();
    client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false },
    });
    return client;
  }

  const existing = deviceClients.get(validDeviceId);
  if (existing) return existing;
  const { url, serviceRoleKey } = requiredEnv();
  const deviceClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
    global: { headers: { "x-origin-device-id": validDeviceId } },
  });
  deviceClients.set(validDeviceId, deviceClient);
  return deviceClient;
}
