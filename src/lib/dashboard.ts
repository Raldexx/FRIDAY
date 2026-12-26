// Dashboard layout: which cards are shown, in what order, how wide, and the profiles that
// remember a layout. Pure data and pure functions, no React, so it is easy to test.

export const CARD_IDS = ['cpu', 'ram', 'gpu', 'net', 'disk', 'spotify', 'procs', 'notes', 'timer'] as const;
export type CardId = typeof CARD_IDS[number];

/** The window is narrow: a card is either half of a row or a whole row. */
export type CardSize = 'half' | 'full';

export interface CardLayout {
  id:     CardId;
  size:   CardSize;
  hidden: boolean;
}

import { NAV_POSITIONS, type NavPosition } from '@/lib/nav';

export type PresetId = 'standard' | 'minimal' | 'monitor' | 'work' | 'night' | 'gaming';
/** The ready profiles a new install starts with. */
const PRESET_IDS: PresetId[] = ['standard', 'minimal', 'monitor', 'work', 'night', 'gaming'];

/** How the screen looks while a profile is active. 'keep' leaves the current setting alone. */
export interface Appearance {
  mode:  'keep' | 'light' | 'dark';
  theme: 'keep' | 'none' | 'custom';
}

/** "When this happens, use this profile". Only stored here; the app starts acting on it in a later step. */
export type Condition =
  | { kind: 'time'; from: string; to: string }
  | { kind: 'program'; exe: string }
  | { kind: 'song'; match: string }
  | { kind: 'game' };

export const MAX_CONDITION_LENGTH = 64;

export interface Profile {
  id:      string;
  /** What the user typed. Without it a preset shows its translated name. */
  name?:   string;
  preset?: PresetId;
  /** Every card, in display order; hidden ones keep their place in the list. */
  cards:   CardLayout[];
  appearance: Appearance;
  /** Where the navigation bar sits while this profile is active. */
  nav: NavPosition;
  condition?: Condition;
  /** The switch for the condition. Off unless the user turns it on; it cannot be on without a condition. */
  autoEnabled: boolean;
}

export interface DashboardSettings {
  activeId: string;
  profiles: Profile[];
}

export const MAX_PROFILES = 12;
export const MAX_NAME_LENGTH = 24;

const DEFAULT_SIZE: Record<CardId, CardSize> = {
  cpu: 'half', ram: 'half', gpu: 'half', net: 'half', disk: 'half',
  spotify: 'half', procs: 'full', notes: 'half', timer: 'half',
};

/** The listed cards first, in that order; every other card follows, hidden. */
function layoutOf(shown: [CardId, CardSize?][]): CardLayout[] {
  const shownIds = shown.map(([id]) => id);
  return [
    ...shown.map(([id, size]) => ({ id, size: size ?? DEFAULT_SIZE[id], hidden: false })),
    ...CARD_IDS.filter(id => !shownIds.includes(id)).map(id => ({ id, size: DEFAULT_SIZE[id], hidden: true })),
  ];
}

const keepAppearance = (): Appearance => ({ mode: 'keep', theme: 'keep' });

function preset(id: PresetId): Profile {
  const base = { nav: 'bottom' as const, id, preset: id, autoEnabled: false };
  switch (id) {
    case 'minimal': return { ...base, appearance: keepAppearance(), cards: layoutOf([['cpu'], ['ram'], ['spotify', 'full']]) };
    case 'monitor': return { ...base, appearance: keepAppearance(), cards: layoutOf([['cpu'], ['ram'], ['gpu'], ['net'], ['disk', 'full'], ['procs']]) };
    case 'work':    return { ...base, appearance: keepAppearance(), cards: layoutOf([['cpu'], ['ram'], ['notes'], ['timer'], ['procs']]), condition: { kind: 'time', from: '09:00', to: '18:00' } };
    case 'night':   return { ...base, appearance: { mode: 'dark', theme: 'keep' }, cards: layoutOf([['cpu'], ['ram'], ['spotify', 'full']]), condition: { kind: 'time', from: '22:00', to: '06:00' } };
    case 'gaming':  return { ...base, appearance: { mode: 'dark', theme: 'keep' }, cards: layoutOf([['cpu'], ['gpu'], ['ram'], ['net'], ['spotify']]), condition: { kind: 'game' } };
    default:        return { ...base, appearance: keepAppearance(), cards: layoutOf(CARD_IDS.map(c => [c] as [CardId])) };
  }
}

/** "standard" is exactly the screen the app had before dashboards existed. */
export function defaultDashboard(): DashboardSettings {
  return { activeId: 'standard', profiles: PRESET_IDS.map(preset) };
}

// ── Reading saved data ────────────────────────────────────────────────────────

const isCardId = (v: unknown): v is CardId => typeof v === 'string' && (CARD_IDS as readonly string[]).includes(v);

function normalizeCards(raw: unknown): CardLayout[] {
  const seen = new Set<CardId>();
  const cards: CardLayout[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (!isCardId(r.id) || seen.has(r.id)) continue;
    seen.add(r.id);
    cards.push({
      id: r.id,
      size: r.size === 'half' || r.size === 'full' ? r.size : DEFAULT_SIZE[r.id],
      hidden: r.hidden === true,
    });
  }
  // A card that is missing (for example one added in a later version) shows up at the end.
  for (const id of CARD_IDS) if (!seen.has(id)) cards.push({ id, size: DEFAULT_SIZE[id], hidden: false });
  return cards;
}

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizeAppearance(raw: unknown): Appearance {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    mode:  r.mode === 'light' || r.mode === 'dark' ? r.mode : 'keep',
    // The artist themes are gone; a profile that used one gets the default look.
    theme: r.theme === 'madison' || r.theme === 'icardi' ? 'none' : r.theme === 'none' || r.theme === 'custom' ? r.theme : 'keep',
  };
}

function cleanText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const text = v.trim().slice(0, MAX_CONDITION_LENGTH);
  return text || undefined;
}

/** A condition that is not complete or not valid is dropped. */
export function normalizeCondition(raw: unknown): Condition | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (r.kind === 'game') return { kind: 'game' };
  if (r.kind === 'time') {
    return typeof r.from === 'string' && typeof r.to === 'string' && TIME_OF_DAY.test(r.from) && TIME_OF_DAY.test(r.to)
      ? { kind: 'time', from: r.from, to: r.to }
      : undefined;
  }
  if (r.kind === 'program') {
    const exe = cleanText(r.exe);
    return exe ? { kind: 'program', exe } : undefined;
  }
  if (r.kind === 'song') {
    const match = cleanText(r.match);
    return match ? { kind: 'song', match } : undefined;
  }
  return undefined;
}

function cleanName(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const name = v.trim().slice(0, MAX_NAME_LENGTH);
  return name || undefined;
}

/** Turns whatever is in the settings file into valid dashboard settings. */
export function normalizeDashboard(raw: unknown): DashboardSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const profiles: Profile[] = [];
  const ids = new Set<string>();
  for (const item of Array.isArray(r.profiles) ? r.profiles : []) {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id || ids.has(p.id) || profiles.length >= MAX_PROFILES) continue;
    ids.add(p.id);
    const presetId = PRESET_IDS.find(x => x === p.preset);
    const profile: Profile = { id: p.id, cards: normalizeCards(p.cards), appearance: normalizeAppearance(p.appearance), nav: NAV_POSITIONS.find(x => x === p.nav) ?? 'bottom', autoEnabled: false };
    const name = cleanName(p.name);
    if (name) profile.name = name;
    if (presetId) profile.preset = presetId;
    const condition = normalizeCondition(p.condition);
    if (condition) {
      profile.condition = condition;
      profile.autoEnabled = p.autoEnabled === true;
    }
    profiles.push(profile);
  }
  if (profiles.length === 0) return defaultDashboard();
  const activeId = typeof r.activeId === 'string' && ids.has(r.activeId) ? r.activeId : profiles[0].id;
  return { activeId, profiles };
}

// ── Reading the current state ─────────────────────────────────────────────────

export function activeProfile(d: DashboardSettings): Profile {
  return d.profiles.find(p => p.id === d.activeId) ?? d.profiles[0];
}

/** The name to show: the user's own, else the translated preset name, else the fallback. */
export function profileLabel(p: Profile, presetNames: Record<PresetId, string>, fallback: string): string {
  return p.name ?? (p.preset ? presetNames[p.preset] : fallback);
}

/** The entries for the tray menu: every profile with the name the window shows for it. */
export function trayProfiles(d: DashboardSettings, presetNames: Record<PresetId, string>, newName: (n: number) => string): Array<{ id: string; label: string }> {
  return d.profiles.map((p, i) => ({ id: p.id, label: profileLabel(p, presetNames, newName(i + 1)) }));
}

// ── Changing cards (all return new arrays) ────────────────────────────────────

const indexOf = (cards: CardLayout[], id: CardId) => cards.findIndex(c => c.id === id);

/** The moved card takes the place of the card it is dropped on. */
export function moveCard(cards: CardLayout[], id: CardId, toId: CardId): CardLayout[] {
  const from = indexOf(cards, id);
  const to = indexOf(cards, toId);
  if (from < 0 || to < 0 || from === to) return cards;
  const next = cards.slice();
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}

/** One step earlier (-1) or later (1) among the cards that are shown. */
export function moveStep(cards: CardLayout[], id: CardId, dir: -1 | 1): CardLayout[] {
  const visible = cards.filter(c => !c.hidden);
  const at = visible.findIndex(c => c.id === id);
  const neighbour = visible[at + dir];
  if (at < 0 || !neighbour) return cards;
  return moveCard(cards, id, neighbour.id);
}

export function toggleSize(cards: CardLayout[], id: CardId): CardLayout[] {
  return cards.map(c => (c.id === id ? { ...c, size: c.size === 'half' ? 'full' : 'half' } : c));
}

export function setHidden(cards: CardLayout[], id: CardId, hidden: boolean): CardLayout[] {
  return cards.map(c => (c.id === id ? { ...c, hidden } : c));
}

// ── Changing profiles (all return new settings) ───────────────────────────────

export function setActive(d: DashboardSettings, id: string): DashboardSettings {
  return d.profiles.some(p => p.id === id) ? { ...d, activeId: id } : d;
}

export function updateActiveCards(d: DashboardSettings, cards: CardLayout[]): DashboardSettings {
  return { ...d, profiles: d.profiles.map(p => (p.id === d.activeId ? { ...p, cards } : p)) };
}

/** A new profile starts as a copy of the current one and becomes the active one. The condition is not copied: two profiles would then fire on the same thing. */
export function addProfile(d: DashboardSettings, name: string): DashboardSettings {
  if (d.profiles.length >= MAX_PROFILES) return d;
  let n = 1;
  while (d.profiles.some(p => p.id === `custom-${n}`)) n++;
  const id = `custom-${n}`;
  const current = activeProfile(d);
  const profile: Profile = { id, cards: current.cards.map(c => ({ ...c })), appearance: { ...current.appearance }, nav: current.nav, autoEnabled: false };
  const clean = cleanName(name);
  if (clean) profile.name = clean;
  return { activeId: id, profiles: [...d.profiles, profile] };
}

/** An empty name removes the custom name (a preset goes back to its translated name). */
export function renameProfile(d: DashboardSettings, id: string, name: string): DashboardSettings {
  const clean = cleanName(name);
  return {
    ...d,
    profiles: d.profiles.map(p => {
      if (p.id !== id) return p;
      const { name: _old, ...rest } = p;
      return clean ? { ...rest, name: clean } : rest;
    }),
  };
}

/** True when a ready profile is still exactly as it came: layout, look, condition and a switch that is off. */
export function isPresetDefault(p: Profile): boolean {
  if (!p.preset) return false;
  const original = preset(p.preset);
  return p.cards.length === original.cards.length
    && p.cards.every((c, i) => c.id === original.cards[i].id && c.size === original.cards[i].size && c.hidden === original.cards[i].hidden)
    && p.appearance.mode === original.appearance.mode
    && p.appearance.theme === original.appearance.theme
    && JSON.stringify(p.condition) === JSON.stringify(original.condition)
    && p.autoEnabled === original.autoEnabled;
}

/** Puts a ready profile fully back as it came (layout, look, hours or other condition, switch off). Its name stays. Profiles made by the user have no original. */
export function resetProfile(d: DashboardSettings, id: string): DashboardSettings {
  const target = d.profiles.find(p => p.id === id);
  if (!target?.preset) return d;
  const original = preset(target.preset);
  return {
    ...d,
    profiles: d.profiles.map(p => {
      if (p.id !== id) return p;
      const { condition: _old, ...rest } = p;
      return { ...rest, cards: original.cards, appearance: original.appearance, autoEnabled: original.autoEnabled, ...(original.condition ? { condition: original.condition } : {}) };
    }),
  };
}

/** Replaces the look of one profile. */
export function setNav(d: DashboardSettings, id: string, nav: NavPosition): DashboardSettings {
  return { ...d, profiles: d.profiles.map(p => (p.id === id ? { ...p, nav } : p)) };
}

export function setAppearance(d: DashboardSettings, id: string, appearance: Appearance): DashboardSettings {
  const clean = normalizeAppearance(appearance);
  return { ...d, profiles: d.profiles.map(p => (p.id === id ? { ...p, appearance: clean } : p)) };
}

/** Sets or (with null) removes the condition of one profile. A wrong one counts as none. Without a condition the auto switch goes off. */
export function setCondition(d: DashboardSettings, id: string, condition: Condition | null): DashboardSettings {
  const clean = condition ? normalizeCondition(condition) : undefined;
  return {
    ...d,
    profiles: d.profiles.map(p => {
      if (p.id !== id) return p;
      const { condition: _old, ...rest } = p;
      return clean ? { ...rest, condition: clean } : { ...rest, autoEnabled: false };
    }),
  };
}

/** Turns the auto switch of one profile on or off. It cannot go on without a condition. */
export function setAutoEnabled(d: DashboardSettings, id: string, on: boolean): DashboardSettings {
  return { ...d, profiles: d.profiles.map(p => (p.id === id ? { ...p, autoEnabled: on && p.condition !== undefined } : p)) };
}

/** The ready profiles this dashboard does not have (any more). */
export function missingPresets(d: DashboardSettings): PresetId[] {
  return PRESET_IDS.filter(id => !d.profiles.some(p => p.preset === id));
}

/** Adds a ready profile at the end. The active profile stays as it is. */
export function addPreset(d: DashboardSettings, id: PresetId): DashboardSettings {
  if (d.profiles.length >= MAX_PROFILES || !PRESET_IDS.includes(id) || d.profiles.some(p => p.preset === id)) return d;
  let unique = id as string;
  for (let n = 2; d.profiles.some(p => p.id === unique); n++) unique = `${id}-${n}`;
  return { ...d, profiles: [...d.profiles, { ...preset(id), id: unique }] };
}

/** The last profile cannot be deleted. */
export function deleteProfile(d: DashboardSettings, id: string): DashboardSettings {
  if (d.profiles.length <= 1 || !d.profiles.some(p => p.id === id)) return d;
  const profiles = d.profiles.filter(p => p.id !== id);
  return { activeId: d.activeId === id ? profiles[0].id : d.activeId, profiles };
}
