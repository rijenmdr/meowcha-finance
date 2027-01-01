import { GalleryContainer } from "@/components/containers/gallery/gallery-container";
import { getGalleryPage } from "@/lib/queries/gallery";
import { toSearchParams } from "@/lib/utils/search-params";

export default async function GalleryPage({ searchParams }: PageProps<"/gallery">) {
  const params = toSearchParams(await searchParams);
  const data = await getGalleryPage(params.get("folder") || null);

  return <GalleryContainer data={data} />;
}
