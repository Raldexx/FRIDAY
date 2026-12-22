import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tryInvoke } from '@/lib/apps';
import type { DashboardSettings } from '@/lib/dashboard';
import {
  START, anyAuto, decide, lockNow, matchingIds, minutesOfDay, needsProgramList, normalizeProcess,
  type AutoState, type Song,
} from '@/lib/automation';

const CLOCK_MS = 30_000;
const PROGRAM_MS = 3_000;

/**
 * Watches the clock, the running programs, the song and the game state, and says which profile to show
 * on top of the user's saved one. `lockNow()` is for when the user picks a profile by hand.
 * The rules themselves are in lib/automation.ts.
 */
export function useAutomation(dashboard: DashboardSettings, song: Song, game: boolean) {
  const profiles = dashboard.profiles;
  const watching = anyAuto(profiles);
  const wantsPrograms = needsProgramList(profiles);

  const [state, setState] = useState<AutoState>(START);
  const [minutes, setMinutes] = useState(() => minutesOfDay(new Date()));
  const [running, setRunning] = useState<string[]>([]);

  useEffect(() => {
    if (!watching) return;
    setMinutes(minutesOfDay(new Date()));
    const id = setInterval(() => setMinutes(minutesOfDay(new Date())), CLOCK_MS);
    return () => clearInterval(id);
  }, [watching]);

  // The program list comes from the scan the app already shares; it is only asked for when needed.
  useEffect(() => {
    if (!wantsPrograms) { setRunning([]); return; }
    let alive = true;
    const poll = async () => {
      if (document.hidden) return;
      const r = await tryInvoke<string[]>('get_running_apps');
      if (!alive || !r.ok) return;
      const names = [...new Set(r.value.map(normalizeProcess))].sort();
      setRunning(prev => (prev.join('\n') === names.join('\n') ? prev : names));
    };
    void poll();
    const id = setInterval(poll, PROGRAM_MS);
    return () => { alive = false; clearInterval(id); };
  }, [wantsPrograms]);

  const matched = useMemo(
    () => matchingIds(profiles, { minutes, running, song: { playing: song.playing, artist: song.artist, track: song.track }, game }),
    [profiles, minutes, running, song.playing, song.artist, song.track, game],
  );
  const matchedRef = useRef(matched);
  matchedRef.current = matched;

  useEffect(() => {
    setState(prev => {
      const next = decide(prev, matched, dashboard.activeId);
      return next.autoId === prev.autoId && next.lock === prev.lock ? prev : next;
    });
  }, [matched, dashboard.activeId]);

  const lock = useCallback(() => setState(lockNow(matchedRef.current)), []);

  // A profile that was deleted in the meantime is not shown.
  const autoId = state.autoId !== null && profiles.some(p => p.id === state.autoId) ? state.autoId : null;
  return { autoId, lockNow: lock };
}
