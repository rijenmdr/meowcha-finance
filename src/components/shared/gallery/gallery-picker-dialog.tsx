"use client";

import { useRef, useState } from "react";
import { ArrowLeftIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { CornerBrackets } from "@/components/shared/corner-brackets";
import { MAX_PRODUCT_IMAGES } from "@/constants/gallery";
import { listGalleryFolderImagesAction } from "@/lib/actions/gallery";
import { plural } from "@/lib/utils/plural";
import type { GalleryFolder, GalleryImage } from "@/models/gallery";
import { GalleryFolderCard } from "./gallery-folder-card";
import { GalleryImageGrid } from "./gallery-image-grid";

export function GalleryPickerDialog({
  folders,
  attachedIds,
  onConfirm,
  onClose,
  onFolderChange,
  onUploadRequest,
}: {
  folders: GalleryFolder[];
  attachedIds: string[];
  onConfirm: (imageIds: string[]) => void;
  onClose: () => void;
  onFolderChange?: (folderId: string | null) => void;
  onUploadRequest: (folderId: string | null) => void;
}) {
  const requestRef = useRef(0);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [imagesError, setImagesError] = useState<string | null>(null);
  const [selection, setSelection] = useState<string[]>([]);

  const attachedSet = new Set(attachedIds);
  const maxSelectable = Math.max(0, MAX_PRODUCT_IMAGES - attachedIds.length);
  const activeFolder = activeFolderId ? (folders.find((folder) => folder.id === activeFolderId) ?? null) : null;

  async function openFolder(folderId: string) {
    const requestId = ++requestRef.current;
    setActiveFolderId(folderId);
    onFolderChange?.(folderId);
    setImages([]);
    setImagesError(null);
    setLoadingImages(true);
    try {
      const loaded = await listGalleryFolderImagesAction(folderId);
      if (requestRef.current !== requestId) return;
      setImages(loaded);
    } catch (error) {
      if (requestRef.current !== requestId) return;
      console.error("Failed to load gallery folder images", error);
      setImagesError("Couldn't load images in this folder.");
    } finally {
      if (requestRef.current === requestId) setLoadingImages(false);
    }
  }

  function backToFolders() {
    requestRef.current += 1;
    setActiveFolderId(null);
    onFolderChange?.(null);
    setImages([]);
    setImagesError(null);
    setLoadingImages(false);
  }

  function toggleSelection(image: GalleryImage) {
    if (attachedSet.has(image.id)) return;
    setSelection((current) => {
      if (current.includes(image.id)) return current.filter((id) => id !== image.id);
      if (current.length >= maxSelectable) return current;
      return [...current, image.id];
    });
  }

  function renderBody() {
    if (!activeFolder) {
      if (folders.length === 0) {
        return (
          <div className="border border-dashed border-line px-4 py-8 text-center text-13 text-ink/55">
            No folders yet. Use Upload images to add a folder and upload pictures.
          </div>
        );
      }
      return (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((folder) => (
            <GalleryFolderCard key={folder.id} folder={folder} onOpen={() => void openFolder(folder.id)} />
          ))}
        </div>
      );
    }

    if (loadingImages) {
      return (
        <div className="border border-dashed border-line px-4 py-8 text-center text-13 text-ink/55">
          Loading images…
        </div>
      );
    }
    if (imagesError) {
      return (
        <div role="alert" className="text-13 text-error">
          {imagesError}
        </div>
      );
    }
    return (
      <GalleryImageGrid
        images={images}
        emptyText="This folder has no images yet."
        selectedIds={new Set(selection)}
        disabledIds={attachedSet}
        onSelect={toggleSelection}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2.5rem)] max-w-2xl flex-col">
        <CornerBrackets />
        <DialogTitle className="shrink-0">Choose images</DialogTitle>
        <DialogDescription className="shrink-0 text-13 text-foreground/60">
          Pick from any folder. You can add up to {plural(maxSelectable, "more image")}.
        </DialogDescription>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-3">
          <div className="flex min-w-0 items-center gap-2">
            {activeFolder ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={backToFolders}>
                  <ArrowLeftIcon />
                  Folders
                </Button>
                <span className="truncate font-condensed text-17 font-semibold">{activeFolder.name}</span>
              </>
            ) : (
              <span className="text-13 text-ink/60">{plural(folders.length, "folder")}</span>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onUploadRequest(activeFolderId)}
            disabled={maxSelectable === 0}
          >
            <UploadIcon />
            Upload images
          </Button>
        </div>

        <div className="min-h-[min(15rem,40dvh)] min-w-0 overflow-y-auto">{renderBody()}</div>

        <DialogFooter className="shrink-0">
          <div className="mr-auto self-center text-12 text-ink/60">
            {selection.length > 0 ? `${selection.length} selected` : "No images selected"}
          </div>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={() => onConfirm(selection)} disabled={selection.length === 0}>
            Add selected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
