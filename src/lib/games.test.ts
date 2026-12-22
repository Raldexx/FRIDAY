import { describe, it, expect } from 'vitest';
import { DEFAULT_GAMES, DEFAULT_GAMES_SETTINGS as none, addGame, gameList, normalizeGames, removeGame, watchList } from '@/lib/games';
import { defaultDashboard, setAutoEnabled } from '@/lib/dashboard';
import { normalizeProcess } from '@/lib/automation';

describe('game list', () => {
  it('ready names are already normalized and unique', () => {
    expect(DEFAULT_GAMES.map(normalizeProcess)).toEqual([...DEFAULT_GAMES]);
    expect(new Set(DEFAULT_GAMES).size).toBe(DEFAULT_GAMES.length);
  });

  it('adds and removes, also ready games', () => {
    const added = addGame(none, ' MyGame.EXE ');
    expect(gameList(added)).toContain('mygame');
    expect(gameList(removeGame(added, 'mygame'))).not.toContain('mygame');
    const without = removeGame(none, 'cs2');
    expect(gameList(without)).not.toContain('cs2');
    expect(gameList(addGame(without, 'CS2.exe'))).toContain('cs2');
  });

  it('reads broken saved data as off and empty', () => {
    expect(normalizeGames('x')).toEqual(none);
    expect(normalizeGames({ enabled: 'yes', extra: [1, 'A.exe', 'a'] })).toEqual({ enabled: false, extra: ['a'], removed: [] });
  });

  it('is watched only when tracking or a game profile asks for it', () => {
    const d = defaultDashboard();
    expect(watchList(none, d.profiles)).toEqual([]);
    expect(watchList({ ...none, enabled: true }, d.profiles)).toContain('cs2');
    expect(watchList(none, setAutoEnabled(d, 'gaming', true).profiles)).toContain('cs2');
  });
});
