"use client";

import type { ReactNode } from "react";
import { Panel } from "@/components/shared/panel";
import { plural } from "@/lib/utils/plural";
import type { GalleryFolder } from "@/models/gallery";
import { GalleryThumbnail } from "./gallery-thumbnail";

export function GalleryFolderCard({
  folder,
  onOpen,
  actions,
}: {
  folder: GalleryFolder;
  onOpen: () => void;
  actions?: ReactNode;
}) {
  return (
    <Panel className="flex min-w-0 flex-col">
      <button
        type="button"
        onClick={onOpen}
        className="block w-full cursor-pointer text-left hover:bg-accent-500/5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="aspect-[4/3] w-full overflow-hidden border-b border-line-soft">
          <GalleryThumbnail imageId={folder.coverImageId} alt="" className="size-full" />
        </div>
        <div className="px-3 pt-2.5 pb-2">
          <div className="truncate font-condensed text-17 font-semibold">{folder.name}</div>
          <div className="text-12 text-ink/60">{plural(folder.imageCount, "image")}</div>
        </div>
      </button>
      {actions && <div className="flex justify-end border-t border-line-soft px-2 py-1.5">{actions}</div>}
    </Panel>
  );
}
