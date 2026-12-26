import { describe, expect, it } from 'vitest';
import {
  START, anyAuto, decide, lockNow, lookOf, matchesCondition, matchingIds, minutesOfDay, needsProgramList,
  normalizeProcess, parseTime, signature, type Context,
} from '@/lib/automation';
import { defaultDashboard, type Condition, type Profile } from '@/lib/dashboard';

const at = (h: number, m = 0) => h * 60 + m;
const ctx = (over: Partial<Context> = {}): Context => ({
  minutes: at(12), running: [], song: { playing: false, artist: '', track: '' }, game: false, ...over,
});
const time = (from: string, to: string): Condition => ({ kind: 'time', from, to });

describe('normalizeProcess and parseTime', () => {
  it('ignores case and a trailing .exe', () => {
    expect(normalizeProcess(' Game.EXE ')).toBe('game');
    expect(normalizeProcess('game')).toBe('game');
    expect(normalizeProcess('my.exe.exe')).toBe('my.exe');
  });

  it('reads HH:MM only', () => {
    expect(parseTime('00:00')).toBe(0);
    expect(parseTime('09:30')).toBe(570);
    expect(parseTime('23:59')).toBe(1439);
    for (const bad of ['9:30', '24:00', '12:60', '', 'noon', '12:30:00']) expect(parseTime(bad)).toBeNull();
  });

  it('gives minutes since midnight', () => {
    expect(minutesOfDay(new Date(2026, 11, 19, 7, 45))).toBe(465);
  });
});

describe('time condition', () => {
  it('a daytime range includes its start and leaves out its end', () => {
    const c = time('09:00', '18:00');
    expect(matchesCondition(c, ctx({ minutes: at(8, 59) }))).toBe(false);
    expect(matchesCondition(c, ctx({ minutes: at(9) }))).toBe(true);
    expect(matchesCondition(c, ctx({ minutes: at(17, 59) }))).toBe(true);
    expect(matchesCondition(c, ctx({ minutes: at(18) }))).toBe(false);
  });

  it('an overnight range wraps around midnight', () => {
    const c = time('22:00', '06:00');
    for (const [m, want] of [[at(21, 59), false], [at(22), true], [at(23, 59), true], [at(0), true], [at(5, 59), true], [at(6), false], [at(12), false]] as const) {
      expect(matchesCondition(c, ctx({ minutes: m }))).toBe(want);
    }
  });

  it('the same start and end never holds, and a broken time never holds', () => {
    expect(matchesCondition(time('10:00', '10:00'), ctx({ minutes: at(10) }))).toBe(false);
    expect(matchesCondition(time('x', '10:00'), ctx())).toBe(false);
  });
});

describe('program condition', () => {
  it('finds the program however it is written', () => {
    const running = ['chrome', 'game'];
    for (const exe of ['game', 'game.exe', 'GAME.EXE']) {
      expect(matchesCondition({ kind: 'program', exe }, ctx({ running }))).toBe(true);
    }
  });

  it('does not match part of a name, or an empty one', () => {
    expect(matchesCondition({ kind: 'program', exe: 'gam' }, ctx({ running: ['game'] }))).toBe(false);
    expect(matchesCondition({ kind: 'program', exe: '' }, ctx({ running: [''] }))).toBe(false);
    expect(matchesCondition({ kind: 'program', exe: 'game' }, ctx())).toBe(false);
  });
});

describe('song condition', () => {
  const playing = { playing: true, artist: 'Madison Beer', track: 'Make You Mine' };

  it('looks in the artist and in the title, ignoring case', () => {
    expect(matchesCondition({ kind: 'song', match: 'madison' }, ctx({ song: playing }))).toBe(true);
    expect(matchesCondition({ kind: 'song', match: 'MAKE YOU' }, ctx({ song: playing }))).toBe(true);
    expect(matchesCondition({ kind: 'song', match: 'icardi' }, ctx({ song: playing }))).toBe(false);
  });

  it('needs the song to be playing', () => {
    expect(matchesCondition({ kind: 'song', match: 'madison' }, ctx({ song: { ...playing, playing: false } }))).toBe(false);
  });

  it('an empty text never holds, and the artist and title are not glued together', () => {
    expect(matchesCondition({ kind: 'song', match: '  ' }, ctx({ song: playing }))).toBe(false);
    expect(matchesCondition({ kind: 'song', match: 'beermake' }, ctx({ song: playing }))).toBe(false);
  });
});

describe('which profiles hold', () => {
  const profile = (id: string, condition: Condition | undefined, autoEnabled: boolean): Profile => ({
    id, cards: [], nav: 'bottom', appearance: { mode: 'keep', theme: 'keep' }, autoEnabled, ...(condition ? { condition } : {}),
  });
  const list = [
    profile('a', time('00:00', '23:59'), false),            // switch off
    profile('b', undefined, true),                          // nothing to hold
    profile('c', time('09:00', '18:00'), true),
    profile('d', { kind: 'program', exe: 'game' }, true),
  ];

  it('only counts switched-on profiles with a condition, in list order', () => {
    expect(matchingIds(list, ctx({ minutes: at(10), running: ['game'] }))).toEqual(['c', 'd']);
    expect(matchingIds(list, ctx({ minutes: at(20), running: ['game'] }))).toEqual(['d']);
    expect(matchingIds(list, ctx({ minutes: at(20) }))).toEqual([]);
  });

  it('asks for the program list only when a switched-on profile needs it', () => {
    expect(needsProgramList(list)).toBe(true);
    expect(needsProgramList(list.slice(0, 3))).toBe(false);
    expect(needsProgramList([profile('x', { kind: 'program', exe: 'g' }, false)])).toBe(false);
  });

  it('knows when nothing is switched on', () => {
    expect(anyAuto(list)).toBe(true);
    expect(anyAuto(defaultDashboard().profiles)).toBe(false);
  });
});

describe('decide', () => {
  it('shows the top matching profile, and nothing extra when it is already the saved one', () => {
    expect(decide(START, ['night'], 'standard')).toEqual({ autoId: 'night', lock: null });
    expect(decide(START, ['night', 'work'], 'standard').autoId).toBe('night');
    expect(decide(START, ['night'], 'night').autoId).toBeNull();
    expect(decide(START, [], 'standard')).toEqual(START);
  });

  it('goes back to the saved profile when the condition ends', () => {
    const on = decide(START, ['night'], 'standard');
    expect(decide(on, [], 'standard')).toEqual(START);
  });

  it('a pick by hand holds while the situation stays the same', () => {
    const picked = lockNow(['night']);
    expect(picked).toEqual({ autoId: null, lock: 'night' });
    expect(decide(picked, ['night'], 'minimal')).toEqual({ autoId: null, lock: 'night' });
    expect(decide(picked, ['night'], 'minimal')).toEqual({ autoId: null, lock: 'night' });
  });

  it('the hold lets go when a condition ends or a new one starts', () => {
    const picked = lockNow(['night']);
    expect(decide(picked, [], 'minimal')).toEqual(START);
    expect(decide(picked, ['night', 'game'], 'minimal')).toEqual({ autoId: 'night', lock: null });
  });

  it('a pick made while nothing held lets the next condition take over', () => {
    const picked = lockNow([]);
    expect(picked.lock).toBe('');
    expect(decide(picked, [], 'minimal')).toEqual({ autoId: null, lock: '' });
    expect(decide(picked, ['night'], 'minimal')).toEqual({ autoId: 'night', lock: null });
  });

  it('a full evening: auto on, user overrides, condition ends, next day auto again', () => {
    let s = decide(START, ['night'], 'standard');           // 22:00
    expect(s.autoId).toBe('night');
    s = lockNow(['night']);                                 // user taps Standard
    expect(decide(s, ['night'], 'standard').autoId).toBeNull();
    s = decide(s, [], 'standard');                          // 06:00
    expect(s).toEqual(START);
    expect(decide(s, ['night'], 'standard').autoId).toBe('night'); // next 22:00
  });

  it('signature joins the ids in order', () => {
    expect(signature([])).toBe('');
    expect(signature(['a', 'b'])).toBe('a|b');
  });
});

describe('lookOf', () => {
  const mine = { darkTheme: false, manualTheme: 'custom' as const, customTheme: { file: 'bg-1.jpg', accent: '#aaaaaa', base: '#111111', veil: 0.3 } };

  it('keep leaves the user\'s own look alone', () => {
    expect(lookOf({ mode: 'keep', theme: 'keep' }, mine)).toEqual({ dark: false, manualTheme: 'custom' });
  });

  it('a profile can lay dark mode and a theme over it', () => {
    expect(lookOf({ mode: 'dark', theme: 'custom' }, mine)).toEqual({ dark: true, manualTheme: 'custom' });
    expect(lookOf({ mode: 'light', theme: 'none' }, { ...mine, darkTheme: true })).toEqual({ dark: false, manualTheme: 'none' });
  });

  it('"none" is a choice too: no picture theme', () => {
    expect(lookOf({ mode: 'keep', theme: 'none' }, mine).manualTheme).toBe('none');
  });

  it('the custom picture only counts if there is one', () => {
    const ct = { file: 'bg-1.jpg', accent: '#aaaaaa', base: '#111111', veil: 0.3 };
    expect(lookOf({ mode: 'keep', theme: 'custom' }, { ...mine, customTheme: ct }).manualTheme).toBe('custom');
    expect(lookOf({ mode: 'keep', theme: 'custom' }, { ...mine, customTheme: null }).manualTheme).toBe('none');
  });

  it('does not change the user\'s settings object', () => {
    const copy = { ...mine };
    lookOf({ mode: 'dark', theme: 'custom' }, mine);
    expect(mine).toEqual(copy);
  });
});
