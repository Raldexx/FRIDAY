import { useCallback, useEffect, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { inTauri } from '@/lib/tauri';
import { logErrorOnce } from '@/lib/log';
import { tryInvoke } from '@/lib/apps';
import {
  baseName, fmtBytes, parentPath, percent, typeLabel,
  type ScanResult, type ScanStatus,
} from '@/lib/diskscan';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

interface Props {
  open:    boolean;
  onClose: () => void;
  t:       I18n;
  tc:      ThemeConfig | null;
  lang:    string;
}

type Tab = 'folders' | 'types' | 'biggest';

const POLL_MS = 500;
const BAR = '#3b82f6';

export function StorageModal({ open, onClose, t, tc, lang }: Props) {
  const d = t.disk;
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [tab, setTab] = useState<Tab>('folders');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const r = await tryInvoke<ScanStatus>('disk_scan_status');
    if (r.ok) setStatus(r.value);
    else logErrorOnce('invoke:disk_scan_status', 'command disk_scan_status failed', r.error);
  }, []);

  // Opening the window shows the last scan again, if there is one.
  useEffect(() => {
    if (open && inTauri()) refresh();
  }, [open, refresh]);

  // While a scan runs, ask for its progress twice a second. Nothing runs otherwise.
  const running = status?.state === 'running';
  useEffect(() => {
    if (!open || !running) return;
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [open, running, refresh]);

  async function startScan(path: string) {
    setError(null);
    setTab('folders');
    const r = await tryInvoke<void>('disk_scan_start', { path });
    if (!r.ok) setError(r.error);
    await refresh();
  }

  async function pick() {
    setError(null);
    const r = await tryInvoke<string>('open_folder_picker');
    if (r.ok) await startScan(r.value);
    else if (!r.error.includes('cancelled')) setError(r.error);
  }

  async function cancel() {
    await tryInvoke<void>('disk_scan_cancel');
    await refresh();
  }

  async function reveal(path: string) {
    setError(null);
    const r = await tryInvoke<void>('disk_reveal', { path });
    if (!r.ok) setError(r.error);
  }

  // ── Look (same pieces as the Insights window) ───────────────────────────────
  const muted = tc ? { color: tc.textMuted } : undefined;
  const primary = tc ? { color: tc.textPrimary } : undefined;
  const mutedCls = !tc ? 'text-black/35 dark:text-white/35' : '';
  const primaryCls = !tc ? 'text-[#222] dark:text-[#e8e8ea]' : '';
  const boxCls = !tc ? 'bg-black/[0.03] dark:bg-white/[0.04]' : '';
  const boxStyle = tc ? { background: 'rgba(255,255,255,0.06)' } : undefined;
  const barColor = tc ? tc.accent : BAR;

  const chip = (active: boolean) => cn(
    'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
    !tc && (active ? 'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'),
  );
  const chipStyle = (active: boolean) =>
    tc ? (active ? { background: tc.accent, color: '#000' } : { background: 'rgba(255,255,255,0.07)', color: tc.textMuted }) : undefined;

  const actionBtn = cn('px-3 py-2 rounded-xl text-[11px] font-semibold transition-colors',
    !tc && 'bg-blue-50 dark:bg-blue-900/20 text-blue-500 hover:bg-blue-100');
  const actionStyle = tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textPrimary } : undefined;

  const num = (n: number) => n.toLocaleString(lang);
  const note = (text: string) => (
    <p className={cn('text-[12px] py-6 text-center', mutedCls)} style={muted}>{text}</p>
  );

  /** One row: a name, a bar showing its share of the whole, a size. */
  function row(key: string, name: string, sub: string | null, bytes: number, total: number, extra?: React.ReactNode, onClick?: () => void) {
    const body = (
      <>
        <div className="flex items-baseline justify-between gap-2">
          <span className={cn('text-[12px] font-semibold truncate', primaryCls)} style={primary} title={name}>{name}</span>
          <span className={cn('text-[12px] font-bold shrink-0', primaryCls)} style={primary}>{fmtBytes(bytes)}</span>
        </div>
        <div className="h-[3px] rounded-full my-1.5" style={{ background: 'rgba(128,128,128,0.18)' }}>
          <div className="h-full rounded-full" style={{ width: `${percent(bytes, total)}%`, background: barColor }} />
        </div>
        {sub !== null && <div className={cn('text-[10px] truncate', mutedCls)} style={muted} title={sub}>{sub}</div>}
      </>
    );
    return (
      <div key={key} className={cn('flex items-center gap-2 rounded-xl px-3 py-2', boxCls)} style={boxStyle}>
        {onClick
          ? <button onClick={onClick} title={d.scanThis} className="flex-1 min-w-0 text-left transition-opacity hover:opacity-70">{body}</button>
          : <div className="flex-1 min-w-0">{body}</div>}
        {extra}
      </div>
    );
  }

  const revealBtn = (path: string) => (
    <button onClick={() => reveal(path)} title={d.showInExplorer} aria-label={d.showInExplorer}
      className={cn('shrink-0 p-1.5 rounded-lg transition-opacity hover:opacity-70', mutedCls)} style={muted}>
      <FolderOpen size={14} />
    </button>
  );

  // ── Result ──────────────────────────────────────────────────────────────────
  function resultView(r: ScanResult) {
    const total = r.total_bytes;
    const folderRows = r.folders.map(f =>
      row(f.path, f.name, d.fileCount(num(f.files)), f.bytes, total, revealBtn(f.path), () => startScan(f.path)));
    if (r.root_files_count > 0) {
      folderRows.push(row('__loose', d.looseFiles, d.fileCount(num(r.root_files_count)), r.root_files_bytes, total));
    }

    const typeRows = r.types.map(ty =>
      row(`ext:${ty.ext}`, typeLabel(ty.ext, d.noExt), d.fileCount(num(ty.files)), ty.bytes, total));
    if (r.other_types_files > 0) {
      typeRows.push(row('__other', d.other, d.fileCount(num(r.other_types_files)), r.other_types_bytes, total));
    }

    const biggestRows = r.biggest.map(b =>
      row(b.path, baseName(b.path), parentPath(b.path), b.bytes, r.biggest[0]?.bytes ?? total, revealBtn(b.path)));

    const rows = tab === 'folders' ? folderRows : tab === 'types' ? typeRows : biggestRows;
    const up = parentPath(r.root);

    return (
      <div className="flex flex-col gap-2">
        <div className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
          <div className={cn('text-[12px] font-bold truncate', primaryCls)} style={primary} title={r.root}>{r.root}</div>
          <div className={cn('text-[11px] mt-0.5', mutedCls)} style={muted}>
            {d.total(fmtBytes(r.total_bytes), num(r.total_files))} · {d.took((r.elapsed_ms / 1000).toFixed(1))}
          </div>
        </div>
        <div className="flex gap-1 no-drag">
          <button onClick={() => setTab('folders')} className={chip(tab === 'folders')} style={chipStyle(tab === 'folders')}>{d.tabFolders}</button>
          <button onClick={() => setTab('types')} className={chip(tab === 'types')} style={chipStyle(tab === 'types')}>{d.tabTypes}</button>
          <button onClick={() => setTab('biggest')} className={chip(tab === 'biggest')} style={chipStyle(tab === 'biggest')}>{d.tabBiggest}</button>
          {up && tab === 'folders' && (
            <button onClick={() => startScan(up)} className={cn(chip(false), 'ml-auto')} style={chipStyle(false)}>↑ {d.up}</button>
          )}
        </div>
        <div className="flex flex-col gap-1 max-h-[300px] overflow-y-auto pr-1 no-drag">
          {rows.length === 0 ? note(d.empty) : rows}
        </div>
        {r.skipped_folders > 0 && <p className={cn('text-[10px]', mutedCls)} style={muted}>{d.skipped(r.skipped_folders)}</p>}
        <p className={cn('text-[10px]', mutedCls)} style={muted}>{d.sizeNote}</p>
      </div>
    );
  }

  // ── What to show ────────────────────────────────────────────────────────────
  let body: React.ReactNode;
  if (!inTauri()) {
    body = note(d.desktopOnly);
  } else if (running && status) {
    body = (
      <div className="flex flex-col gap-3 py-2">
        <div className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
          <div className={cn('text-[12px] font-bold truncate', primaryCls)} style={primary} title={status.root}>{status.root}</div>
          <div className={cn('text-[11px] mt-1', mutedCls)} style={muted}>
            {d.scanning} {d.progress(num(status.files), fmtBytes(status.bytes))}
          </div>
        </div>
        <button onClick={cancel} className={cn(actionBtn, 'no-drag')} style={actionStyle}>{d.cancel}</button>
      </div>
    );
  } else if (status?.state === 'done' && status.result) {
    body = resultView(status.result);
  } else {
    const message = status?.state === 'cancelled' ? d.cancelled
      : status?.state === 'failed' ? `${d.failed}${status.error ? `: ${status.error}` : ''}`
      : d.intro;
    body = note(message);
  }

  const showPick = inTauri() && !running;
  const hasResult = status?.state === 'done';

  return (
    <Modal open={open} onClose={onClose} title={d.heading} tc={tc}>
      {error && <p role="alert" className="text-[11px] text-red-400 mb-2">{error}</p>}
      {body}
      {showPick && (
        <button onClick={pick} className={cn(actionBtn, 'w-full mt-3 no-drag')} style={actionStyle}>
          {hasResult ? d.pickAnother : d.pick}
        </button>
      )}
      <button onClick={onClose}
        style={tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textMuted } : undefined}
        className={cn('mt-2 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',
          !tc && 'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07] dark:hover:bg-white/[0.1]')}>
        {t.close}
      </button>
    </Modal>
  );
}
