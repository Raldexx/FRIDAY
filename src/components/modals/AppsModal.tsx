import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ProcIcon } from '@/components/ProcIcon';
import { cn } from '@/lib/utils';
import { inTauri } from '@/lib/tauri';
import { logErrorOnce } from '@/lib/log';
import {
  filterApps, fmtMem, pushRecent, recentApps, tryInvoke,
  type LaunchableApp, type RunningApp, type StartupEntry,
} from '@/lib/apps';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

interface Props {
  open:       boolean;
  onClose:    () => void;
  t:          I18n;
  tc:         ThemeConfig | null;
  recents:    string[];
  onRecents:  (next: string[]) => void;
}

type Tab = 'running' | 'launch' | 'startup';

const REFRESH_MS = 3000;
// Every icon is read by a short PowerShell run on the Rust side, one after the other.
// Only the biggest programs get one, so opening the list stays light.
const ICON_ROWS = 15;

export function AppsModal({ open, onClose, t, tc, recents, onRecents }: Props) {
  const i = t.apps;
  const [tab, setTab] = useState<Tab>('running');
  const [running, setRunning] = useState<RunningApp[] | null>(null);
  const [launchable, setLaunchable] = useState<LaunchableApp[] | null>(null);
  const [startup, setStartup] = useState<StartupEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRunning = useCallback(async () => {
    const r = await tryInvoke<RunningApp[]>('apps_running');
    if (r.ok) setRunning(r.value);
    else logErrorOnce('invoke:apps_running', 'command apps_running failed', r.error);
  }, []);

  const loadLaunchable = useCallback(async () => {
    const r = await tryInvoke<LaunchableApp[]>('apps_launchable');
    if (r.ok) setLaunchable(r.value);
    else logErrorOnce('invoke:apps_launchable', 'command apps_launchable failed', r.error);
  }, []);

  const loadStartup = useCallback(async () => {
    const r = await tryInvoke<StartupEntry[]>('apps_startup_list');
    if (r.ok) setStartup(r.value);
    else logErrorOnce('invoke:apps_startup_list', 'command apps_startup_list failed', r.error);
  }, []);

  // The running list is read now and then every few seconds, but only while it is on screen.
  useEffect(() => {
    if (!open || tab !== 'running' || !inTauri()) return;
    loadRunning();
    const id = setInterval(loadRunning, REFRESH_MS);
    return () => clearInterval(id);
  }, [open, tab, loadRunning]);

  // The other two lists change rarely: read them each time their tab is opened.
  useEffect(() => {
    if (!open || !inTauri()) return;
    if (tab === 'launch') loadLaunchable();
    if (tab === 'startup') loadStartup();
  }, [open, tab, loadLaunchable, loadStartup]);

  useEffect(() => { setError(null); setNotice(null); }, [tab, open]);

  async function launch(app: LaunchableApp) {
    setError(null);
    const r = await tryInvoke<void>('apps_launch', { path: app.path });
    if (r.ok) onRecents(pushRecent(recents, app.path));
    else setError(`${i.launchFailed}: ${r.error}`);
  }

  async function toggle(entry: StartupEntry) {
    setError(null);
    setNotice(null);
    setBusyId(entry.id);
    const r = await tryInvoke<void>('apps_startup_set', { id: entry.id, enabled: !entry.enabled });
    setBusyId(null);
    if (r.ok) setNotice(i.startupChanged);
    else setError(`${i.startupFailed}: ${r.error}`);
    await loadStartup();
  }

  // ── Look (same pieces as the Insights window) ───────────────────────────────
  const muted = tc ? { color: tc.textMuted } : undefined;
  const primary = tc ? { color: tc.textPrimary } : undefined;
  const mutedCls = !tc ? 'text-black/35 dark:text-white/35' : '';
  const primaryCls = !tc ? 'text-[#222] dark:text-[#e8e8ea]' : '';
  const boxCls = !tc ? 'bg-black/[0.03] dark:bg-white/[0.04]' : '';
  const boxStyle = tc ? { background: 'rgba(255,255,255,0.06)' } : undefined;

  const chip = (active: boolean) => cn(
    'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
    !tc && (active ? 'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'),
  );
  const chipStyle = (active: boolean) =>
    tc ? (active ? { background: tc.accent, color: '#000' } : { background: 'rgba(255,255,255,0.07)', color: tc.textMuted }) : undefined;

  const note = (text: string) => (
    <p className={cn('text-[12px] py-6 text-center', mutedCls)} style={muted}>{text}</p>
  );
  const label = (text: string) => (
    <div className={cn('text-[10px] font-bold tracking-[0.1em] mt-1 shrink-0', mutedCls)} style={muted}>{text.toUpperCase()}</div>
  );
  const listCls = 'flex flex-col gap-1 max-h-[340px] overflow-y-auto pr-1 no-drag';

  // ── Running ─────────────────────────────────────────────────────────────────
  const runningView = running === null ? note(i.loading) : running.length === 0 ? note(i.runningEmpty) : (
    <div className={listCls}>
      {running.map((app, index) => (
        <div key={app.name.toLowerCase()} className={cn('shrink-0 flex items-center gap-2.5 rounded-xl px-3 py-2', boxCls)} style={boxStyle}>
          <ProcIcon exe={index < ICON_ROWS ? app.exe : null} name={app.name} />
          <div className="flex-1 min-w-0">
            <div className={cn('text-[12px] font-semibold truncate', primaryCls)} style={primary} title={app.exe ?? app.name}>{app.name}</div>
            {app.count > 1 && <div className={cn('text-[10px]', mutedCls)} style={muted}>{i.processes(app.count)}</div>}
          </div>
          <div className="text-right shrink-0">
            <div className={cn('text-[12px] font-bold', primaryCls)} style={primary}>{fmtMem(app.mem_mb)}</div>
            <div className={cn('text-[10px]', mutedCls)} style={muted}>{app.cpu_percent.toFixed(1)}% CPU</div>
          </div>
        </div>
      ))}
    </div>
  );

  // ── Start ───────────────────────────────────────────────────────────────────
  const appButton = (app: LaunchableApp) => (
    <button key={app.path} onClick={() => launch(app)} title={app.name}
      className={cn('shrink-0 w-full flex items-center gap-2.5 text-left rounded-xl px-3 py-2 text-[12px] font-semibold transition-opacity hover:opacity-70', primaryCls, boxCls)}
      style={{ ...boxStyle, ...primary }}>
      <ProcIcon exe={app.path} name={app.name} shortcut lazy />
      <span className="truncate">{app.name}</span>
    </button>
  );

  const searching = query.trim() !== '';
  const shown = useMemo(() => (launchable ? filterApps(launchable, query) : []), [launchable, query]);
  const recentList = useMemo(() => (launchable ? recentApps(recents, launchable) : []), [launchable, recents]);

  const launchView = (
    <div className="flex flex-col gap-2">
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder={i.search} aria-label={i.search}
        className={cn('w-full rounded-xl px-3 py-2 text-[12px] outline-none no-drag', boxCls, primaryCls)}
        style={{ ...boxStyle, ...primary }} />
      {launchable === null ? note(i.loading) : (
        <div className={listCls}>
          {!searching && recentList.length > 0 && (
            <>
              {label(i.recent)}
              {recentList.map(appButton)}
              {label(i.all)}
            </>
          )}
          {shown.length === 0 ? note(i.noMatch) : shown.map(appButton)}
        </div>
      )}
    </div>
  );

  // ── Startup ─────────────────────────────────────────────────────────────────
  const startupView = (
    <div className="flex flex-col gap-2">
      <p className={cn('text-[10px]', mutedCls)} style={muted}>{i.startupHint}</p>
      {startup === null ? note(i.loading) : startup.length === 0 ? note(i.startupEmpty) : (
        <div className={listCls}>
          {startup.map(entry => (
            <div key={entry.id} className={cn('shrink-0 flex items-center gap-2.5 rounded-xl px-3 py-2', boxCls)} style={boxStyle}>
              <div className="flex-1 min-w-0">
                <div className={cn('text-[12px] font-semibold truncate', primaryCls)} style={primary}>{entry.name}</div>
                <div className={cn('text-[10px] truncate', mutedCls)} style={muted} title={entry.command}>{entry.command}</div>
              </div>
              {entry.can_toggle ? (
                <button onClick={() => toggle(entry)} disabled={busyId === entry.id} aria-pressed={entry.enabled}
                  className={cn(chip(entry.enabled), 'shrink-0 disabled:opacity-50')} style={chipStyle(entry.enabled)}>
                  {entry.enabled ? t.on : t.off}
                </button>
              ) : (
                <span className={cn('text-[10px] shrink-0 text-right', mutedCls)} style={muted} title={i.viewOnly}>
                  {entry.enabled ? t.on : t.off} · {i.allUsers}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const body = !inTauri() ? note(i.desktopOnly) : tab === 'running' ? runningView : tab === 'launch' ? launchView : startupView;

  return (
    <Modal open={open} onClose={onClose} title={i.heading} tc={tc}>
      <div className="flex gap-1 mb-3 no-drag">
        <button onClick={() => setTab('running')} className={chip(tab === 'running')} style={chipStyle(tab === 'running')}>{i.tabRunning}</button>
        <button onClick={() => setTab('launch')} className={chip(tab === 'launch')} style={chipStyle(tab === 'launch')}>{i.tabLaunch}</button>
        <button onClick={() => setTab('startup')} className={chip(tab === 'startup')} style={chipStyle(tab === 'startup')}>{i.tabStartup}</button>
      </div>
      {error && <p role="alert" className="text-[11px] text-red-400 mb-2">{error}</p>}
      {notice && <p role="status" className={cn('text-[11px] mb-2', mutedCls)} style={muted}>{notice}</p>}
      {body}
      <button onClick={onClose}
        style={tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textMuted } : undefined}
        className={cn('mt-3 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',
          !tc && 'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07] dark:hover:bg-white/[0.1]')}>
        {t.close}
      </button>
    </Modal>
  );
}
