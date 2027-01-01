export interface GalleryFolder {
  id: string;
  name: string;
  imageCount: number;
  coverImageId: string | null;
}

export interface GalleryImage {
  id: string;
  folderId: string;
  width: number;
  height: number;
  byteSize: number;
  createdAt: string;
}

export interface GalleryFolderDeleteInfo {
  imageCount: number;
  products: string[];
}

export interface DeleteGalleryFolderResult {
  deleted: boolean;
  products: string[];
}

export interface DeleteGalleryImageResult {
  deleted: boolean;
  products: string[];
}

export type GalleryUploadFileResult =
  | { ok: true; image: GalleryImage }
  | { ok: false; error: string };

export interface GalleryUploadOutcome {
  name: string;
  error: string | null;
}
