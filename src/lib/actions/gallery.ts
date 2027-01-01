"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { MAX_COMPRESSED_IMAGE_BYTES } from "@/constants/gallery";
import {
  getGalleryFolderDeleteInfo,
  getGalleryFolderImages,
  getGalleryFolders,
  getGalleryImageProducts,
} from "@/lib/queries/gallery";
import { getStorage } from "@/lib/storage";
import { requireSession } from "@/lib/supabase/auth";
import { getSupabase } from "@/lib/supabase/server";
import {
  parseGalleryFolderId,
  parseGalleryFolderInput,
  parseGalleryImageId,
  parseGalleryUpload,
} from "@/lib/validators/gallery";
import type {
  DeleteGalleryFolderResult,
  DeleteGalleryImageResult,
  GalleryFolder,
  GalleryFolderDeleteInfo,
  GalleryImage,
  GalleryUploadFileResult,
} from "@/models/gallery";

const WEBP_MIME = "image/webp";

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

function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const header = String.fromCharCode(...bytes.subarray(0, 4));
  const format = String.fromCharCode(...bytes.subarray(8, 12));
  return header === "RIFF" && format === "WEBP";
}

export async function createFolderAction(input: unknown): Promise<string | null> {
  await requireSession();
  const folder = parseGalleryFolderInput(input);
  const { error } = await getSupabase().from("gallery_folders").insert({ id: folder.id, name: folder.name });
  if (error?.code === "23505" && error.message.includes("gallery_folders_name_key")) {
    return `A folder named "${folder.name}" already exists.`;
  }
  if (error) throw new Error(error.message);
  refresh();
  return null;
}

export async function renameFolderAction(input: unknown): Promise<string | null> {
  await requireSession();
  const folder = parseGalleryFolderInput(input);
  const supabase = getSupabase();

  const { data: existing, error: existingError } = await supabase
    .from("gallery_folders")
    .select("id, name")
    .eq("id", folder.id)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (!existing) throw new Error("Folder not found");
  if (existing.name === folder.name) return null;

  const { data: folders, error: foldersError } = await supabase.from("gallery_folders").select("id, name");
  if (foldersError) throw new Error(foldersError.message);
  const lowerName = folder.name.toLowerCase();
  const duplicate = (folders ?? []).some((entry) => entry.id !== folder.id && String(entry.name).toLowerCase() === lowerName);
  if (duplicate) return `A folder named "${folder.name}" already exists.`;

  const { data: images, error: imagesError } = await supabase
    .from("gallery_images")
    .select("id, storage_key")
    .eq("folder_id", folder.id);
  if (imagesError) throw new Error(imagesError.message);

  const storage = getStorage();
  const moved: { fromKey: string; toKey: string }[] = [];

  async function rollbackMoves() {
    for (const item of moved.reverse()) {
      try {
        await storage.move(item.toKey, item.fromKey);
      } catch (rollbackError) {
        console.error("Failed to roll back gallery image move", rollbackError);
      }
    }
  }

  try {
    for (const image of images ?? []) {
      const fromKey = image.storage_key;
      const toKey = `${folder.name}/${image.id}.webp`;
      if (fromKey === toKey) continue;
      await storage.move(fromKey, toKey);
      moved.push({ fromKey, toKey });
    }
  } catch (moveError) {
    await rollbackMoves();
    throw moveError;
  }

  // The folder trigger rewrites gallery_images.storage_key to the new prefix in the same transaction.
  const { error: updateError } = await supabase.from("gallery_folders").update({ name: folder.name }).eq("id", folder.id);
  if (updateError) {
    await rollbackMoves();
    if (updateError.code === "23505" && updateError.message.includes("gallery_folders_name_key")) {
      return `A folder named "${folder.name}" already exists.`;
    }
    throw new Error(updateError.message);
  }

  refresh();
  return null;
}

export async function deleteFolderAction(folderId: string): Promise<DeleteGalleryFolderResult> {
  await requireSession();
  const id = parseGalleryFolderId(folderId);
  const supabase = getSupabase();

  const info = await getGalleryFolderDeleteInfo(id);
  if (info.products.length > 0) return { deleted: false, products: info.products };

  const { data: images, error: imagesError } = await supabase.from("gallery_images").select("storage_key").eq("folder_id", id);
  if (imagesError) throw new Error(imagesError.message);
  const keys = (images ?? []).map((image) => String(image.storage_key));

  const { error } = await supabase.from("gallery_folders").delete().eq("id", id);
  if (error) throw new Error(error.message);

  if (keys.length > 0) {
    try {
      await getStorage().delete(keys);
    } catch (storageError) {
      refresh();
      throw storageError instanceof Error ? storageError : new Error("Failed to delete folder images");
    }
  }

  refresh();
  return { deleted: true, products: [] };
}

export async function deleteImageAction(imageId: string): Promise<DeleteGalleryImageResult> {
  await requireSession();
  const id = parseGalleryImageId(imageId);
  const supabase = getSupabase();

  const products = await getGalleryImageProducts(id);
  if (products.length > 0) return { deleted: false, products };

  const { data: image, error: imageError } = await supabase
    .from("gallery_images")
    .select("storage_key")
    .eq("id", id)
    .maybeSingle();
  if (imageError) throw new Error(imageError.message);
  if (!image) return { deleted: true, products: [] };

  const { error } = await supabase.from("gallery_images").delete().eq("id", id);
  if (error) throw new Error(error.message);

  try {
    await getStorage().delete([String(image.storage_key)]);
  } catch (storageError) {
    refresh();
    throw storageError instanceof Error ? storageError : new Error("Failed to delete image");
  }

  refresh();
  return { deleted: true, products: [] };
}

export async function uploadGalleryImagesAction(formData: FormData): Promise<GalleryUploadFileResult[]> {
  await requireSession();
  const input = parseGalleryUpload(formData);
  const supabase = getSupabase();

  const { data: folder, error: folderError } = await supabase
    .from("gallery_folders")
    .select("name")
    .eq("id", input.folderId)
    .maybeSingle();
  if (folderError) throw new Error(folderError.message);
  if (!folder) throw new Error("Folder not found");

  const folderName = String(folder.name);
  const storage = getStorage();
  const results: GalleryUploadFileResult[] = [];
  let uploadedAny = false;

  for (const item of input.files) {
    const file = item.file;
    if (file.type !== WEBP_MIME) {
      results.push({ ok: false, error: "Only compressed WebP images can be uploaded." });
      continue;
    }
    if (file.size === 0 || file.size > MAX_COMPRESSED_IMAGE_BYTES) {
      results.push({ ok: false, error: "Image is too large. Compress it and try again." });
      continue;
    }

    const bytes = await file.arrayBuffer();
    if (!isWebp(new Uint8Array(bytes))) {
      results.push({ ok: false, error: "This file isn't a valid WebP image." });
      continue;
    }

    const imageId = randomUUID();
    const storageKey = `${folderName}/${imageId}.webp`;
    let stored = false;

    try {
      await storage.upload(storageKey, bytes, WEBP_MIME);
      stored = true;
      const { data: row, error: insertError } = await supabase
        .from("gallery_images")
        .insert({
          id: imageId,
          folder_id: input.folderId,
          storage_key: storageKey,
          mime_type: WEBP_MIME,
          width: item.width,
          height: item.height,
          byte_size: file.size,
        })
        .select("id, folder_id, width, height, byte_size, created_at")
        .single();

      if (insertError) {
        try {
          await storage.delete([storageKey]);
        } catch (cleanupError) {
          console.error("Failed to clean up uploaded gallery image", cleanupError);
        }
        results.push({ ok: false, error: "Couldn't save the image. Try again." });
        continue;
      }

      uploadedAny = true;
      results.push({ ok: true, image: toGalleryImage(row as GalleryImageRow) });
    } catch (uploadError) {
      console.error("Failed to upload gallery image", uploadError);
      if (stored) {
        try {
          await storage.delete([storageKey]);
        } catch (cleanupError) {
          console.error("Failed to clean up uploaded gallery image", cleanupError);
        }
      }
      results.push({ ok: false, error: "Couldn't upload the image. Try again." });
    }
  }

  if (uploadedAny) refresh();
  return results;
}

// Read actions used by the gallery picker and delete confirmations in the client.
export async function listGalleryFoldersAction(): Promise<GalleryFolder[]> {
  await requireSession();
  return getGalleryFolders();
}

export async function listGalleryFolderImagesAction(folderId: string): Promise<GalleryImage[]> {
  await requireSession();
  const id = parseGalleryFolderId(folderId);
  return getGalleryFolderImages(id);
}

export async function getGalleryFolderDeleteInfoAction(folderId: string): Promise<GalleryFolderDeleteInfo> {
  await requireSession();
  const id = parseGalleryFolderId(folderId);
  return getGalleryFolderDeleteInfo(id);
}

export async function getGalleryImageProductsAction(imageId: string): Promise<string[]> {
  await requireSession();
  const id = parseGalleryImageId(imageId);
  return getGalleryImageProducts(id);
}
