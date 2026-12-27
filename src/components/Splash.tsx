import { useState } from 'react';
import { Logo } from '@/components/Logo';

/** The opening screen: the mark draws itself, then fades away. About one second, never blocks a click. */
export function Splash({ background, color }: { background: string; color: string }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div aria-hidden="true" className="splash absolute inset-0 z-[60] flex items-center justify-center"
      style={{ background, color }}
      onAnimationEnd={e => { if (e.target === e.currentTarget) setDone(true); }}>
      <Logo size={96} />
    </div>
  );
}
