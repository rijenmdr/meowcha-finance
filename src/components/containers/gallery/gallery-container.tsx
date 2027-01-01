import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared/panel";
import type { getGalleryPage } from "@/lib/queries/gallery";
import { GalleryFolderView } from "./gallery-folder-view";
import { GalleryFoldersView } from "./gallery-folders-view";

type GalleryPageData = Awaited<ReturnType<typeof getGalleryPage>>;

export function GalleryContainer({ data }: { data: GalleryPageData }) {
  if (data.folder) return <GalleryFolderView folder={data.folder} images={data.images} />;

  if (data.missingFolder) {
    return (
      <Panel className="p-6">
        <div className="font-condensed text-20 font-semibold">Folder not found</div>
        <div className="mt-2 text-13 text-ink/60">That folder may have been deleted or the link is stale.</div>
        <Button variant="outline" asChild className="mt-4">
          <Link href="/gallery">Back to gallery</Link>
        </Button>
      </Panel>
    );
  }

  return <GalleryFoldersView folders={data.folders} />;
}
