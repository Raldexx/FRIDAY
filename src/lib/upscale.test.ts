import { describe, it, expect } from 'vitest';
import { resize, sharpen, tooLarge, upscale } from '@/lib/upscale';

const image = (w: number, h: number, at: (x: number, y: number) => number[]) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(at(x, y), (y * w + x) * 4);
  return px;
};

describe('upscale', () => {
  it('keeps a single colour exactly and returns the new size', () => {
    const out = upscale(image(5, 4, () => [10, 120, 230, 255]), 5, 4, 3);
    expect(out).toHaveLength(15 * 12 * 4);
    expect([...new Set(Array.from({ length: 180 }, (_, i) => out.slice(i * 4, i * 4 + 4).join()))]).toEqual(['10,120,230,255']);
  });

  it('does not let transparent pixels tint visible ones', () => {
    const out = resize(image(4, 1, x => (x < 2 ? [255, 0, 0, 0] : [0, 0, 255, 255])), 4, 1, 8, 2);
    for (let i = 0; i < out.length; i += 4) if (out[i + 3] > 0) expect(out[i]).toBe(0);
  });

  it('sharpens an edge and leaves flat areas alone', () => {
    const px = image(10, 3, x => { const v = x < 5 ? 80 : 160; return [v, v, v, 255]; });
    sharpen(px, 10, 3, 1);
    expect(px[0]).toBe(80);
    expect(px[4 * 4]).toBeLessThan(80);
    expect(px[5 * 4]).toBeGreaterThan(160);
  });

  it('refuses results that would not fit in memory', () => {
    expect(tooLarge(1920, 1080, 4)).toBe(false);
    expect(tooLarge(4000, 3000, 2)).toBe(true);
  });
});
