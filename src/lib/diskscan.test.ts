import { describe, expect, it } from 'vitest';
import { baseName, fmtBytes, parentPath, percent, typeLabel } from '@/lib/diskscan';

describe('fmtBytes', () => {
  it('uses plain bytes below 1 KB and one decimal above', () => {
    expect(fmtBytes(0)).toBe('0 B');
    expect(fmtBytes(512)).toBe('512 B');
    expect(fmtBytes(1536)).toBe('1.5 KB');
    expect(fmtBytes(1024 * 1024)).toBe('1.0 MB');
    expect(fmtBytes(3.2 * 1024 ** 3)).toBe('3.2 GB');
    expect(fmtBytes(5 * 1024 ** 4)).toBe('5.0 TB');
  });

  it('survives nonsense', () => {
    expect(fmtBytes(-5)).toBe('0 B');
    expect(fmtBytes(NaN)).toBe('0 B');
    expect(fmtBytes(Infinity)).toBe('0 B');
  });
});

describe('percent', () => {
  it('is the share of the whole, from 0 to 100', () => {
    expect(percent(25, 100)).toBe(25);
    expect(percent(100, 100)).toBe(100);
    expect(percent(150, 100)).toBe(100);
  });

  it('is 0 when there is nothing to compare', () => {
    expect(percent(5, 0)).toBe(0);
    expect(percent(0, 100)).toBe(0);
    expect(percent(-1, 100)).toBe(0);
  });
});

describe('parentPath', () => {
  it('goes one folder up on Windows paths', () => {
    expect(parentPath('C:\\Users\\me\\Docs')).toBe('C:\\Users\\me');
    expect(parentPath('C:\\Users\\me\\Docs\\')).toBe('C:\\Users\\me');
    expect(parentPath('C:\\Users')).toBe('C:\\');
  });

  it('has no parent for a drive or a network share', () => {
    expect(parentPath('C:\\')).toBeNull();
    expect(parentPath('C:')).toBeNull();
    expect(parentPath('\\\\server\\share')).toBeNull();
  });

  it('also works with / paths', () => {
    expect(parentPath('/home/me/docs')).toBe('/home/me');
    expect(parentPath('/home')).toBe('/');
    expect(parentPath('/')).toBeNull();
  });
});

describe('baseName', () => {
  it('returns the last part of a path', () => {
    expect(baseName('C:\\Users\\me\\movie.mkv')).toBe('movie.mkv');
    expect(baseName('/home/me/')).toBe('me');
    expect(baseName('plain')).toBe('plain');
  });
});

describe('typeLabel', () => {
  it('adds the dot, or uses the text for no extension', () => {
    expect(typeLabel('txt', 'No extension')).toBe('.txt');
    expect(typeLabel('', 'No extension')).toBe('No extension');
  });
});
