import { describe, it, expect } from 'vitest';
import { enlarge, type Model } from '@/lib/aiUpscale';

/** Stands in for the network: plain ×4 pixel repetition. */
const repeat: Model = async (rgb, w, h) => {
  const out = new Float32Array(3 * w * h * 16);
  for (let c = 0; c < 3; c++)
    for (let y = 0; y < h * 4; y++)
      for (let x = 0; x < w * 4; x++)
        out[c * w * h * 16 + y * w * 4 + x] = rgb[c * w * h + (y >> 2) * w + (x >> 2)];
  return out;
};

describe('AI tiling', () => {
  it('puts every piece in its place', async () => {
    const w = 400, h = 200;
    const src = new Uint8ClampedArray(w * h * 4).map((_, i) => (i * 7) % 251);
    const steps: number[] = [];
    const out = await enlarge(src, w, h, repeat, p => steps.push(p));
    let wrong = 0;
    for (let y = 0; y < h * 4; y++)
      for (let x = 0; x < w * 4; x++)
        for (let c = 0; c < 3; c++)
          if (out[(y * w * 4 + x) * 4 + c] !== src[((y >> 2) * w + (x >> 2)) * 4 + c]) wrong++;
    expect(wrong).toBe(0);
    expect(steps).toHaveLength(6);
    expect(steps[steps.length - 1]).toBe(1);
  });
});
