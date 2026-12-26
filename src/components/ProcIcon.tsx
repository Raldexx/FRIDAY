import { useEffect, useRef, useState } from 'react';

// path -> icon data URL (null = no icon available)
const cache = new Map<string, string | null>();
// Icons are extracted one at a time: every extraction starts a short-lived PowerShell on the Rust side
let queue: Promise<unknown> = Promise.resolve();

// A running program's icon comes from its .exe, a Start Menu entry's icon from its shortcut.
// The two are different Rust commands, but the path itself tells them apart in the cache.
function loadIcon(path: string, shortcut: boolean): Promise<string | null> {
  const job = queue.then(async () => {
    if (cache.has(path)) return cache.get(path) ?? null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const cmd = shortcut ? 'get_shortcut_icon' : 'get_process_icon';
      const args = shortcut ? { path } : { exe: path };
      cache.set(path, (await invoke<string | null>(cmd, args)) ?? null);
    } catch {
      cache.set(path, null); // browser / demo mode or extraction failed
    }
    return cache.get(path) ?? null;
  });
  queue = job.catch(() => null);
  return job;
}

interface ProcIconProps {
  exe?:      string | null;
  name:      string;
  /** `exe` is a Start Menu shortcut (.lnk), not a program. */
  shortcut?: boolean;
  /** Read the icon only once the row has scrolled into view (for long lists). */
  lazy?:     boolean;
}

export function ProcIcon({ exe, name, shortcut = false, lazy = false }: ProcIconProps) {
  const [src, setSrc] = useState<string | null>(exe ? cache.get(exe) ?? null : null);
  const [visible, setVisible] = useState(!lazy);
  const tile = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visible) return;
    const el = tile.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const watcher = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setVisible(true); watcher.disconnect(); }
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [visible]);

  useEffect(() => {
    let alive = true;
    if (!exe) { setSrc(null); return; }
    if (cache.has(exe)) { setSrc(cache.get(exe) ?? null); return; }
    if (!visible) return;
    loadIcon(exe, shortcut).then(icon => { if (alive) setSrc(icon); });
    return () => { alive = false; };
  }, [exe, shortcut, visible]);

  if (src) return <img src={src} alt="" width={16} height={16} className="w-4 h-4 flex-shrink-0 object-contain" draggable={false} />;
  // No icon (yet): small letter tile so the rows stay aligned
  return (
    <div ref={tile} className="w-4 h-4 flex-shrink-0 rounded-sm bg-black/[0.06] dark:bg-white/[0.1] flex items-center justify-center text-[8px] font-bold text-black/65 dark:text-white/40">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}
