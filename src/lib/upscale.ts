// Real upscaling: Lanczos-3 resampling and a careful unsharp mask. Pure functions on RGBA
// bytes (no DOM), so they run in a worker and are easy to test. Nothing is invented: the
// result is crisper than the browser's smoothing, not more detailed than the original.

/** Larger results need more memory than the window can safely get. */
export const MAX_OUTPUT_PIXELS = 40_000_000;

const LOBES = 3;
const SHARPEN_AMOUNT = 0.6;
/** Differences this small are noise or a smooth gradient and are left alone. */
const SHARPEN_THRESHOLD = 3;
/** The most a pixel may move, so edges do not get bright or dark rims. */
const SHARPEN_LIMIT = 24;

export type Progress = (done: number) => void;

export function tooLarge(width: number, height: number, scale: number): boolean {
  return width * height * scale * scale > MAX_OUTPUT_PIXELS;
}

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (Math.abs(x) >= LOBES) return 0;
  const p = Math.PI * x;
  return (LOBES * Math.sin(p) * Math.sin(p / LOBES)) / (p * p);
}

/** For every output position: the source positions it mixes and how much of each. */
function taps(src: number, dst: number): { at: number[]; w: number[] }[] {
  const scale = dst / src;
  return Array.from({ length: dst }, (_, i) => {
    const centre = (i + 0.5) / scale - 0.5;
    const first = Math.floor(centre) - LOBES + 1;
    const at: number[] = [];
    const w: number[] = [];
    let sum = 0;
    for (let k = first; k < first + 2 * LOBES; k++) {
      const weight = lanczos(centre - k);
      at.push(Math.min(src - 1, Math.max(0, k)));
      w.push(weight);
      sum += weight;
    }
    return { at, w: w.map(v => v / sum) };
  });
}

/** Lanczos-3, one output row at a time: only the few source rows in use are kept widened. */
export function resize(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number, progress?: Progress): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const across = taps(sw, dw);
  const down = taps(sh, dh);
  const rows = new Map<number, Float32Array>();

  // Colours are weighted by alpha, so invisible pixels cannot tint the edge of visible ones.
  const widen = (y: number): Float32Array => {
    const row = new Float32Array(dw * 4);
    for (let x = 0; x < dw; x++) {
      const { at, w } = across[x];
      for (let k = 0; k < at.length; k++) {
        const s = (y * sw + at[k]) * 4;
        const a = src[s + 3] * w[k];
        row[x * 4]     += src[s] * a;
        row[x * 4 + 1] += src[s + 1] * a;
        row[x * 4 + 2] += src[s + 2] * a;
        row[x * 4 + 3] += a;
      }
    }
    return row;
  };

  for (let y = 0; y < dh; y++) {
    const { at, w } = down[y];
    for (const key of rows.keys()) if (key < at[0]) rows.delete(key);
    const used = at.map(sy => {
      let row = rows.get(sy);
      if (!row) rows.set(sy, (row = widen(sy)));
      return row;
    });
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < used.length; k++) {
        const row = used[k], i = x * 4, f = w[k];
        r += row[i] * f; g += row[i + 1] * f; b += row[i + 2] * f; a += row[i + 3] * f;
      }
      const o = (y * dw + x) * 4;
      if (a > 0.5) {
        out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a;
      }
    }
    if (progress && y % 64 === 0) progress(y / dh);
  }
  return out;
}

/** Sharpens the brightness only (no colour fringes), in place. `radius` follows the enlargement. */
export function sharpen(px: Uint8ClampedArray, width: number, height: number, radius: number): void {
  const n = width * height;
  const luma = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) luma[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

  const r = Math.max(1, Math.round(radius));
  const weights = Array.from({ length: 2 * r + 1 }, (_, k) => r + 1 - Math.abs(k - r));
  const total = weights.reduce((a, b) => a + b, 0);
  const blur = (from: Uint8ClampedArray, stepX: number, stepY: number) => {
    const to = new Uint8ClampedArray(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const xx = Math.min(width - 1, Math.max(0, x + k * stepX));
          const yy = Math.min(height - 1, Math.max(0, y + k * stepY));
          sum += from[yy * width + xx] * weights[k + r];
        }
        to[y * width + x] = sum / total;
      }
    }
    return to;
  };
  const soft = blur(blur(luma, 1, 0), 0, 1);

  for (let i = 0; i < n; i++) {
    const diff = luma[i] - soft[i];
    if (Math.abs(diff) <= SHARPEN_THRESHOLD) continue;
    const add = Math.max(-SHARPEN_LIMIT, Math.min(SHARPEN_LIMIT, diff * SHARPEN_AMOUNT));
    px[i * 4] += add; px[i * 4 + 1] += add; px[i * 4 + 2] += add;
  }
}

export function upscale(src: Uint8ClampedArray, width: number, height: number, scale: number, progress?: Progress): Uint8ClampedArray {
  const dw = width * scale, dh = height * scale;
  const out = resize(src, width, height, dw, dh, p => progress?.(p * 0.8));
  progress?.(0.8);
  sharpen(out, dw, dh, scale / 2);
  progress?.(1);
  return out;
}
