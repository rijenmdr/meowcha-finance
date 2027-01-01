"use client";

import { GalleryFileDropzone } from "@/components/shared/gallery/gallery-file-dropzone";
import { GalleryUploadFeedback } from "@/components/shared/gallery/gallery-upload-feedback";
import { useGalleryUpload } from "@/hooks/use-gallery-upload";

export function GalleryUploadPanel({ folderId }: { folderId: string }) {
  const { uploading, progress, results, uploadFiles } = useGalleryUpload();

  return (
    <div className="mb-4 flex flex-col gap-2.5">
      <GalleryFileDropzone
        onFiles={(files) => void uploadFiles(folderId, files)}
        disabled={uploading}
        loading={uploading}
      />
      <GalleryUploadFeedback uploading={uploading} progress={progress} results={results} />
    </div>
  );
}
