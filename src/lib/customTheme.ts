// Custom picture theme: turns the user's own picture into a theme like the artist themes.
// Pure functions only (no DOM, no React), so they are easy to test. Reading the picture and
// drawing it on a canvas lives in backgroundImage.ts.

import type { ThemeConfig } from '@/lib/theme';

/** The picture is shrunk until its long side is at most this many pixels. */
export const MAX_EDGE = 1280;
export const JPEG_QUALITY = 0.85;
/** The same limit the Rust side enforces. */
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;

/** The darkening layer is never weaker than the one the artist themes use. */
export const VEIL_MIN = 0.28;
export const VEIL_MAX = 0.6;

/** ArtistBackground shows the picture with filter: brightness(0.70). Keep the two in step. */
const BRIGHTNESS = 0.7;
/** Light text on the brightest part of the picture must reach this contrast. */
const MIN_CONTRAST = 4.5;
/** A cautious guess for how bright the theme's text is (it is near white). */
const TEXT_LUMINANCE = 0.8;

/** What is kept in the settings: the saved file and the three numbers worked out from it. */
export interface CustomTheme {
  file:   string;
  accent: string;  // '#rrggbb', a light colour that reads on a dark screen
  base:   string;  // '#rrggbb', a very dark tint of the picture's average colour
  veil:   number;  // strength of the dark layer over the picture, VEIL_MIN to VEIL_MAX
}

export type Look = Omit<CustomTheme, 'file'>;

type Rgb = [number, number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ── Sizes ─────────────────────────────────────────────────────────────────────

/** The size to shrink to: the long side becomes MAX_EDGE, a smaller picture is left alone. */
export function fitSize(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

// ── Colour helpers ────────────────────────────────────────────────────────────

const toHex = (rgb: Rgb) => '#' + rgb.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');

function fromHex(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function linear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminanceOf([r, g, b]: Rgb): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** Contrast ratio between two luminances, 1 to 21. */
export function contrastY(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

export function contrast(hexA: string, hexB: string): number {
  return contrastY(luminanceOf(fromHex(hexA)), luminanceOf(fromHex(hexB)));
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** t = 0 gives a, t = 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const x = fromHex(a), y = fromHex(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

const rgbText = (hex: string) => fromHex(hex).join(',');

// ── Reading the picture's colours ─────────────────────────────────────────────

/** The luminance of the brightest part of the picture as it is shown, after the brightness filter and the veil. */
export function shownLuminance(brightestY: number, veil: number): number {
  return brightestY * (BRIGHTNESS * (1 - veil)) ** 2.2;
}

/** The weakest veil that keeps light text readable over the picture's bright parts. */
function veilFor(brightestY: number): number {
  const limit = (TEXT_LUMINANCE + 0.05) / MIN_CONTRAST - 0.05;
  if (brightestY <= 0) return VEIL_MIN;
  const needed = (limit / brightestY) ** (1 / 2.2);
  return clamp(1 - needed / BRIGHTNESS, VEIL_MIN, VEIL_MAX);
}

const FALLBACK: Look = { accent: '#e5e7eb', base: '#14141a', veil: VEIL_MIN };

/**
 * Works out the theme colours from RGBA pixel data (a small copy of the picture is enough).
 * Accent: the strongest colour in the picture, made light. A grey picture gets a light grey.
 * Base: the average colour, made very dark. Veil: as strong as the bright parts need.
 */
export function analyzePixels(rgba: ArrayLike<number>): Look {
  const sum = [0, 0, 0];
  const lights: number[] = [];
  const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let count = 0;
  let totalWeight = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    count++;
    sum[0] += r; sum[1] += g; sum[2] += b;
    lights.push(luminanceOf([r, g, b]));

    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const v = max / 255;
    const s = max === 0 ? 0 : (max - min) / max;
    if (s < 0.25 || v < 0.2) continue;
    const bucket = buckets[Math.min(11, Math.floor(rgbToHsl([r, g, b])[0] / 30))];
    const w = s * v;
    bucket.w += w; bucket.r += r * w; bucket.g += g * w; bucket.b += b * w;
    totalWeight += w;
  }
  if (count === 0) return { ...FALLBACK };

  lights.sort((a, b) => a - b);
  const brightest = lights[Math.floor(0.9 * (lights.length - 1))];

  const [bh, bs] = rgbToHsl([sum[0] / count, sum[1] / count, sum[2] / count]);
  const base = toHex(hslToRgb(bh, Math.min(bs, 0.45), 0.09));

  const best = buckets.reduce((a, b) => (b.w > a.w ? b : a));
  // Too few colourful pixels: the picture is (nearly) grey.
  let accent = FALLBACK.accent;
  if (best.w > 0 && totalWeight >= count * 0.01) {
    const [h, s] = rgbToHsl([best.r / best.w, best.g / best.w, best.b / best.w]);
    accent = toHex(hslToRgb(h, clamp(s, 0.5, 0.9), 0.7));
  }

  return { accent, base, veil: veilFor(brightest) };
}

// ── Building the theme ────────────────────────────────────────────────────────

/** The theme in the same shape as the artist themes. `photo` is filled in by the caller. */
export function customThemeConfig(t: CustomTheme): ThemeConfig {
  const text = mix('#ffffff', t.accent, 0.1);
  return {
    bg:              `linear-gradient(160deg,${mix(t.base, '#000000', 0.4)} 0%,${t.base} 55%,${mix(t.base, t.accent, 0.12)} 100%)`,
    accent:          t.accent,
    accentSoft:      mix(t.accent, t.base, 0.5),
    cardBg:          `rgba(${rgbText(t.base)},0.22)`,
    cardBorder:      `rgba(${rgbText(t.accent)},0.25)`,
    textPrimary:     text,
    textMuted:       `rgba(${rgbText(text)},0.62)`,
    sparkline:       t.accent,
    nowPlayingColor: t.accent,
    banner:          '',
    bannerBg:        `rgba(${rgbText(t.accent)},0.15)`,
    bannerBorder:    `rgba(${rgbText(t.accent)},0.30)`,
    bannerText:      t.accent,
    photo:           '',
  };
}

// ── Reading saved data ────────────────────────────────────────────────────────

const FILE_NAME = /^bg-\d{1,20}\.jpg$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** Turns whatever is in the settings file into a valid custom theme, or null. */
export function normalizeCustomTheme(raw: unknown): CustomTheme | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (typeof r.file !== 'string' || !FILE_NAME.test(r.file)) return null;
  if (typeof r.accent !== 'string' || !HEX.test(r.accent)) return null;
  if (typeof r.base !== 'string' || !HEX.test(r.base)) return null;
  if (typeof r.veil !== 'number' || !Number.isFinite(r.veil)) return null;
  return { file: r.file, accent: r.accent.toLowerCase(), base: r.base.toLowerCase(), veil: clamp(r.veil, VEIL_MIN, VEIL_MAX) };
}
