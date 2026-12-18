// Application Manager: the shapes Rust sends (apps.rs) and the small helpers around them.

/** One program that is running, with all its processes added together. */
export interface RunningApp {
  name:        string;
  count:       number;
  cpu_percent: number;
  mem_mb:      number;
  exe?:        string | null;
}

/** A Start Menu shortcut that can be started. */
export interface LaunchableApp {
  name: string;
  path: string;
}

export type StartupSource = 'user-registry' | 'machine-registry' | 'user-folder' | 'machine-folder';

/** An app that starts with Windows. */
export interface StartupEntry {
  id:         string;
  name:       string;
  command:    string;
  source:     StartupSource;
  enabled:    boolean;
  can_toggle: boolean;
}

/** How many recently started apps are remembered. */
export const MAX_RECENT = 6;

// Windows paths do not care about letter case, so two spellings are the same app.
const key = (path: string) => path.toLowerCase();

/** Cleans what was saved: only text, no repeats, no more than MAX_RECENT. */
export function normalizeRecents(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item === '' || seen.has(key(item))) continue;
    seen.add(key(item));
    out.push(item);
    if (out.length === MAX_RECENT) break;
  }
  return out;
}

/** Puts an app at the front of the recent list (an app that was already there moves up). */
export function pushRecent(recents: string[], path: string): string[] {
  return normalizeRecents([path, ...recents.filter(p => key(p) !== key(path))]);
}

/** The recent paths as apps, newest first. An app that is not in the menu any more is dropped. */
export function recentApps(recents: string[], apps: LaunchableApp[]): LaunchableApp[] {
  const byPath = new Map(apps.map(a => [key(a.path), a]));
  const out: LaunchableApp[] = [];
  for (const p of recents) {
    const app = byPath.get(key(p));
    if (app) out.push(app);
  }
  return out;
}

/** Search: names that start with the text come first, then names that contain it. */
export function filterApps(apps: LaunchableApp[], query: string): LaunchableApp[] {
  const q = query.trim().toLowerCase();
  if (q === '') return apps;
  const starts: LaunchableApp[] = [];
  const contains: LaunchableApp[] = [];
  for (const app of apps) {
    const name = app.name.toLowerCase();
    if (name.startsWith(q)) starts.push(app);
    else if (name.includes(q)) contains.push(app);
  }
  return [...starts, ...contains];
}

/** Memory in MB as a short text: "512 MB", "1.4 GB". */
export function fmtMem(mb: number): string {
  if (mb < 1024) return `${Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** A command that returns the error text instead of hiding it, so the window can show it. */
export async function tryInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return { ok: true, value: await invoke<T>(cmd, args) };
  } catch (e) {
    return { ok: false, error: typeof e === 'string' ? e : e instanceof Error ? e.message : String(e) };
  }
}
