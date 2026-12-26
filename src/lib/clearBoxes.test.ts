import { describe, it, expect } from 'vitest';
import { boxBackground } from '@/lib/clearBoxes';

describe('clear boxes', () => {
  it('lines the picture up like the background does', () => {
    expect(boxBackground(0.28)).toContain('center 30% / cover no-repeat fixed');
    expect(boxBackground(0.28)).toContain('center 30%');
  });

  it('darkens more with a stronger veil', () => {
    expect(boxBackground(0.28)).toContain('rgba(0,0,0,0.572)');
    expect(boxBackground(0.6)).toContain('rgba(0,0,0,0.762)');
  });
});
