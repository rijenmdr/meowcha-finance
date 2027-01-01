import {
  MAX_COMPRESSED_IMAGE_BYTES,
  MAX_IMAGE_INPUT_BYTES,
  MAX_IMAGE_SIDE,
  TARGET_IMAGE_BYTES,
} from "@/constants/gallery";

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
}

const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15, 0.1, 0.05];

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

function rejectReason(file: File): string | null {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  if (type === "image/svg+xml" || name.endsWith(".svg")) return "SVG files aren't supported.";
  if (type === "image/gif" || name.endsWith(".gif")) return "GIF files aren't supported.";
  if (file.size > MAX_IMAGE_INPUT_BYTES) return "Image is larger than 20 MB.";
  if (file.size === 0) return "This file is empty.";
  if (type && !type.startsWith("image/")) return "This file isn't an image.";
  return null;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall back to <img>, which can decode a few formats createImageBitmap rejects.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Couldn't read this image. Try a JPEG, PNG, WebP or AVIF file.");
  }
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Couldn't compress this image."));
          return;
        }
        if (blob.type !== "image/webp") {
          reject(new Error("This browser can't create WebP images."));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      quality,
    );
  });
}

// Decodes a raster image, downscales it to 1600 px on the longest side, and
// re-encodes it as WebP, dropping quality until it is near 400 KB. Re-encoding
// through a canvas strips EXIF metadata and keeps alpha.
export async function compressImageFile(file: File): Promise<CompressedImage> {
  const reason = rejectReason(file);
  if (reason) throw new Error(reason);

  const decoded = await decodeImage(file);
  try {
    const { width, height } = decoded;
    if (width < 1 || height < 1) throw new Error("Couldn't read this image.");

    const longest = Math.max(width, height);
    const scale = longest > MAX_IMAGE_SIDE ? MAX_IMAGE_SIDE / longest : 1;
    const outWidth = Math.max(1, Math.round(width * scale));
    const outHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outWidth;
    canvas.height = outHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Couldn't process this image.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded.source, 0, 0, outWidth, outHeight);

    let blob = await encodeCanvas(canvas, QUALITIES[0]);
    for (const quality of QUALITIES.slice(1)) {
      if (blob.size <= TARGET_IMAGE_BYTES) break;
      blob = await encodeCanvas(canvas, quality);
    }
    if (blob.size > MAX_COMPRESSED_IMAGE_BYTES) {
      throw new Error("Couldn't compress this image to fit the upload limit.");
    }

    return { blob, width: outWidth, height: outHeight };
  } finally {
    decoded.release();
  }
}
