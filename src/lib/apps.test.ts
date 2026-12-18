import { describe, expect, it } from 'vitest';
import {
  MAX_RECENT, filterApps, fmtMem, normalizeRecents, pushRecent, recentApps, type LaunchableApp,
} from '@/lib/apps';

const app = (name: string, path = `C:\\Menu\\${name}.lnk`): LaunchableApp => ({ name, path });

describe('normalizeRecents', () => {
  it('gives an empty list for nothing or for garbage', () => {
    expect(normalizeRecents(undefined)).toEqual([]);
    expect(normalizeRecents('x')).toEqual([]);
    expect(normalizeRecents({})).toEqual([]);
  });

  it('keeps only text, without repeats (letter case does not matter)', () => {
    expect(normalizeRecents(['C:\\a.lnk', 3, '', null, 'c:\\A.LNK', 'C:\\b.lnk'])).toEqual(['C:\\a.lnk', 'C:\\b.lnk']);
  });

  it('never keeps more than the limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => `C:\\${i}.lnk`);
    expect(normalizeRecents(many)).toHaveLength(MAX_RECENT);
    expect(normalizeRecents(many)[0]).toBe('C:\\0.lnk');
  });
});

describe('pushRecent', () => {
  it('puts the newest app first', () => {
    expect(pushRecent(['b', 'c'], 'a')).toEqual(['a', 'b', 'c']);
  });

  it('moves an app that was already there to the front instead of repeating it', () => {
    expect(pushRecent(['a', 'b', 'c'], 'C')).toEqual(['C', 'a', 'b']);
  });

  it('drops the oldest one when the list is full', () => {
    const full = Array.from({ length: MAX_RECENT }, (_, i) => `p${i}`);
    const next = pushRecent(full, 'new');
    expect(next).toHaveLength(MAX_RECENT);
    expect(next[0]).toBe('new');
    expect(next).not.toContain(`p${MAX_RECENT - 1}`);
  });

  it('does not change the list it was given', () => {
    const before = ['a', 'b'];
    pushRecent(before, 'c');
    expect(before).toEqual(['a', 'b']);
  });
});

describe('recentApps', () => {
  const apps = [app('Chrome'), app('Word'), app('Zoom')];

  it('returns the apps in the order they were used', () => {
    const found = recentApps([apps[2].path, apps[0].path], apps);
    expect(found.map(a => a.name)).toEqual(['Zoom', 'Chrome']);
  });

  it('skips an app that is not in the menu any more', () => {
    expect(recentApps(['C:\\Gone.lnk', apps[1].path], apps).map(a => a.name)).toEqual(['Word']);
  });

  it('matches the path in any letter case', () => {
    expect(recentApps([apps[0].path.toUpperCase()], apps)).toHaveLength(1);
  });
});

describe('filterApps', () => {
  const apps = [app('Notepad'), app('Paint'), app('Windows Notepad Helper'), app('Calculator')];

  it('returns everything for an empty search', () => {
    expect(filterApps(apps, '')).toEqual(apps);
    expect(filterApps(apps, '   ')).toEqual(apps);
  });

  it('puts names that start with the text before names that only contain it', () => {
    expect(filterApps(apps, 'note').map(a => a.name)).toEqual(['Notepad', 'Windows Notepad Helper']);
    expect(filterApps(apps, 'pad').map(a => a.name)).toEqual(['Notepad', 'Windows Notepad Helper']);
  });

  it('ignores letter case and finds nothing for an unknown name', () => {
    expect(filterApps(apps, 'PAINT').map(a => a.name)).toEqual(['Paint']);
    expect(filterApps(apps, 'zzz')).toEqual([]);
  });
});

describe('fmtMem', () => {
  it('uses MB below 1 GB and GB above', () => {
    expect(fmtMem(0)).toBe('0 MB');
    expect(fmtMem(512.4)).toBe('512 MB');
    expect(fmtMem(1024)).toBe('1.0 GB');
    expect(fmtMem(1536)).toBe('1.5 GB');
  });
});
