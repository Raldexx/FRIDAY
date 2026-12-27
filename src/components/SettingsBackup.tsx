import { useRef, useState } from 'react';
import { normalizeSettings, type Settings } from '@/store/system';
import { createSettingsBackup, parseSettingsBackup } from '@/lib/settingsBackup';
import { tryInvoke } from '@/lib/apps';

interface Props {
  settings: Settings;
  text: { title: string; export: string; import: string; hint: string; saved: string; restored: string; invalid: string; failed: string };
  tc: { textMuted?: string; accent?: string } | null;
  onRestore: (settings: Partial<Settings>) => void;
}

const MAX_FILE_CHARS = 10 * 1024 * 1024;

export function SettingsBackup({ settings, text, tc, onRestore }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');

  const exportBackup = async () => {
    setNotice('');
    let image: string | undefined;
    if (settings.customTheme?.file) {
      const result = await tryInvoke<string>('background_read', { name: settings.customTheme.file });
      if (!result.ok) { setNotice(text.failed); return; }
      image = result.value;
    }
    const backup = createSettingsBackup(settings, image);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `friday-settings-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(text.saved);
  };

  const importBackup = async (file?: File) => {
    if (!file) return;
    setNotice('');
    try {
      if (file.size > MAX_FILE_CHARS) throw new Error('invalid');
      const backup = parseSettingsBackup(JSON.parse(await file.text()));
      let restored = normalizeSettings(backup.settings);
      if (backup.customThemeImage && restored.customTheme) {
        const result = await tryInvoke<string>('background_save', { data: backup.customThemeImage.slice('data:image/jpeg;base64,'.length) });
        if (!result.ok) throw new Error('failed');
        const oldFile = settings.customTheme?.file;
        restored.customTheme = { ...restored.customTheme, file: result.value };
        if (oldFile) await tryInvoke('background_delete', { name: oldFile });
      } else if (restored.customTheme) {
        restored.customTheme = null;
        if (restored.manualTheme === 'custom') restored.manualTheme = 'none';
      }
      onRestore(restored);
      setNotice(text.restored);
    } catch (error) {
      setNotice(error instanceof Error && error.message === 'failed' ? text.failed : text.invalid);
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const buttonStyle = tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textMuted } : undefined;
  return (
    <section className="pt-3">
      <div className="text-[11px] font-semibold mb-2" style={tc ? { color: tc.textMuted } : undefined}>{text.title}</div>
      <div className="flex gap-2">
        <button onClick={() => void exportBackup()} style={buttonStyle} className="flex-1 py-2 rounded-lg text-[10px] font-semibold bg-black/[0.04] dark:bg-white/[0.06] text-black/55 dark:text-white/60">{text.export}</button>
        <button onClick={() => input.current?.click()} style={buttonStyle} className="flex-1 py-2 rounded-lg text-[10px] font-semibold bg-black/[0.04] dark:bg-white/[0.06] text-black/55 dark:text-white/60">{text.import}</button>
        <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={e => void importBackup(e.target.files?.[0])} />
      </div>
      <p className="mt-2 text-[9px] text-black/60 dark:text-white/35">{notice || text.hint}</p>
    </section>
  );
}
