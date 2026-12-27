import { describe, expect, it } from 'vitest';
import { nearestEdge } from '@/lib/nav';
import { addProfile, defaultDashboard, normalizeDashboard, setNav } from '@/lib/dashboard';

describe('nearestEdge', () => {
  it('picks the edge the point is closest to', () => {
    expect(nearestEdge(5, 400, 400, 800)).toBe('left');
    expect(nearestEdge(395, 400, 400, 800)).toBe('right');
    expect(nearestEdge(200, 10, 400, 800)).toBe('top');
    expect(nearestEdge(200, 790, 400, 800)).toBe('bottom');
  });

  it('still picks an edge when the pointer left the window', () => {
    expect(nearestEdge(-50, 400, 400, 800)).toBe('left');
  });
});

describe('navigation bar position of a profile', () => {
  it('is the bottom for saved data without one or with a bad one', () => {
    for (const nav of [undefined, 'middle', 3]) {
      expect(normalizeDashboard({ profiles: [{ id: 'a', nav }] }).profiles[0].nav).toBe('bottom');
    }
  });

  it('is changed for one profile only', () => {
    const d = defaultDashboard();
    const next = setNav(d, d.profiles[0].id, 'left');
    expect(next.profiles[0].nav).toBe('left');
    expect(next.profiles[1].nav).toBe('bottom');
    expect(normalizeDashboard(next).profiles[0].nav).toBe('left');
  });

  it('is copied to a new profile', () => {
    const d = defaultDashboard();
    const next = addProfile(setNav(d, d.activeId, 'right'), 'New');
    expect(next.profiles[next.profiles.length - 1].nav).toBe('right');
  });
});
