import { Spinner } from "@/components/shared/spinner";
import type { GalleryUploadProgress } from "@/hooks/use-gallery-upload";
import { plural } from "@/lib/utils/plural";
import type { GalleryUploadOutcome } from "@/models/gallery";

function uploadStatusText(progress: GalleryUploadProgress | null | undefined): string {
  if (!progress) return "Preparing images…";
  if (progress.phase === "compressing") {
    return `Compressing image ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`;
  }
  if (progress.done > 0 && progress.done < progress.total) {
    return `Uploading images… ${progress.done} of ${progress.total} uploaded`;
  }
  return `Uploading ${plural(progress.total, "image")}…`;
}

export function GalleryUploadFeedback({
  uploading,
  progress,
  results,
}: {
  uploading: boolean;
  progress?: GalleryUploadProgress | null;
  results: GalleryUploadOutcome[];
}) {
  if (!uploading && results.length === 0) return null;

  const failures = results.filter((result) => result.error);
  const successCount = results.length - failures.length;

  return (
    <div className="flex flex-col gap-1.5">
      {uploading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 border border-line bg-surface px-3 py-2 text-12 text-ink/70"
        >
          <Spinner className="size-3.5 text-accent-600" />
          <span>{uploadStatusText(progress)}</span>
        </div>
      )}
      {!uploading && results.length > 0 && (
        <div role="status" className="text-12 text-ink/60">
          {successCount > 0
            ? `Uploaded ${plural(successCount, "image")}.`
            : "No images were uploaded."}
        </div>
      )}
      {failures.length > 0 && (
        <ul role="alert" className="flex list-none flex-col gap-1 text-12 text-error">
          {failures.map((failure, index) => (
            <li key={`${failure.name}-${index}`}>
              {failure.name}: {failure.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
