// Saved reports of finished game sessions (built in game.rs).

import type { Report } from '@/lib/insights';

export interface GameReport {
  name:      string;
  startedMs: number;
  endedMs:   number;
  report:    Report;
}

export const MAX_GAME_REPORTS = 10;

/** Newest first. */
export function addReport(list: GameReport[], next: GameReport): GameReport[] {
  return [next, ...list].slice(0, MAX_GAME_REPORTS);
}

const SERIES = ['cpu', 'ram', 'gpu', 'cpu_temp', 'gpu_temp', 'net_down'] as const;

function isReport(v: unknown): v is GameReport {
  const g = v as GameReport | null;
  return !!g && typeof g.name === 'string' && typeof g.startedMs === 'number' && typeof g.endedMs === 'number'
    && !!g.report && SERIES.every(k => Array.isArray(g.report[k]?.points));
}

export function normalizeReports(raw: unknown): GameReport[] {
  return Array.isArray(raw) ? raw.filter(isReport).slice(0, MAX_GAME_REPORTS) : [];
}

export function sessionMinutes(g: GameReport): number {
  return Math.max(1, Math.round((g.endedMs - g.startedMs) / 60_000));
}

/** When the history did not hold the whole session: how many minutes it did cover, else null. */
export function partialMinutes(g: GameReport): number | null {
  const missing = (g.endedMs - g.startedMs) / 1000 - g.report.span_secs;
  return missing > 60 ? Math.round(g.report.span_secs / 60) : null;
}
