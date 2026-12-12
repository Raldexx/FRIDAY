import { describe, expect, it } from 'vitest';
import { DEFAULT_ALERTS, normalizeAlerts, toRustConfig } from '@/lib/alerts';

describe('normalizeAlerts', () => {
  it('gives the defaults for nothing or for garbage', () => {
    expect(normalizeAlerts(undefined)).toEqual(DEFAULT_ALERTS);
    expect(normalizeAlerts(null)).toEqual(DEFAULT_ALERTS);
    expect(normalizeAlerts('x')).toEqual(DEFAULT_ALERTS);
    expect(normalizeAlerts(42)).toEqual(DEFAULT_ALERTS);
  });

  it('is off by default', () => {
    expect(DEFAULT_ALERTS.enabled).toBe(false);
  });

  it('keeps valid saved values and fills in the missing ones', () => {
    const a = normalizeAlerts({ enabled: true, cpu: { enabled: false, threshold: 75 }, cooldownMins: 30 });
    expect(a.enabled).toBe(true);
    expect(a.cpu).toEqual({ enabled: false, threshold: 75 });
    expect(a.cooldownMins).toBe(30);
    expect(a.ram).toEqual(DEFAULT_ALERTS.ram);
    expect(a.sustainSecs).toBe(DEFAULT_ALERTS.sustainSecs);
  });

  it('clamps out-of-range numbers and ignores wrong types', () => {
    const a = normalizeAlerts({
      cpu: { threshold: 5000 }, ram: { threshold: -3 }, temp: { threshold: 10 },
      disk: { enabled: 'yes', threshold: 'high' },
      sustainSecs: 99999, cooldownMins: 0,
    });
    expect(a.cpu.threshold).toBe(100);
    expect(a.ram.threshold).toBe(1);
    expect(a.temp.threshold).toBe(40);
    expect(a.disk).toEqual(DEFAULT_ALERTS.disk);
    expect(a.sustainSecs).toBe(600);
    expect(a.cooldownMins).toBe(1);
  });

  it('rejects NaN and Infinity', () => {
    const a = normalizeAlerts({ cpu: { threshold: NaN }, sustainSecs: Infinity });
    expect(a.cpu.threshold).toBe(DEFAULT_ALERTS.cpu.threshold);
    expect(a.sustainSecs).toBe(DEFAULT_ALERTS.sustainSecs);
  });

  it('only produces whole numbers for the values Rust reads as integers', () => {
    const a = normalizeAlerts({ sustainSecs: 30.6, cooldownMins: 9.4 });
    expect(a.sustainSecs).toBe(31);
    expect(a.cooldownMins).toBe(9);
  });
});

describe('toRustConfig', () => {
  it('uses the names alerts.rs expects', () => {
    const cfg = toRustConfig({ ...DEFAULT_ALERTS, enabled: true, sustainSecs: 20, cooldownMins: 5 }, 'tr');
    expect(cfg).toEqual({
      enabled: true,
      cpu: { enabled: true, threshold: 90 },
      ram: { enabled: true, threshold: 90 },
      disk: { enabled: true, threshold: 90 },
      temp: { enabled: true, threshold: 85 },
      sustain_secs: 20,
      cooldown_mins: 5,
      lang: 'tr',
    });
  });
});
