import { useCallback, useState } from "react";
import { MAX_GALLERY_UPLOAD_FILES } from "@/constants/gallery";
import { uploadGalleryImagesAction } from "@/lib/actions/gallery";
import { compressImageFile } from "@/lib/utils/compress-image";
import type { GalleryImage, GalleryUploadOutcome } from "@/models/gallery";

interface PreparedImage {
  index: number;
  name: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface GalleryUploadProgress {
  phase: "compressing" | "uploading";
  done: number;
  total: number;
}

// Compresses selected files, uploads them in batches of at most 10, and keeps
// a per-file outcome. One bad file never stops the rest.
export function useGalleryUpload() {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<GalleryUploadProgress | null>(null);
  const [results, setResults] = useState<GalleryUploadOutcome[]>([]);

  const uploadFiles = useCallback(async (folderId: string, files: File[]): Promise<GalleryImage[]> => {
    if (!folderId || files.length === 0) return [];
    setUploading(true);
    setProgress({ phase: "compressing", done: 0, total: files.length });
    setResults([]);

    const outcomes: (GalleryUploadOutcome | null)[] = files.map(() => null);
    const prepared: PreparedImage[] = [];
    const uploaded: GalleryImage[] = [];

    try {
      for (let index = 0; index < files.length; index++) {
        setProgress({ phase: "compressing", done: index, total: files.length });
        const file = files[index];
        try {
          const compressed = await compressImageFile(file);
          prepared.push({ index, name: file.name, blob: compressed.blob, width: compressed.width, height: compressed.height });
        } catch (error) {
          outcomes[index] = {
            name: file.name,
            error: error instanceof Error ? error.message : "Couldn't process this image.",
          };
        }
      }

      for (let start = 0; start < prepared.length; start += MAX_GALLERY_UPLOAD_FILES) {
        setProgress({ phase: "uploading", done: start, total: prepared.length });
        const batch = prepared.slice(start, start + MAX_GALLERY_UPLOAD_FILES);
        const formData = new FormData();
        formData.set("folderId", folderId);
        formData.set("meta", JSON.stringify(batch.map((item) => ({ width: item.width, height: item.height }))));
        for (const item of batch) formData.append("files", item.blob, "image.webp");

        try {
          const batchResults = await uploadGalleryImagesAction(formData);
          batch.forEach((item, position) => {
            const result = batchResults[position];
            if (!result) {
              outcomes[item.index] = { name: item.name, error: "Upload failed. Try again." };
              return;
            }
            if (result.ok) {
              uploaded.push(result.image);
              outcomes[item.index] = { name: item.name, error: null };
            } else {
              outcomes[item.index] = { name: item.name, error: result.error };
            }
          });
        } catch (error) {
          console.error("Failed to upload gallery images", error);
          for (const item of batch) outcomes[item.index] = { name: item.name, error: "Upload failed. Try again." };
        }
      }
    } finally {
      setResults(files.map((file, index) => outcomes[index] ?? { name: file.name, error: "Upload failed. Try again." }));
      setProgress(null);
      setUploading(false);
    }

    return uploaded;
  }, []);

  return { uploading, progress, results, uploadFiles };
}
