export interface CompressedImageResult {
  blob: Blob;
  previewDataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

const MAX_LONG_SIDE = 1280;
const TARGET_BYTES = 300 * 1024; // ~300 KB

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read selected image.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Image compression failed.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to create preview.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses an image to max 1280px on the long side and ~300 KB JPEG.
 */
export async function compressVisitPhoto(file: Blob): Promise<CompressedImageResult> {
  const img = await loadImage(file);
  const ratio = Math.min(1, MAX_LONG_SIDE / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * ratio));
  const targetHeight = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let quality = 0.82;
  let blob = await canvasToBlob(canvas, quality);

  while (blob.size > TARGET_BYTES && quality > 0.35) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, quality);
  }

  const previewDataUrl = await blobToDataUrl(blob);

  return {
    blob,
    previewDataUrl,
    sizeKb: Math.round(blob.size / 1024),
    width: targetWidth,
    height: targetHeight,
  };
}
