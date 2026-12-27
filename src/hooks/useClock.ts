import { useState, useEffect } from 'react';
import type { Language } from '@/store/system';

// ── Clock ─────────────────────────────────────────────────────────────────────
export function useClock(lang: Language) {
  const [clock, setClock] = useState('--:--');
  useEffect(() => {
    const locale = lang === 'tr' ? 'tr-TR' : lang === 'es' ? 'es-ES' : 'en-GB';
    // Setting the same text again does not re-render, so this costs one render a minute.
    const tick = () => setClock(new Date().toLocaleTimeString(locale, { hour:'2-digit', minute:'2-digit' }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lang]);
  return clock;
}
