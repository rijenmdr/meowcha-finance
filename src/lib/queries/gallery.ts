import "server-only";
import type { GalleryFolder, GalleryFolderDeleteInfo, GalleryImage } from "@/models/gallery";
import { rpc } from "@/lib/supabase/rpc";
import { getSupabase } from "@/lib/supabase/server";

interface FolderSummaryRow {
  id: string;
  name: string;
  image_count: number;
  cover_image_id: string | null;
}

interface GalleryImageRow {
  id: string;
  folder_id: string;
  width: number;
  height: number;
  byte_size: number;
  created_at: string;
}

function toGalleryImage(row: GalleryImageRow): GalleryImage {
  return {
    id: row.id,
    folderId: row.folder_id,
    width: row.width,
    height: row.height,
    byteSize: row.byte_size,
    createdAt: row.created_at,
  };
}

export async function getGalleryFolders(): Promise<GalleryFolder[]> {
  const rows = await rpc<FolderSummaryRow[]>("gallery_folder_summary");
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    imageCount: row.image_count,
    coverImageId: row.cover_image_id,
  }));
}

export async function getGalleryFolderImages(folderId: string): Promise<GalleryImage[]> {
  const { data, error } = await getSupabase()
    .from("gallery_images")
    .select("id, folder_id, width, height, byte_size, created_at")
    .eq("folder_id", folderId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as GalleryImageRow[]).map(toGalleryImage);
}

export async function getGalleryPage(folderId: string | null) {
  const folders = await getGalleryFolders();
  if (!folderId) return { folders, folder: null, images: [], missingFolder: false };

  const folder = folders.find((entry) => entry.id === folderId) ?? null;
  if (!folder) return { folders, folder: null, images: [], missingFolder: true };

  const images = await getGalleryFolderImages(folder.id);
  return { folders, folder, images, missingFolder: false };
}

export async function getGalleryFolderDeleteInfo(folderId: string): Promise<GalleryFolderDeleteInfo> {
  const info = await rpc<{ image_count: number; products: string[] }>("gallery_folder_delete_info", {
    p_folder_id: folderId,
  });
  return { imageCount: info.image_count, products: info.products };
}

export async function getGalleryImageProducts(imageId: string): Promise<string[]> {
  return rpc<string[]>("gallery_image_products", { p_image_id: imageId });
}

export async function getGalleryImageForRoute(imageId: string): Promise<{ storageKey: string; mimeType: string } | null> {
  const { data, error } = await getSupabase()
    .from("gallery_images")
    .select("storage_key, mime_type")
    .eq("id", imageId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { storageKey: data.storage_key, mimeType: data.mime_type };
}
