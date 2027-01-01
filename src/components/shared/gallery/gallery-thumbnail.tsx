/* eslint-disable @next/next/no-img-element -- images come from the session-protected /api/images route, which next/image's optimizer can't authenticate */
import { ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function GalleryThumbnail({ imageId, alt, className }: { imageId: string | null; alt: string; className?: string }) {
  if (!imageId) {
    return (
      <div aria-hidden className={cn("flex items-center justify-center bg-mist text-ink/25", className)}>
        <ImageIcon strokeWidth={1} className="size-6" />
      </div>
    );
  }
  return <img src={`/api/images/${imageId}`} alt={alt} loading="lazy" decoding="async" className={cn("bg-mist object-cover", className)} />;
}
