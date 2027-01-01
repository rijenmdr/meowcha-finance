"use client";

import { useRouter } from "next/navigation";
import { DeleteButton, EditButton } from "@/components/shared/icon-button";
import { Panel } from "@/components/shared/panel";
import { GalleryFolderCard } from "@/components/shared/gallery/gallery-folder-card";
import { useDeleteGalleryFolder } from "@/hooks/mutations/use-gallery-mutations";
import { useDialogStore } from "@/stores/use-dialog-store";
import type { GalleryFolder } from "@/models/gallery";

export function GalleryFoldersView({ folders }: { folders: GalleryFolder[] }) {
  const router = useRouter();
  const openDialog = useDialogStore((state) => state.open);
  const { deleteFolder, deletingId } = useDeleteGalleryFolder();

  if (folders.length === 0) {
    return (
      <Panel className="px-4 py-6 text-13 text-ink/55">
        No folders yet. Use Add folder to create one, then upload images into it.
      </Panel>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {folders.map((folder) => (
        <GalleryFolderCard
          key={folder.id}
          folder={folder}
          onOpen={() => router.push(`/gallery?folder=${encodeURIComponent(folder.id)}`)}
          actions={
            <>
              <EditButton
                onClick={() => openDialog("galleryFolder", { galleryFolder: folder })}
                disabled={deletingId !== null}
              />
              <DeleteButton
                onClick={() => void deleteFolder(folder)}
                disabled={deletingId !== null}
                loading={deletingId === folder.id}
              />
            </>
          }
        />
      ))}
    </div>
  );
}
