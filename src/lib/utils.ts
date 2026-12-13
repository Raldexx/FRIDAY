import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmtSpeed(kbs: number): string {
  if (kbs >= 1024) return `${(kbs / 1024).toFixed(1)} MB/s`;
  return `${kbs.toFixed(0)} KB/s`;
}

/**
 * Font size for the big number on a card, as CSS. The number shrinks with the width of the
 * card and with the number of characters, so "12.3 MB/s" fits as well as "45%" does and the
 * card never grows. `cqw` is the card's own width (the card is a container, see MetricCard);
 * 0.62 is roughly the width of one character in em.
 */
export function fitFontSize(chars: number, maxPx = 38): string {
  return `min(${maxPx}px, calc(100cqw / ${Math.max(1, chars)} / 0.62))`;
}

export function fmtTemp(t: number | null): string {
  return t != null ? `${Math.round(t)}°C` : 'N/A';
}

export function fmtUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return `${h}h ${m}m`;
}

export function colorForPct(pct: number): string {
  if (pct > 85) return '#ef4444';
  if (pct > 65) return '#f59e0b';
  return '';
}
