import { invoke } from '@tauri-apps/api/core';
import { inTauri } from '@/lib/tauri';

// Anything worth knowing about goes to the console and, in the desktop app, to the log
// file kept by Rust (logs/friday.log in the app data folder).

type Level = 'error' | 'warn' | 'info';

/** A failure that repeats on every poll is written once in this time, not every second. */
const REPEAT_AFTER_MS = 5 * 60 * 1000;
const lastWritten = new Map<string, number>();

function describe(err: unknown): string {
  if (err === undefined) return '';
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === 'string') return err;
  try { return JSON.stringify(err); } catch { return String(err); }
}

function write(level: Level, context: string, err?: unknown) {
  const detail = describe(err);
  const message = detail ? `${context}: ${detail}` : context;
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.info)(message);
  if (!inTauri()) return;
  // Logging must never cause a problem of its own.
  invoke('log_from_ui', { level, message }).catch(() => {});
}

export const logError = (context: string, err?: unknown) => write('error', context, err);
export const logWarn  = (context: string, err?: unknown) => write('warn', context, err);

/** Like `logError`, but a given key is written at most once every few minutes. */
export function logErrorOnce(key: string, context: string, err?: unknown) {
  const now = Date.now();
  const last = lastWritten.get(key);
  if (last !== undefined && now - last < REPEAT_AFTER_MS) return;
  lastWritten.set(key, now);
  write('error', context, err);
}
