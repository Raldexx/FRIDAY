import { describe, expect, it } from 'vitest';
import {
  MAX_EDGE, VEIL_MAX, VEIL_MIN, analyzePixels, contrast, contrastY, customThemeConfig, fitSize,
  luminanceOf, normalizeCustomTheme, shownLuminance, type CustomTheme,
} from '@/lib/customTheme';

/** n identical opaque pixels as RGBA data. */
const solid = (r: number, g: number, b: number, n = 200): number[] =>
  Array.from({ length: n }, () => [r, g, b, 255]).flat();

const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

describe('fitSize', () => {
  it('shrinks the long side to the limit and keeps the shape', () => {
    expect(fitSize(4000, 2000)).toEqual({ width: MAX_EDGE, height: 640 });
    expect(fitSize(2000, 4000)).toEqual({ width: 640, height: MAX_EDGE });
  });

  it('leaves a small picture alone, and one exactly at the limit', () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(MAX_EDGE, 100)).toEqual({ width: MAX_EDGE, height: 100 });
  });

  it('never makes a side zero', () => {
    expect(fitSize(100000, 10)).toEqual({ width: MAX_EDGE, height: 1 });
    expect(fitSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('colour maths', () => {
  it('knows the extremes', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#336699', '#336699')).toBeCloseTo(1, 5);
    expect(luminanceOf([0, 0, 0])).toBe(0);
    expect(luminanceOf([255, 255, 255])).toBeCloseTo(1, 5);
  });
});

describe('analyzePixels', () => {
  it('picks the strongest colour and makes it light', () => {
    const look = analyzePixels(solid(200, 20, 20));
    const [r, g, b] = hexToRgb(look.accent);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(contrast(look.accent, look.base)).toBeGreaterThanOrEqual(4.5);
  });

  it('follows the colour that fills most of the picture', () => {
    const look = analyzePixels([...solid(30, 60, 220, 300), ...solid(220, 30, 30, 20)]);
    const [r, , b] = hexToRgb(look.accent);
    expect(b).toBeGreaterThan(r);
  });

  it('gives a very dark base from the average colour', () => {
    const look = analyzePixels(solid(240, 200, 40));
    expect(luminanceOf(hexToRgb(look.base))).toBeLessThan(0.03);
  });

  it('a grey picture gets a light grey accent, not a random colour', () => {
    for (const grey of [[0, 0, 0], [128, 128, 128], [255, 255, 255]]) {
      const look = analyzePixels(solid(grey[0], grey[1], grey[2]));
      const [r, g, b] = hexToRgb(look.accent);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
      expect(Math.min(r, g, b)).toBeGreaterThan(200);
    }
  });

  it('a dark picture gets the weakest veil, a white one a stronger one', () => {
    expect(analyzePixels(solid(0, 0, 0)).veil).toBe(VEIL_MIN);
    const white = analyzePixels(solid(255, 255, 255)).veil;
    expect(white).toBeGreaterThan(VEIL_MIN);
    expect(white).toBeLessThanOrEqual(VEIL_MAX);
  });

  it('keeps the text readable on pictures from black to white', () => {
    for (const v of [0, 40, 90, 140, 200, 255]) {
      for (const pixels of [solid(v, v, v), solid(v, 0, 0), solid(0, v, 0), solid(0, 0, v), solid(v, v, 0)]) {
        const look = analyzePixels(pixels);
        const config = customThemeConfig({ file: 'bg-1.jpg', ...look });
        const [r, g, b] = hexToRgb(config.textPrimary);
        const brightest = Math.max(...[0, 4, 8].map(i => luminanceOf([pixels[i], pixels[i + 1], pixels[i + 2]])));
        const shown = shownLuminance(brightest, look.veil);
        expect(contrastY(luminanceOf([r, g, b]), shown)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('judges the bright part, not the average', () => {
    // Mostly dark, but a tenth is white: the veil still has to cover the white.
    const look = analyzePixels([...solid(10, 10, 10, 180), ...solid(255, 255, 255, 40)]);
    expect(look.veil).toBeGreaterThan(VEIL_MIN);
  });

  it('ignores see-through pixels and copes with no data', () => {
    const clear = Array.from({ length: 50 }, () => [255, 0, 0, 0]).flat();
    expect(analyzePixels(clear)).toEqual(analyzePixels([]));
    expect(analyzePixels([])).toEqual({ accent: '#e5e7eb', base: '#14141a', veil: VEIL_MIN });
    expect(() => analyzePixels([1, 2, 3])).not.toThrow();
  });
});

describe('customThemeConfig', () => {
  const theme: CustomTheme = { file: 'bg-1734550000000.jpg', accent: '#7aa2ff', base: '#0e1220', veil: 0.35 };
  const config = customThemeConfig(theme);

  it('fits the artist theme shape, with no picture of its own', () => {
    expect(config.photo).toBe('');
    expect(config.bg).toContain('linear-gradient');
    expect(config.accent).toBe('#7aa2ff');
  });

  it('writes the colours the app parses as plain #rrggbb', () => {
    expect(config.textPrimary).toMatch(/^#[0-9a-f]{6}$/);
    expect(config.accentSoft).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('text is near white and clearly lighter than the accent base', () => {
    expect(contrast(config.textPrimary, theme.base)).toBeGreaterThan(12);
  });
});

describe('normalizeCustomTheme', () => {
  const good = { file: 'bg-1734550000000.jpg', accent: '#7AA2FF', base: '#0e1220', veil: 0.4 };

  it('accepts a good one and tidies it', () => {
    expect(normalizeCustomTheme(good)).toEqual({ ...good, accent: '#7aa2ff' });
  });

  it('keeps the veil in range', () => {
    expect(normalizeCustomTheme({ ...good, veil: 0 })?.veil).toBe(VEIL_MIN);
    expect(normalizeCustomTheme({ ...good, veil: 5 })?.veil).toBe(VEIL_MAX);
  });

  it('refuses anything wrong, including a file name that points elsewhere', () => {
    const bad = [
      undefined, null, 'x', 5, [], {},
      { ...good, file: '../secrets.json' },
      { ...good, file: 'bg-12.png' },
      { ...good, file: 'sub/bg-12.jpg' },
      { ...good, file: 5 },
      { ...good, accent: 'red' },
      { ...good, accent: '#fff' },
      { ...good, base: undefined },
      { ...good, veil: '0.4' },
      { ...good, veil: NaN },
    ];
    for (const raw of bad) expect(normalizeCustomTheme(raw)).toBeNull();
  });
});
