import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// log.ts keeps its "already written" table at module level, so every test loads a fresh copy.
const invoke = vi.fn();

async function loadLog(inDesktopApp: boolean) {
  vi.resetModules();
  vi.doMock('@tauri-apps/api/core', () => ({ invoke }));
  vi.stubGlobal('window', inDesktopApp ? { __TAURI_INTERNALS__: {} } : {});
  return import('@/lib/log');
}

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('logError', () => {
  it('only prints to the console in a plain browser', async () => {
    const { logError } = await loadLog(false);
    logError('something broke', new Error('boom'));
    expect(console.error).toHaveBeenCalledWith('something broke: Error: boom');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('also sends the message to Rust inside the desktop app', async () => {
    const { logError } = await loadLog(true);
    logError('something broke', 'disk full');
    expect(invoke).toHaveBeenCalledWith('log_from_ui', {
      level: 'error',
      message: 'something broke: disk full',
    });
  });

  it('turns non-error values into readable text', async () => {
    const { logError } = await loadLog(false);
    logError('ctx', { code: 5 });
    expect(console.error).toHaveBeenCalledWith('ctx: {"code":5}');
    logError('only context');
    expect(console.error).toHaveBeenCalledWith('only context');
  });

  it('never throws when the Rust side rejects', async () => {
    invoke.mockRejectedValue(new Error('no backend'));
    const { logError } = await loadLog(true);
    expect(() => logError('x')).not.toThrow();
    await Promise.resolve();
  });
});

describe('logWarn', () => {
  it('uses the warn level', async () => {
    const { logWarn } = await loadLog(true);
    logWarn('careful');
    expect(console.warn).toHaveBeenCalledWith('careful');
    expect(invoke).toHaveBeenCalledWith('log_from_ui', { level: 'warn', message: 'careful' });
  });
});

describe('logErrorOnce', () => {
  it('writes a repeating key once, then again after 5 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    const { logErrorOnce } = await loadLog(false);

    logErrorOnce('poll', 'poll failed');
    logErrorOnce('poll', 'poll failed');
    expect(console.error).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-01-01T10:04:59Z'));
    logErrorOnce('poll', 'poll failed');
    expect(console.error).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-01-01T10:05:00Z'));
    logErrorOnce('poll', 'poll failed');
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it('tracks each key on its own', async () => {
    const { logErrorOnce } = await loadLog(false);
    logErrorOnce('a', 'first');
    logErrorOnce('b', 'second');
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});
