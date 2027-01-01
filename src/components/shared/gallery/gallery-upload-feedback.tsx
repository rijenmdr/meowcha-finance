import { plural } from "@/lib/utils/plural";
import type { GalleryUploadOutcome } from "@/models/gallery";

export function GalleryUploadFeedback({
  uploading,
  results,
}: {
  uploading: boolean;
  results: GalleryUploadOutcome[];
}) {
  if (!uploading && results.length === 0) return null;

  const failures = results.filter((result) => result.error);
  const successCount = results.length - failures.length;

  return (
    <div className="flex flex-col gap-1.5">
      {uploading && (
        <div role="status" className="text-12 text-ink/60">
          Compressing and uploading images…
        </div>
      )}
      {!uploading && results.length > 0 && (
        <div className="text-12 text-ink/60">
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
