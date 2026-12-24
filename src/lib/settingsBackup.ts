import type { Settings } from '@/store/system';

const FORMAT = 'friday-settings-backup';
const VERSION = 1;

export interface SettingsBackup {
  format: typeof FORMAT;
  version: typeof VERSION;
  createdAt: string;
  settings: Settings;
  customThemeImage?: string;
}

export function createSettingsBackup(settings: Settings, customThemeImage?: string): SettingsBackup {
  return {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    settings,
    ...(customThemeImage ? { customThemeImage } : {}),
  };
}

export function parseSettingsBackup(raw: unknown): SettingsBackup {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid');
  const value = raw as Record<string, unknown>;
  if (value.format !== FORMAT || value.version !== VERSION) throw new Error('version');
  if (!value.settings || typeof value.settings !== 'object' || Array.isArray(value.settings)) throw new Error('invalid');
  if (value.customThemeImage !== undefined && typeof value.customThemeImage !== 'string') throw new Error('invalid');
  if (typeof value.customThemeImage === 'string' && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value.customThemeImage)) throw new Error('invalid');
  return value as unknown as SettingsBackup;
}
