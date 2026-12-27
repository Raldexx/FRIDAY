import { describe, expect, it } from 'vitest';
import { cn, colorForPct, fitFontSize, fmtSpeed, fmtTemp, fmtUptime } from '@/lib/utils';

describe('fmtSpeed', () => {
  it('stays in KB/s below 1 MB/s', () => {
    expect(fmtSpeed(0)).toBe('0 KB/s');
    expect(fmtSpeed(512)).toBe('512 KB/s');
    expect(fmtSpeed(1023)).toBe('1023 KB/s');
  });

  it('switches to MB/s from 1024 KB/s', () => {
    expect(fmtSpeed(1024)).toBe('1.0 MB/s');
    expect(fmtSpeed(1536)).toBe('1.5 MB/s');
  });
});

describe('fmtTemp', () => {
  it('shows N/A when the sensor cannot be read', () => {
    expect(fmtTemp(null)).toBe('N/A');
  });

  it('rounds to whole degrees and keeps a real 0', () => {
    expect(fmtTemp(36.6)).toBe('37°C');
    expect(fmtTemp(0)).toBe('0°C');
  });
});

describe('fmtUptime', () => {
  it('splits seconds into hours and minutes', () => {
    expect(fmtUptime(0)).toBe('0h 0m');
    expect(fmtUptime(59)).toBe('0h 0m');
    expect(fmtUptime(3661)).toBe('1h 1m');
    expect(fmtUptime(90000)).toBe('25h 0m');
  });
});

describe('colorForPct', () => {
  it('has no colour below 75, or for a value that is not a number', () => {
    expect(colorForPct(0)).toBe('');
    expect(colorForPct(74.9)).toBe('');
    expect(colorForPct(NaN)).toBe('');
  });

  it('starts yellow at 75 and is fully red from 95', () => {
    expect(colorForPct(75)).toBe('#facc15');
    expect(colorForPct(95)).toBe('#ef4444');
    expect(colorForPct(100)).toBe('#ef4444');
  });

  it('uses darker shades on a light background', () => {
    expect(colorForPct(75, true)).toBe('#b45309');
    expect(colorForPct(95, true)).toBe('#dc2626');
  });

  it('moves from yellow towards red in between', () => {
    expect(colorForPct(85)).toBe('#f5882d');
  });
});

describe('fitFontSize', () => {
  it('never goes above the biggest size', () => {
    expect(fitFontSize(3)).toBe('min(38px, calc(100cqw / 3 / 0.62))');
    expect(fitFontSize(3, 30)).toContain('min(30px');
  });

  it('divides the card width by the number of characters, so longer values get smaller', () => {
    // 100cqw is the card width: the CSS is what makes "12.3 MB/s" smaller than "45%"
    expect(fitFontSize(9)).toContain('/ 9 /');
    expect(fitFontSize(2)).toContain('/ 2 /');
  });

  it('survives an empty value', () => {
    expect(fitFontSize(0)).toContain('/ 1 /');
  });
});

describe('cn', () => {
  it('lets the later Tailwind class win', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
  });

  it('skips falsy values', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b');
  });
});
