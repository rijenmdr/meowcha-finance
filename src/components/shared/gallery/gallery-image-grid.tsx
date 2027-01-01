"use client";

import { CheckIcon } from "lucide-react";
import { DeleteButton } from "@/components/shared/icon-button";
import { Spinner } from "@/components/shared/spinner";
import { cn } from "@/lib/utils/cn";
import type { GalleryImage } from "@/models/gallery";
import { GalleryThumbnail } from "./gallery-thumbnail";

export function GalleryImageGrid({
  images,
  emptyText,
  selectedIds,
  disabledIds,
  deletingIds,
  onSelect,
  onDelete,
}: {
  images: GalleryImage[];
  emptyText: string;
  selectedIds?: ReadonlySet<string>;
  disabledIds?: ReadonlySet<string>;
  deletingIds?: ReadonlySet<string>;
  onSelect?: (image: GalleryImage) => void;
  onDelete?: (image: GalleryImage) => void;
}) {
  if (images.length === 0) {
    return <div className="border border-dashed border-line px-4 py-8 text-center text-13 text-ink/55">{emptyText}</div>;
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {images.map((image) => {
        const selected = selectedIds?.has(image.id) ?? false;
        const disabled = disabledIds?.has(image.id) ?? false;
        const deleting = deletingIds?.has(image.id) ?? false;

        if (onSelect) {
          return (
            <button
              key={image.id}
              type="button"
              onClick={() => onSelect(image)}
              disabled={disabled}
              aria-pressed={selected}
              className={cn(
                "relative block aspect-square cursor-pointer overflow-hidden border text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
                selected ? "border-accent-500 ring-2 ring-accent-500/40" : "border-line",
                disabled && "opacity-60",
              )}
            >
              <GalleryThumbnail imageId={image.id} alt="Gallery image" className="size-full" />
              {disabled && (
                <span className="absolute inset-x-0 bottom-0 bg-shade/75 px-1.5 py-0.5 text-center text-10 text-canvas">
                  Added
                </span>
              )}
              {selected && !disabled && (
                <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center bg-accent-500 text-canvas">
                  <CheckIcon className="size-3" strokeWidth={2} />
                </span>
              )}
            </button>
          );
        }

        return (
          <div
            key={image.id}
            aria-busy={deleting || undefined}
            className="relative aspect-square overflow-hidden border border-line"
          >
            <GalleryThumbnail imageId={image.id} alt="Gallery image" className="size-full" />
            {deleting && (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-canvas/75 text-12 text-ink/70"
              >
                <Spinner className="size-4 text-accent-600" />
                <span>Deleting…</span>
              </div>
            )}
            {onDelete && !deleting && (
              <div className="absolute top-1.5 right-1.5 bg-canvas/85 p-0.5">
                <DeleteButton onClick={() => onDelete(image)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
