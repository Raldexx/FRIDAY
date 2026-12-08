import { invoke } from '@tauri-apps/api/core';

// User data (settings, notes, secrets). In the desktop app it is kept in JSON files by
// the Rust side. In a plain browser (`npm run dev`) there is no Rust side, so the same
// data goes to localStorage and the UI still works.
//
// Everything is read once at start-up into `cache`, so the rest of the app can keep
// reading it synchronously. Writes update the cache first and are sent to Rust in order.

type Name = 'settings' | 'notes' | 'secrets';
const NAMES: Name[] = ['settings', 'notes', 'secrets'];

interface Snapshot { settings: unknown; notes: unknown; secrets: unknown }

// Where the old versions kept their data.
const SETTINGS_KEY = 'friday_settings_v1';
const NOTES_KEY    = 'friday_notes';
const OPENAI_KEY   = 'friday_openai_key';

const cache: Partial<Record<Name, unknown>> = {};
const queue: Record<Name, Promise<void>> = {
  settings: Promise.resolve(), notes: Promise.resolve(), secrets: Promise.resolve(),
};
// A name is file-backed once Rust has confirmed it. Anything else keeps using localStorage,
// so data is never split between the two places.
const fileBacked: Partial<Record<Name, boolean>> = {};

export const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function parseJson(raw: string | null): unknown {
  if (!raw) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}

/** What the old versions left in localStorage, in the shape the files use now. */
function readLegacy(): Partial<Record<Name, unknown>> {
  const out: Partial<Record<Name, unknown>> = {};
  const settings = parseJson(localStorage.getItem(SETTINGS_KEY));
  const notes    = parseJson(localStorage.getItem(NOTES_KEY));
  const openai   = localStorage.getItem(OPENAI_KEY);
  if (settings !== undefined) out.settings = settings;
  if (notes    !== undefined) out.notes    = notes;
  if (openai)                 out.secrets  = { openai_key: openai };
  return out;
}

function removeLegacy(name: Name) {
  const key = { settings: SETTINGS_KEY, notes: NOTES_KEY, secrets: OPENAI_KEY }[name];
  localStorage.removeItem(key);
}

function fallBackToLocalStorage() {
  const legacy = readLegacy();
  for (const name of NAMES) {
    if (cache[name] === undefined && legacy[name] !== undefined) cache[name] = legacy[name];
  }
}

/** Call once before the app renders. Never throws. */
export async function initStorage(): Promise<void> {
  if (!inTauri()) { fallBackToLocalStorage(); return; }
  let snap: Snapshot;
  try {
    snap = await invoke<Snapshot>('storage_load');
  } catch (e) {
    console.error('storage: data files not usable, using localStorage instead', e);
    fallBackToLocalStorage();
    return;
  }
  const legacy = readLegacy();
  for (const name of NAMES) {
    const stored = snap[name];
    if (stored !== null && stored !== undefined) {
      cache[name] = stored;
      fileBacked[name] = true;
      continue;
    }
    const old = legacy[name];
    if (old === undefined) { fileBacked[name] = true; continue; }
    // First start after the update: move what the old version kept in localStorage.
    // The old entry is removed only after Rust confirmed the write.
    try {
      await invoke('storage_save', { name, data: old });
      cache[name] = old;
      fileBacked[name] = true;
      removeLegacy(name);
    } catch (e) {
      console.error(`storage: could not move ${name} to the data folder, keeping it in localStorage`, e);
      cache[name] = old;
    }
  }
}

export function getStored<T>(name: 'settings' | 'notes', fallback: T): T {
  const v = cache[name];
  return v === undefined || v === null ? fallback : (v as T);
}

export function setStored(name: 'settings' | 'notes', value: unknown): void {
  cache[name] = value;
  if (!fileBacked[name]) {
    localStorage.setItem(name === 'settings' ? SETTINGS_KEY : NOTES_KEY, JSON.stringify(value));
    return;
  }
  queue[name] = queue[name]
    .then(() => invoke<void>('storage_save', { name, data: value }))
    .catch(e => console.error(`storage: could not save ${name}`, e));
}

export function getSecret(key: string): string | undefined {
  const secrets = cache.secrets as Record<string, string> | undefined;
  return secrets?.[key];
}
