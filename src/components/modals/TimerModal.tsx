import { useState, useEffect, useRef } from 'react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

// ── Standalone Timer Modal ────────────────────────────────────────────────────
export function TimerModal({ open, onClose, t, tc }: { open:boolean; onClose:()=>void; t:I18n; tc:ThemeConfig|null }) {
  const [timerMode, setTimerMode] = useState<'up'|'down'>('up');
  const [timerSecs, setTimerSecs] = useState(0);
  const [timerInput, setTimerInput] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval>|null>(null);
  const accent = tc?.accent;

  function fmtTime(s:number) {
    const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;
    if(h>0) return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  }

  useEffect(()=>{
    if(timerRunning){
      timerRef.current=setInterval(()=>setTimerSecs(s=>timerMode==='up'?s+1:Math.max(0,s-1)),1000);
    } else { if(timerRef.current) clearInterval(timerRef.current); }
    return ()=>{ if(timerRef.current) clearInterval(timerRef.current); };
  },[timerRunning,timerMode]);

  // The countdown reached zero: stop, show the notice in the window (alert() is not reliable in the
  // WebView) and, if the user already allowed it, send a system notification too.
  useEffect(()=>{
    if(timerMode==='down'&&timerRunning&&timerSecs===0){
      setTimerRunning(false);
      setFinished(true);
      try{ if('Notification' in window&&Notification.permission==='granted') new Notification('F.R.I.D.A.Y. Timer',{body:t.timerUi.done}); }catch{}
    }
  },[timerSecs,timerRunning,timerMode,t.timerUi.done]);

  function startTimer(){ setFinished(false); if(timerMode==='down') setTimerSecs(timerInput); else if(timerSecs===0) setTimerSecs(0); setTimerRunning(true); }
  function stopTimer(){ setTimerRunning(false); }
  function resetTimer(){ setTimerRunning(false); setFinished(false); setTimerSecs(timerMode==='down'?timerInput:0); }

  const inputCls = cn('flex-1 px-2 py-1 rounded-lg border font-mono text-[12px] focus:outline-none',
    tc?'bg-white/5 border-white/10 text-white':'border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1c1c1e] text-[#1a1a1a] dark:text-[#e8e8ea]');

  return (
    <Modal open={open} onClose={()=>{stopTimer();setFinished(false);onClose();}} title={t.timer?.toUpperCase()||'TIMER'} tc={tc}>
      <div className="flex flex-col gap-4 py-1">
        {/* Mode toggle */}
        <div className="flex gap-1 no-drag">
          {(['up','down'] as const).map(m=>(
            <button key={m} onClick={()=>{setTimerMode(m);resetTimer();}}
              style={timerMode===m&&tc?{background:tc.accent,color:'#000'}:tc?{background:tc.cardBg,borderColor:tc.cardBorder,color:tc.textMuted}:undefined}
              className={cn('flex-1 py-2 rounded-xl text-[12px] font-semibold transition-all border',
                !tc&&(timerMode===m?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a] border-transparent':'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 border-transparent'))}>
              {m==='up'?`▲ ${t.timerUi.up}`:`▼ ${t.timerUi.down}`}
            </button>
          ))}
        </div>

        {/* Big timer display */}
        <div className="flex items-center justify-center py-10 rounded-2xl border"
          style={tc?{background:tc.cardBg,borderColor:tc.cardBorder}:{background:'rgba(0,0,0,0.03)',borderColor:'rgba(0,0,0,0.05)'}}>
          <span className="font-mono text-[56px] font-black tabular-nums" style={{color:accent||undefined}}>
            <span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{fmtTime(timerSecs)}</span>
          </span>
        </div>

        {/* Countdown input */}
        {timerMode==='down'&&!timerRunning&&(
          <div className="flex items-center gap-2 no-drag">
            <span className="text-[11px] w-20" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>{t.timerUi.seconds}</span></span>
            <input type="number" min={1} max={86400} value={timerInput}
              onChange={e=>setTimerInput(Math.max(1,+e.target.value))}
              className={inputCls} />
          </div>
        )}

        {/* Time's up */}
        {finished&&(
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border no-drag" role="alert"
            style={tc?{background:tc.accent,borderColor:tc.accent,color:'#000'}:{background:'rgba(245,158,11,0.15)',borderColor:'rgba(245,158,11,0.4)'}}>
            <span className="text-[13px] font-bold">⏰ {t.timerUi.done}</span>
            <button onClick={()=>setFinished(false)}
              className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-black/20 hover:bg-black/30 transition-colors">{t.timerUi.ok}</button>
          </div>
        )}

        {/* Controls */}
        <div className="flex gap-2 no-drag">
          {!timerRunning
            ?<button onClick={startTimer} style={tc?{background:tc.accent,color:'#000'}:undefined}
               className={cn('flex-1 py-3 rounded-xl text-[13px] font-bold',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]')}>
               ▶ {t.timerUi.start}</button>
            :<button onClick={stopTimer}
               className="flex-1 py-3 rounded-xl bg-amber-500 text-white text-[13px] font-bold">
               ⏸ {t.timerUi.pause}</button>}
          <button onClick={resetTimer}
            style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
            className={cn('flex-1 py-3 rounded-xl text-[13px] font-semibold',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40')}>
            ↺ {t.timerUi.reset}</button>
        </div>

        <button onClick={()=>{stopTimer();setFinished(false);onClose();}}
          style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
          className={cn('w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',
            !tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
          {t.close}
        </button>
      </div>
    </Modal>
  );
}
