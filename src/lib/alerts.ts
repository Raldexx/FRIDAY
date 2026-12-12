// Settings for Smart Notifications. The window only stores and edits them; the Rust side
// (alerts.rs) does the watching, so alerts also work while the window is hidden.

export interface AlertRule {
  enabled:   boolean;
  threshold: number;
}

export interface AlertSettings {
  /** Master switch. Off by default, so nobody is surprised by notifications. */
  enabled:      boolean;
  cpu:          AlertRule;   // % usage
  ram:          AlertRule;   // % usage
  disk:         AlertRule;   // % used
  temp:         AlertRule;   // °C, the hotter of CPU and GPU
  /** How long a value must stay above its limit before an alert is shown. */
  sustainSecs:  number;
  /** The same alert is not shown again before this many minutes passed. */
  cooldownMins: number;
}

export const DEFAULT_ALERTS: AlertSettings = {
  enabled: false,
  cpu:  { enabled: true, threshold: 90 },
  ram:  { enabled: true, threshold: 90 },
  disk: { enabled: true, threshold: 90 },
  temp: { enabled: true, threshold: 85 },
  sustainSecs:  30,
  cooldownMins: 10,
};

const num = (v: unknown, fallback: number, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

function rule(raw: unknown, def: AlertRule, lo: number, hi: number): AlertRule {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { enabled: bool(r.enabled, def.enabled), threshold: Math.round(num(r.threshold, def.threshold, lo, hi)) };
}

/** Turns whatever is in the settings file into valid settings: missing or wrong values fall back to the defaults. */
export function normalizeAlerts(raw: unknown): AlertSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    enabled: bool(r.enabled, DEFAULT_ALERTS.enabled),
    cpu:  rule(r.cpu,  DEFAULT_ALERTS.cpu,  1, 100),
    ram:  rule(r.ram,  DEFAULT_ALERTS.ram,  1, 100),
    disk: rule(r.disk, DEFAULT_ALERTS.disk, 1, 100),
    temp: rule(r.temp, DEFAULT_ALERTS.temp, 40, 120),
    // whole numbers only: Rust reads these as integers and would refuse 30.5
    sustainSecs:  Math.round(num(r.sustainSecs,  DEFAULT_ALERTS.sustainSecs,  0, 600)),
    cooldownMins: Math.round(num(r.cooldownMins, DEFAULT_ALERTS.cooldownMins, 1, 1440)),
  };
}

/** The shape alerts.rs expects (`alerts_set_config`). */
export function toRustConfig(a: AlertSettings, lang: string) {
  return {
    enabled: a.enabled,
    cpu: a.cpu, ram: a.ram, disk: a.disk, temp: a.temp,
    sustain_secs:  a.sustainSecs,
    cooldown_mins: a.cooldownMins,
    lang,
  };
}
