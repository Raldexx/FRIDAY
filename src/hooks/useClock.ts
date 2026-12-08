import { useState, useEffect } from 'react';
import type { Language } from '@/store/system';

// ── Clock ─────────────────────────────────────────────────────────────────────
export function useClock(lang: Language) {
  const [clock, setClock] = useState('--:--:--');
  useEffect(() => {
    const locale = lang === 'tr' ? 'tr-TR' : lang === 'es' ? 'es-ES' : 'en-GB';
    const id = setInterval(() => setClock(new Date().toLocaleTimeString(locale, { hour:'2-digit', minute:'2-digit', second:'2-digit' })), 1000);
    return () => clearInterval(id);
  }, [lang]);
  return clock;
}
