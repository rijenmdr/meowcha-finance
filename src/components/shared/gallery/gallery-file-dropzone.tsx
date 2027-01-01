"use client";

import { useRef, useState } from "react";
import { CameraIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/shared/spinner";
import { ACCEPTED_IMAGE_TYPES } from "@/constants/gallery";
import { cn } from "@/lib/utils/cn";

export function GalleryFileDropzone({
  onFiles,
  disabled,
  loading,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const blocked = Boolean(disabled || loading);

  function handleFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > 0) onFiles(files);
  }

  return (
    <div
      aria-busy={loading || undefined}
      onDragOver={(event) => {
        if (blocked) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (blocked) return;
        event.preventDefault();
        setDragging(false);
        handleFiles(event.dataTransfer.files);
      }}
      className={cn(
        "flex flex-col items-center gap-2.5 border border-dashed px-4 py-5 text-center transition-colors",
        dragging ? "border-accent-500 bg-accent-500/6" : "border-line bg-surface/50",
        disabled && "opacity-60",
      )}
    >
      {loading ? (
        <div className="flex items-center gap-2 text-13 text-ink/70">
          <Spinner className="size-4 text-accent-600" />
          <span>Uploading images…</span>
        </div>
      ) : (
        <>
          <div className="text-13 text-ink/60">Drag and drop images here, or</div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={blocked}
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon />
              Choose images
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={blocked}
              onClick={() => cameraInputRef.current?.click()}
            >
              <CameraIcon />
              Camera
            </Button>
          </div>
          <div className="text-11 text-ink/50">
            Up to 10 images per batch · JPEG, PNG, WebP or AVIF · max 20 MB each
          </div>
        </>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        multiple
        disabled={blocked}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={blocked}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
