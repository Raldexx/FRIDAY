// Automatic profiles: which profile's condition holds right now, and what to show.
// Pure functions only; useAutomation.ts feeds them the clock, the running programs and the song.
//
// The saved active profile (`dashboard.activeId`) is the user's own choice and is never changed
// here. The automation only keeps a temporary "auto profile" in memory that is shown on top.
// When the condition ends the note is dropped and the user's own profile is simply shown again.

import type { Appearance, Condition, Profile } from '@/lib/dashboard';
import type { CustomTheme } from '@/lib/customTheme';

export interface Song { playing: boolean; artist: string; track: string }

export interface Context {
  /** Minutes since midnight. */
  minutes: number;
  /** Running program names as `normalizeProcess` writes them. */
  running: string[];
  song: Song;
  /** A game from the user's list is running (Rust detects it, game.rs). */
  game: boolean;
}

/** Lower case and without ".exe", so "Game.EXE", "game.exe" and "game" are the same. */
export function normalizeProcess(name: string): string {
  return name.trim().toLowerCase().replace(/\.exe$/, '');
}

export function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** "HH:MM" to minutes since midnight, or null if it is not a time. */
export function parseTime(text: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function matchesCondition(c: Condition, ctx: Context): boolean {
  switch (c.kind) {
    case 'game':
      return ctx.game;
    case 'time': {
      const from = parseTime(c.from), to = parseTime(c.to);
      if (from === null || to === null || from === to) return false;
      // An overnight range (22:00 to 06:00) wraps around midnight.
      return from < to ? ctx.minutes >= from && ctx.minutes < to : ctx.minutes >= from || ctx.minutes < to;
    }
    case 'program': {
      const exe = normalizeProcess(c.exe);
      return exe !== '' && ctx.running.includes(exe);
    }
    case 'song': {
      const needle = c.match.trim().toLowerCase();
      if (needle === '' || !ctx.song.playing) return false;
      return `${ctx.song.artist}\n${ctx.song.track}`.toLowerCase().includes(needle);
    }
  }
}

const isAuto = (p: Profile) => p.autoEnabled && p.condition !== undefined;

/** The profiles whose condition holds, in list order: the one higher in the list wins. */
export function matchingIds(profiles: Profile[], ctx: Context): string[] {
  return profiles.filter(p => isAuto(p) && matchesCondition(p.condition!, ctx)).map(p => p.id);
}

/** Only look at the running programs if some switched-on profile asks about one. */
export function needsProgramList(profiles: Profile[]): boolean {
  return profiles.some(p => isAuto(p) && p.condition!.kind === 'program');
}

export function anyAuto(profiles: Profile[]): boolean {
  return profiles.some(isAuto);
}

// ── What is shown ─────────────────────────────────────────────────────────────

export interface AutoState {
  /** The profile shown on top of the saved one, or null. */
  autoId: string | null;
  /** While set, the user's own pick holds. It is the "situation" (see signature) at the time of the pick. */
  lock: string | null;
}

export const START: AutoState = { autoId: null, lock: null };

/** One word for "which conditions hold right now". */
export const signature = (matched: string[]): string => matched.join('|');

/** The user picked a profile by hand: hold it while the situation stays the same. */
export function lockNow(matched: string[]): AutoState {
  return { autoId: null, lock: signature(matched) };
}

/** What to show now, given which conditions hold and the user's saved profile. */
export function decide(state: AutoState, matched: string[], savedActiveId: string): AutoState {
  const sig = signature(matched);
  // A change (a condition starts or ends) lets the automation take over again.
  const lock = state.lock !== null && state.lock !== sig ? null : state.lock;
  if (lock !== null) return { autoId: null, lock };
  const top = matched[0] ?? null;
  return { autoId: top !== null && top !== savedActiveId ? top : null, lock: null };
}

// ── The look of a profile ─────────────────────────────────────────────────────

export interface LookInput {
  darkTheme:   boolean;
  manualTheme: 'none' | 'madison' | 'icardi' | 'custom';
  customTheme: CustomTheme | null;
}

export interface Look {
  dark:        boolean;
  manualTheme: LookInput['manualTheme'];
}

/**
 * The look to show: the profile's choices laid over the user's own settings.
 * "keep" means the user's setting; nothing is written back, so when the profile
 * goes away the user's own look is back.
 */
export function lookOf(a: Appearance, s: LookInput): Look {
  const dark = a.mode === 'keep' ? s.darkTheme : a.mode === 'dark';
  let manualTheme = a.theme === 'keep' ? s.manualTheme : a.theme;
  if (manualTheme === 'custom' && !s.customTheme) manualTheme = 'none';
  return { dark, manualTheme };
}
