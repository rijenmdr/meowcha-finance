import { ProductEditorContainer } from "@/components/containers/products/product-editor-container";
import { getGalleryFolders } from "@/lib/queries/gallery";
import { getProduct, getVariantIdsInUse } from "@/lib/queries/product";

export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  const { id } = await params;
  const [product, variantIdsInUse, galleryFolders] = await Promise.all([
    getProduct(id),
    getVariantIdsInUse(id),
    getGalleryFolders(),
  ]);

  return (
    <ProductEditorContainer
      mode="edit"
      product={product}
      variantIdsInUse={variantIdsInUse}
      galleryFolders={galleryFolders}
    />
  );
}
