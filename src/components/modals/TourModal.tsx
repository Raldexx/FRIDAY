import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

// ── Tour Modal ────────────────────────────────────────────────────────────────
export function TourModal({ open, onClose, t, tc }: { open:boolean; onClose:()=>void; t:I18n; tc:ThemeConfig|null }) {
  const [step, setStep] = useState(0);
  const steps = Object.values(t.tour);
  const isLast = step === steps.length - 1;
  return (
    <Modal open={open} onClose={onClose} title={t.firstRunTitle} tc={tc}>
      <div className="flex flex-col gap-4 py-1">
        <div className="text-[12px]" style={{color:tc?tc.textMuted:undefined}}><span className={!tc?'text-black/50 dark:text-white/50':''}>{t.firstRunDesc}</span></div>
        <div className="flex gap-1 justify-center">
          {steps.map((_,i) => (
            <div key={i} onClick={()=>setStep(i)}
              style={i===step&&tc?{background:tc.accent}:undefined}
              className={cn('h-1.5 rounded-full cursor-pointer transition-all',i===step?'w-5 '+(tc?'':'bg-blue-500'):'w-1.5 bg-black/10 dark:bg-white/10')} />
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{opacity:0,x:16}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-16}} transition={{duration:0.18}}
            className="rounded-2xl p-4 border min-h-[64px] flex items-center"
            style={tc?{background:tc.cardBg,borderColor:tc.cardBorder}:{background:'rgba(0,0,0,0.03)',borderColor:'rgba(0,0,0,0.05)'}}>
            <span className="text-[13px]" style={{color:tc?tc.textPrimary:undefined}}><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{steps[step]}</span></span>
          </motion.div>
        </AnimatePresence>
        <div className="flex gap-2">
          {step > 0 && <button onClick={()=>setStep(s=>s-1)} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined} className={cn('flex-1 py-2.5 rounded-xl text-[12px] font-semibold transition-colors',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40')}>←</button>}
          <button onClick={()=>isLast?onClose():setStep(s=>s+1)}
            style={tc?{background:tc.accent,color:'#000'}:undefined}
            className={cn('flex-1 py-2.5 rounded-xl text-[12px] font-bold transition-opacity hover:opacity-90',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]')}>
            {isLast?t.gotIt:'→'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
