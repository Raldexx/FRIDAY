import { useState } from 'react';

// ── Notes ─────────────────────────────────────────────────────────────────────
export interface Note { id: number; text: string; ts: number; }
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>(() => { try { return JSON.parse(localStorage.getItem('friday_notes') || '[]'); } catch { return []; } });
  const save = (ns: Note[]) => { setNotes(ns); localStorage.setItem('friday_notes', JSON.stringify(ns)); };
  return {
    notes,
    add: (text: string) => save([{ id: Date.now(), text, ts: Date.now() }, ...notes]),
    remove: (id: number) => save(notes.filter(n => n.id !== id)),
    update: (id: number, text: string) => save(notes.map(n => n.id === id ? { ...n, text, ts: Date.now() } : n)),
  };
}
