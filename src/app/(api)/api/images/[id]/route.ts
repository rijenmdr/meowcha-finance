import { getGalleryImageForRoute } from "@/lib/queries/gallery";
import { getStorage } from "@/lib/storage";
import { requireSupabaseUser } from "@/lib/supabase/auth";
import { parseGalleryImageId } from "@/lib/validators/gallery";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSupabaseUser();
  } catch {
    return new Response("Unauthorized", { status: 401, headers: NO_STORE });
  }

  let imageId: string;
  try {
    imageId = parseGalleryImageId((await params).id);
  } catch {
    return new Response("Not found", { status: 404, headers: NO_STORE });
  }

  const image = await getGalleryImageForRoute(imageId);
  if (!image) return new Response("Not found", { status: 404, headers: NO_STORE });

  const bytes = await getStorage().read(image.storageKey);
  if (!bytes) return new Response("Not found", { status: 404, headers: NO_STORE });

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": String(bytes.byteLength),
      // Image content never changes for an id, and only this admin can fetch it.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
