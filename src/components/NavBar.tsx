import { useRef, useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { HardDrive, Gamepad2, Image, LayoutDashboard, LayoutGrid, Settings, StickyNote } from 'lucide-react';
import { cn } from '@/lib/utils';
import { nearestEdge, type NavPosition } from '@/lib/nav';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

export type NavSection = 'panel' | 'apps' | 'storage' | 'games' | 'notes' | 'imagetools' | 'settings';

const ITEMS: Array<[NavSection, typeof Settings]> = [
  ['panel', LayoutDashboard], ['apps', LayoutGrid], ['storage', HardDrive],
  ['games', Gamepad2], ['notes', StickyNote], ['imagetools', Image], ['settings', Settings],
];

/** Keeps the bar off the window's edges, like a floating panel. */
const FLOAT: Record<NavPosition, string> = {
  left: 'my-3 ml-3', right: 'my-3 mr-3', top: 'mx-3 mt-3', bottom: 'mx-3 mb-3',
};

/** Pointer travel before a press counts as dragging the bar, not as a click. */
const DRAG_THRESHOLD = 8;

const EDGE_HINT: Record<NavPosition, string> = {
  left: 'left-0 top-0 bottom-0 w-2', right: 'right-0 top-0 bottom-0 w-2',
  top: 'top-0 left-0 right-0 h-2', bottom: 'bottom-0 left-0 right-0 h-2',
};

interface Props {
  position:  NavPosition;
  active:    NavSection;
  text:      I18n['nav'];
  tc:        ThemeConfig | null;
  onSelect:  (section: NavSection) => void;
  onMove:    (position: NavPosition) => void;
}

/** The section buttons. Drag the bar towards another edge of the window to move it there. */
export function NavBar({ position, active, text, tc, onSelect, onMove }: Props) {
  const [target, setTarget] = useState<NavPosition | null>(null);
  const dragged = useRef(false);
  const vertical = position === 'left' || position === 'right';

  function startDrag(e: React.PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const root = e.currentTarget.parentElement!.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    let edge: NavPosition | null = null;
    dragged.current = false;

    const move = (m: PointerEvent) => {
      if (!dragged.current && Math.hypot(m.clientX - startX, m.clientY - startY) < DRAG_THRESHOLD) return;
      dragged.current = true;
      edge = nearestEdge(m.clientX - root.left, m.clientY - root.top, root.width, root.height);
      setTarget(edge);
    };
    const end = (m: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setTarget(null);
      if (m.type === 'pointerup' && edge && edge !== position) onMove(edge);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  return (
    <>
      {target && (
        <div className={cn('absolute z-30 pointer-events-none bg-blue-500', EDGE_HINT[target])}
          style={tc ? { background: tc.accent } : undefined} />
      )}
      <MotionConfig reducedMotion="user">
      <nav aria-label={text.label} onPointerDown={startDrag}
        // A drag that ends on a button must not open that section.
        onClickCapture={e => { if (dragged.current) { e.stopPropagation(); dragged.current = false; } }}
        className={cn('no-drag relative z-10 flex-none flex gap-1 p-1.5 rounded-2xl border cursor-grab touch-none',
          FLOAT[position], vertical ? 'flex-col' : 'flex-row',
          !tc && 'bg-white/65 border-black/[0.09] dark:bg-[#1c1c1e] dark:border-white/[0.07]')}
        style={tc ? { background: tc.cardBg, borderColor: tc.cardBorder, backdropFilter: tc.flat ? undefined : 'blur(12px)' } : undefined}>
        {ITEMS.map(([id, Icon]) => {
          const on = active === id;
          return (
            <button key={id} onClick={() => onSelect(id)} aria-current={on ? 'page' : undefined}
              aria-label={text[id]} title={text[id]}
              className={cn('relative rounded-xl flex items-center justify-center gap-1 text-[9px] font-semibold transition-colors',
                vertical ? 'w-11 h-11 min-[720px]:w-36 min-[720px]:justify-start min-[720px]:px-3 min-[720px]:gap-2 min-[720px]:text-[11px]' : 'flex-1 flex-col min-w-0 py-1.5',
                !tc && (on ? 'text-white' : 'text-black/65 dark:text-white/60 hover:bg-black/[0.05]'))}
              style={tc ? { color: on ? '#000' : tc.textMuted } : undefined}>
              {on && <motion.span layoutId="nav-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className={cn('absolute inset-0 rounded-xl', !tc && 'bg-[#2563eb]')} style={tc ? { background: tc.accent } : undefined} />}
              <Icon size={15} className="relative" />
              <span className={cn('relative truncate max-w-full', vertical && 'hidden min-[720px]:inline')}>{text[id]}</span>
            </button>
          );
        })}
      </nav>
      </MotionConfig>
    </>
  );
}
