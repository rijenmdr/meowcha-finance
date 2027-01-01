import { useState } from "react";
import {
  createFolderAction,
  deleteFolderAction,
  deleteImageAction,
  getGalleryFolderDeleteInfoAction,
  getGalleryImageProductsAction,
  renameFolderAction,
} from "@/lib/actions/gallery";
import { newId } from "@/lib/utils/new-id";
import { plural } from "@/lib/utils/plural";
import { confirm, notify } from "@/stores/use-confirm-store";
import { useDialogStore } from "@/stores/use-dialog-store";
import type { GalleryFolder, GalleryImage } from "@/models/gallery";

function quotedNames(names: string[]): string {
  return names.map((name) => `"${name}"`).join(", ");
}

export function useSubmitGalleryFolder() {
  return async function submitGalleryFolder(name: string): Promise<string | undefined> {
    const { galleryFolder, close } = useDialogStore.getState();
    const message = galleryFolder
      ? await renameFolderAction({ id: galleryFolder.id, name })
      : await createFolderAction({ id: newId(), name });
    if (message) return message;
    close();
    return undefined;
  };
}

export function useDeleteGalleryFolder() {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function deleteFolder(folder: GalleryFolder): Promise<boolean> {
    let info;
    try {
      info = await getGalleryFolderDeleteInfoAction(folder.id);
    } catch (error) {
      console.error("Failed to check gallery folder usage", error);
      await notify({ title: "Couldn't check this folder", description: "Check your connection and try again." });
      return false;
    }

    if (info.products.length > 0) {
      await notify({
        title: "Can't delete this folder",
        description: `Images in "${folder.name}" are used by ${quotedNames(info.products)}. Remove those images from the products first.`,
      });
      return false;
    }

    const confirmed = await confirm({
      title: `Delete "${folder.name}"?`,
      description:
        info.imageCount > 0
          ? `Its ${plural(info.imageCount, "image")} will be deleted too.`
          : "This folder will be permanently deleted.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return false;

    setDeletingId(folder.id);
    try {
      const result = await deleteFolderAction(folder.id);
      if (!result.deleted) {
        await notify({
          title: "Can't delete this folder",
          description: `Images in "${folder.name}" are used by ${quotedNames(result.products)}. Remove those images from the products first.`,
        });
        return false;
      }
      return true;
    } catch (error) {
      console.error("Failed to delete gallery folder", error);
      await notify({ title: "Couldn't delete this folder", description: "Check your connection and try again." });
      return false;
    } finally {
      setDeletingId(null);
    }
  }

  return { deleteFolder, deletingId };
}

export function useDeleteGalleryImage() {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function deleteImage(image: GalleryImage): Promise<boolean> {
    let products: string[];
    try {
      products = await getGalleryImageProductsAction(image.id);
    } catch (error) {
      console.error("Failed to check gallery image usage", error);
      await notify({ title: "Couldn't check this image", description: "Check your connection and try again." });
      return false;
    }

    if (products.length > 0) {
      await notify({
        title: "Can't delete this image",
        description: `This image is used by ${quotedNames(products)}. Remove it from those products first.`,
      });
      return false;
    }

    const confirmed = await confirm({
      title: "Delete this image?",
      description: "It will be permanently removed from the gallery.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return false;

    setDeletingId(image.id);
    try {
      const result = await deleteImageAction(image.id);
      if (!result.deleted) {
        await notify({
          title: "Can't delete this image",
          description: `This image is used by ${quotedNames(result.products)}. Remove it from those products first.`,
        });
        return false;
      }
      return true;
    } catch (error) {
      console.error("Failed to delete gallery image", error);
      await notify({ title: "Couldn't delete this image", description: "Check your connection and try again." });
      return false;
    } finally {
      setDeletingId(null);
    }
  }

  return { deleteImage, deletingId };
}
