// Types and drawing helpers for the Hardware Insights report (insights.rs).

export interface Stat {
  min: number;
  avg: number;
  max: number;
}

/** One metric over the chosen time span. `stat` is null when it could not be read at all. */
export interface Series {
  stat:   Stat | null;
  /** Oldest first. null marks a stretch where nothing could be read. */
  points: (number | null)[];
}

export interface Report {
  minutes:      number;
  samples:      number;
  span_secs:    number;
  cpu:          Series;
  ram:          Series;
  cpu_temp:     Series;
  gpu_temp:     Series;
  gpu:          Series;   // usage %
  net_down:     Series;   // KB/s
  disk_percent: number | null;
  disk_free_gb: number | null;
}

export interface AlertRecord {
  kind:      'cpu' | 'ram' | 'disk' | 'temp';
  value:     number;
  threshold: number;
  ts_ms:     number;
}

/**
 * SVG path for a small line graph. A null point breaks the line, so a stretch with no
 * data shows as a gap instead of a fake zero.
 */
export function sparkPath(points: (number | null)[], lo: number, hi: number, w = 100, h = 30): string {
  const span = hi > lo ? hi - lo : 1;
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * w : w / 2);
  const y = (v: number) => h - Math.min(1, Math.max(0, (v - lo) / span)) * h;

  let path = '';
  let open = false;
  points.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) { open = false; return; }
    const cx = x(i).toFixed(1);
    const cy = y(v).toFixed(1);
    path += open ? ` L${cx} ${cy}` : `${path ? ' ' : ''}M${cx} ${cy}`;
    open = true;
  });
  return path;
}

/** Graph range for metrics that are not a percentage (temperature, network speed). */
export function autoRange(stat: Stat | null, floorAtZero = false): [number, number] {
  if (!stat) return [0, 1];
  const pad = Math.max(1, (stat.max - stat.min) * 0.1);
  const lo = floorAtZero ? 0 : Math.max(0, Math.floor(stat.min - pad));
  return [lo, Math.ceil(stat.max + pad)];
}
