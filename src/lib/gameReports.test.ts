import { describe, it, expect } from 'vitest';
import { MAX_GAME_REPORTS, addReport, normalizeReports, partialMinutes, type GameReport } from '@/lib/gameReports';

const series = { stat: null, points: [] };
const make = (startedMs: number, spanSecs = 600): GameReport => ({
  name: 'cs2', startedMs, endedMs: startedMs + 600_000,
  report: { minutes: 10, samples: 1, span_secs: spanSecs, cpu: series, ram: series, gpu: series, cpu_temp: series, gpu_temp: series, net_down: series, disk_percent: null, disk_free_gb: null },
});

describe('game reports', () => {
  it('keeps the newest ten, newest first', () => {
    let list: GameReport[] = [];
    for (let i = 1; i <= 12; i++) list = addReport(list, make(i));
    expect(list).toHaveLength(MAX_GAME_REPORTS);
    expect(list[0].startedMs).toBe(12);
  });

  it('drops broken saved entries', () => {
    expect(normalizeReports([make(1), { name: 'x' }, null])).toHaveLength(1);
    expect(normalizeReports('x')).toEqual([]);
  });

  it('says when only the end of a session is covered', () => {
    expect(partialMinutes(make(1))).toBeNull();
    expect(partialMinutes(make(1, 300))).toBe(5);
  });
});
