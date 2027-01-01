import { ProductEditorContainer } from "@/components/containers/products/product-editor-container";
import { getGalleryFolders } from "@/lib/queries/gallery";

export default async function NewProductPage() {
  const galleryFolders = await getGalleryFolders();

  return <ProductEditorContainer mode="new" product={null} variantIdsInUse={[]} galleryFolders={galleryFolders} />;
}
