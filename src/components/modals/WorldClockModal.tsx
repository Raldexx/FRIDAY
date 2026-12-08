import { useState, useEffect } from 'react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

// ── World Clock Modal ─────────────────────────────────────────────────────────
const WORLD_CITIES = [
  {name:'Istanbul',tz:'Europe/Istanbul'},{name:'London',tz:'Europe/London'},
  {name:'New York',tz:'America/New_York'},{name:'Los Angeles',tz:'America/Los_Angeles'},
  {name:'Tokyo',tz:'Asia/Tokyo'},{name:'Dubai',tz:'Asia/Dubai'},
  {name:'Paris',tz:'Europe/Paris'},{name:'Sydney',tz:'Australia/Sydney'},
  {name:'Berlin',tz:'Europe/Berlin'},{name:'Singapore',tz:'Asia/Singapore'},
  {name:'São Paulo',tz:'America/Sao_Paulo'},{name:'Mumbai',tz:'Asia/Kolkata'},
  {name:'Moscow',tz:'Europe/Moscow'},{name:'Beijing',tz:'Asia/Shanghai'},
  {name:'Cairo',tz:'Africa/Cairo'},{name:'Toronto',tz:'America/Toronto'},
  {name:'Chicago',tz:'America/Chicago'},{name:'Seoul',tz:'Asia/Seoul'},
  {name:'Amsterdam',tz:'Europe/Amsterdam'},{name:'Mexico City',tz:'America/Mexico_City'},
];

export function WorldClockModal({ open, onClose, t, tc }: { open:boolean; onClose:()=>void; t:I18n; tc:ThemeConfig|null }) {
  const [search, setSearch] = useState('');
  const [, setTick] = useState(0);
  useEffect(() => { if (!open) return; const id = setInterval(()=>setTick(x=>x+1),1000); return()=>clearInterval(id); }, [open]);
  const filtered = WORLD_CITIES.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
  const getCityTime = (tz:string) => new Date().toLocaleTimeString('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const getCityDate = (tz:string) => new Date().toLocaleDateString('en-GB',{timeZone:tz,day:'2-digit',month:'short'});
  return (
    <Modal open={open} onClose={onClose} title={t.worldClock} tc={tc}>
      <div className="mb-3 no-drag">
        <input className={cn('w-full px-3 py-2 rounded-xl border text-[12px] focus:outline-none transition-colors',
          tc ? 'bg-white/5 border-white/10 text-white placeholder-white/30 focus:border-white/30'
             : 'bg-black/[0.02] dark:bg-white/[0.04] border-black/[0.08] dark:border-white/[0.1] text-[#1a1a1a] dark:text-[#e8e8ea] focus:border-blue-300 dark:focus:border-blue-700')}
          placeholder={t.searchCity} value={search} onChange={e=>setSearch(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[360px]">
        {filtered.map(city => (
          <div key={city.tz} style={tc?{background:tc.cardBg,borderColor:tc.cardBorder}:undefined}
            className={cn('flex items-center justify-between px-3 py-2 rounded-xl border',
              !tc && 'bg-black/[0.02] dark:bg-white/[0.03] border-black/[0.04] dark:border-white/[0.05]')}>
            <div>
              <div className="text-[12px] font-semibold" style={{color:tc?tc.textPrimary:undefined}}
                >{city.name}</div>
              <div className="text-[9px]" style={{color:tc?tc.textMuted:undefined}}
                ><span className={!tc?'text-black/30 dark:text-white/30':''}>{getCityDate(city.tz)}</span></div>
            </div>
            <div className="font-mono text-[14px] font-bold tabular-nums" style={{color:tc?tc.accent:undefined}}
              ><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{getCityTime(city.tz)}</span></div>
          </div>
        ))}
      </div>
      <button onClick={onClose} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
        className={cn('mt-3 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',
          !tc && 'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
        {t.close}
      </button>
    </Modal>
  );
}
