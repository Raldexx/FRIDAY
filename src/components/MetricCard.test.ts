import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MetricCard } from '@/components/MetricCard';
import { GRAPHITE } from '@/lib/theme';

// Cards rendered without a theme are in light mode, which uses the darker shades.
const RED = '#dc2626';
const base = { label: 'X', history: [1, 2, 3, 4, 5] };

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

describe('MetricCard without data', () => {
  it('shows the message instead of a row of bars', () => {
    const html = card({ value: 'N/A', noData: 'No data' });
    expect(html).toContain('No data');
    expect(html).not.toContain('flex-1 rounded-[2px_2px_0_0]');
  });

  it('draws the bars when there is data', () => {
    const html = card({ value: '60°C' });
    expect(html).toContain('flex-1 rounded-[2px_2px_0_0]');
    expect(html).not.toContain('No data');
  });
});
