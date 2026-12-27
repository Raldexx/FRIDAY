import { Modal } from '@/components/ui/Modal';
import { colorForPct, fmtSpeed, fmtTemp } from '@/lib/utils';
import { sparkPath } from '@/lib/insights';
import type { ThemeConfig } from '@/lib/theme';
import type { SystemStats, SystemInfo, NetworkStats } from '@/store/system';

interface ChartModalProps {
  open:    boolean;
  onClose: () => void;
  chartKey: 'cpu' | 'ram' | 'gpu' | 'net' | 'disk' | null;
  sys:     SystemStats;
  net:     { dlSpeed: number; ulSpeed: number; totalRecvMb: number; totalSentMb: number; download_bytes?: number; upload_bytes?: number };
  sysInfo: SystemInfo;
  cpuHist: number[];
  ramHist: number[];
  gpuHist: number[];
  netHist: number[];
  /** Shown instead of the bars when nothing about the GPU can be read. */
  noDataLabel: string;
  tc: ThemeConfig | null;
}

const TITLES = { cpu: 'CPU Usage', ram: 'RAM Usage', gpu: 'GPU', net: 'Network ↓', disk: 'Disk Usage' };

export function ChartModal({ open, onClose, chartKey, sys, net, sysInfo, cpuHist, ramHist, gpuHist, netHist, noDataLabel, tc }: ChartModalProps) {
  if (!chartKey) return null;

  const histMap = { cpu: cpuHist, ram: ramHist, gpu: gpuHist, net: netHist, disk: Array(60).fill(sys.disk_percent) };
  const history = histMap[chartKey];
  // Usage (and a temperature) is drawn against 100, a network speed against its own peak.
  const max = chartKey === 'net' ? Math.max(...history, 1) : 100;

  const currentVal = {
    cpu:  `${Math.round(sys.cpu_percent)}%`,
    ram:  `${Math.round(sys.ram_percent)}%`,
    gpu:  sys.gpu_percent != null ? `${Math.round(sys.gpu_percent)}%` : fmtTemp(sys.gpu_temp),
    net:  fmtSpeed(net.dlSpeed),
    disk: `${Math.round(sys.disk_percent)}%`,
  }[chartKey];

  return (
    <Modal open={open} onClose={onClose} title={TITLES[chartKey]} tc={tc}>
      {/* Current value */}
      <div className="text-[36px] font-extrabold tracking-tight mb-4" style={{ color: (chartKey !== 'net' && colorForPct(parseFloat(String(currentVal)), !tc)) || (tc ? tc.textPrimary : '#2563eb') }}>
        {currentVal}
      </div>

      {/* History line, as in the activity report (an unreadable GPU sensor gets a message instead) */}
      <div className="h-[110px] mb-2 flex items-center justify-center">
        {chartKey === 'gpu' && sys.gpu_percent == null && sys.gpu_temp == null
          ? <div className="text-[12px] font-semibold text-black/60 dark:text-white/25">{noDataLabel}</div>
          : <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full h-full overflow-visible">
              <path d={sparkPath(history, 0, max)} fill="none" stroke={tc ? tc.sparkline : '#2563eb'} strokeWidth="2"
                strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>}
      </div>
      <div className="flex justify-between text-[10px] text-black/50 dark:text-white/20 mb-4">
        <span>60s ago</span><span>now</span>
      </div>

      {/* System info contextual */}
      {chartKey === 'cpu' && (
        <div className="bg-black/[0.03] dark:bg-white/[0.04] rounded-xl p-3 space-y-2">
          <div className="text-[9px] font-bold tracking-[0.12em] text-black/60 dark:text-white/30 mb-2">SYSTEM INFO</div>
          {[
            ['CPU',   sysInfo.cpu_name || '...'],
            ['Cores', sysInfo.cpu_cores || '...'],
            ['Temp',  fmtTemp(sys.cpu_temp)],
            ['OS',    `${sysInfo.os_name} ${sysInfo.os_version}`],
            ['Host',  sysInfo.hostname],
          ].map(([k, v]) => (
            <div key={k as string} className="flex justify-between">
              <span className="text-[10px] text-black/60 dark:text-white/30">{k}</span>
              <span className="text-[10px] font-semibold text-[#333] dark:text-[#ccc] max-w-[180px] truncate text-right">{String(v)}</span>
            </div>
          ))}
        </div>
      )}

      {chartKey === 'ram' && (
        <div className="bg-black/[0.03] dark:bg-white/[0.04] rounded-xl p-3 space-y-2">
          <div className="text-[9px] font-bold tracking-[0.12em] text-black/60 dark:text-white/30 mb-2">MEMORY</div>
          {[
            ['Total', `${sysInfo.ram_total_gb.toFixed(1)} GB`],
            ['Used',  `${sys.ram_used_gb.toFixed(1)} GB`],
            ['Free',  `${(sysInfo.ram_total_gb - sys.ram_used_gb).toFixed(1)} GB`],
          ].map(([k, v]) => (
            <div key={k as string} className="flex justify-between">
              <span className="text-[10px] text-black/60 dark:text-white/30">{k}</span>
              <span className="text-[10px] font-semibold text-[#333] dark:text-[#ccc]">{v}</span>
            </div>
          ))}
        </div>
      )}

      {chartKey === 'gpu' && (
        <div className="bg-black/[0.03] dark:bg-white/[0.04] rounded-xl p-3 space-y-2">
          <div className="text-[9px] font-bold tracking-[0.12em] text-black/60 dark:text-white/30 mb-2">GPU</div>
          {[
            ['Temp', fmtTemp(sys.gpu_temp)],
            ['VRAM', sys.gpu_mem_used_gb != null && sys.gpu_mem_total_gb != null ? `${sys.gpu_mem_used_gb.toFixed(1)} / ${sys.gpu_mem_total_gb.toFixed(1)} GB` : noDataLabel],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <span className="text-[10px] text-black/60 dark:text-white/30">{k}</span>
              <span className="text-[10px] font-semibold text-[#333] dark:text-[#ccc]">{v}</span>
            </div>
          ))}
        </div>
      )}

      {chartKey === 'disk' && (
        <div className="bg-black/[0.03] dark:bg-white/[0.04] rounded-xl p-3 space-y-2">
          <div className="text-[9px] font-bold tracking-[0.12em] text-black/60 dark:text-white/30 mb-2">STORAGE</div>
          {[
            ['Used', `${Math.round(sys.disk_percent)}%`],
            ['Free', `${sys.disk_free_gb.toFixed(0)} GB`],
          ].map(([k, v]) => (
            <div key={k as string} className="flex justify-between">
              <span className="text-[10px] text-black/60 dark:text-white/30">{k}</span>
              <span className="text-[10px] font-semibold text-[#333] dark:text-[#ccc]">{v}</span>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={onClose}
        className="mt-4 w-full py-2.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[12px] font-semibold text-black/65 dark:text-white/40 hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors"
      >
        Close
      </button>
    </Modal>
  );
}
