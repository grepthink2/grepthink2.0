/** Turns a picked picture into a class's banner: cropped to its middle, small, and without the photo's own data. */

/** What the file picker offers and what is accepted. */
export const BANNER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const BANNER_IMAGE_REFUSED = "This file can't be used. Choose a JPEG, PNG or WebP image.";

const MAX_WIDTH = 1200;
const RATIO = 3;

/** The 3:1 middle of a `width` × `height` picture, and the size to draw it at: at most 1200 × 400, never enlarged. */
export function bannerCrop(width: number, height: number) {
  const cropWidth = Math.min(width, height * RATIO);
  const cropHeight = cropWidth / RATIO;
  const outWidth = Math.max(RATIO, Math.min(MAX_WIDTH, Math.round(cropWidth)));
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    cropWidth,
    cropHeight,
    outWidth,
    outHeight: Math.round(outWidth / RATIO),
  };
}

/**
 * The picture as a JPEG banner. Drawing it again leaves out what the file says about it, such as where a photo was
 * taken, and turns a photo upright. Throws an Error a person can read when the file is not a picture the browser
 * can open.
 */
export async function toBannerImage(file: File): Promise<Blob> {
  if (!BANNER_IMAGE_TYPES.includes(file.type)) throw new Error(BANNER_IMAGE_REFUSED);
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error(BANNER_IMAGE_REFUSED);
  }
  try {
    const crop = bannerCrop(picture.width, picture.height);
    const canvas = document.createElement('canvas');
    canvas.width = crop.outWidth;
    canvas.height = crop.outHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(BANNER_IMAGE_REFUSED);
    // A JPEG has no transparency: without this, a logo's clear background would turn black.
    context.fillStyle = 'white';
    context.fillRect(0, 0, crop.outWidth, crop.outHeight);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      picture, crop.x, crop.y, crop.cropWidth, crop.cropHeight, 0, 0, crop.outWidth, crop.outHeight,
    );
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error(BANNER_IMAGE_REFUSED);
    return blob;
  } finally {
    picture.close();
  }
}
