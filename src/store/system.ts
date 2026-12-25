import { useState, useEffect, useRef, useCallback } from 'react';
import { getStored, setStored } from '@/store/storage';
import { inTauri } from '@/lib/tauri';
import { logErrorOnce } from '@/lib/log';
import { DEFAULT_ALERTS, normalizeAlerts, toRustConfig, type AlertSettings } from '@/lib/alerts';
import { normalizeRecents } from '@/lib/apps';
import { normalizeReports, type GameReport } from '@/lib/gameReports';
import { DEFAULT_GAMES_SETTINGS, normalizeGames, type GameSettings } from '@/lib/games';
import { normalizeCustomTheme, type CustomTheme } from '@/lib/customTheme';
import { defaultDashboard, normalizeDashboard, type DashboardSettings } from '@/lib/dashboard';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SystemStats {
  cpu_percent:  number;
  ram_percent:  number;
  ram_used_gb:  number;
  ram_total_gb: number;
  disk_percent: number;
  disk_free_gb: number;
  uptime_secs:  number;
  cpu_temp:     number | null;
  gpu_temp:     number | null;
  gpu_percent:      number | null;
  gpu_mem_used_gb:  number | null;
  gpu_mem_total_gb: number | null;
  battery:      null;
}

export interface NetworkStats {
  download_bytes: number;
  upload_bytes:   number;
  total_recv_mb:  number;
  total_sent_mb:  number;
}

/** One reading from the Rust metrics engine (`metrics://sample` event). */
export interface Sample {
  ts_ms: number;
  stats: SystemStats;
  net:   NetworkStats;
}

export interface ProcessInfo {
  name:        string;
  cpu_percent: number;
  mem_percent: number;
  pid:         number;
  exe?:        string | null;
}

export interface SpotifyInfo {
  playing: boolean;
  track:   string;
  artist:  string;
  // Only filled when connected to the Spotify Web API
  album_art?:   string | null;
  progress_ms?: number | null;
  duration_ms?: number | null;
}

export interface SystemInfo {
  cpu_name:     string;
  cpu_cores:    number;
  os_name:      string;
  os_version:   string;
  hostname:     string;
  ram_total_gb: number;
}

export type PerfMode = 'eco' | 'normal' | 'turbo';
export type Language = 'en' | 'tr' | 'es';

export const PERF_CONFIG = {
  eco:    { icon: '🌿', label: 'eco',    interval: 5000, slowInterval: 30000, net: false, spotify: false, procs: false, weather: false },
  normal: { icon: '⚡', label: 'normal', interval: 1000, slowInterval: 2000,  net: true,  spotify: true,  procs: true,  weather: true  },
  turbo:  { icon: '🚀', label: 'turbo',  interval: 500,  slowInterval: 1000,  net: true,  spotify: true,  procs: true,  weather: true  },
} as const;


// ── Settings persistence ──────────────────────────────────────────────────────

export interface Settings {
  darkTheme:        boolean;
  alwaysOnTop:      boolean;
  perfMode:         PerfMode;
  language:         Language;
  startWithWindows: boolean;
  tourSeen:         boolean;
  manualTheme:      'none' | 'madison' | 'icardi' | 'custom';
  customTheme:      CustomTheme | null; // the user's own picture theme
  photoRotation:    boolean;
  clearBoxes:       boolean; // Picture themes: blurred background, sharp picture inside the boxes
  autoModeEnabled:  boolean;    // Enable automatic mode detection
  manualLock:       boolean;    // Lock to current mode (override auto-detection)
  alerts:           AlertSettings; // Smart Notifications
  dashboard:        DashboardSettings; // Card layout and profiles
  games:            GameSettings; // Game detection: on/off and the user's changes to the list
  gameReports:      GameReport[]; // The last finished game sessions, newest first
  checkUpdates:     boolean;    // look for a newer version once at start-up
  recentApps:       string[];   // Application Manager: shortcut paths of the apps started from FRIDAY
}

export function loadSettings(): Settings {
  const defaults: Settings = { darkTheme: false, alwaysOnTop: false, perfMode: 'normal', language: 'en', startWithWindows: false, tourSeen: false, manualTheme: 'none', customTheme: null, photoRotation: true, autoModeEnabled: false, manualLock: false, alerts: DEFAULT_ALERTS, dashboard: defaultDashboard(), recentApps: [], games: DEFAULT_GAMES_SETTINGS, gameReports: [], clearBoxes: false, checkUpdates: true };
  try {
    return normalizeSettings(getStored<Partial<Settings>>('settings', {}));
  } catch { return defaults; }
}

/** Applies defaults and validates settings before they enter live app state. */
export function normalizeSettings(raw: unknown): Settings {
  const defaults: Settings = { darkTheme: false, alwaysOnTop: false, perfMode: 'normal', language: 'en', startWithWindows: false, tourSeen: false, manualTheme: 'none', customTheme: null, photoRotation: true, autoModeEnabled: false, manualLock: false, alerts: DEFAULT_ALERTS, dashboard: defaultDashboard(), recentApps: [], games: DEFAULT_GAMES_SETTINGS, gameReports: [], clearBoxes: false, checkUpdates: true };
  const merged = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...defaults, ...raw } as Settings : defaults;
  const customTheme = normalizeCustomTheme(merged.customTheme);
  return {
    ...merged,
    darkTheme: typeof merged.darkTheme === 'boolean' ? merged.darkTheme : defaults.darkTheme,
    alwaysOnTop: typeof merged.alwaysOnTop === 'boolean' ? merged.alwaysOnTop : defaults.alwaysOnTop,
    startWithWindows: typeof merged.startWithWindows === 'boolean' ? merged.startWithWindows : defaults.startWithWindows,
    tourSeen: typeof merged.tourSeen === 'boolean' ? merged.tourSeen : defaults.tourSeen,
    photoRotation: typeof merged.photoRotation === 'boolean' ? merged.photoRotation : defaults.photoRotation,
    autoModeEnabled: typeof merged.autoModeEnabled === 'boolean' ? merged.autoModeEnabled : defaults.autoModeEnabled,
    manualLock: typeof merged.manualLock === 'boolean' ? merged.manualLock : defaults.manualLock,
    clearBoxes: typeof merged.clearBoxes === 'boolean' ? merged.clearBoxes : defaults.clearBoxes,
    checkUpdates: typeof merged.checkUpdates === 'boolean' ? merged.checkUpdates : defaults.checkUpdates,
    perfMode: (['eco', 'normal', 'turbo'] as const).includes(merged.perfMode) ? merged.perfMode : defaults.perfMode,
    language: (['en', 'tr', 'es'] as const).includes(merged.language) ? merged.language : defaults.language,
    manualTheme: (['none', 'madison', 'icardi', 'custom'] as const).includes(merged.manualTheme) ? (merged.manualTheme === 'custom' && !customTheme ? 'none' : merged.manualTheme) : defaults.manualTheme,
    customTheme,
    alerts: normalizeAlerts(merged.alerts),
    dashboard: normalizeDashboard(merged.dashboard),
    recentApps: normalizeRecents(merged.recentApps),
    games: normalizeGames(merged.games),
    gameReports: normalizeReports(merged.gameReports),
  };
}

export function saveSettings(s: Partial<Settings>) {
  const cur = loadSettings();
  setStored('settings', { ...cur, ...s });
}

// ── Invoke helper ─────────────────────────────────────────────────────────────

async function inv<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<T>(cmd, args);
  } catch (e) {
    // In a browser there is no Rust side, so a failure is expected there.
    if (inTauri()) logErrorOnce(`invoke:${cmd}`, `command ${cmd} failed`, e);
    return null;
  }
}

// ── History helper ────────────────────────────────────────────────────────────

const HISTORY_POINTS = 60;

function makeHistory(len = HISTORY_POINTS): number[] { return Array(len).fill(0); }

function pushHistory(hist: number[], val: number): number[] {
  const next = [...hist.slice(1), val];
  return next;
}

// ── Main hook ─────────────────────────────────────────────────────────────────

export function useSystemData() {
  const [sys,     setSys]     = useState<SystemStats>({ cpu_percent:0, ram_percent:0, ram_used_gb:0, ram_total_gb:0, disk_percent:0, disk_free_gb:0, uptime_secs:0, cpu_temp:null, gpu_temp:null, gpu_percent:null, gpu_mem_used_gb:null, gpu_mem_total_gb:null, battery:null });
  const [net,     setNet]     = useState({ dlSpeed:0, ulSpeed:0, totalRecvMb:0, totalSentMb:0, download_bytes:0, upload_bytes:0 });
  const [spotify, setSpotify] = useState<SpotifyInfo>({ playing:false, track:'', artist:'' });
  const [procs,   setProcs]   = useState<ProcessInfo[]>([]);
  const [weather, setWeather] = useState('...');
  const [sysInfo, setSysInfo] = useState<SystemInfo>({ cpu_name:'...', cpu_cores:0, os_name:'...', os_version:'', hostname:'...', ram_total_gb:0 });
  const [isDemo,  setIsDemo]  = useState(false);

  const [cpuHist, setCpuHist] = useState(makeHistory());
  const [ramHist, setRamHist] = useState(makeHistory());
  const [gpuHist, setGpuHist] = useState(makeHistory());
  const [netHist, setNetHist] = useState(makeHistory());

  const weatherTs  = useRef(0);
  const mockTick_  = useRef(0);
  const sysInfoFetched = useRef(false);

  const fastId = useRef<ReturnType<typeof setInterval> | null>(null);
  const slowId = useRef<ReturnType<typeof setInterval> | null>(null);

  const [settings, setSettingsState] = useState<Settings>(loadSettings);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState(prev => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Rust measures on its own schedule and sends every sample as an event (engine.rs).
  const perfRef = useRef(settings.perfMode);
  perfRef.current = settings.perfMode;

  const applySample = useCallback((smp: Sample) => {
    if (document.hidden) return; // nobody is looking; the graphs are refilled on return
    setSys(smp.stats);
    setIsDemo(false);
    setCpuHist(h => pushHistory(h, smp.stats.cpu_percent));
    setRamHist(h => pushHistory(h, smp.stats.ram_percent));
    setGpuHist(h => pushHistory(h, smp.stats.gpu_percent ?? smp.stats.gpu_temp ?? 0));
    if (PERF_CONFIG[perfRef.current].net) {
      const dl = smp.net.download_bytes / 1024;
      setNet({ dlSpeed: dl, ulSpeed: smp.net.upload_bytes / 1024, totalRecvMb: smp.net.total_recv_mb, totalSentMb: smp.net.total_sent_mb, download_bytes: smp.net.download_bytes, upload_bytes: smp.net.upload_bytes });
      setNetHist(h => pushHistory(h, dl));
    }
  }, []);

  /** Fills the graphs from what Rust has kept, so they are never empty after a restart or restore. */
  const loadHistory = useCallback(async () => {
    const hist = await inv<Sample[]>('metrics_history', { count: HISTORY_POINTS });
    if (!hist || hist.length === 0) return;
    const pad = (vals: number[]) => [...Array(Math.max(0, HISTORY_POINTS - vals.length)).fill(0), ...vals.slice(-HISTORY_POINTS)];
    const last = hist[hist.length - 1];
    setSys(last.stats);
    setIsDemo(false);
    setCpuHist(pad(hist.map(h => h.stats.cpu_percent)));
    setRamHist(pad(hist.map(h => h.stats.ram_percent)));
    setGpuHist(pad(hist.map(h => h.stats.gpu_percent ?? h.stats.gpu_temp ?? 0)));
    if (PERF_CONFIG[perfRef.current].net) {
      setNet({ dlSpeed: last.net.download_bytes / 1024, ulSpeed: last.net.upload_bytes / 1024, totalRecvMb: last.net.total_recv_mb, totalSentMb: last.net.total_sent_mb, download_bytes: last.net.download_bytes, upload_bytes: last.net.upload_bytes });
      setNetHist(pad(hist.map(h => h.net.download_bytes / 1024)));
    } else {
      setNetHist(makeHistory());
    }
  }, []);

  // Demo numbers for a plain browser (npm run dev), where there is no Rust side to ask.
  // They only run from the dev server, never in a built app.
  const mockTick = useCallback(() => {
    mockTick_.current++;
    const t = mockTick_.current;
    const mockCpu = 25 + Math.sin(t * 0.12) * 18 + Math.random() * 5;
    const mockRam = 58 + Math.sin(t * 0.07) * 12;
    const mockGpu = 65 + Math.sin(t * 0.09) * 8;
    setSys(prev => ({ ...prev, cpu_percent: mockCpu, ram_percent: mockRam, disk_percent: 55, disk_free_gb: 220, uptime_secs: prev.uptime_secs + 1, cpu_temp: 68, gpu_temp: Math.round(mockGpu), gpu_percent: mockGpu, gpu_mem_used_gb: 3.2, gpu_mem_total_gb: 8, ram_used_gb: 9.3, ram_total_gb: 16 }));
    setIsDemo(true);
    setCpuHist(h => pushHistory(h, mockCpu));
    setRamHist(h => pushHistory(h, mockRam));
    setGpuHist(h => pushHistory(h, mockGpu));
    if (!PERF_CONFIG[perfRef.current].net) {
      const dl = Math.abs(Math.sin(t * 0.2)) * 300;
      setNet(prev => ({ ...prev, dlSpeed: dl, ulSpeed: dl * 0.1 }));
      setNetHist(h => pushHistory(h, dl));
    }
  }, []);

  const slowTick = useCallback(async () => {
    const mode = PERF_CONFIG[settings.perfMode];

    if (mode.weather && Date.now() - weatherTs.current > 300_000) {
      const w = await inv<string>('get_weather');
      if (w) { setWeather(w); weatherTs.current = Date.now(); }
    }

    if (mode.procs) {
      const p = await inv<ProcessInfo[]>('get_processes');
      if (p) setProcs(p);
    }

    if (mode.spotify) {
      // Web API when connected, otherwise the old window-title detection
      const sp = (await inv<SpotifyInfo>('get_spotify_api')) ?? (await inv<SpotifyInfo>('get_spotify'));
      if (sp) {
        setSpotify(sp);
      }
    }

    if (!sysInfoFetched.current) {
      const si = await inv<SystemInfo>('get_system_info');
      if (si) { setSysInfo(si); sysInfoFetched.current = true; }
    }
  }, [settings.perfMode]);

  const startPolling = useCallback(() => {
    if (fastId.current) clearInterval(fastId.current);
    if (slowId.current) clearInterval(slowId.current);
    const mode = PERF_CONFIG[settings.perfMode];
    slowTick();
    slowId.current = setInterval(slowTick, mode.slowInterval);
    if (import.meta.env.DEV && !inTauri()) {
      mockTick();
      fastId.current = setInterval(mockTick, mode.interval);
    }
  }, [settings.perfMode, slowTick, mockTick]);

  // Tell Rust which mode is active, so it samples at the right rate.
  useEffect(() => {
    inv('metrics_set_mode', { mode: settings.perfMode });
  }, [settings.perfMode]);

  // Smart Notifications are watched in Rust (alerts.rs); it needs the current settings and language.
  useEffect(() => {
    inv('alerts_set_config', { config: toRustConfig(settings.alerts, settings.language) });
  }, [settings.alerts, settings.language]);

  // Listen to the sampler for as long as the app is open.
  useEffect(() => {
    if (!inTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    (async () => {
      const { listen } = await import('@tauri-apps/api/event');
      const stop = await listen<Sample>('metrics://sample', e => applySample(e.payload));
      if (disposed) { stop(); return; }
      unlisten = stop;
      loadHistory();
    })();
    return () => { disposed = true; unlisten?.(); };
  }, [applySample, loadHistory]);

  // ── Auto-detection of performance mode ──────────────────────────────────────
  const autoModeDetectionId = useRef<ReturnType<typeof setInterval> | null>(null);

  // If the user picks a mode by hand, Auto Mode leaves it alone for 10 minutes
  const lastAutoSet     = useRef<string | null>(null);
  const autoPausedUntil = useRef(0);
  const perfModeSeen    = useRef(false);
  useEffect(() => {
    if (!perfModeSeen.current) { perfModeSeen.current = true; return; } // skip the first render
    if (settings.perfMode !== lastAutoSet.current) autoPausedUntil.current = Date.now() + 10 * 60 * 1000;
  }, [settings.perfMode]);

  const detectAutoMode = useCallback(async () => {
    if (!settings.autoModeEnabled || settings.manualLock) return;
    if (Date.now() < autoPausedUntil.current) return;
    if (document.hidden) return; // window hidden/minimized: nothing to save

    const mode = await inv<string>('detect_auto_performance_mode');
    if (mode && mode !== settings.perfMode) {
      lastAutoSet.current = mode;
      updateSettings({ perfMode: mode as PerfMode });
    }
  }, [settings.autoModeEnabled, settings.manualLock, settings.perfMode, updateSettings]);

  useEffect(() => {
    if (!settings.autoModeEnabled) {
      if (autoModeDetectionId.current) clearInterval(autoModeDetectionId.current);
      return;
    }
    
    // Run detection immediately
    detectAutoMode();
    
    // Then every 5 seconds
    autoModeDetectionId.current = setInterval(detectAutoMode, 5000);
    
    return () => {
      if (autoModeDetectionId.current) clearInterval(autoModeDetectionId.current);
    };
  }, [settings.autoModeEnabled, detectAutoMode]);

  // Whether Rust says the window is on screen (tray hide, minimize). The page's own
  // `document.hidden` is not enough: a window hidden to the tray can still report "visible".
  const rustVisible    = useRef(true);
  const appliedVisible = useRef(true);

  useEffect(() => {
    startPolling();
    // No point updating things nobody can see: pause while hidden / minimized, resume right away.
    // Rust is told too, so it can slow its own sampling down while the window is hidden.
    const syncVisibility = () => {
      const visible = rustVisible.current && !document.hidden;
      if (visible === appliedVisible.current) return;
      appliedVisible.current = visible;
      inv('metrics_set_visible', { visible });
      if (!visible) {
        if (fastId.current) clearInterval(fastId.current);
        if (slowId.current) clearInterval(slowId.current);
      } else {
        startPolling();
        loadHistory();
      }
    };
    document.addEventListener('visibilitychange', syncVisibility);

    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (inTauri()) {
      (async () => {
        const { listen } = await import('@tauri-apps/api/event');
        const stop = await listen<boolean>('window://visibility', e => { rustVisible.current = e.payload; syncVisibility(); });
        if (disposed) stop(); else unlisten = stop;
      })();
    }

    if (settings.alwaysOnTop) {
      import('@tauri-apps/api/window').then(async ({ Window }) => { try { const w = await Window.getCurrent(); await w.setAlwaysOnTop(true); } catch {} });
    }
    return () => {
      disposed = true;
      unlisten?.();
      document.removeEventListener('visibilitychange', syncVisibility);
      if (fastId.current) clearInterval(fastId.current);
      if (slowId.current) clearInterval(slowId.current);
    };
  }, [settings.perfMode]);

  return { sys, net, spotify, procs, weather, sysInfo, isDemo, cpuHist, ramHist, gpuHist, netHist, settings, updateSettings };
}
