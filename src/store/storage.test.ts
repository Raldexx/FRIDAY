import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// storage.ts keeps its cache at module level, so every test loads a fresh copy and gets
// its own fake localStorage and its own fake Rust side.

const SETTINGS_KEY = 'friday_settings_v1';
const NOTES_KEY = 'friday_notes';
const OPENAI_KEY = 'friday_openai_key';

type Files = { settings: unknown; notes: unknown; secrets: unknown };
type Save = { name: string; data: unknown };

function fakeLocalStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => { data.set(k, String(v)); },
    removeItem: (k: string) => { data.delete(k); },
  };
}

interface Options {
  desktop?: boolean;
  legacy?: Record<string, string>;
  files?: Partial<Files>;
  loadFails?: boolean;
  saveFails?: boolean;
}

async function setup(opts: Options = {}) {
  const ls = fakeLocalStorage(opts.legacy ?? {});
  const saves: Save[] = [];
  const invoke = vi.fn(async (cmd: string, args?: { name: string; data: unknown }) => {
    if (cmd === 'storage_load') {
      if (opts.loadFails) throw new Error('data folder not readable');
      return { settings: null, notes: null, secrets: null, ...opts.files };
    }
    if (cmd === 'storage_save') {
      if (opts.saveFails) throw new Error('disk full');
      saves.push({ name: args!.name, data: args!.data });
      return;
    }
    return undefined; // log_from_ui and anything else
  });

  vi.resetModules();
  vi.doMock('@tauri-apps/api/core', () => ({ invoke }));
  vi.stubGlobal('window', opts.desktop === false ? {} : { __TAURI_INTERNALS__: {} });
  vi.stubGlobal('localStorage', ls);
  const storage = await import('@/store/storage');
  await storage.initStorage();
  return { storage, ls, saves, invoke };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('plain browser (no Rust side)', () => {
  it('reads and writes localStorage', async () => {
    const { storage, ls, invoke } = await setup({
      desktop: false,
      legacy: { [NOTES_KEY]: '[{"id":1}]' },
    });
    expect(storage.getStored('notes', [])).toEqual([{ id: 1 }]);

    storage.setStored('settings', { darkTheme: false });
    expect(JSON.parse(ls.getItem(SETTINGS_KEY)!)).toEqual({ darkTheme: false });
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('desktop app, first start after the update', () => {
  it('moves old localStorage data to the files and removes it after the write is confirmed', async () => {
    const { storage, ls, saves } = await setup({
      legacy: {
        [SETTINGS_KEY]: '{"perfMode":"turbo"}',
        [NOTES_KEY]: '["note a"]',
        [OPENAI_KEY]: 'sk-test',
      },
    });

    expect(saves).toEqual(expect.arrayContaining([
      { name: 'settings', data: { perfMode: 'turbo' } },
      { name: 'notes', data: ['note a'] },
      { name: 'secrets', data: { openai_key: 'sk-test' } },
    ]));
    expect(saves).toHaveLength(3);
    expect(ls.getItem(SETTINGS_KEY)).toBeNull();
    expect(ls.getItem(NOTES_KEY)).toBeNull();
    expect(ls.getItem(OPENAI_KEY)).toBeNull();

    expect(storage.getStored('settings', {})).toEqual({ perfMode: 'turbo' });
    expect(storage.getStored('notes', [])).toEqual(['note a']);
    expect(storage.getSecret('openai_key')).toBe('sk-test');
  });

  it('keeps the old data in localStorage when Rust cannot write it', async () => {
    const { storage, ls } = await setup({
      saveFails: true,
      legacy: { [NOTES_KEY]: '["precious"]' },
    });

    expect(ls.getItem(NOTES_KEY)).toBe('["precious"]');
    expect(storage.getStored('notes', [])).toEqual(['precious']);

    // The data must not end up in two places: later writes stay in localStorage too.
    storage.setStored('notes', ['precious', 'newer']);
    expect(JSON.parse(ls.getItem(NOTES_KEY)!)).toEqual(['precious', 'newer']);
  });

  it('ignores a corrupt legacy entry instead of crashing', async () => {
    const { storage, saves } = await setup({
      legacy: { [SETTINGS_KEY]: '{not json' },
    });
    expect(saves).toHaveLength(0);
    expect(storage.getStored('settings', { ok: true })).toEqual({ ok: true });
  });
});

describe('desktop app, files already hold data', () => {
  it('uses the files and does not touch localStorage', async () => {
    const { storage, ls, saves } = await setup({
      files: { settings: { perfMode: 'eco' } },
      legacy: { [SETTINGS_KEY]: '{"perfMode":"turbo"}' },
    });
    expect(storage.getStored('settings', {})).toEqual({ perfMode: 'eco' });
    expect(saves).toHaveLength(0);
    expect(ls.getItem(SETTINGS_KEY)).toBe('{"perfMode":"turbo"}');
  });
});

describe('desktop app, data files unusable', () => {
  it('falls back to localStorage and keeps writing there', async () => {
    const { storage, ls, saves } = await setup({
      loadFails: true,
      legacy: { [SETTINGS_KEY]: '{"perfMode":"normal"}' },
    });
    expect(storage.getStored('settings', {})).toEqual({ perfMode: 'normal' });

    storage.setStored('settings', { perfMode: 'eco' });
    expect(JSON.parse(ls.getItem(SETTINGS_KEY)!)).toEqual({ perfMode: 'eco' });
    expect(saves).toHaveLength(0);
  });
});

describe('desktop app, clean install', () => {
  it('returns the fallback and then saves through Rust', async () => {
    const { storage, ls, saves } = await setup();
    expect(storage.getStored('notes', ['default'])).toEqual(['default']);
    expect(storage.getSecret('openai_key')).toBeUndefined();

    storage.setStored('notes', ['first']);
    await vi.waitFor(() => expect(saves).toEqual([{ name: 'notes', data: ['first'] }]));
    expect(ls.getItem(NOTES_KEY)).toBeNull();
    expect(storage.getStored('notes', [])).toEqual(['first']);
  });
});

describe('write order', () => {
  it('sends writes of the same name one after another, in order', async () => {
    const { storage, saves, invoke } = await setup();

    // Make the first save slow; the second must wait for it.
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const original = invoke.getMockImplementation()!;
    let first = true;
    invoke.mockImplementation(async (cmd: string, args?: { name: string; data: unknown }) => {
      if (cmd === 'storage_save' && first) { first = false; await gate; }
      return original(cmd, args);
    });

    storage.setStored('notes', ['v1']);
    storage.setStored('notes', ['v2']);
    await new Promise(r => setTimeout(r, 20));
    expect(saves).toHaveLength(0);

    release();
    await vi.waitFor(() => expect(saves).toHaveLength(2));
    expect(saves.map(s => s.data)).toEqual([['v1'], ['v2']]);
  });

  it('keeps going after one write fails', async () => {
    const { storage, saves, invoke } = await setup();
    const original = invoke.getMockImplementation()!;
    let first = true;
    invoke.mockImplementation(async (cmd: string, args?: { name: string; data: unknown }) => {
      if (cmd === 'storage_save' && first) { first = false; throw new Error('one-off failure'); }
      return original(cmd, args);
    });

    storage.setStored('settings', { n: 1 });
    storage.setStored('settings', { n: 2 });
    await vi.waitFor(() => expect(saves).toEqual([{ name: 'settings', data: { n: 2 } }]));
  });
});
