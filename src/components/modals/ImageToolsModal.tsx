import { useEffect, useRef, useState } from 'react';
import { Image } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import type { ThemeConfig } from '@/lib/theme';
import { tooLarge } from '@/lib/upscale';
import type { UpscaleJob, UpscaleReply } from '@/lib/upscale.worker';

// ── Image Tools Modal ────────────────────────────────────────────────────────
export function ImageToolsModal({ open, onClose, tc }: { open:boolean; onClose:()=>void; tc:ThemeConfig|null }) {
  const [img, setImg]           = useState<string|null>(null);
  const [fileName, setFileName] = useState('');
  const [tab, setTab]           = useState<'edit'|'upscale'|'sort'>('edit');
  const [op, setOp]             = useState<string|null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast]     = useState(100);
  const [upscaleScale, setUpscaleScale] = useState(2);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress]     = useState(0);
  const [useAi, setUseAi]           = useState(true);
  const [upscaleError, setUpscaleError] = useState('');
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  // Sort state
  const [srcFolder, setSrcFolder]     = useState('');
  const [outFolder, setOutFolder]     = useState('');
  const [sortMode, setSortMode]       = useState<'copy'|'move'>('copy');
  const [sortStatus, setSortStatus]   = useState('');
  const [sortRunning, setSortRunning] = useState(false);

  function loadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFileName(f.name);
    const r = new FileReader();
    r.onload = ev => { setImg(ev.target?.result as string); setOp(null); };
    r.readAsDataURL(f);
  }

  function getFilter() {
    if (op==='grayscale') return 'grayscale(100%)';
    if (op==='invert')    return 'invert(100%)';
    if (op==='blur')      return 'blur(4px)';
    if (op==='sepia')     return 'sepia(100%)';
    if (op==='brightness') return `brightness(${brightness}%)`;
    if (op==='contrast')  return `contrast(${contrast}%)`;
    return 'none';
  }

  function download() {
    if (!img) return;
    const canvas = document.createElement('canvas');
    const image  = new window.Image();
    image.onload = () => {
      canvas.width=image.width; canvas.height=image.height;
      const ctx=canvas.getContext('2d')!; ctx.filter=getFilter(); ctx.drawImage(image,0,0);
      const a=document.createElement('a'); a.href=canvas.toDataURL('image/png');
      a.download='friday_'+fileName; a.click();
    };
    image.src = img;
  }

  function upscaleFailed(message: string) {
    worker.current?.terminate();
    setUpscaleError('❌ ' + message);
    setProcessing(false);
  }

  function doUpscale() {
    if (!img) return;
    const scale = upscaleScale;
    const name = `upscaled_x${scale}_${fileName.replace(/\.[^.]*$/, '')}.png`;
    setProcessing(true);
    setProgress(0);
    setUpscaleError('');
    const image = new window.Image();
    image.onerror = () => upscaleFailed('This picture could not be read.');
    image.onload = () => {
      const { width, height } = image;
      // The model always works at ×4, so that is what has to fit.
      if (tooLarge(width, height, useAi ? 4 : scale)) {
        upscaleFailed(`${width * scale} × ${height * scale} is too large. Choose a smaller factor or picture.`);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer;

      // The work runs in a worker, so the window stays usable.
      worker.current?.terminate();
      const w = new Worker(new URL('../../lib/upscale.worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      w.onerror = () => upscaleFailed('Upscaling failed.');
      w.onmessage = (e: MessageEvent<UpscaleReply>) => {
        const reply = e.data;
        if ('progress' in reply) { setProgress(reply.progress); return; }
        if ('error' in reply) { upscaleFailed(reply.error); return; }
        w.terminate();
        canvas.width = width * scale;
        canvas.height = height * scale;
        canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(reply.pixels), canvas.width, canvas.height), 0, 0);
        canvas.toBlob(blob => {
          if (!blob) { upscaleFailed('The result could not be saved.'); return; }
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
          setProcessing(false);
        }, 'image/png');
      };
      const job: UpscaleJob = { pixels, width, height, scale, ai: useAi };
      w.postMessage(job, [pixels]);
    };
    image.src = img;
  }

  async function pickFolder(setter: (v:string)=>void) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const path = await invoke<string>('open_folder_picker');
      if (path) setter(path);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.includes('cancelled')) setSortStatus('❌ ' + msg);
    }
  }

  async function runSort() {
    if (!srcFolder) { setSortStatus('❌ Select source folder first'); return; }
    const out = outFolder || srcFolder + '\\Sorted';
    setSortRunning(true);
    setSortStatus('⏳ Sorting...');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<string>('sort_files', { folder: srcFolder, output: out, mode: sortMode });
      setSortStatus(result);
    } catch (e: unknown) {
      setSortStatus('❌ ' + (e instanceof Error ? e.message : String(e)));
    }
    setSortRunning(false);
  }

  // Shared styles
  const panelBg: React.CSSProperties  = tc ? { background:'rgba(255,255,255,0.05)', borderRadius:12, padding:10 } : { background:'rgba(0,0,0,0.03)', borderRadius:12, padding:10 };
  const inputCls = cn('w-full px-2.5 py-1.5 rounded-lg border text-[11px] focus:outline-none',
    tc ? 'bg-white/5 border-white/10 text-white placeholder-white/30' : 'bg-white dark:bg-[#1c1c1e] border-black/[0.08] dark:border-white/[0.1] text-[#1a1a1a] dark:text-[#e8e8ea]');
  const btnPrimary = cn('py-2 rounded-xl text-[11px] font-bold transition-all');
  const btnSec     = cn('py-1.5 rounded-lg text-[10px] font-semibold transition-all border');

  const tabActive  = tc ? { background: tc.accent, color: '#000' } : undefined;
  const tabInactive: React.CSSProperties = tc ? { background:'rgba(255,255,255,0.07)', color: tc.textMuted } : {};

  const editOps = [
    {key:'grayscale',label:'Grayscale',icon:'◑'},{key:'invert',label:'Invert',icon:'◎'},
    {key:'sepia',label:'Sepia',icon:'▩'},{key:'blur',label:'Blur',icon:'◌'},
    {key:'brightness',label:'Bright',icon:'☀'},{key:'contrast',label:'Contrast',icon:'◧'},
  ];

  return (
    <Modal open={open} onClose={onClose} title="IMAGE TOOLS" wide tc={tc}>
      {/* Tab bar */}
      <div className="flex gap-1 mb-3 no-drag p-1 rounded-xl" style={tc?{background:'rgba(255,255,255,0.06)'}:{background:'rgba(0,0,0,0.04)'}}>
        {(['edit','upscale','sort'] as const).map(t2=>(
          <button key={t2} onClick={()=>setTab(t2)}
            style={tab===t2 ? (tc?tabActive:{}) : (tc?tabInactive:{})}
            className={cn('flex-1 py-1.5 rounded-lg text-[10px] font-bold transition-all',
              !tc&&(tab===t2?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'text-black/40 dark:text-white/40'))}>
            {t2==='edit'?'🎨 Edit':t2==='upscale'?'🔍 Upscale':'📂 Sort'}
          </button>
        ))}
      </div>

      {/* ── EDIT TAB ── */}
      {tab==='edit' && <>
        <label className={cn('flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed cursor-pointer mb-3 no-drag',
          tc?'border-white/15 hover:border-white/30':'border-black/[0.10] dark:border-white/[0.12] hover:bg-black/[0.02]')}>
          <Image size={14} style={tc?{color:tc.textMuted}:{}} className={!tc?'text-black/30 dark:text-white/30':''}/>
          <span className="text-[11px]" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>{fileName||'Click to upload image'}</span></span>
          <input type="file" accept="image/*" className="hidden" onChange={loadFile}/>
        </label>
        {img && <>
          <div className="rounded-xl overflow-hidden flex items-center justify-center mb-3" style={{...panelBg, minHeight:130, maxHeight:200, padding:0}}>
            <img src={img} alt="preview" style={{maxHeight:195,maxWidth:'100%',filter:getFilter(),borderRadius:10,transition:'filter 0.25s'}}/>
          </div>
          <div className="grid grid-cols-3 gap-1.5 mb-2">
            {editOps.map(o=>(
              <button key={o.key} onClick={()=>setOp(prev=>prev===o.key?null:o.key)}
                style={op===o.key?(tc?{background:tc.accent,color:'#000',border:'none'}:undefined):(tc?{background:'rgba(255,255,255,0.07)',borderColor:'rgba(255,255,255,0.10)',color:tc.textMuted}:undefined)}
                className={cn(btnSec,!tc&&(op===o.key?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a] border-transparent':'bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.06] text-black/50 dark:text-white/50'))}>
                {o.icon} {o.label}
              </button>
            ))}
          </div>
          {op==='brightness'&&<div className="flex items-center gap-2 mb-2 no-drag"><span className="text-[10px] w-14" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>Bright</span></span><input type="range" min={0} max={200} value={brightness} onChange={e=>setBrightness(+e.target.value)} className="flex-1"/><span className="text-[10px] w-8 font-mono" style={tc?{color:tc.textMuted}:{}}>{brightness}%</span></div>}
          {op==='contrast'&&<div className="flex items-center gap-2 mb-2 no-drag"><span className="text-[10px] w-14" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>Contrast</span></span><input type="range" min={0} max={200} value={contrast} onChange={e=>setContrast(+e.target.value)} className="flex-1"/><span className="text-[10px] w-8 font-mono" style={tc?{color:tc.textMuted}:{}}>{contrast}%</span></div>}
          <button onClick={download} style={tc?{background:tc.accent,color:'#000'}:undefined}
            className={cn(btnPrimary,'w-full',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]')}>
            ⬇ Download edited image
          </button>
        </>}
      </>}

      {/* ── UPSCALE TAB ── */}
      {tab==='upscale' && <div className="flex flex-col gap-3">
        <div className="text-[11px]" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/50 dark:text-white/50':''}>{useAi
          ? 'AI (Real-ESRGAN) rebuilds detail on your computer. It can take several minutes, and invented detail may differ from the original.'
          : 'Lanczos-3 resampling with light sharpening. Fast, but adds no detail.'}</span></div>
        <label className={cn('flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed cursor-pointer no-drag',
          tc?'border-white/15 hover:border-white/30':'border-black/[0.10] dark:border-white/[0.12]')}>
          <Image size={14} style={tc?{color:tc.textMuted}:{}} className={!tc?'text-black/30':''}/>
          <span className="text-[11px]" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>{fileName||'Click to upload image'}</span></span>
          <input type="file" accept="image/*" className="hidden" onChange={loadFile}/>
        </label>
        <div className="flex gap-2 no-drag">
          {[true,false].map(v=>(
            <button key={String(v)} onClick={()=>setUseAi(v)} disabled={processing}
              style={useAi===v?(tc?{background:tc.accent,color:'#000',border:'none'}:undefined):(tc?{background:'rgba(255,255,255,0.07)',borderColor:'rgba(255,255,255,0.10)',color:tc.textMuted}:undefined)}
              className={cn('flex-1 py-1.5 rounded-xl text-[11px] font-semibold border transition-all',
                !tc&&(useAi===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a] border-transparent':'bg-black/[0.04] dark:bg-white/[0.06] border-black/[0.08] dark:border-white/[0.08] text-black/50 dark:text-white/50'))}>
              {v?'✨ AI':'⚡ Fast'}
            </button>
          ))}
        </div>
        <div className="flex gap-2 no-drag">
          {[2,3,4].map(s=>(
            <button key={s} onClick={()=>setUpscaleScale(s)}
              style={upscaleScale===s?(tc?{background:tc.accent,color:'#000',border:'none'}:undefined):(tc?{background:'rgba(255,255,255,0.07)',borderColor:'rgba(255,255,255,0.10)',color:tc.textMuted}:undefined)}
              className={cn('flex-1 py-2 rounded-xl text-[13px] font-bold border transition-all',
                !tc&&(upscaleScale===s?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a] border-transparent':'bg-black/[0.04] dark:bg-white/[0.06] border-black/[0.08] dark:border-white/[0.08] text-black/50 dark:text-white/50'))}>
              x{s}
            </button>
          ))}
        </div>
        <button onClick={doUpscale} disabled={!img||processing}
          style={!(!img||processing)&&tc?{background:tc.accent,color:'#000'}:undefined}
          className={cn(btnPrimary,'w-full',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]',(!img||processing)&&'opacity-40 cursor-not-allowed')}>
          {processing?`⏳ Processing... ${Math.round(progress*100)}%`:`🔍 Upscale ×${upscaleScale} & Download`}
        </button>
        {upscaleError && <div className="text-[11px]" style={tc?{color:tc.textMuted}:{}}>{upscaleError}</div>}
      </div>}

      {/* ── SORT TAB ── */}
      {tab==='sort' && <div className="flex flex-col gap-3">
        <div className="text-[11px]" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/50 dark:text-white/50':''}>Sorts files into folders by type (Images, Videos, Music, Documents, Code, Archives, Applications).</span></div>
        {/* Source folder */}
        <div>
          <div className="text-[9px] font-bold mb-1" style={tc?{color:tc.accent}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>SOURCE FOLDER</span></div>
          <div className="flex gap-2 no-drag">
            <input value={srcFolder} onChange={e=>setSrcFolder(e.target.value)} placeholder="C:\Users\...\Downloads" className={cn(inputCls,'flex-1')}/>
            <button onClick={()=>pickFolder(setSrcFolder)}
              style={tc?{background:'rgba(255,255,255,0.10)',color:tc.textPrimary,border:'none'}:undefined}
              className={cn('px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap',!tc&&'bg-black/[0.08] dark:bg-white/[0.10] text-[#333] dark:text-[#ccc] border border-black/[0.08] dark:border-white/[0.10]')}>
              Browse
            </button>
          </div>
        </div>
        {/* Output folder */}
        <div>
          <div className="text-[9px] font-bold mb-1" style={tc?{color:tc.accent}:{}}><span className={!tc?'text-black/40 dark:text-white/40':''}>OUTPUT FOLDER <span className="font-normal opacity-60">(optional — defaults to Sorted/ inside source)</span></span></div>
          <div className="flex gap-2 no-drag">
            <input value={outFolder} onChange={e=>setOutFolder(e.target.value)} placeholder="Leave empty for auto" className={cn(inputCls,'flex-1')}/>
            <button onClick={()=>pickFolder(setOutFolder)}
              style={tc?{background:'rgba(255,255,255,0.10)',color:tc.textPrimary,border:'none'}:undefined}
              className={cn('px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap',!tc&&'bg-black/[0.08] dark:bg-white/[0.10] text-[#333] dark:text-[#ccc] border border-black/[0.08] dark:border-white/[0.10]')}>
              Browse
            </button>
          </div>
        </div>
        {/* Mode */}
        <div className="flex gap-2 no-drag">
          {(['copy','move'] as const).map(m=>(
            <button key={m} onClick={()=>setSortMode(m)}
              style={sortMode===m?(tc?{background:tc.accent,color:'#000',border:'none'}:undefined):(tc?{background:'rgba(255,255,255,0.07)',borderColor:'rgba(255,255,255,0.10)',color:tc.textMuted}:undefined)}
              className={cn('flex-1 py-1.5 rounded-xl text-[11px] font-semibold border transition-all',
                !tc&&(sortMode===m?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a] border-transparent':'bg-black/[0.04] dark:bg-white/[0.06] border-black/[0.08] dark:border-white/[0.08] text-black/50 dark:text-white/50'))}>
              {m==='copy'?'📋 Copy':'✂️ Move'}
            </button>
          ))}
        </div>
        {/* Run */}
        <button onClick={runSort} disabled={sortRunning}
          style={!sortRunning&&tc?{background:tc.accent,color:'#000'}:undefined}
          className={cn(btnPrimary,'w-full',!tc&&'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]',sortRunning&&'opacity-60 cursor-not-allowed')}>
          {sortRunning?'⏳ Sorting files...':'📂 Sort Files Now'}
        </button>
        {sortStatus&&<div className="text-[11px] p-2.5 rounded-xl font-mono" style={tc?{background:'rgba(255,255,255,0.05)',color:tc.textMuted}:{background:'rgba(0,0,0,0.04)',color:'rgba(0,0,0,0.5)'}}>{sortStatus}</div>}
      </div>}

      <button onClick={onClose} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
        className={cn('mt-3 w-full py-2 rounded-xl text-[12px] font-semibold transition-colors',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
        Close
      </button>
    </Modal>
  );
}
