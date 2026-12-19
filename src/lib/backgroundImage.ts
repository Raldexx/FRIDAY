// Reads the picture the user chose, shrinks it and works out the theme colours.
// Needs a browser (canvas), so it is not covered by the plain TypeScript tests; the sizing
// and colour rules it relies on are in customTheme.ts and are.

import { JPEG_QUALITY, MAX_PICTURE_BYTES, analyzePixels, fitSize, type Look } from '@/lib/customTheme';

export type PictureErrorCode = 'notImage' | 'tooLarge' | 'failed';

export class PictureProblem extends Error {
  constructor(public code: PictureErrorCode) { super(code); }
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));

/** A canvas filled with black first, so see-through parts of a PNG do not turn out odd. */
function blankCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PictureProblem('failed');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

/** Returns the shrunken JPEG as base64 (ready for the `background_save` command) and the theme colours. */
export async function prepareBackground(file: File): Promise<{ data: string; look: Look }> {
  if (!file.type.startsWith('image/')) throw new PictureProblem('notImage');

  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new PictureProblem('notImage'); }

  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const full = blankCanvas(width, height);
    full.ctx.drawImage(bitmap, 0, 0, width, height);

    let blob = await toJpeg(full.canvas, JPEG_QUALITY);
    if (blob && blob.size > MAX_PICTURE_BYTES) blob = await toJpeg(full.canvas, 0.7);
    if (!blob) throw new PictureProblem('failed');
    if (blob.size > MAX_PICTURE_BYTES) throw new PictureProblem('tooLarge');

    // A tiny copy is enough to read the colours from.
    const small = blankCanvas(64, 64);
    small.ctx.drawImage(bitmap, 0, 0, 64, 64);
    const look = analyzePixels(small.ctx.getImageData(0, 0, 64, 64).data);

    return { data: toBase64(new Uint8Array(await blob.arrayBuffer())), look };
  } finally {
    bitmap.close();
  }
}
