import { describe, expect, it } from 'vitest';
import { createSettingsBackup, parseSettingsBackup } from '@/lib/settingsBackup';
import { normalizeSettings } from '@/store/system';

describe('settings backup', () => {
  const settings = normalizeSettings({ language: 'tr', darkTheme: true });

  it('round trips settings and an optional custom background', () => {
    const image = 'data:image/jpeg;base64,/9j/AA==';
    const backup = createSettingsBackup(settings, image);
    expect(parseSettingsBackup(backup)).toMatchObject({ settings, customThemeImage: image });
  });

  it('does not require a custom background image', () => {
    const backup = createSettingsBackup(settings);
    expect(parseSettingsBackup(backup).settings).toEqual(settings);
    expect(parseSettingsBackup(backup).customThemeImage).toBeUndefined();
  });

  it('rejects another format or version', () => {
    expect(() => parseSettingsBackup({ format: 'other', version: 1, settings })).toThrow();
    expect(() => parseSettingsBackup({ format: 'friday-settings-backup', version: 99, settings })).toThrow();
  });

  it('rejects malformed settings and image data', () => {
    expect(() => parseSettingsBackup({ format: 'friday-settings-backup', version: 1, settings: [] })).toThrow();
    expect(() => parseSettingsBackup({ format: 'friday-settings-backup', version: 1, settings, customThemeImage: 'not an image' })).toThrow();
  });
});
