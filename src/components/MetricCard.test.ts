import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MetricCard } from '@/components/MetricCard';
import { GRAPHITE } from '@/lib/theme';

// Cards rendered without a theme are in light mode, which uses the darker shades.
const RED = '#dc2626';
const base = { label: 'X', pct: 40 };

function card(props: Record<string, unknown>) {
  return renderToStaticMarkup(createElement(MetricCard, { ...base, ...props } as never));
}

describe('MetricCard colour', () => {
  it('turns a high percentage red', () => {
    expect(card({ value: '96%' })).toContain(RED);
  });

  it('does not read a speed as a percentage when colorize is off', () => {
    // "90 KB/s" starts with 90, which used to be painted like "90 %".
    expect(card({ value: '90 KB/s', colorize: false })).not.toContain(RED);
  });

  it('draws a speed in the accent colour when colorize is off', () => {
    expect(card({ value: '120 KB/s', colorize: false })).toContain('#2563eb');
  });
});

describe('MetricCard text shadow', () => {
  it('is not drawn on the flat graphite theme', () => {
    expect(card({ value: '80%', tc: GRAPHITE })).not.toContain('text-shadow');
  });

  it('stays on a theme with a picture', () => {
    expect(card({ value: '80%', tc: { ...GRAPHITE, flat: false } })).toContain('text-shadow');
  });
});

describe('MetricCard bar', () => {
  it('is filled to the given percentage, never past the ends', () => {
    expect(card({ value: '40%' })).toContain('width:40%');
    expect(card({ value: '1 MB/s', pct: 250 })).toContain('width:100%');
    expect(card({ value: '0%', pct: NaN })).toContain('width:0%');
  });

  it('gives way to a message when the sensor cannot be read', () => {
    const html = card({ value: '—', noData: 'No data' });
    expect(html).toContain('No data');
    expect(html).not.toContain('data-fill');
  });
});
