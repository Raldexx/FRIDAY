import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CrashScreen, ErrorBoundary } from '@/components/ErrorBoundary';
import { TRANSLATIONS } from '@/i18n';

describe('CrashScreen', () => {
  it.each(['en', 'tr', 'es'] as const)('shows the title, the hint and a reload button in %s', lang => {
    const t = TRANSLATIONS[lang].crash;
    const html = renderToStaticMarkup(createElement(CrashScreen, { t, onReload: vi.fn() }));
    expect(html).toContain(t.title);
    expect(html).toContain(t.hint);
    expect(html).toContain(`>${t.reload}</button>`);
  });

  it('can be dragged, because the window has no title bar', () => {
    const html = renderToStaticMarkup(createElement(CrashScreen, { t: TRANSLATIONS.en.crash, onReload: vi.fn() }));
    expect(html).toContain('data-tauri-drag-region');
  });
});

describe('ErrorBoundary', () => {
  it('switches to the crash screen when something below it fails', () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ crashed: true });
  });

  it('shows the children while nothing has failed', () => {
    const child = createElement('p', null, 'all good');
    expect(renderToStaticMarkup(createElement(ErrorBoundary, null, child))).toContain('all good');
  });
});
