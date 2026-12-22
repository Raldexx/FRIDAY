// Tiling for the AI model (Real-ESRGAN, always ×4). The picture is run in small overlapping
// pieces so memory stays flat; only the middle of each result is kept, so no seams show.
// Pure functions: the model itself is passed in by the worker.

export const MODEL_SCALE = 4;
const CORE = 168;
const PAD = 12;

/** Takes and returns planar RGB (all red, then green, then blue), values 0 to 1. */
export type Model = (rgb: Float32Array, width: number, height: number) => Promise<Float32Array>;

export async function enlarge(src: Uint8ClampedArray, width: number, height: number, model: Model, progress?: (done: number) => void): Promise<Uint8ClampedArray> {
  const outW = width * MODEL_SCALE;
  const out = new Uint8ClampedArray(outW * height * MODEL_SCALE * 4);
  const total = Math.ceil(width / CORE) * Math.ceil(height / CORE);
  let done = 0;

  for (let cy = 0; cy < height; cy += CORE) {
    for (let cx = 0; cx < width; cx += CORE) {
      const x0 = Math.max(0, cx - PAD), x1 = Math.min(width, cx + CORE + PAD);
      const y0 = Math.max(0, cy - PAD), y1 = Math.min(height, cy + CORE + PAD);
      const w = x1 - x0, h = y1 - y0;
      const input = new Float32Array(3 * w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const s = ((y0 + y) * width + x0 + x) * 4;
          for (let c = 0; c < 3; c++) input[c * w * h + y * w + x] = src[s + c] / 255;
        }
      }
      const result = await model(input, w, h);

      const rw = w * MODEL_SCALE, plane = rw * h * MODEL_SCALE;
      const right = Math.min(width, cx + CORE) * MODEL_SCALE, bottom = Math.min(height, cy + CORE) * MODEL_SCALE;
      for (let y = cy * MODEL_SCALE; y < bottom; y++) {
        for (let x = cx * MODEL_SCALE; x < right; x++) {
          const i = (y - y0 * MODEL_SCALE) * rw + (x - x0 * MODEL_SCALE);
          const o = (y * outW + x) * 4;
          out[o] = result[i] * 255;
          out[o + 1] = result[plane + i] * 255;
          out[o + 2] = result[2 * plane + i] * 255;
          out[o + 3] = 255;
        }
      }
      progress?.(++done / total);
    }
  }
  return out;
}
