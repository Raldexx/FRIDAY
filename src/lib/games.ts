// Which programs count as games. Pure data and functions; Rust does the watching (game.rs).

import { normalizeProcess } from '@/lib/automation';
import type { Profile } from '@/lib/dashboard';

/** What is saved: only the user's changes, so games added to the ready list later still arrive. */
export interface GameSettings {
  enabled: boolean;
  extra:   string[];
  removed: string[];
}

export const DEFAULT_GAMES_SETTINGS: GameSettings = { enabled: false, extra: [], removed: [] };
export const MAX_EXTRA_GAMES = 100;

/** Process names of well-known games, written as `normalizeProcess` writes them. */
export const DEFAULT_GAMES: readonly string[] = [
  'cs2', 'csgo', 'dota2', 'valorant-win64-shipping', 'league of legends', 'fortniteclient-win64-shipping',
  'r5apex', 'r5apex_dx12', 'overwatch', 'rainbowsix', 'tslgame', 'escapefromtarkov', 'rustclient', 'destiny2',
  'gta5', 'gta5_enhanced', 'rdr2', 'cyberpunk2077', 'witcher3', 'eldenring', 'darksoulsiii', 'sekiro', 'armoredcore6',
  'bg3', 'bg3_dx11', 'starfield', 'skyrimse', 'fallout4', 'hogwartslegacy', 'rocketleague', 'fc24', 'fc25',
  'forzahorizon5', 'eurotrucks2', 'minecraft.windows', 'robloxplayerbeta', 'terraria', 'stardew valley',
  'hollow_knight', 'hades', 'hades2', 'helldivers2', 'palworld-win64-shipping', 'wow', 'ffxiv_dx11', 'genshinimpact',
];

function cleanList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const names = raw.filter((v): v is string => typeof v === 'string').map(normalizeProcess).filter(Boolean);
  return [...new Set(names)].slice(0, MAX_EXTRA_GAMES);
}

export function normalizeGames(raw: unknown): GameSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { enabled: r.enabled === true, extra: cleanList(r.extra), removed: cleanList(r.removed) };
}

/** The list as it applies: the ready games without the removed ones, plus the user's own. */
export function gameList(g: GameSettings): string[] {
  return [...new Set([...DEFAULT_GAMES.filter(n => !g.removed.includes(n)), ...g.extra])].sort();
}

export function addGame(g: GameSettings, name: string): GameSettings {
  const n = normalizeProcess(name);
  if (!n) return g;
  const removed = g.removed.filter(x => x !== n);
  if (DEFAULT_GAMES.includes(n) || g.extra.includes(n) || g.extra.length >= MAX_EXTRA_GAMES) return { ...g, removed };
  return { ...g, removed, extra: [...g.extra, n] };
}

export function removeGame(g: GameSettings, name: string): GameSettings {
  const n = normalizeProcess(name);
  const extra = g.extra.filter(x => x !== n);
  const removed = DEFAULT_GAMES.includes(n) && !g.removed.includes(n) ? [...g.removed, n] : g.removed;
  return { ...g, extra, removed };
}

/** What Rust should look for. Empty (nothing is scanned) unless tracking or a game profile wants it. */
export function watchList(g: GameSettings, profiles: Profile[]): string[] {
  const wanted = g.enabled || profiles.some(p => p.autoEnabled && p.condition?.kind === 'game');
  return wanted ? gameList(g) : [];
}
