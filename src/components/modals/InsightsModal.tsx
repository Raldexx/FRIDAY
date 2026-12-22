import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { cn, fmtSpeed, fmtTemp } from '@/lib/utils';
import { inTauri } from '@/lib/tauri';
import { logErrorOnce } from '@/lib/log';
import { autoRange, sparkPath, type AlertRecord, type Report, type Series } from '@/lib/insights';
import { partialMinutes, sessionMinutes, type GameReport } from '@/lib/gameReports';
import type { AlertRule, AlertSettings } from '@/lib/alerts';
import type { I18n } from '@/i18n';
import type { ThemeConfig } from '@/lib/theme';

interface Props {
  open:     boolean;
  onClose:  () => void;
  t:        I18n;
  tc:       ThemeConfig | null;
  lang:     string;
  alerts:   AlertSettings;
  onAlerts: (next: AlertSettings) => void;
  startTab:    'report' | 'games';
  gameReports: GameReport[];
}

const RANGES = [5, 15, 60] as const;
const SUSTAIN_CHOICES = [0, 10, 30, 60, 120];
const COOLDOWN_CHOICES = [5, 10, 30, 60];
const REFRESH_MS = 5000;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!inTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<T>(cmd, args);
  } catch (e) {
    logErrorOnce(`invoke:${cmd}`, `command ${cmd} failed`, e);
    return null;
  }
}

export function InsightsModal({ open, onClose, t, tc, lang, alerts, onAlerts, startTab, gameReports }: Props) {
  const i = t.insights;
  const [tab, setTab] = useState<'report' | 'alerts' | 'games'>(startTab);
  /** Which saved game report is unfolded. */
  const [shown, setShown] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number>(15);
  const [report, setReport] = useState<Report | null>(null);
  const [recent, setRecent] = useState<AlertRecord[]>([]);

  const refresh = useCallback(async () => {
    const [r, a] = await Promise.all([
      call<Report>('insights_report', { minutes }),
      call<AlertRecord[]>('alerts_recent'),
    ]);
    if (r) setReport(r);
    if (a) setRecent(a);
  }, [minutes]);

  useEffect(() => {
    if (!open) return;
    setTab(startTab);
    setShown(startTab === 'games' ? gameReports[0]?.startedMs ?? null : null);
    // Only when the window opens: a new report must not move the user around.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startTab]);

  // Only while the window is open: load now, then every few seconds.
  useEffect(() => {
    if (!open) return;
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [open, refresh]);

  const muted = tc ? { color: tc.textMuted } : undefined;
  const primary = tc ? { color: tc.textPrimary } : undefined;
  const mutedCls = !tc ? 'text-black/35 dark:text-white/35' : '';
  const primaryCls = !tc ? 'text-[#222] dark:text-[#e8e8ea]' : '';
  const boxCls = !tc ? 'bg-black/[0.03] dark:bg-white/[0.04]' : '';
  const boxStyle = tc ? { background: 'rgba(255,255,255,0.06)' } : undefined;

  const chip = (active: boolean) => cn(
    'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all',
    !tc && (active ? 'bg-[#1a1a1a] dark:bg-[#e8e8ea] text-white dark:text-[#1a1a1a]' : 'bg-black/[0.05] dark:bg-white/[0.07] text-black/40 dark:text-white/40'),
  );
  const chipStyle = (active: boolean) =>
    tc ? (active ? { background: tc.accent, color: '#000' } : { background: 'rgba(255,255,255,0.07)', color: tc.textMuted }) : undefined;

  // ── Report ──────────────────────────────────────────────────────────────────
  function card(label: string, color: string, series: Series, fmt: (v: number) => string, range: [number, number]) {
    const st = series.stat;
    return (
      <div key={label} className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
        <div className="flex items-baseline justify-between mb-1.5">
          <span className={cn('text-[10px] font-bold tracking-[0.1em]', mutedCls)} style={muted}>{label.toUpperCase()}</span>
          {st
            ? <span className={cn('text-[15px] font-extrabold', primaryCls)} style={{ color }}>{fmt(st.avg)}</span>
            : <span className={cn('text-[11px] font-semibold', mutedCls)} style={muted}>{i.noData}</span>}
        </div>
        {st ? (
          <>
            <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full h-[34px]">
              <path d={sparkPath(series.points, range[0], range[1])} fill="none" stroke={color} strokeWidth="1.5"
                vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            <div className={cn('flex justify-between text-[10px] mt-1', mutedCls)} style={muted}>
              <span>{i.min} {fmt(st.min)}</span><span>{i.avg} {fmt(st.avg)}</span><span>{i.max} {fmt(st.max)}</span>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  const pct = (v: number) => `${Math.round(v)}%`;
  const deg = (v: number) => fmtTemp(v);

  const metricCards = (r: Report) => (
    <>
      {card(i.cpu, '#3b82f6', r.cpu, pct, [0, 100])}
      {card(i.ram, '#8b5cf6', r.ram, pct, [0, 100])}
      {card(i.cpuTemp, '#ef4444', r.cpu_temp, deg, autoRange(r.cpu_temp.stat))}
      {card('GPU', '#f97316', r.gpu, pct, [0, 100])}
      {card(i.gpuTemp, '#f59e0b', r.gpu_temp, deg, autoRange(r.gpu_temp.stat))}
      {card(i.netDown, '#10b981', r.net_down, fmtSpeed, autoRange(r.net_down.stat, true))}
    </>
  );

  const gamesView = gameReports.length === 0 ? (
    <p className={cn('text-[12px] py-6 text-center', mutedCls)} style={muted}>{t.games.noReports}</p>
  ) : (
    <div className="flex flex-col gap-2 no-drag">
      {gameReports.map(g => {
        const part = partialMinutes(g);
        return (
          <div key={g.startedMs} className="flex flex-col gap-2">
            <button onClick={() => setShown(shown === g.startedMs ? null : g.startedMs)}
              className={cn('rounded-xl p-3 flex items-baseline justify-between gap-2 text-left', boxCls)} style={boxStyle}>
              <span className={cn('text-[12px] font-semibold truncate', primaryCls)} style={primary}>{g.name}</span>
              <span className={cn('text-[10px] shrink-0', mutedCls)} style={muted}>
                {new Date(g.startedMs).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })} · {i.minutes(sessionMinutes(g))}
              </span>
            </button>
            {shown === g.startedMs && (
              <>
                {part !== null && <p className={cn('text-[10px]', mutedCls)} style={muted}>{t.games.lastOnly(part)}</p>}
                {metricCards(g.report)}
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  const reportView = !inTauri() ? (
    <p className={cn('text-[12px] py-6 text-center', mutedCls)} style={muted}>{i.desktopOnly}</p>
  ) : !report || report.samples === 0 ? (
    <p className={cn('text-[12px] py-6 text-center', mutedCls)} style={muted}>{i.waiting}</p>
  ) : (
    <div className="flex flex-col gap-2">
      <div className={cn('text-[10px]', mutedCls)} style={muted}>{i.basedOn(report.span_secs)}</div>
      {metricCards(report)}
      {report.disk_percent !== null && (
        <div className={cn('rounded-xl p-3 flex items-baseline justify-between', boxCls)} style={boxStyle}>
          <span className={cn('text-[10px] font-bold tracking-[0.1em]', mutedCls)} style={muted}>{i.disk.toUpperCase()}</span>
          <span className={cn('text-[12px] font-semibold', primaryCls)} style={primary}>
            {Math.round(report.disk_percent)}% · {Math.round(report.disk_free_gb ?? 0)} GB {i.free}
          </span>
        </div>
      )}
    </div>
  );

  // ── Alerts ──────────────────────────────────────────────────────────────────
  const noTemp = !!report && report.samples > 0 && !report.cpu_temp.stat && !report.gpu_temp.stat;

  function setRule(key: 'cpu' | 'ram' | 'disk' | 'temp', patch: Partial<AlertRule>) {
    onAlerts({ ...alerts, [key]: { ...alerts[key], ...patch } });
  }

  function ruleRow(key: 'cpu' | 'ram' | 'disk' | 'temp', label: string, lo: number, hi: number, unit: string) {
    const rule = alerts[key];
    return (
      <div key={key} className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
        <div className="flex items-center justify-between mb-1">
          <span className={cn('text-[12px] font-semibold', primaryCls)} style={primary}>{label}</span>
          <button onClick={() => setRule(key, { enabled: !rule.enabled })} className={chip(rule.enabled)} style={chipStyle(rule.enabled)}>
            {rule.enabled ? t.on : t.off}
          </button>
        </div>
        <div className={cn('flex items-center gap-3', !rule.enabled && 'opacity-40')}>
          <span className={cn('text-[10px] w-[88px] shrink-0', mutedCls)} style={muted}>{i.above}</span>
          <input type="range" min={lo} max={hi} step={5} value={rule.threshold} disabled={!rule.enabled}
            onChange={e => setRule(key, { threshold: Number(e.target.value) })} className="flex-1 no-drag" />
          <span className={cn('text-[12px] font-bold w-[44px] text-right', primaryCls)} style={primary}>{rule.threshold}{unit}</span>
        </div>
        {key === 'temp' && noTemp && (
          <p className={cn('text-[10px] mt-2', mutedCls)} style={muted}>{i.noTempSensor}</p>
        )}
      </div>
    );
  }

  const choiceRow = (label: string, values: number[], current: number, fmt: (n: number) => string, pick: (n: number) => void) => (
    <div className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
      <div className={cn('text-[10px] mb-1.5', mutedCls)} style={muted}>{label}</div>
      <div className="flex flex-wrap gap-1 no-drag">
        {values.map(v => (
          <button key={v} onClick={() => pick(v)} className={chip(current === v)} style={chipStyle(current === v)}>{fmt(v)}</button>
        ))}
      </div>
    </div>
  );

  const kindLabel = (k: AlertRecord['kind']) => ({ cpu: i.cpu, ram: i.ram, disk: i.disk, temp: i.temp })[k];

  const alertsView = (
    <div className="flex flex-col gap-2">
      <div className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
        <div className="flex items-center justify-between">
          <span className={cn('text-[12px] font-bold', primaryCls)} style={primary}>{i.alertsMaster}</span>
          <button onClick={() => onAlerts({ ...alerts, enabled: !alerts.enabled })} className={chip(alerts.enabled)} style={chipStyle(alerts.enabled)}>
            {alerts.enabled ? t.on : t.off}
          </button>
        </div>
        <p className={cn('text-[10px] mt-1.5', mutedCls)} style={muted}>{i.alertsHint}</p>
      </div>

      <div className={cn('flex flex-col gap-2', !alerts.enabled && 'opacity-50')}>
        {ruleRow('cpu', i.cpu, 50, 100, '%')}
        {ruleRow('ram', i.ram, 50, 100, '%')}
        {ruleRow('disk', i.disk, 50, 100, '%')}
        {ruleRow('temp', i.temp, 50, 100, '°C')}
        {choiceRow(i.sustain, SUSTAIN_CHOICES, alerts.sustainSecs, n => (n === 0 ? t.off : i.seconds(n)), n => onAlerts({ ...alerts, sustainSecs: n }))}
        {choiceRow(i.cooldown, COOLDOWN_CHOICES, alerts.cooldownMins, i.minutes, n => onAlerts({ ...alerts, cooldownMins: n }))}
      </div>

      {inTauri() && (
        <button onClick={() => call('alerts_send_test', { lang })}
          className={cn('w-full py-2 rounded-xl text-[11px] font-semibold transition-colors',
            !tc && 'bg-blue-50 dark:bg-blue-900/20 text-blue-500 hover:bg-blue-100')}
          style={tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textPrimary } : undefined}>
          {i.sendTest}
        </button>
      )}

      <div className={cn('rounded-xl p-3', boxCls)} style={boxStyle}>
        <div className={cn('text-[10px] font-bold tracking-[0.1em] mb-1.5', mutedCls)} style={muted}>{i.recent.toUpperCase()}</div>
        {recent.length === 0
          ? <div className={cn('text-[11px]', mutedCls)} style={muted}>{i.noRecent}</div>
          : recent.map(a => (
            <div key={`${a.kind}-${a.ts_ms}`} className="flex justify-between text-[11px] py-0.5">
              <span className={primaryCls} style={primary}>{kindLabel(a.kind)} {Math.round(a.value)}{a.kind === 'temp' ? '°C' : '%'}</span>
              <span className={mutedCls} style={muted}>{new Date(a.ts_ms).toLocaleTimeString(lang)}</span>
            </div>
          ))}
      </div>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title={i.heading} tc={tc}>
      <div className="flex gap-1 mb-3 no-drag">
        <button onClick={() => setTab('report')} className={chip(tab === 'report')} style={chipStyle(tab === 'report')}>{i.tabReport}</button>
        <button onClick={() => setTab('alerts')} className={chip(tab === 'alerts')} style={chipStyle(tab === 'alerts')}>{i.tabAlerts}</button>
        <button onClick={() => setTab('games')} className={chip(tab === 'games')} style={chipStyle(tab === 'games')}>{t.games.title}</button>
        {tab === 'report' && (
          <div className="flex gap-1 ml-auto">
            {RANGES.map(m => (
              <button key={m} onClick={() => setMinutes(m)} className={chip(minutes === m)} style={chipStyle(minutes === m)}>{i.minutes(m)}</button>
            ))}
          </div>
        )}
      </div>
      {tab === 'report' ? reportView : tab === 'games' ? gamesView : alertsView}
      <button onClick={onClose}
        style={tc ? { background: 'rgba(255,255,255,0.07)', color: tc.textMuted } : undefined}
        className={cn('mt-3 w-full py-2.5 rounded-xl text-[12px] font-semibold transition-colors',
          !tc && 'bg-black/[0.04] dark:bg-white/[0.06] text-black/40 dark:text-white/40 hover:bg-black/[0.07] dark:hover:bg-white/[0.1]')}>
        {t.close}
      </button>
    </Modal>
  );
}
