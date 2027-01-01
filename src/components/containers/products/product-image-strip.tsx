"use client";

import { ArrowLeftIcon, ArrowRightIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GalleryThumbnail } from "@/components/shared/gallery/gallery-thumbnail";
import type { ProductImagesState } from "@/hooks/use-product-form";

// Ordered attached images: position 1 is the cover. Changes stay in form state until Save product.
export function ProductImageStrip({ images }: { images: ProductImagesState }) {
  if (images.ids.length === 0) {
    return (
      <div className="border border-dashed border-line px-4 py-6 text-center text-13 text-ink/55">
        No images yet. Add from the gallery or upload new images.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      {images.ids.map((id, index) => (
        <div key={id} className="flex w-28 flex-col gap-1.5">
          <div className="relative aspect-square overflow-hidden border border-line">
            <GalleryThumbnail imageId={id} alt="Product image" className="size-full" />
            {index === 0 && (
              <span className="absolute top-0 left-0 bg-accent-500 px-1.5 py-0.5 font-condensed text-10 font-semibold text-canvas">
                Cover
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label="Remove image"
              onClick={() => images.remove(id)}
              className="absolute top-1 right-1 bg-canvas/85"
            >
              <XIcon strokeWidth={1.5} />
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label="Move left"
              disabled={index === 0}
              onClick={() => images.move(id, -1)}
            >
              <ArrowLeftIcon strokeWidth={1.5} />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label="Move right"
              disabled={index === images.ids.length - 1}
              onClick={() => images.move(id, 1)}
            >
              <ArrowRightIcon strokeWidth={1.5} />
            </Button>
            {index > 0 && (
              <Button
                type="button"
                variant="link"
                onClick={() => images.makeCover(id)}
                className="ml-auto text-accent-600"
              >
                Make cover
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
