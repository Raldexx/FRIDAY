import { useRef, useState } from 'react';
import { PictureProblem, prepareBackground } from '@/lib/backgroundImage';
import type { CustomTheme } from '@/lib/customTheme';
import type { ThemeConfig } from '@/lib/theme';
import { tryInvoke } from '@/lib/apps';
import { cn } from '@/lib/utils';
import type { I18n } from '@/i18n/types';
import type { Settings } from '@/store/system';

interface Props {
  customTheme: CustomTheme | null;
  manualTheme: Settings['manualTheme'];
  tc:          ThemeConfig | null;
  text:        I18n['customTheme'];
  offLabel:    string;
  onChange:    (patch: Partial<Settings>) => void;
}

/** The "own picture" row in Settings: choose a picture, switch to it, remove it. */
export function CustomThemeControl({ customTheme, manualTheme, tc, text, offLabel, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const look = (active: boolean) => ({
    style: active && tc ? { background: tc.accent, color: '#000' } : tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textMuted } : undefined,
    className: cn('px-2 py-1.5 rounded-lg text-[10px] font-semibold transition-all',
      !tc && (active ? 'bg-[#2563eb] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/65 dark:text-white/40')),
  });

  async function pick(file: File) {
    setBusy(true);
    setError('');
    try {
      const { data, look: colours } = await prepareBackground(file);
      const saved = await tryInvoke<string>('background_save', { data });
      if (!saved.ok) throw new PictureProblem('failed');
      // The old picture is not needed any more. If deleting it fails, a stray file is harmless.
      if (customTheme) await tryInvoke('background_delete', { name: customTheme.file });
      onChange({ customTheme: { file: saved.value, ...colours }, manualTheme: 'custom' });
    } catch (e) {
      setError(e instanceof PictureProblem ? text.errors[e.code] : text.errors.failed);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function remove() {
    if (!customTheme) return;
    await tryInvoke('background_delete', { name: customTheme.file });
    onChange({ customTheme: null, manualTheme: manualTheme === 'custom' ? 'none' : manualTheme });
  }

  return (
    <div className="flex items-center gap-1 no-drag">
      {error && <span className="text-[9px] text-red-400 mr-1">{error}</span>}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
      <button disabled={busy} onClick={() => fileRef.current?.click()} {...look(false)}>
        {busy ? text.busy : text.choose}
      </button>
      {customTheme && (
        <>
          <button onClick={() => onChange({ manualTheme: 'none' })} {...look(manualTheme === 'none')}>{offLabel}</button>
          <button onClick={() => onChange({ manualTheme: 'custom' })} {...look(manualTheme === 'custom')}>{text.use}</button>
          <button onClick={() => void remove()} {...look(false)}>{text.remove}</button>
        </>
      )}
    </div>
  );
}
