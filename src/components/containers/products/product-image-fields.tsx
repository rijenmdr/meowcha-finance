"use client";

import { useState } from "react";
import { ImagePlusIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { GalleryPickerDialog } from "@/components/shared/gallery/gallery-picker-dialog";
import { GalleryUploadDialog } from "@/components/shared/gallery/gallery-upload-dialog";
import { MAX_PRODUCT_IMAGES } from "@/constants/gallery";
import type { ProductImagesState } from "@/hooks/use-product-form";
import type { GalleryFolder } from "@/models/gallery";
import { ProductImageStrip } from "./product-image-strip";

// Picker and upload dialogs for a product's images. Uploads persist immediately; attachments stay local until Save.
export function ProductImageFields({
  images,
  folders: initialFolders,
}: {
  images: ProductImagesState;
  folders: GalleryFolder[];
}) {
  const [folders, setFolders] = useState(initialFolders);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFolderId, setUploadFolderId] = useState<string | null>(null);
  const [lastPickerFolderId, setLastPickerFolderId] = useState<string | null>(null);

  const full = images.ids.length >= MAX_PRODUCT_IMAGES;

  function openUpload(folderId: string | null) {
    setPickerOpen(false);
    setUploadFolderId(folderId);
    setUploadOpen(true);
  }

  return (
    <Field>
      <FieldLabel>Images</FieldLabel>
      <ProductImageStrip images={images} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setPickerOpen(true)} disabled={full}>
          <ImagePlusIcon strokeWidth={1.5} />
          Add from gallery
        </Button>
        <Button type="button" variant="outline" onClick={() => openUpload(lastPickerFolderId)} disabled={full}>
          <UploadIcon strokeWidth={1.5} />
          Upload images
        </Button>
      </div>
      <FieldDescription>
        The first image is the cover. Up to {MAX_PRODUCT_IMAGES} images per product. Uploads stay in the gallery even if you
        cancel this edit.
      </FieldDescription>

      {pickerOpen && (
        <GalleryPickerDialog
          folders={folders}
          attachedIds={images.ids}
          onConfirm={(ids) => {
            images.add(ids);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
          onFolderChange={setLastPickerFolderId}
          onUploadRequest={openUpload}
        />
      )}

      {uploadOpen && (
        <GalleryUploadDialog
          folders={folders}
          initialFolderId={uploadFolderId}
          onClose={() => setUploadOpen(false)}
          onUploaded={(_folderId, uploaded) => images.add(uploaded.map((image) => image.id))}
          onFoldersChanged={setFolders}
        />
      )}
    </Field>
  );
}
