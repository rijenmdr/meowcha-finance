import "server-only";
import { createSupabaseStorage } from "./supabase";
import type { StorageAdapter } from "./types";

let adapter: StorageAdapter | null = null;

// The only code that talks to the image storage provider. Swapping providers
// later means adding an adapter here plus copying the existing objects.
export function getStorage(): StorageAdapter {
  if (adapter) return adapter;

  const provider = process.env.STORAGE_PROVIDER?.trim() || "supabase";
  if (provider !== "supabase") throw new Error(`Unsupported STORAGE_PROVIDER: ${provider}`);

  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim();
  if (!bucket) throw new Error("SUPABASE_STORAGE_BUCKET must be set");

  adapter = createSupabaseStorage(bucket);
  return adapter;
}
