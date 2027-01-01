"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { CornerBrackets } from "@/components/shared/corner-brackets";
import { FOLDER_NAME_MAX_LENGTH } from "@/constants/gallery";
import { useGalleryUpload } from "@/hooks/use-gallery-upload";
import { createFolderAction } from "@/lib/actions/gallery";
import { newId } from "@/lib/utils/new-id";
import type { GalleryFolder, GalleryImage } from "@/models/gallery";
import { GalleryFileDropzone } from "./gallery-file-dropzone";
import { GalleryUploadFeedback } from "./gallery-upload-feedback";

export function GalleryUploadDialog({
  folders,
  initialFolderId,
  onClose,
  onUploaded,
  onFoldersChanged,
}: {
  folders: GalleryFolder[];
  initialFolderId?: string | null;
  onClose: () => void;
  onUploaded: (folderId: string, images: GalleryImage[]) => void;
  onFoldersChanged?: (folders: GalleryFolder[]) => void;
}) {
  const selectId = useId();
  const { uploading, progress, results, uploadFiles } = useGalleryUpload();
  const [folderList, setFolderList] = useState(folders);
  const [selectedFolderId, setSelectedFolderId] = useState(() =>
    initialFolderId && folders.some((folder) => folder.id === initialFolderId) ? initialFolderId : "",
  );
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);

  async function handleCreateFolder() {
    const name = newFolderName.trim();
    if (!name) {
      setFolderError("Enter a folder name.");
      return;
    }
    setCreatingFolder(true);
    setFolderError(null);
    try {
      const id = newId();
      const message = await createFolderAction({ id, name });
      if (message) {
        setFolderError(message);
        return;
      }
      const created: GalleryFolder = { id, name, imageCount: 0, coverImageId: null };
      const nextFolders = [...folderList, created].sort((a, b) => a.name.localeCompare(b.name));
      setFolderList(nextFolders);
      onFoldersChanged?.(nextFolders);
      setSelectedFolderId(id);
      setNewFolderOpen(false);
      setNewFolderName("");
    } catch (error) {
      console.error("Failed to create gallery folder", error);
      setFolderError("Couldn't create the folder. Try again.");
    } finally {
      setCreatingFolder(false);
    }
  }

  async function handleUploadFiles(files: File[]) {
    if (!selectedFolderId) return;
    const folderId = selectedFolderId;
    const uploaded = await uploadFiles(folderId, files);
    if (uploaded.length === 0) return;

    const nextFolders = folderList.map((folder) =>
      folder.id === folderId
        ? {
            ...folder,
            imageCount: folder.imageCount + uploaded.length,
            coverImageId: folder.coverImageId ?? uploaded[0]?.id ?? null,
          }
        : folder,
    );
    setFolderList(nextFolders);
    onFoldersChanged?.(nextFolders);
    onUploaded(folderId, uploaded);
  }

  const busy = uploading || creatingFolder;

  return (
    <Dialog open onOpenChange={(open) => !open && !uploading && onClose()}>
      <DialogContent
        showCloseButton={!uploading}
        className="flex max-h-[calc(100dvh-2.5rem)] max-w-lg flex-col"
      >
        <CornerBrackets />
        <DialogTitle className="shrink-0">Upload images</DialogTitle>
        <DialogDescription className="shrink-0 text-13 text-foreground/60">
          Choose a folder, then add images. Each one is resized to 1600 px and saved as WebP.
        </DialogDescription>

        <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto">
        <Field>
          <FieldLabel htmlFor={selectId}>Folder</FieldLabel>
          <div className="flex items-end gap-2">
            <NativeSelect
              id={selectId}
              value={selectedFolderId}
              onChange={(event) => setSelectedFolderId(event.target.value)}
              disabled={busy}
            >
              <NativeSelectOption value="">Select a folder</NativeSelectOption>
              {folderList.map((folder) => (
                <NativeSelectOption key={folder.id} value={folder.id}>
                  {folder.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              type="button"
              variant="outline"
              onClick={() => setNewFolderOpen(true)}
              disabled={busy || newFolderOpen}
              className="shrink-0"
            >
              New folder
            </Button>
          </div>
          {folderError && <FieldError>{folderError}</FieldError>}
          {newFolderOpen && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreateFolder();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <Input
                type="text"
                aria-label="New folder name"
                placeholder="Folder name"
                maxLength={FOLDER_NAME_MAX_LENGTH}
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                disabled={creatingFolder}
                autoFocus
                className="min-w-0 flex-1"
              />
              <Button type="submit" size="sm" disabled={creatingFolder}>
                {creatingFolder ? "Adding…" : "Add"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creatingFolder}
                onClick={() => {
                  setNewFolderOpen(false);
                  setNewFolderName("");
                  setFolderError(null);
                }}
              >
                Cancel
              </Button>
            </form>
          )}
        </Field>

        {selectedFolderId ? (
          <GalleryFileDropzone
            onFiles={(files) => void handleUploadFiles(files)}
            disabled={busy}
            loading={uploading}
          />
        ) : (
          <div className="border border-dashed border-line px-4 py-6 text-center text-13 text-ink/55">
            Choose a folder before uploading images.
          </div>
        )}

        <GalleryUploadFeedback uploading={uploading} progress={progress} results={results} />
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={uploading}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
