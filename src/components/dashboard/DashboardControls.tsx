import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AutomationSection } from '@/components/dashboard/AutomationSection';
import {
  activeProfile, addProfile, deleteProfile, isPresetDefault, profileLabel, renameProfile, resetProfile, setActive, setHidden,
  type CardId, type DashboardSettings,
} from '@/lib/dashboard';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

interface Props {
  dashboard: DashboardSettings;
  editing:   boolean;
  t:         I18n['dashboard'];
  tc:        ThemeConfig | null;
  /** Whether the user has their own picture theme (so a profile can choose it). */
  hasCustom?: boolean;
  onChange:  (next: DashboardSettings) => void;
  onEditing: (editing: boolean) => void;
}

/** The row above the cards (profiles and the edit button) and, while editing, the edit panel. */
export function DashboardControls({ dashboard, editing, t, tc, hasCustom = false, onChange, onEditing }: Props) {
  const active = activeProfile(dashboard);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'delete' | 'reset' | null>(null);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (confirmTimer.current) clearTimeout(confirmTimer.current); }, []);
  // Switching profile or leaving edit mode cancels a half-done rename or delete.
  useEffect(() => { setRenaming(null); setConfirming(null); }, [active.id, editing]);

  const label = (p: typeof active) => profileLabel(p, t.presets, t.newName(dashboard.profiles.indexOf(p) + 1));

  const chip = (on: boolean) => cn(
    'px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-all flex items-center gap-1',
    !tc && (on ? 'bg-[#2563eb] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/65 dark:text-white/45'),
  );
  const chipStyle = (on: boolean): React.CSSProperties | undefined =>
    tc ? (on ? { background: tc.accent, color: '#000' } : { background: 'rgba(255,255,255,0.08)', color: tc.textMuted }) : undefined;
  const mutedCls = !tc ? 'text-black/60 dark:text-white/35' : '';
  const mutedStyle = tc ? { color: tc.textMuted } : undefined;

  // Delete and reset throw work away, so they ask twice: the first click turns the button into
  // "Sure?" for three seconds, the second click does it.
  function ask(action: 'delete' | 'reset') {
    if (confirming !== action) {
      setConfirming(action);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirming(null), 3000);
      return;
    }
    setConfirming(null);
    onChange(action === 'delete' ? deleteProfile(dashboard, active.id) : resetProfile(dashboard, active.id));
  }
  const canReset = !!active.preset && !isPresetDefault(active);

  const hidden = active.cards.filter(c => c.hidden);

  return (
    <div className="flex flex-col gap-2 no-drag">
      <div className="flex items-center gap-1.5">
        <div className="flex gap-1 overflow-x-auto flex-1 min-w-0 pb-0.5">
          {dashboard.profiles.map(p => (
            <button key={p.id} onClick={() => onChange(setActive(dashboard, p.id))}
              className={chip(p.id === active.id)} style={chipStyle(p.id === active.id)}>
              {label(p)}
            </button>
          ))}
        </div>
        <button onClick={() => onEditing(!editing)} className={chip(editing)} style={chipStyle(editing)}>
          {editing ? <Check size={11} /> : <Pencil size={11} />}
          {editing ? t.done : t.edit}
        </button>
      </div>

      {editing && (
        <div className={cn('rounded-2xl border p-3 flex flex-col gap-2.5', !tc && 'bg-white/65 backdrop-blur-md dark:bg-[#1c1c1e] border-black/[0.09] dark:border-white/[0.07]')}
          style={tc ? { background: tc.cardBg, borderColor: tc.cardBorder } : undefined}>
          {renaming !== null ? (
            <form className="flex gap-1.5" onSubmit={e => { e.preventDefault(); onChange(renameProfile(dashboard, active.id, renaming)); setRenaming(null); }}>
              <input autoFocus value={renaming} maxLength={24} onChange={e => setRenaming(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] bg-black/[0.05] dark:bg-white/[0.08] outline-none"
                style={tc ? { background: 'rgba(255,255,255,0.08)', color: tc.textPrimary } : undefined} />
              <button type="submit" className={chip(true)} style={chipStyle(true)}><Check size={11} /></button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-1">
              <button onClick={() => onChange(addProfile(dashboard, t.newName(dashboard.profiles.length + 1)))}
                disabled={dashboard.profiles.length >= 12} className={chip(false)} style={chipStyle(false)}><Plus size={11} />{t.newProfile}</button>
              <button onClick={() => setRenaming(active.name ?? label(active))} className={chip(false)} style={chipStyle(false)}><Pencil size={11} />{t.rename}</button>
              {active.preset && (
                <button onClick={() => ask('reset')} disabled={!canReset}
                  className={cn(chip(false), 'disabled:opacity-30', confirming === 'reset' && '!bg-amber-500 !text-white')}
                  style={confirming === 'reset' ? undefined : chipStyle(false)}>
                  <RotateCcw size={11} />{confirming === 'reset' ? t.removeConfirm : t.reset}
                </button>
              )}
              <button onClick={() => ask('delete')} disabled={dashboard.profiles.length <= 1}
                className={cn(chip(false), 'disabled:opacity-30', confirming === 'delete' && '!bg-red-500 !text-white')}
                style={confirming === 'delete' ? undefined : chipStyle(false)}>
                <Trash2 size={11} />{confirming === 'delete' ? t.removeConfirm : t.remove}
              </button>
            </div>
          )}

          <div>
            <div className={cn('text-[9px] font-bold tracking-[0.12em] mb-1', mutedCls)} style={mutedStyle}>{t.hiddenCards.toUpperCase()}</div>
            {hidden.length === 0
              ? <div className={cn('text-[10px]', mutedCls)} style={mutedStyle}>{t.noneHidden}</div>
              : <div className="flex flex-wrap gap-1">
                  {hidden.map(c => (
                    <button key={c.id} title={t.show} aria-label={`${t.show}: ${t.cards[c.id as CardId]}`}
                      onClick={() => onChange({ ...dashboard, profiles: dashboard.profiles.map(p => p.id === active.id ? { ...p, cards: setHidden(p.cards, c.id, false) } : p) })}
                      className={chip(false)} style={chipStyle(false)}>
                      <Plus size={11} />{t.cards[c.id as CardId]}
                    </button>
                  ))}
                </div>}
          </div>

          <AutomationSection dashboard={dashboard} active={active} t={t} tc={tc} hasCustom={hasCustom} onChange={onChange}
            chip={chip} chipStyle={chipStyle} mutedCls={mutedCls} mutedStyle={mutedStyle} />

          <p className={cn('text-[9px]', mutedCls)} style={mutedStyle}>{t.hint}</p>
        </div>
      )}
    </div>
  );
}
