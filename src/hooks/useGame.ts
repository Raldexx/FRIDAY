import { useEffect, useState } from 'react';
import { tryInvoke } from '@/lib/apps';
import { inTauri } from '@/lib/tauri';

export interface GameState { running: boolean; name: string; sinceMs: number }

const NONE: GameState = { running: false, name: '', sinceMs: 0 };

/** Sends the game list to Rust and says which game is running. */
export function useGame(list: string[]): GameState {
  const [state, setState] = useState<GameState>(NONE);
  const key = list.join('\n');

  useEffect(() => {
    void tryInvoke('game_set_list', { list: key ? key.split('\n') : [] });
  }, [key]);

  useEffect(() => {
    if (!inTauri()) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void (async () => {
      const { listen } = await import('@tauri-apps/api/event');
      const off = await listen<GameState>('game-state', e => setState(e.payload));
      if (gone) { off(); return; }
      stop = off;
      // A game that was already running before the page listened (reload).
      const r = await tryInvoke<GameState>('game_status');
      if (!gone && r.ok) setState(r.value);
    })();
    return () => { gone = true; stop?.(); };
  }, []);

  return state;
}
