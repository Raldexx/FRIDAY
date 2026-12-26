import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MetricCard } from '@/components/MetricCard';

const RED = '#ef4444';
const base = { label: 'X', color: '#10b981', history: [1, 2, 3, 4, 5] };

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

  it('keeps the card colour for a speed that colorize turned off', () => {
    expect(card({ value: '120 KB/s', colorize: false })).toContain('#10b981');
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
