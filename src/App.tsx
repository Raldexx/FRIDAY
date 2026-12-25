import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, BarChart2, Minus, Maximize2, X, Image, Clock, Activity, LayoutGrid, HardDrive } from 'lucide-react';
import { useSystemData, PERF_CONFIG, type PerfMode, type Language } from '@/store/system';
import { TRANSLATIONS, type I18n } from '@/i18n';
import { Modal } from '@/components/ui/Modal';
import { MetricCard } from '@/components/MetricCard';
import { ChartModal } from '@/components/ChartModal';
import { ProcIcon } from '@/components/ProcIcon';
import { SpotifyPanel } from '@/components/SpotifyPanel';
import { ArtistBackground } from '@/components/ArtistBackground';
import { boxBackground } from '@/lib/clearBoxes';
import { CustomThemeControl } from '@/components/CustomThemeControl';
import { useAutomation } from '@/hooks/useAutomation';
import { useGame } from '@/hooks/useGame';
import { watchList } from '@/lib/games';
import { addReport, type GameReport } from '@/lib/gameReports';
import { GamesModal } from '@/components/modals/GamesModal';
import { lookOf } from '@/lib/automation';
import { customThemeConfig } from '@/lib/customTheme';
import { tryInvoke } from '@/lib/apps';
import { inTauri } from '@/lib/tauri';
import { WorldClockModal } from '@/components/modals/WorldClockModal';
import { ImageToolsModal } from '@/components/modals/ImageToolsModal';
import { TourModal } from '@/components/modals/TourModal';
import { TimerModal } from '@/components/modals/TimerModal';
import { NotesModal } from '@/components/modals/NotesModal';
import { InsightsModal } from '@/components/modals/InsightsModal';
import { SettingsBackup } from '@/components/SettingsBackup';
import { UpdateNotice } from '@/components/UpdateNotice';

const AppsModal    = lazy(() => import('@/components/modals/AppsModal').then(m => ({ default: m.AppsModal })));
const StorageModal = lazy(() => import('@/components/modals/StorageModal').then(m => ({ default: m.StorageModal })));
import { DashboardGrid } from '@/components/dashboard/DashboardGrid';
import { DashboardControls } from '@/components/dashboard/DashboardControls';
import { useClock } from '@/hooks/useClock';
import { useNotes } from '@/hooks/useNotes';
import { getArtistTheme, THEME_CFG, type ArtistTheme, type ThemeConfig } from '@/lib/theme';
import { ICARDI_IMG, ICARDI_IMG2 } from '@/assets/icardi';
import { MADISON_IMG, MADISON_IMG2 } from '@/assets/madison';
import { fmtSpeed, fmtTemp, fmtUptime, cn } from '@/lib/utils';
import { activeProfile, trayProfiles, setActive, moveCard, moveStep, setHidden, toggleSize, updateActiveCards, type CardId, type CardLayout, type DashboardSettings } from '@/lib/dashboard';

type ModalType = 'chart' | 'spotify' | 'settings' | 'changelog' | 'notes' | 'timer' | 'worldclock' | 'imagetools' | 'insights' | 'apps' | 'storage' | 'games' | null;
type ChartKey = 'cpu' | 'ram' | 'gpu' | 'net' | 'disk';

// ── Window controls ───────────────────────────────────────────────────────────
async function getWin() {
  const { Window } = await import('@tauri-apps/api/window');
  return Window.getCurrent();
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const { sys, net, spotify, procs, weather, sysInfo, isDemo, cpuHist, ramHist, gpuHist, netHist, settings, updateSettings } = useSystemData();
  const t: I18n = TRANSLATIONS[settings.language];
  const clock = useClock(settings.language);
  const { notes, add: addNote, remove: removeNote, update: updateNote } = useNotes();

  const [modal, setModal] = useState<ModalType>(null);
  // The Apps and Storage windows are loaded the first time they are opened, not at start-up
  const [seen, setSeen] = useState({ apps: false, storage: false });
  useEffect(() => {
    if (modal === 'apps' || modal === 'storage') setSeen(prev => (prev[modal] ? prev : { ...prev, [modal]: true }));
  }, [modal]);
  const [chartKey, setChartKey] = useState<ChartKey|null>(null);
  const [showTour, setShowTour] = useState(false);
  const [editing, setEditing] = useState(false);

  // Dashboard: the active profile decides which cards are shown, in what order and how wide.
  const dashboard = settings.dashboard;
  // A profile can be shown on top of the saved one because a condition holds. `dashboard.activeId`
  // stays the user's own choice; `shownDashboard` is what is on screen.
  /** Name of the game whose report just arrived while the window was open. */
  const [reportReady, setReportReady] = useState<string | null>(null);
  const [insightsTab, setInsightsTab] = useState<'report' | 'games'>('report');
  const onReport = async (entry: GameReport) => {
    updateSettings({ gameReports: addReport(settings.gameReports, entry) });
    const sent = await tryInvoke<boolean>('game_notify', { body: t.games.reportReady(entry.name) });
    // Also in the window: the notification may have been missed by the time it is opened.
    if (sent.ok) setReportReady(entry.name);
  };
  const game = useGame(watchList(settings.games, dashboard.profiles), onReport);
  const auto = useAutomation(dashboard, spotify, game.running);
  const shownDashboard: DashboardSettings = auto.autoId ? { ...dashboard, activeId: auto.autoId } : dashboard;
  const profile = activeProfile(shownDashboard);
  const look = lookOf(profile.appearance, settings);
  const saveDashboard = (next: DashboardSettings) => {
    // Another profile chosen: the user's own pick holds until the situation changes.
    if (next.activeId !== shownDashboard.activeId) auto.lockNow();
    // Editing what is on screen must not turn the temporary profile into the saved choice.
    else if (auto.autoId) next = { ...next, activeId: dashboard.activeId };
    updateSettings({ dashboard: next });
  };
  const saveCards = (cards: CardLayout[]) => saveDashboard(updateActiveCards(shownDashboard, cards));

  // The tray menu shows the profile list. It is sent again whenever the list, a name or the shown profile changes.
  const trayKey = JSON.stringify({ list: trayProfiles(shownDashboard, t.dashboard.presets, t.dashboard.newName), active: shownDashboard.activeId });
  useEffect(() => {
    const { list, active } = JSON.parse(trayKey) as { list: Array<{ id: string; label: string }>; active: string };
    void tryInvoke('tray_set_profiles', { profiles: list, activeId: active });
  }, [trayKey]);

  // A profile chosen in the tray counts as the user choosing it in the window.
  const pickFromTray = useRef((_id: string) => {});
  pickFromTray.current = (id: string) => saveDashboard(setActive(shownDashboard, id));
  useEffect(() => {
    if (!inTauri()) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen<string>('tray-profile', e => pickFromTray.current(e.payload)))
      .then(off => { if (gone) off(); else stop = off; });
    return () => { gone = true; stop?.(); };
  }, []);

  // ── Idle mode (15 min inactivity) ────────────────────────────────────────
  const [isIdle, setIsIdle] = useState(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null);
  const IDLE_MS = 15 * 60 * 1000;

  const resetIdleTimer = useCallback(() => {
    setIsIdle(false);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => setIsIdle(true), IDLE_MS);
  }, []);

  useEffect(() => {
    const events = ['mousemove','mousedown','keydown','touchstart','click','scroll'];
    events.forEach(e => window.addEventListener(e, resetIdleTimer, { passive: true }));
    resetIdleTimer();
    return () => {
      events.forEach(e => window.removeEventListener(e, resetIdleTimer));
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer]);

  // Theme: manual override from settings, or auto-detected from playing track
  const autoTheme: ArtistTheme = spotify.playing ? getArtistTheme(spotify.artist, spotify.track) : null;
  const customTheme = look.manualTheme === 'custom' ? settings.customTheme : null;
  const artistTheme: ArtistTheme = look.manualTheme === 'madison' || look.manualTheme === 'icardi' ? look.manualTheme
    : look.manualTheme === 'custom' ? null : autoTheme;

  // The user's own picture is kept as a file; read it once per file.
  const [customPhoto, setCustomPhoto] = useState('');
  const customFile = customTheme?.file;
  useEffect(() => {
    if (!customFile) { setCustomPhoto(''); return; }
    let alive = true;
    void tryInvoke<string>('background_read', { name: customFile }).then(r => { if (alive) setCustomPhoto(r.ok ? r.value : ''); });
    return () => { alive = false; };
  }, [customFile]);

  // Photo rotation
  const ICARDI_PHOTOS  = [ICARDI_IMG, ICARDI_IMG2];
  const MADISON_PHOTOS = [MADISON_IMG, MADISON_IMG2];
  const [photoIndex, setPhotoIndex] = useState(() => Math.floor(Math.random() * 2));
  // keep a ref so the interval always reads the latest value without re-creating
  const photoIndexRef = useRef(photoIndex);
  photoIndexRef.current = photoIndex;

  // Reset to random photo when theme changes
  useEffect(() => {
    setPhotoIndex(Math.floor(Math.random() * 2));
  }, [artistTheme]);

  // 60-second rotation — recreated whenever rotation toggle or theme changes
  useEffect(() => {
    if (!artistTheme || !settings.photoRotation) return;

    // advance immediately after first 60s
    const id = setInterval(() => {
      setPhotoIndex(prev => (prev + 1) % 2);
    }, 60_000);

    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artistTheme, settings.photoRotation]);

  const currentPhoto = artistTheme === 'icardi'
    ? ICARDI_PHOTOS[photoIndex % ICARDI_PHOTOS.length]
    : artistTheme === 'madison'
    ? MADISON_PHOTOS[photoIndex % MADISON_PHOTOS.length]
    : '';
  const customConfig = useMemo(() => (customTheme ? customThemeConfig(customTheme) : null), [customTheme]);
  const tc: ThemeConfig|null = customConfig ?? (artistTheme ? THEME_CFG[artistTheme] : null);

  useEffect(() => { document.documentElement.classList.toggle('dark', look.dark); }, [look.dark]);
  useEffect(() => { if (!settings.tourSeen) { const timer = setTimeout(()=>setShowTour(true),800); return ()=>clearTimeout(timer); } }, []);

  function closeTour() { setShowTour(false); updateSettings({ tourSeen: true }); }
  function openChart(key: ChartKey) { setChartKey(key); setModal('chart'); }

  const perfCfg = PERF_CONFIG[settings.perfMode];
  const photo = tc ? (customTheme ? customPhoto : currentPhoto) : '';
  const clearBoxes = settings.clearBoxes && photo !== '';
  // The picture is written once, here; the clear boxes refer to it.
  const appStyle = (tc ? { background: tc.bg, ...(clearBoxes ? { '--photo': `url("${photo}")` } : {}) } : {}) as React.CSSProperties;
  // Only the dashboard boxes change; windows and menus keep the normal theme.
  const boxTc = tc && clearBoxes
    ? { ...tc, cardBg: boxBackground(customTheme ? 'custom' : artistTheme ?? 'custom', customTheme?.veil ?? 0.28), clear: true }
    : tc;
  const bgClass = tc ? '' : 'bg-[#f5f5f7] dark:bg-[#111113]';

  // Card style helper
  const cardStyle = (extra?: React.CSSProperties): React.CSSProperties => tc
    ? { background: boxTc!.cardBg, borderColor: tc.cardBorder, ...(clearBoxes ? {} : { backdropFilter:'blur(2px)', WebkitBackdropFilter:'blur(2px)' }), ...extra }
    : (extra || {});
  const txt  = (opacity?: string): React.CSSProperties => tc ? { color: opacity ? `rgba(${hexToRgb(tc.textPrimary)},${opacity})` : tc.textPrimary } : {};
  const muted = (): React.CSSProperties => tc ? { color: tc.textMuted, textShadow:'0 1px 6px rgba(0,0,0,0.85)' } : {};

  function hexToRgb(hex: string): string {
    const r=/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return r?`${parseInt(r[1],16)},${parseInt(r[2],16)},${parseInt(r[3],16)}`:'255,255,255';
  }

  const btnBase = cn('flex flex-col items-center gap-1 py-2.5 rounded-2xl text-[9px] font-bold tracking-[0.05em] transition-all duration-150 border');
  const cardCls = cn('rounded-2xl border p-3.5 transition-all duration-150', !tc&&'bg-white dark:bg-[#1c1c1e] border-black/[0.06] dark:border-white/[0.07]');
  const clickCardCls = cn(cardCls, 'cursor-pointer', !tc&&'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]', tc&&'hover:opacity-90');

  // Usage when it can be read, else the temperature.
  const gpuValue = sys.gpu_percent != null ? `${Math.round(sys.gpu_percent)}%` : fmtTemp(sys.gpu_temp);

  // Every card of the dashboard. The layout decides which of them are shown, in what order and how wide.
  // (The AI Translator card is hidden for now: components/TranslatorCard.tsx is kept for the planned DeepL rework.)
  const cardNodes: Record<CardId, ReactNode> = {
    cpu: (
      <MetricCard label="CPU" value={`${Math.round(sys.cpu_percent)}%`} sub={`${fmtTemp(sys.cpu_temp)} · load`} color="#3b82f6" history={cpuHist} onClick={()=>openChart('cpu')} tc={boxTc} />
    ),
    ram: (
      <MetricCard label="RAM" value={`${Math.round(sys.ram_percent)}%`} sub={`${sys.ram_used_gb.toFixed(1)} / ${sys.ram_total_gb.toFixed(1)} GB`} color="#8b5cf6" history={ramHist} onClick={()=>openChart('ram')} tc={boxTc} />
    ),
    gpu: (
      <MetricCard label="GPU" value={gpuValue} sub={sys.gpu_percent==null ? 'temperature' : sys.gpu_temp==null ? 'usage' : fmtTemp(sys.gpu_temp)} color="#f59e0b" history={gpuHist} onClick={()=>openChart('gpu')} tc={boxTc} noData={sys.gpu_percent==null && sys.gpu_temp==null ? t.insights.noData : undefined} />
    ),
    net: (
      <MetricCard label="NETWORK" value={fmtSpeed(net.dlSpeed)} sub={`↑ ${fmtSpeed(net.ulSpeed)}`} color="#10b981" history={netHist} onClick={()=>openChart('net')} tc={boxTc} colorize={false} />
    ),
    disk: (
      <MetricCard label="DISK" value={`${Math.round(sys.disk_percent)}%`} sub={`${sys.disk_free_gb.toFixed(0)} GB ${t.free}`} color="#6b7280" history={Array(60).fill(sys.disk_percent)} onClick={()=>openChart('disk')} tc={boxTc}>
        <div className="h-[3px] rounded-full overflow-hidden mt-1" style={{background:tc?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.06)'}}>
          <div className="h-full rounded-full transition-all duration-500" style={{width:`${sys.disk_percent}%`,background:tc?tc.sparkline:'#6b7280'}} />
        </div>
      </MetricCard>
    ),
    spotify: (
      <div style={cardStyle()} className={cn(clickCardCls,'relative flex flex-col gap-1.5')} onClick={()=>setModal('spotify')}>
        <div className="text-[9px] font-bold tracking-[0.12em]" style={{color:tc?tc.nowPlayingColor:'#1DB954'}}>{t.nowPlaying}</div>
        <div className="text-[14px] font-bold truncate" style={tc?{color:tc.textPrimary}:{}}><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{settings.perfMode==='eco'?t.ecoNoSpotify:(spotify.playing?spotify.track:t.notPlaying)}</span></div>
        {spotify.playing&&spotify.artist&&settings.perfMode!=='eco'&&<div className="text-[10px] truncate" style={muted()}><span className={!tc?'text-black/30 dark:text-white/30':''}>{spotify.artist}</span></div>}
        <div className="absolute top-3 right-3 text-[10px] font-bold" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>↗</span></div>
        <div className="flex items-end gap-[2px] h-5 mt-auto">
          {Array(12).fill(0).map((_,i)=>(
            <div key={i} className="flex-1 rounded-[2px_2px_0_0]"
              style={{background:tc?tc.nowPlayingColor:'#1DB954',height:(spotify.playing&&settings.perfMode!=='eco')?`${4+Math.random()*14}px`:'3px',opacity:0.6,transition:'height 0.3s'}} />
          ))}
        </div>
      </div>
    ),
    procs: (
      <div style={cardStyle()} className={cardCls}>
        <div className="text-[9px] font-bold tracking-[0.14em] mb-2" style={{color:tc?tc.accent:undefined,textShadow:tc?'0 1px 5px rgba(0,0,0,0.9)':undefined}}><span className={!tc?'text-black/30 dark:text-white/30':''}>{t.topProcesses}</span></div>
        <div className="flex flex-col gap-1.5">
          {procs.length===0
            ? <div className="text-[10px] py-2" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>No data</span></div>
            : procs.slice(0,5).map(p=>(
              <div key={p.pid} className="flex items-center gap-2 border-b pb-1.5 last:border-0 last:pb-0" style={tc?{borderColor:'rgba(255,255,255,0.05)'}:{borderColor:'rgba(0,0,0,0.04)'}}>
                <ProcIcon exe={p.exe} name={p.name.replace(/\.exe$/i,'')} />
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] font-semibold truncate" style={tc?{color:tc.textPrimary}:{}}><span className={!tc?'text-[#333] dark:text-[#ccc]':''}>{p.name.replace(/\.exe$/i,'')}</span></div>
                  <div className="h-[2px] rounded-full mt-0.5 overflow-hidden" style={{background:tc?'rgba(255,255,255,0.08)':'rgba(0,0,0,0.05)'}}>
                    <div className="h-full rounded-full transition-all duration-300" style={{width:`${Math.min(100,p.cpu_percent)}%`,background:tc?tc.sparkline:'#3b82f6'}} />
                  </div>
                </div>
                <span className="text-[9px] font-mono flex-shrink-0" style={muted()}><span className={!tc?'text-black/30 dark:text-white/30':''}>{p.cpu_percent.toFixed(1)}%</span></span>
              </div>
            ))
          }
        </div>
      </div>
    ),
    notes: (
      <div style={cardStyle()} className={cn(clickCardCls,'relative flex flex-col gap-1.5')} onClick={()=>setModal('notes')}>
        <div className="flex items-center justify-between">
          <div className="text-[9px] font-bold tracking-[0.14em]" style={{color:tc?tc.accent:undefined,textShadow:tc?'0 1px 5px rgba(0,0,0,0.9)':undefined}}><span className={!tc?'text-black/30 dark:text-white/30':''}>{t.notes}</span></div>
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={tc?{background:'rgba(255,255,255,0.08)',color:tc.textMuted}:{background:'rgba(0,0,0,0.05)',color:'rgba(0,0,0,0.3)'}}>{notes.length}</span>
        </div>
        {notes.length===0
          ? <div className="text-[11px] flex-1 flex items-center" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>{t.notesAdd}</span></div>
          : <div className="flex flex-col gap-1 flex-1">
              {notes.slice(0,3).map(n=>(
                <div key={n.id} className="flex items-center gap-1.5">
                  <div className="w-1 h-1 rounded-full flex-shrink-0" style={{background:tc?tc.accent:'#60a5fa'}} />
                  <span className="text-[10px] truncate" style={muted()}><span className={!tc?'text-[#555] dark:text-[#999]':''}>{n.text.length>28?n.text.slice(0,28)+'…':n.text}</span></span>
                </div>
              ))}
              {notes.length>3&&<div className="text-[9px] pl-2.5" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>{t.notesMore(notes.length-3)}</span></div>}
            </div>
        }
        <div className="text-[9px] mt-auto" style={muted()}><span className={!tc?'text-black/15 dark:text-white/15':''}>{t.noteAddBtn}</span></div>
        <div className="absolute top-3 right-3 text-[9px] font-bold" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>↗</span></div>
      </div>
    ),
    timer: (
      <div style={cardStyle()} className={cn(clickCardCls,'relative flex flex-col gap-1.5')} onClick={()=>setModal('timer')}>
        <div className="text-[9px] font-bold tracking-[0.14em]" style={{color:tc?tc.accent:undefined,textShadow:tc?'0 1px 5px rgba(0,0,0,0.9)':undefined}}>
          <span className={!tc?'text-black/30 dark:text-white/30':''}>{t.timer?.toUpperCase() || 'TIMER'}</span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-1">
          <div className="font-mono text-[22px] font-extrabold tabular-nums" style={tc?{color:tc.textPrimary}:{}}>
            <span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>00:00</span>
          </div>
          <div className="text-[9px]" style={muted()}>
            <span className={!tc?'text-black/25 dark:text-white/25':''}>{t.timerStartHint}</span>
          </div>
        </div>
        <div className="absolute top-3 right-3 text-[9px] font-bold" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>↗</span></div>
      </div>
    ),
  };

  return (
    <div
      className={cn('friday-root font-sans', bgClass)}
      style={appStyle}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('.no-drag, button, input, textarea, select, a')) return;
        // Only start dragging after mouse moves (threshold), so clicks still fire
        const startX = e.clientX;
        const startY = e.clientY;
        let dragging = false;
        const onMove = async (me: MouseEvent) => {
          if (!dragging && (Math.abs(me.clientX - startX) > 4 || Math.abs(me.clientY - startY) > 4)) {
            dragging = true;
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            try { const { Window } = await import('@tauri-apps/api/window'); (await Window.getCurrent()).startDragging(); } catch {}
          }
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      }}
    >
      {tc && <ArtistBackground theme={artistTheme ?? 'custom'} photo={photo} veil={customTheme?.veil} blurred={clearBoxes} />}

      {/* ── IDLE OVERLAY ────────────────────────────────────────────────── */}
      {isIdle && (
        <div
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-6 cursor-pointer"
          style={{
            background: tc ? 'rgba(0,0,0,0.82)' : (look.dark ? 'rgba(10,10,12,0.92)' : 'rgba(240,240,245,0.92)'),
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
          onClick={resetIdleTimer}
        >
          {/* Big clock */}
          <div className="font-mono text-[52px] font-black tabular-nums tracking-tight" style={{color:tc?tc.accent:undefined}}
            ><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{clock}</span></div>

          {/* Mini metrics row */}
          <div className="flex gap-3">
            {[
              { label:'CPU', value:`${Math.round(sys.cpu_percent)}%`, color:'#3b82f6' },
              { label:'RAM', value:`${Math.round(sys.ram_percent)}%`, color:'#8b5cf6' },
              { label:'GPU', value:gpuValue,                            color:'#f59e0b' },
            ].map(({label,value,color})=>(
              <div key={label} className="flex flex-col items-center gap-1 px-4 py-3 rounded-2xl border"
                style={tc
                  ?{background:tc.cardBg,borderColor:tc.cardBorder}
                  :{background:'rgba(255,255,255,0.08)',borderColor:'rgba(255,255,255,0.12)'}}>
                <div className="text-[8px] font-bold tracking-[0.12em]" style={{color: tc?tc.textMuted:'rgba(255,255,255,0.4)'}}>{label}</div>
                <div className="text-[22px] font-extrabold tabular-nums font-mono" style={{color}}>{value}</div>
              </div>
            ))}
          </div>

          {/* Hint */}
          <div className="text-[10px] font-medium" style={{color:tc?tc.textMuted:'rgba(255,255,255,0.3)'}}>
            {t.idleResume}
          </div>
        </div>
      )}

      {/* Scrollable content layer */}
      <div className="friday-scroll">

        {/* ═══ HEADER ═══ */}
        <div style={cardStyle()} className={cn(cardCls,'flex items-center justify-between px-4 py-3.5')}>
          <div>
            <div className="text-[9px] font-bold tracking-[0.18em]" style={muted()}><span className={!tc?'text-black/25 dark:text-white/25':''}>{t.systemMonitor}</span></div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-[20px] font-extrabold tracking-tight" style={tc?{color:tc.textPrimary}:{}}>
                <span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>F.R.I.D.A.Y.</span>
                <span className="text-[13px] font-normal ml-1" style={muted()}><span className={!tc?'text-black/20 dark:text-white/20':''}>v4.9.0</span></span>
              </span>
              <AnimatePresence mode="wait">
                <motion.div key={settings.perfMode}
                  initial={{opacity:0,x:-8,scale:0.85}} animate={{opacity:1,x:0,scale:1}} exit={{opacity:0,x:-8,scale:0.85}}
                  transition={{type:'spring',stiffness:400,damping:20}}
                  className={cn('flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold',
                    !tc && settings.perfMode==='eco'    && 'bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400',
                    !tc && settings.perfMode==='normal' && 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400',
                    !tc && settings.perfMode==='turbo'  && 'bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400 animate-pulse2',
                  )}
                  style={tc?{background:'rgba(255,255,255,0.10)',color:tc.accent}:{}}>
                  <span>{perfCfg.icon}</span><span>{perfCfg.label}</span>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <button className="text-[13px] font-bold font-mono tabular-nums no-drag hover:opacity-70 transition-opacity flex items-center gap-1"
              style={tc?{color:tc.textPrimary}:{}} onClick={()=>setModal('worldclock')}>
              <Clock size={10} className={!tc?'text-black/30 dark:text-white/30 opacity-60':''} style={tc?{color:tc.textMuted}:{}}/>
              <span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{clock}</span>
            </button>
            <div className="text-[10px]" style={muted()}><span className={!tc?'text-black/30 dark:text-white/30':''}>⏱ {fmtUptime(sys.uptime_secs)}</span></div>
            <div className="text-[10px]" style={muted()}><span className={!tc?'text-black/30 dark:text-white/30':''}>🌤 {weather}</span></div>
            <div className="flex gap-1 no-drag mt-0.5">
              {[
                {icon:<Minus size={9} strokeWidth={3}/>,     title:'Minimize', color:'#febc2e', action:()=>getWin().then(w=>w.minimize())},
                {icon:<Maximize2 size={8} strokeWidth={3}/>, title:'Maximize', color:'#28c840', action:()=>getWin().then(w=>w.isMaximized().then(m=>m?w.unmaximize():w.maximize()))},
                {icon:<X size={9} strokeWidth={3}/>,         title:'Close',    color:'#ff5f57', action:()=>getWin().then(w=>w.close())},
              ].map((btn,i)=>(
                <button key={i} onClick={btn.action} title={btn.title}
                  className="w-5 h-5 rounded-full flex items-center justify-center text-black/60 hover:brightness-110 active:brightness-90 transition-[filter]"
                  style={{background:btn.color}}>{btn.icon}</button>
              ))}
            </div>
          </div>
        </div>

        <UpdateNotice enabled={settings.checkUpdates} text={t.updater} tc={tc} />

        {isDemo && <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-xl px-3 py-2 text-[10px] font-bold text-amber-700 dark:text-amber-400 text-center">{t.demoMode}</div>}


        {/* ═══ DASHBOARD ═══ */}
        <DashboardControls dashboard={shownDashboard} editing={editing} t={t.dashboard} tc={tc} hasCustom={settings.customTheme !== null}
          onChange={saveDashboard} onEditing={setEditing} />
        <DashboardGrid cards={profile.cards} nodes={cardNodes} editing={editing} t={t.dashboard}
          accent={tc ? tc.accent : '#3b82f6'}
          onMove={(id,toId)=>saveCards(moveCard(profile.cards,id,toId))}
          onStep={(id,dir)=>saveCards(moveStep(profile.cards,id,dir))}
          onSize={id=>saveCards(toggleSize(profile.cards,id))}
          onHide={id=>saveCards(setHidden(profile.cards,id,true))} />

        {/* ═══ BOTTOM BUTTONS ═══ */}
        <div className="grid grid-cols-3 gap-2 no-drag">
          {[
            {icon:<Settings size={14}/>,  label:t.settings,  action:()=>setModal('settings')},
            {icon:<Activity size={14}/>,  label:t.insights.title, action:()=>setModal('insights')},
            {icon:<BarChart2 size={14}/>, label:t.changelog, action:()=>setModal('changelog')},
            {icon:<Image size={14}/>,     label:t.imageTools, action:()=>setModal('imagetools')},
            {icon:<LayoutGrid size={14}/>, label:t.apps.title, action:()=>setModal('apps')},
            {icon:<HardDrive size={14}/>, label:t.disk.title, action:()=>setModal('storage')},
          ].map(({icon,label,action})=>(
            <button key={label} onClick={action}
              style={tc?{background:tc.cardBg,borderColor:tc.cardBorder,color:tc.textMuted}:undefined}
              className={cn(btnBase,
                !tc ? 'bg-white dark:bg-[#1c1c1e] text-black/40 dark:text-white/40 border-black/[0.07] dark:border-white/[0.08] hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                    : 'hover:opacity-80')}>
              {icon}{label}
            </button>
          ))}
        </div>
        {/* ═══ MODALS ═══ */}
        <ChartModal open={modal==='chart'} onClose={()=>setModal(null)} chartKey={chartKey} sys={sys} net={net} sysInfo={sysInfo} cpuHist={cpuHist} ramHist={ramHist} gpuHist={gpuHist} netHist={netHist} noDataLabel={t.insights.noData} />
        <SpotifyPanel open={modal==='spotify'} onClose={()=>setModal(null)} spotify={spotify} t={t} isEco={settings.perfMode==='eco'} tc={tc} />

        {/* Settings */}
        <Modal open={modal==='settings'} onClose={()=>setModal(null)} title="SETTINGS" tc={tc}>
          <div className="flex flex-col gap-0 divide-y" style={tc?{borderColor:'rgba(255,255,255,0.06)'}:{}}>
            {[
              {id:'darkTheme', label:t.theme, ctrl:(
                <div className="flex gap-1 no-drag">
                  {(['false','true'] as const).map((v,i)=>(
                    <button key={v} onClick={()=>updateSettings({darkTheme:i===1})}
                      style={settings.darkTheme===(i===1)&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.darkTheme===(i===1)?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {i===0?t.light:t.dark}
                    </button>
                  ))}
                </div>
              )},
              {id:'language', label:t.language, ctrl:(
                <div className="flex gap-1 no-drag">
                  {(['en','tr','es'] as Language[]).map(l=>(
                    <button key={l} onClick={()=>updateSettings({language:l})}
                      style={settings.language===l&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.language===l?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {{'en':'🇬🇧 EN','tr':'🇹🇷 TR','es':'🇪🇸 ES'}[l]}
                    </button>
                  ))}
                </div>
              )},
              {id:'alwaysOnTop', label:t.alwaysOnTop, ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={async()=>{updateSettings({alwaysOnTop:v});try{(await getWin()).setAlwaysOnTop(v);}catch{}}}
                      style={settings.alwaysOnTop===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.alwaysOnTop===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )},
              {id:'startWithWindows', label:t.startWithWindows, ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={()=>updateSettings({startWithWindows:v})}
                      style={settings.startWithWindows===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.startWithWindows===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )},
              {id:'performance', label:t.performance, ctrl:(
                <div className="flex gap-1 no-drag">
                  {(['eco','normal','turbo'] as PerfMode[]).map(m=>(
                    <button key={m} onClick={()=>updateSettings({perfMode:m})}
                      style={settings.perfMode===m&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.perfMode===m?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {PERF_CONFIG[m].icon} {PERF_CONFIG[m].label}
                    </button>
                  ))}
                </div>
              )},
              {id:'autoMode', label:'🤖 Auto Mode', ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={()=>updateSettings({autoModeEnabled:v})}
                      style={settings.autoModeEnabled===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.autoModeEnabled===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )},
              ...(settings.autoModeEnabled ? [{id:'manualLock', label:'🔒 Lock Mode', ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={()=>updateSettings({manualLock:v})}
                      style={settings.manualLock===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.manualLock===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )}] : []),
              {id:'artistTheme', label: t.artistThemeLabel, ctrl:(
                <div className="flex gap-1 no-drag">
                  {([['none','⬜ Off'],['icardi','⚽ İcardi'],['madison','💜 Madison']] as const).map(([v,lbl])=>(
                    <button key={v}
                      onClick={()=>updateSettings({manualTheme: v as 'none'|'madison'|'icardi'})}
                      style={settings.manualTheme===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-2 py-1.5 rounded-lg text-[10px] font-semibold transition-all',
                        !tc&&(settings.manualTheme===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {lbl}
                    </button>
                  ))}
                </div>
              )},
              {id:'customTheme', label: t.customTheme.label, ctrl:(
                <CustomThemeControl customTheme={settings.customTheme} manualTheme={settings.manualTheme} tc={tc} text={t.customTheme} onChange={updateSettings} />
              )},
              ...(tc ? [{id:'clearBoxes', label: t.clearBoxesLabel, ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={()=>updateSettings({clearBoxes:v})}
                      style={settings.clearBoxes===v?{background:tc.accent,color:'#000'}:{background:'rgba(255,255,255,0.07)',color:tc.textMuted}}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all">
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )}] : []),
              {id:'games', label: t.games.title, ctrl:(
                <button onClick={()=>setModal('games')}
                  style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                  className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold no-drag', !tc&&'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40')}>
                  {game.running ? t.games.playing(game.name) : t.games.open}
                </button>
              )},
              {id:'checkUpdates', label: t.updater.setting, ctrl:(
                <div className="flex gap-1 no-drag">
                  {[true,false].map(v=>(
                    <button key={String(v)} onClick={()=>updateSettings({checkUpdates:v})}
                      style={settings.checkUpdates===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                      className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                        !tc&&(settings.checkUpdates===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                      {v?t.on:t.off}
                    </button>
                  ))}
                </div>
              )},
              {id:'photoRotation', label: t.photoRotationLabel, ctrl:(
                <div className="flex items-center gap-2 no-drag">
                  <span className="text-[9px]" style={tc?{color:tc.textMuted}:{}}><span className={!tc?'text-black/30 dark:text-white/30':''}>1 dk</span></span>
                  <div className="flex gap-1">
                    {[true,false].map(v=>(
                      <button key={String(v)} onClick={()=>updateSettings({photoRotation:v})}
                        style={settings.photoRotation===v&&tc?{background:tc.accent,color:'#000'}:tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
                        className={cn('px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
                          !tc&&(settings.photoRotation===v?'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]':'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'))}>
                        {v?t.on:t.off}
                      </button>
                    ))}
                  </div>
                </div>
              )},
            ].map(row=>(
              <div key={row.id} className={cn('flex items-center justify-between py-3',!tc&&'divide-black/[0.05] dark:divide-white/[0.06]')}>
                <span className="text-[12px]" style={tc?{color:tc.textPrimary}:{}}><span className={!tc?'text-[#555] dark:text-[#aaa]':''}>{row.label}</span></span>
                {row.ctrl}
              </div>
            ))}
            <div className="pt-3 text-[10px] rounded-xl px-3 py-2.5" style={tc?{background:'rgba(255,255,255,0.05)',color:tc.textMuted}:{background:'rgba(0,0,0,0.02)',color:'rgba(0,0,0,0.3)'}}>
              {{'eco':t.perfEcoInfo,'normal':t.perfNormalInfo,'turbo':t.perfTurboInfo}[settings.perfMode]}
            </div>
            <div className="pt-3">
              <button onClick={()=>{setModal(null);setShowTour(true);}} className="w-full py-2 rounded-xl text-[11px] font-semibold bg-blue-50 dark:bg-blue-900/20 text-blue-500 hover:bg-blue-100 transition-colors">
                🗺 {settings.language==='tr'?'Özellik turunu tekrar göster':settings.language==='es'?'Repetir tour de funciones':'Show feature tour again'}
              </button>
            </div>
            <SettingsBackup settings={settings} text={t.settingsBackup} tc={tc} onRestore={updateSettings} />
          </div>
          <button onClick={()=>setModal(null)} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
            className={cn('mt-4 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
            {t.close}
          </button>
        </Modal>

        {/* Notes + Timer */}
        <NotesModal open={modal==='notes'} onClose={()=>setModal(null)} t={t} tc={tc} notes={notes} addNote={addNote} removeNote={removeNote} updateNote={updateNote} />

        {/* Changelog */}
        <Modal open={modal==='changelog'} onClose={()=>setModal(null)} title="CHANGELOG" tc={tc}>
          <div className="flex flex-col gap-4 overflow-y-auto max-h-[420px]">
            {(t.changelogEntries as ReadonlyArray<{ver:string;date:string;items:ReadonlyArray<{type:string;text:string}>}>).map(({ver,date,items})=>(
              <div key={ver}>
                <div className="flex items-center gap-2 mb-2 pb-2 border-b" style={tc?{borderColor:'rgba(255,255,255,0.06)'}:{borderColor:'rgba(0,0,0,0.05)'}}>
                  <span className="text-[13px] font-extrabold" style={tc?{color:tc.textPrimary}:{}}><span className={!tc?'text-[#1a1a1a] dark:text-[#e8e8ea]':''}>{ver}</span></span>
                  {date&&<span className="text-[10px]" style={muted()}><span className={!tc?'text-black/25 dark:text-white/25':''}>{date}</span></span>}
                </div>
                <div className="flex flex-col gap-1">
                  {items.map((item,i)=>(
                    <div key={i} className="flex items-start gap-2">
                      <div className={cn('w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0',item.type==='add'&&'bg-green-400',item.type==='fix'&&'bg-blue-400',item.type==='imp'&&'bg-amber-400',item.type==='rem'&&'bg-red-400')} />
                      <span className="text-[11px]" style={muted()}><span className={!tc?'text-[#555] dark:text-[#888]':''}>{item.text}</span></span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button onClick={()=>setModal(null)} style={tc?{background:'rgba(255,255,255,0.07)',color:tc.textMuted}:undefined}
            className={cn('mt-4 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',!tc&&'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07]')}>
            {t.close}
          </button>
        </Modal>
        {reportReady && (
          <div className="fixed bottom-3 left-3 right-3 z-40 flex items-center gap-2 rounded-xl px-3 py-2 bg-[#1a1a1a] text-white shadow-lg no-drag">
            <span className="flex-1 min-w-0 truncate text-[11px] font-semibold">{t.games.reportReady(reportReady)}</span>
            <button onClick={()=>{ setInsightsTab('games'); setModal('insights'); setReportReady(null); }} className="text-[11px] font-bold text-blue-300">{t.games.view}</button>
            <button onClick={()=>setReportReady(null)} className="text-[11px] text-white/50">✕</button>
          </div>
        )}
        <InsightsModal startTab={insightsTab} gameReports={settings.gameReports} open={modal==='insights'} onClose={()=>{ setModal(null); setInsightsTab('report'); }} t={t} tc={tc} lang={settings.language} alerts={settings.alerts} onAlerts={alerts=>updateSettings({alerts})} />
        {seen.apps && <Suspense fallback={null}><AppsModal open={modal==='apps'} onClose={()=>setModal(null)} t={t} tc={tc} recents={settings.recentApps} onRecents={recentApps=>updateSettings({recentApps})} /></Suspense>}
        {seen.storage && <Suspense fallback={null}><StorageModal open={modal==='storage'} onClose={()=>setModal(null)} t={t} tc={tc} lang={settings.language} /></Suspense>}
        <GamesModal open={modal==='games'} onClose={()=>setModal(null)} t={t} tc={tc} games={settings.games} onChange={games=>updateSettings({games})} />
        <WorldClockModal open={modal==='worldclock'} onClose={()=>setModal(null)} t={t} tc={tc} />
        <ImageToolsModal open={modal==='imagetools'} onClose={()=>setModal(null)} tc={tc} />
        <TourModal open={showTour} onClose={closeTour} t={t} tc={tc} />
        <TimerModal open={modal==='timer'} onClose={()=>setModal(null)} t={t} tc={tc} />

      </div>{/* end scrollable */}
    </div>
  );
}
