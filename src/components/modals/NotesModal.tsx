import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';
import type { Note } from '@/hooks/useNotes';

// ── Notes + Timer Modal ───────────────────────────────────────────────────────
export function NotesModal({ open, onClose, t, tc, notes, addNote, removeNote, updateNote }: {
  open:boolean; onClose:()=>void; t:I18n; tc:ThemeConfig|null;
  notes:Note[]; addNote:(s:string)=>void; removeNote:(id:number)=>void; updateNote:(id:number,s:string)=>void;
}) {
  const [noteInput, setNoteInput] = useState('');
  const [editId, setEditId]       = useState<number|null>(null);

  function fmtNoteTs(ts:number) {
    return new Date(ts).toLocaleDateString('en-GB',{day:'2-digit',month:'short'})+' '+new Date(ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  }

  const inputCls = cn('w-full px-3 py-2.5 rounded-xl border text-[12px] resize-none focus:outline-none transition-colors',
    tc ? 'bg-white/5 border-white/10 text-white placeholder-white/30 focus:border-white/30'
       : 'bg-black/[0.02] dark:bg-white/[0.04] border-black/[0.08] dark:border-white/[0.1] text-[#1a1a1a] dark:text-[#e8e8ea] focus:border-blue-300 dark:focus:border-blue-700');

  return (
    <Modal open={open} onClose={()=>{onClose();setEditId(null);setNoteInput('');}} title={t.quickNotes} tc={tc}>
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2 no-drag">
          <textarea className={inputCls} placeholder={t.notePlaceholder} rows={4} value={noteInput}
            onChange={e=>setNoteInput(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&e.ctrlKey){if(editId!==null){updateNote(editId,noteInput);setEditId(null);}else{addNote(noteInput);}setNoteInput('');}}} />
          <div className="flex gap-2 justify-end">
            {editId!==null&&<button onClick={()=>{setEditId(null);setNoteInput('');}} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined} className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold',!tc&&'bg-black/[0.05] text-black/40')}>{t.cancel}</button>}
            <button onClick={()=>{if(!noteInput.trim())return;if(editId!==null){updateNote(editId,noteInput);setEditId(null);}else{addNote(noteInput);}setNoteInput('');}}
              style={tc?{background:tc.accent,color:'#000'}:undefined}
              className={cn('px-4 py-1.5 rounded-lg text-[11px] font-bold',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]')}>
              {editId!==null?t.update:t.add}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2 overflow-y-auto max-h-[300px]">
          {notes.length===0
            ? <div className="text-center py-8 text-[12px]" style={{color:tc?tc.textMuted:undefined}}><span className={!tc?'text-black/20 dark:text-white/20':''}>{t.noNotes}</span></div>
            : notes.map(n=>(
              <div key={n.id} className="rounded-xl border p-2.5"
                style={tc?{background:editId===n.id?'rgba(255,255,255,0.08)':tc.cardBg,borderColor:editId===n.id?tc.accent:tc.cardBorder}:undefined}>
                <div className="text-[12px] whitespace-pre-wrap break-words mb-1.5" style={{color:tc?tc.textPrimary:undefined}}><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{n.text}</span></div>
                <div className="flex justify-between items-center">
                  <span className="text-[9px]" style={{color:tc?tc.textMuted:undefined}}><span className={!tc?'text-black/20 dark:text-white/20':''}>{fmtNoteTs(n.ts)}</span></span>
                  <div className="flex gap-1.5">
                    <button onClick={()=>{setEditId(n.id);setNoteInput(n.text);}} className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-500">{t.edit}</button>
                    <button onClick={()=>removeNote(n.id)} className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-400">{t.delete}</button>
                  </div>
                </div>
              </div>
            ))}
        </div>
        <button onClick={()=>{onClose();setEditId(null);setNoteInput('');}}
          style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
          className={cn('mt-1 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
          {t.close}
        </button>
      </div>
    </Modal>
  );
}
