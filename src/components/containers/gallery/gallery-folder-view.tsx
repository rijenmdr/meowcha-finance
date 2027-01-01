"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GalleryImageGrid } from "@/components/shared/gallery/gallery-image-grid";
import { Spinner } from "@/components/shared/spinner";
import { useDeleteGalleryFolder, useDeleteGalleryImage } from "@/hooks/mutations/use-gallery-mutations";
import { plural } from "@/lib/utils/plural";
import { useDialogStore } from "@/stores/use-dialog-store";
import type { GalleryFolder, GalleryImage } from "@/models/gallery";
import { GalleryUploadPanel } from "./gallery-upload-panel";

export function GalleryFolderView({ folder, images }: { folder: GalleryFolder; images: GalleryImage[] }) {
  const router = useRouter();
  const openDialog = useDialogStore((state) => state.open);
  const { deleteFolder, deletingId: deletingFolderId } = useDeleteGalleryFolder();
  const { deleteImage, deletingId: deletingImageId } = useDeleteGalleryImage();
  const deletingFolder = deletingFolderId === folder.id;

  async function handleDeleteFolder() {
    const deleted = await deleteFolder(folder);
    if (deleted) router.push("/gallery");
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="icon-sm" asChild>
            <Link href="/gallery" aria-label="Back to folders">
              <ArrowLeftIcon strokeWidth={1.5} />
            </Link>
          </Button>
          <div>
            <h2 className="font-condensed text-20 font-semibold">{folder.name}</h2>
            <div className="text-12 text-ink/60">{plural(images.length, "image")}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={deletingFolder}
            onClick={() => openDialog("galleryFolder", { galleryFolder: folder })}
          >
            <PencilIcon strokeWidth={1.5} />
            Rename
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={deletingFolder}
            aria-busy={deletingFolder || undefined}
            onClick={() => void handleDeleteFolder()}
          >
            {deletingFolder ? <Spinner /> : <Trash2Icon strokeWidth={1.5} />}
            {deletingFolder ? "Deleting…" : "Delete folder"}
          </Button>
        </div>
      </div>

      <GalleryUploadPanel folderId={folder.id} />
      <GalleryImageGrid
        images={images}
        emptyText="No images in this folder yet. Upload some above."
        deletingIds={deletingImageId ? new Set([deletingImageId]) : undefined}
        onDelete={(image) => void deleteImage(image)}
      />
    </div>
  );
}
