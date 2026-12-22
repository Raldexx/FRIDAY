import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  MAX_CONDITION_LENGTH, MAX_PROFILES, addPreset, missingPresets, normalizeCondition, profileLabel, setAppearance, setAutoEnabled, setCondition,
  type Appearance, type Condition, type DashboardSettings, type Profile,
} from '@/lib/dashboard';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

type Kind = 'none' | 'time' | 'program' | 'song' | 'game';
interface Draft { kind: Kind; from: string; to: string; text: string }

const draftOf = (c: Condition | undefined): Draft => ({
  kind: c?.kind ?? 'none',
  from: c?.kind === 'time' ? c.from : '09:00',
  to:   c?.kind === 'time' ? c.to : '18:00',
  text: c?.kind === 'program' ? c.exe : c?.kind === 'song' ? c.match : '',
});

const conditionOf = (d: Draft): Condition | null =>
  d.kind === 'time' ? { kind: 'time', from: d.from, to: d.to }
  : d.kind === 'program' ? { kind: 'program', exe: d.text }
  : d.kind === 'song' ? { kind: 'song', match: d.text }
  : d.kind === 'game' ? { kind: 'game' }
  : null;

interface Props {
  dashboard:  DashboardSettings;
  active:     Profile;
  t:          I18n['dashboard'];
  tc:         ThemeConfig | null;
  hasCustom:  boolean;
  onChange:   (next: DashboardSettings) => void;
  chip:       (on: boolean) => string;
  chipStyle:  (on: boolean) => CSSProperties | undefined;
  mutedCls:   string;
  mutedStyle: CSSProperties | undefined;
}

/** The look, the condition and the auto switch of the profile being edited, and the ready profiles to add. */
export function AutomationSection({ dashboard, active, t, tc, hasCustom, onChange, chip, chipStyle, mutedCls, mutedStyle }: Props) {
  const a = t.auto;

  // What is typed is kept here, so a half-filled condition (an empty program name) is not lost
  // while the saved profile has no condition yet. It starts over when another profile is shown,
  // and when the saved condition changes by itself (Reset), but not for what the user is typing.
  const [draft, setDraft] = useState<Draft>(() => draftOf(active.condition));
  const shownId = useRef(active.id);
  useEffect(() => {
    const switched = shownId.current !== active.id;
    shownId.current = active.id;
    const fromDraft = JSON.stringify(normalizeCondition(conditionOf(draft)) ?? null);
    if (switched || fromDraft !== JSON.stringify(active.condition ?? null)) setDraft(draftOf(active.condition));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active.id, active.condition]);

  const update = (next: Draft) => {
    setDraft(next);
    onChange(setCondition(dashboard, active.id, conditionOf(next)));
  };
  const look = (next: Partial<Appearance>) => onChange(setAppearance(dashboard, active.id, { ...active.appearance, ...next }));

  const title = (text: string) => (
    <div className={cn('text-[9px] font-bold tracking-[0.12em] mb-1', mutedCls)} style={mutedStyle}>{text.toUpperCase()}</div>
  );
  const option = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} onClick={onClick} className={chip(on)} style={chipStyle(on)}>{label}</button>
  );
  const field = cn('px-2 py-1 rounded-lg text-[11px] bg-black/[0.05] dark:bg-white/[0.08] outline-none dark:[color-scheme:dark]');
  const fieldStyle: CSSProperties | undefined = tc ? { background: 'rgba(255,255,255,0.08)', color: tc.textPrimary, colorScheme: 'dark' } : undefined;

  const themes: Array<[Appearance['theme'], string]> = [
    ['keep', a.themeKeep], ['none', a.themeNone], ['madison', 'Madison'], ['icardi', 'İcardi'],
  ];
  if (hasCustom || active.appearance.theme === 'custom') themes.push(['custom', a.themeMine]);

  const kinds: Array<[Kind, string]> = [['none', a.whenNone], ['time', a.whenTime], ['program', a.whenProgram], ['song', a.whenSong], ['game', a.whenGame]];
  const missing = missingPresets(dashboard);

  return (
    <>
      <div className="flex flex-col gap-1.5">
        {title(a.lookTitle)}
        <div className="flex flex-wrap items-center gap-1">
          <span className={cn('text-[10px] mr-1', mutedCls)} style={mutedStyle}>{a.mode}</span>
          {option(active.appearance.mode === 'keep', a.modeKeep, () => look({ mode: 'keep' }))}
          {option(active.appearance.mode === 'light', a.modeLight, () => look({ mode: 'light' }))}
          {option(active.appearance.mode === 'dark', a.modeDark, () => look({ mode: 'dark' }))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className={cn('text-[10px] mr-1', mutedCls)} style={mutedStyle}>{a.theme}</span>
          {themes.map(([value, label]) => option(active.appearance.theme === value, label, () => look({ theme: value })))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {title(a.autoTitle)}
        <div className="flex flex-wrap items-center gap-1">
          <span className={cn('text-[10px] mr-1', mutedCls)} style={mutedStyle}>{a.when}</span>
          {kinds.map(([kind, label]) => option(draft.kind === kind, label, () => update({ ...draft, kind })))}
        </div>

        {draft.kind === 'time' && (
          <div className="flex items-center gap-1.5">
            <span className={cn('text-[10px]', mutedCls)} style={mutedStyle}>{a.from}</span>
            <input type="time" value={draft.from} onChange={e => update({ ...draft, from: e.target.value })} className={field} style={fieldStyle} />
            <span className={cn('text-[10px]', mutedCls)} style={mutedStyle}>{a.to}</span>
            <input type="time" value={draft.to} onChange={e => update({ ...draft, to: e.target.value })} className={field} style={fieldStyle} />
          </div>
        )}
        {(draft.kind === 'program' || draft.kind === 'song') && (
          <input value={draft.text} maxLength={MAX_CONDITION_LENGTH} onChange={e => update({ ...draft, text: e.target.value })}
            placeholder={draft.kind === 'program' ? a.programHint : a.songHint} className={cn(field, 'w-full')} style={fieldStyle} />
        )}

        {draft.kind === 'game' && <p className={cn('text-[9px]', mutedCls)} style={mutedStyle}>{a.gameHint}</p>}

        <div className="flex items-center gap-2">
          <button disabled={!active.condition} onClick={() => onChange(setAutoEnabled(dashboard, active.id, !active.autoEnabled))}
            className={cn(chip(active.autoEnabled), 'disabled:opacity-30')} style={chipStyle(active.autoEnabled)}>
            {active.autoEnabled ? a.on : a.off}
          </button>
          {!active.condition && <span className={cn('text-[9px]', mutedCls)} style={mutedStyle}>{a.needsCondition}</span>}
        </div>
        <p className={cn('text-[9px]', mutedCls)} style={mutedStyle}>{a.explain}</p>
      </div>

      {missing.length > 0 && (
        <div>
          {title(a.readyTitle)}
          <div className="flex flex-wrap gap-1">
            {missing.map(id => (
              <button key={id} disabled={dashboard.profiles.length >= MAX_PROFILES} onClick={() => onChange(addPreset(dashboard, id))}
                className={cn(chip(false), 'disabled:opacity-30')} style={chipStyle(false)}>
                <Plus size={11} />{a.addReady(profileLabel({ id, preset: id } as Profile, t.presets, id))}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
