import "server-only";
import { getSupabase } from "@/lib/supabase/server";
import type { StorageAdapter } from "./types";

export function createSupabaseStorage(bucket: string): StorageAdapter {
  const storage = () => getSupabase().storage.from(bucket);

  return {
    async upload(key, data, contentType) {
      const { error } = await storage().upload(key, data, { contentType, upsert: false });
      if (error) throw new Error(error.message);
    },

    async read(key) {
      const { data, error } = await storage().download(key);
      if (error) {
        const status = (error as { status?: number }).status;
        const statusCode = (error as { statusCode?: string }).statusCode;
        if (status === 404 || statusCode === "404" || /not found/i.test(error.message)) return null;
        throw new Error(error.message);
      }
      return data.arrayBuffer();
    },

    async move(fromKey, toKey) {
      if (fromKey === toKey) return;
      const { error } = await storage().move(fromKey, toKey);
      if (error) throw new Error(error.message);
    },

    async delete(keys) {
      if (keys.length === 0) return;
      const { error } = await storage().remove(keys);
      if (error) throw new Error(error.message);
    },
  };
}
