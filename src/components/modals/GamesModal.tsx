import { useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { tryInvoke } from '@/lib/apps';
import { normalizeProcess } from '@/lib/automation';
import { addGame, gameList, removeGame, type GameSettings } from '@/lib/games';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

interface Props {
  open:     boolean;
  onClose:  () => void;
  t:        I18n;
  tc:       ThemeConfig | null;
  games:    GameSettings;
  onChange: (next: GameSettings) => void;
}

export function GamesModal({ open, onClose, t, tc, games, onChange }: Props) {
  const g = t.games;
  const [text, setText] = useState('');
  /** The running programs while the picker is open, else null. */
  const [running, setRunning] = useState<string[] | null>(null);
  const list = gameList(games);

  const chip = (on: boolean) => cn(
    'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
    !tc && (on ? 'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'),
  );
  const chipStyle = (on: boolean): CSSProperties | undefined =>
    tc ? (on ? { background: tc.accent, color: '#000' } : { background: 'rgba(255,255,255,0.07)', color: tc.textMuted }) : undefined;
  const muted = tc ? { color: tc.textMuted } : undefined;
  const mutedCls = !tc ? 'text-black/35 dark:text-white/35' : '';
  const primary = tc ? { color: tc.textPrimary } : undefined;

  async function togglePicker() {
    if (running) { setRunning(null); return; }
    const r = await tryInvoke<Array<{ name: string }>>('apps_running');
    if (r.ok) setRunning([...new Set(r.value.map(a => normalizeProcess(a.name)))]);
  }

  return (
    <Modal open={open} onClose={onClose} title={g.heading} tc={tc}>
      <div className="flex flex-col gap-2.5 no-drag">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold" style={primary}>{g.track}</span>
          <div className="flex gap-1">
            {[true, false].map(v => (
              <button key={String(v)} onClick={() => onChange({ ...games, enabled: v })} className={chip(games.enabled === v)} style={chipStyle(games.enabled === v)}>
                {v ? g.on : g.off}
              </button>
            ))}
          </div>
        </div>
        <p className={cn('text-[9px]', mutedCls)} style={muted}>{g.hint}</p>

        <form className="flex gap-1.5" onSubmit={e => { e.preventDefault(); onChange(addGame(games, text)); setText(''); }}>
          <input value={text} onChange={e => setText(e.target.value)} placeholder={g.addHint} maxLength={64}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] bg-black/[0.05] dark:bg-white/[0.08] outline-none"
            style={tc ? { background: 'rgba(255,255,255,0.08)', color: tc.textPrimary } : undefined} />
          <button type="submit" className={chip(false)} style={chipStyle(false)}>{g.add}</button>
        </form>

        <button onClick={togglePicker} className={chip(running !== null)} style={chipStyle(running !== null)}>{g.fromRunning}</button>
        {running && (
          <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
            {running.filter(n => !list.includes(n)).map(n => (
              <button key={n} onClick={() => onChange(addGame(games, n))} className={chip(false)} style={chipStyle(false)}>+ {n}</button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
          {list.length === 0 && <span className={cn('text-[10px]', mutedCls)} style={muted}>{g.empty}</span>}
          {list.map(n => (
            <div key={n} className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-black/[0.03] dark:bg-white/[0.04]">
              <span className="text-[11px] truncate" style={primary}>{n}</span>
              <button onClick={() => onChange(removeGame(games, n))} title={g.remove} aria-label={`${g.remove}: ${n}`} style={muted}><X size={11} /></button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
