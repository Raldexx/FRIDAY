import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TRANSLATIONS, type I18n } from '@/i18n';
import { loadSettings } from '@/store/system';
import { logError } from '@/lib/log';

/** What the person sees instead of a blank window when drawing the app fails. */
export function CrashScreen({ t, onReload }: { t: I18n['crash']; onReload: () => void }) {
  return (
    // The window has no title bar, so the whole screen can be dragged.
    <div data-tauri-drag-region
      className="h-screen flex flex-col items-center justify-center gap-3 px-8 text-center bg-[#f5f5f7] dark:bg-[#111113]">
      <div className="text-[15px] font-bold text-[#1a1a1a] dark:text-[#e8e8ea]">{t.title}</div>
      <div className="text-[11px] leading-relaxed text-black/50 dark:text-white/50">{t.hint}</div>
      <button onClick={onReload}
        className="no-drag mt-1 px-5 py-2.5 rounded-xl bg-blue-500 text-white text-[12px] font-semibold hover:bg-blue-600 transition-colors">
        {t.reload}
      </button>
    </div>
  );
}

interface State { crashed: boolean }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { crashed: false };

  static getDerivedStateFromError(): State {
    return { crashed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logError('render error', `${error.message}${info.componentStack ?? ''}`);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    // Read the language straight from the saved settings; the app itself may be what broke.
    let lang: keyof typeof TRANSLATIONS = 'en';
    try { lang = loadSettings().language; } catch { /* keep English */ }
    return <CrashScreen t={(TRANSLATIONS[lang] ?? TRANSLATIONS.en).crash} onReload={() => window.location.reload()} />;
  }
}
