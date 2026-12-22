import { useEffect, useRef, useState } from 'react';
import type { GameReport } from '@/lib/gameReports';
import { tryInvoke } from '@/lib/apps';
import { inTauri } from '@/lib/tauri';

export interface GameState { running: boolean; name: string; sinceMs: number }

const NONE: GameState = { running: false, name: '', sinceMs: 0 };

/** Sends the game list to Rust, says which game is running and hands over finished reports. */
export function useGame(list: string[], onReport: (r: GameReport) => void): GameState {
  const reportRef = useRef(onReport);
  reportRef.current = onReport;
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
      const offReport = await listen<GameReport>('game-report', e => reportRef.current(e.payload));
      if (gone) { off(); offReport(); return; }
      stop = () => { off(); offReport(); };
      // A game that was already running before the page listened (reload).
      const r = await tryInvoke<GameState>('game_status');
      if (!gone && r.ok) setState(r.value);
    })();
    return () => { gone = true; stop?.(); };
  }, []);

  return state;
}
