import { useState } from 'react';
import { getStored, setStored } from '@/store/storage';

// ── Notes ─────────────────────────────────────────────────────────────────────
export interface Note { id: number; text: string; ts: number; }
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>(() => { const saved = getStored<Note[]>('notes', []); return Array.isArray(saved) ? saved : []; });
  const save = (ns: Note[]) => { setNotes(ns); setStored('notes', ns); };
  return {
    notes,
    add: (text: string) => save([{ id: Date.now(), text, ts: Date.now() }, ...notes]),
    remove: (id: number) => save(notes.filter(n => n.id !== id)),
    update: (id: number, text: string) => save(notes.map(n => n.id === id ? { ...n, text, ts: Date.now() } : n)),
  };
}
