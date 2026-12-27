import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, EyeOff, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CardId, CardLayout } from '@/lib/dashboard';
import type { I18n } from '@/i18n';

interface Props {
  cards:    CardLayout[];
  nodes:    Record<CardId, ReactNode>;
  editing:  boolean;
  t:        I18n['dashboard'];
  accent:   string;
  onMove:   (id: CardId, toId: CardId) => void;
  onStep:   (id: CardId, dir: -1 | 1) => void;
  onSize:   (id: CardId) => void;
  onHide:   (id: CardId) => void;
}

/**
 * The cards, two per row. While editing, every card gets a cover with its controls; the cover
 * also catches the mouse, so a click opens nothing and a drag moves the card.
 * Dragging uses plain pointer events: the browser's own drag and drop does not work reliably
 * inside Tauri windows on Windows.
 *
 * Animations only run while editing. Outside edit mode the cards are plain elements and the
 * layout animation is switched off, so the screen costs nothing extra.
 */
export function DashboardGrid({ cards, nodes, editing, t, accent, onMove, onStep, onSize, onHide }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<{ id: CardId; overId: CardId | null } | null>(null);

  // Leaving edit mode (or the screen) in the middle of a drag must not leave listeners behind.
  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => { if (!editing) stopDrag.current?.(); }, [editing]);

  function cardAt(x: number, y: number, except: CardId): CardId | null {
    const items = gridRef.current?.querySelectorAll<HTMLElement>('[data-card-id]') ?? [];
    for (const el of items) {
      const id = el.dataset.cardId as CardId;
      if (id === except) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return id;
    }
    return null;
  }

  function startDrag(e: React.PointerEvent, id: CardId) {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection while dragging
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const onPointerMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
      moved = true;
      setDrag({ id, overId: cardAt(ev.clientX, ev.clientY, id) });
    };
    const finish = (ev?: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      stopDrag.current = null;
      if (ev && ev.type === 'pointerup' && moved) {
        const over = cardAt(ev.clientX, ev.clientY, id);
        if (over) onMove(id, over);
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    stopDrag.current = () => finish();
  }

  const shown = cards.filter(c => !c.hidden);
  // The layout is only measured when the order or a width really changed, not on every refresh.
  const layoutKey = shown.map(c => `${c.id}:${c.size}`).join(',');
  const btn = 'w-6 h-6 rounded-md flex items-center justify-center bg-black/60 text-white hover:bg-black/80 disabled:opacity-30 disabled:cursor-default';

  return (
    <div ref={gridRef} className="grid grid-cols-2 min-[720px]:grid-cols-3 gap-2" style={{ gridAutoFlow: 'dense' }}>
      {shown.map((card, i) => {
        const dragged = drag?.id === card.id;
        const over = drag?.overId === card.id;
        return (
          <motion.div key={card.id} data-card-id={card.id}
            layout={editing ? 'position' : false}
            layoutDependency={layoutKey}
            transition={{ type: 'spring', stiffness: 520, damping: 40 }}
            className={cn('card-in relative grid min-w-0', editing && 'transition-opacity duration-150', dragged && 'opacity-40')}
            style={{ animationDelay: `${i * 50}ms`, ...(card.size === 'full' ? { gridColumn: 'span 2' } : {}) }}>
            {nodes[card.id]}
            {editing && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}
                className="absolute inset-0 z-10 rounded-2xl cursor-grab select-none no-drag"
                style={{ outline: `2px dashed ${accent}`, outlineOffset: -2, background: over ? `${accent}44` : 'rgba(0,0,0,0.05)' }}
                onPointerDown={e => startDrag(e, card.id)}>
                <div className="absolute top-1 right-1 flex gap-0.5" onPointerDown={e => e.stopPropagation()}>
                  <button className={btn} title={t.moveEarlier} aria-label={t.moveEarlier} disabled={i === 0} onClick={() => onStep(card.id, -1)}><ArrowUp size={12} /></button>
                  <button className={btn} title={t.moveLater} aria-label={t.moveLater} disabled={i === shown.length - 1} onClick={() => onStep(card.id, 1)}><ArrowDown size={12} /></button>
                  <button className={btn} title={card.size === 'half' ? t.makeWide : t.makeNarrow} aria-label={card.size === 'half' ? t.makeWide : t.makeNarrow} onClick={() => onSize(card.id)}>
                    {card.size === 'half' ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
                  </button>
                  <button className={btn} title={t.hide} aria-label={t.hide} onClick={() => onHide(card.id)}><EyeOff size={12} /></button>
                </div>
                <div className="absolute bottom-1 left-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/60 text-white pointer-events-none">
                  {t.cards[card.id]}
                </div>
              </motion.div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}
