import "server-only";
import {
  FOLDER_NAME_MAX_LENGTH,
  MAX_GALLERY_UPLOAD_FILES,
  MAX_IMAGE_SIDE,
  MAX_PRODUCT_IMAGES,
} from "@/constants/gallery";
import { fail, id, num, obj, str } from "./shared";

export function parseGalleryFolderId(value: unknown): string {
  return id(value, "folderId");
}

export function parseGalleryImageId(value: unknown): string {
  return id(value, "imageId");
}

export function parseGalleryFolderName(value: unknown): string {
  const name = str(value, "name", { max: FOLDER_NAME_MAX_LENGTH, required: true }).trim();
  if (name === "." || name === ".." || /[/\\\u0000-\u001f\u007f]/.test(name)) fail("name");
  return name;
}

export function parseGalleryFolderInput(value: unknown): { id: string; name: string } {
  const folder = obj(value, "folder");
  return {
    id: id(folder.id, "id"),
    name: parseGalleryFolderName(folder.name),
  };
}

// Ordered, unique product image ids; position 1 is the cover.
export function parseImageIds(value: unknown, field = "imageIds"): string[] {
  if (!Array.isArray(value) || value.length > MAX_PRODUCT_IMAGES) fail(field);
  const ids = value.map((entry) => id(entry, field));
  if (new Set(ids).size !== ids.length) fail(field);
  return ids;
}

export interface GalleryUploadFile {
  file: File;
  width: number;
  height: number;
}

export interface GalleryUploadInput {
  folderId: string;
  files: GalleryUploadFile[];
}

export function parseGalleryUpload(formData: FormData): GalleryUploadInput {
  const folderId = parseGalleryFolderId(formData.get("folderId"));
  const entries = formData.getAll("files");
  if (entries.length === 0 || entries.length > MAX_GALLERY_UPLOAD_FILES) fail("files");

  const metaValue = formData.get("meta");
  if (typeof metaValue !== "string") fail("meta");
  let metaRaw: unknown;
  try {
    metaRaw = JSON.parse(metaValue);
  } catch {
    fail("meta");
  }
  if (!Array.isArray(metaRaw) || metaRaw.length !== entries.length) fail("meta");

  const files = entries.map((entry, index): GalleryUploadFile => {
    if (!(entry instanceof File)) fail("files");
    const meta = obj(metaRaw[index], "meta");
    const width = num(meta.width, "width");
    const height = num(meta.height, "height");
    if (!Number.isInteger(width) || width < 1 || width > MAX_IMAGE_SIDE) fail("width");
    if (!Number.isInteger(height) || height < 1 || height > MAX_IMAGE_SIDE) fail("height");
    return { file: entry, width, height };
  });

  return { folderId, files };
}
