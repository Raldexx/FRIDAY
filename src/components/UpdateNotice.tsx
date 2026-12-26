import { useEffect, useRef, useState } from 'react';
import { tryInvoke } from '@/lib/apps';
import { inTauri } from '@/lib/tauri';
import type { I18n } from '@/i18n';

interface Props {
  enabled: boolean;
  text: I18n['updater'];
  tc: { textPrimary?: string; textMuted?: string; accent?: string } | null;
}

export function UpdateNotice({ enabled, text, tc }: Props) {
  const [version, setVersion] = useState('');
  const [installing, setInstalling] = useState(false);
  const [failed, setFailed] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (!enabled || checked.current || !inTauri()) return;
    checked.current = true;
    // A failed check (offline, GitHub down) stays silent; Rust writes it to the log.
    void tryInvoke<{ version: string } | null>('update_check').then(result => {
      if (result.ok && result.value) setVersion(result.value.version);
    });
  }, [enabled]);

  if (!version) return null;

  const install = async () => {
    setInstalling(true);
    setFailed(false);
    const result = await tryInvoke('update_install');
    if (!result.ok) {
      setFailed(true);
      setInstalling(false);
    }
  };

  return (
    <div role="status" className="mb-2 px-3 py-2 rounded-xl flex items-center gap-2 no-drag bg-blue-50 dark:bg-blue-900/20"
      style={tc ? { background: 'rgba(255,255,255,0.08)' } : undefined}>
      <span className="flex-1 text-[11px] font-semibold text-[#1a1a1a] dark:text-[#e8e8ea]" style={tc ? { color: tc.textPrimary } : undefined}>
        {failed ? text.failed : text.available(version)}
      </span>
      <button onClick={() => void install()} disabled={installing}
        className="px-3 py-1 rounded-lg text-[10px] font-semibold bg-blue-500 text-white disabled:opacity-50"
        style={tc ? { background: tc.accent, color: '#000' } : undefined}>
        {installing ? text.installing : text.install}
      </button>
      {!installing && (
        <button onClick={() => setVersion('')} className="text-[10px] text-black/65 dark:text-white/40" style={tc ? { color: tc.textMuted } : undefined}>
          {text.later}
        </button>
      )}
    </div>
  );
}
