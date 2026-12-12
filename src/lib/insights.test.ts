import { describe, expect, it } from 'vitest';
import { autoRange, sparkPath } from '@/lib/insights';

describe('sparkPath', () => {
  it('draws one line through the points, 0 at the bottom and the top value at the top', () => {
    expect(sparkPath([0, 50, 100], 0, 100)).toBe('M0.0 30.0 L50.0 15.0 L100.0 0.0');
  });

  it('breaks the line where nothing could be read', () => {
    expect(sparkPath([0, null, 100, 100], 0, 100)).toBe('M0.0 30.0 M66.7 0.0 L100.0 0.0');
  });

  it('keeps values inside the graph', () => {
    expect(sparkPath([-50, 500], 0, 100)).toBe('M0.0 30.0 L100.0 0.0');
  });

  it('gives an empty path when there is nothing to draw', () => {
    expect(sparkPath([], 0, 100)).toBe('');
    expect(sparkPath([null, null], 0, 100)).toBe('');
  });

  it('does not divide by zero on a flat range', () => {
    expect(sparkPath([5, 5], 5, 5)).toBe('M0.0 30.0 L100.0 30.0');
  });

  it('puts a single point in the middle', () => {
    expect(sparkPath([10], 0, 20)).toBe('M50.0 15.0');
  });
});

describe('autoRange', () => {
  it('has a harmless default when there is no data', () => {
    expect(autoRange(null)).toEqual([0, 1]);
  });

  it('pads the range around the values', () => {
    expect(autoRange({ min: 50, avg: 60, max: 70 })).toEqual([48, 72]);
  });

  it('can start at zero (network speed)', () => {
    expect(autoRange({ min: 100, avg: 150, max: 200 }, true)[0]).toBe(0);
  });

  it('never goes below zero', () => {
    expect(autoRange({ min: 0, avg: 1, max: 2 })[0]).toBe(0);
  });
});
