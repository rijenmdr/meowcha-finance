"use client";

import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FOLDER_NAME_MAX_LENGTH } from "@/constants/gallery";
import { useSubmitGalleryFolder } from "@/hooks/mutations/use-gallery-mutations";
import { useDialogStore } from "@/stores/use-dialog-store";
import { DialogOverlay } from "./dialog-overlay";

export function GalleryFolderDialog() {
  const submitFolder = useSubmitGalleryFolder();
  const editing = useDialogStore((state) => state.galleryFolder);
  const id = useId();

  function handleSubmit(fd: FormData) {
    return submitFolder(String(fd.get("name") || "").trim());
  }

  return (
    <DialogOverlay
      title={editing ? "Rename folder" : "Add folder"}
      description={
        editing
          ? "Renaming moves the folder's images to the new storage path."
          : "Folders keep the gallery tidy. Names are unique, ignoring case."
      }
      className="max-w-105"
      onSubmit={handleSubmit}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Folder name</FieldLabel>
        <Input
          id={`${id}-name`}
          type="text"
          name="name"
          defaultValue={editing?.name ?? ""}
          required
          pattern=".*\S.*"
          maxLength={FOLDER_NAME_MAX_LENGTH}
        />
        <FieldDescription>Up to {FOLDER_NAME_MAX_LENGTH} characters. Slashes aren&apos;t allowed.</FieldDescription>
      </Field>
    </DialogOverlay>
  );
}
