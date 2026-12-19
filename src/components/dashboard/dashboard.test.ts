import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DashboardGrid } from '@/components/dashboard/DashboardGrid';
import { DashboardControls } from '@/components/dashboard/DashboardControls';
import { defaultDashboard, activeProfile, addProfile, deleteProfile, setActive, setHidden, toggleSize, updateActiveCards } from '@/lib/dashboard';
import { en } from '@/i18n/en';
import { tr } from '@/i18n/tr';
import { es } from '@/i18n/es';
import { CARD_IDS, type CardId } from '@/lib/dashboard';

const t = en.dashboard;
const nodes = Object.fromEntries(CARD_IDS.map(id => [id, createElement('div', null, `card-${id}`)])) as unknown as Record<CardId, ReactNode>;
const noop = vi.fn();

function grid(cards = activeProfile(defaultDashboard()).cards, editing = false) {
  return renderToStaticMarkup(createElement(DashboardGrid, {
    cards, nodes, editing, t, accent: '#3b82f6', onMove: noop, onStep: noop, onSize: noop, onHide: noop,
  }));
}

function controls(dashboard = defaultDashboard(), lang = en.dashboard, extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(createElement(DashboardControls, {
    dashboard, editing: true, t: lang, tc: null, onChange: noop, onEditing: noop, ...extra,
  }));
}

describe('DashboardControls: look and automation', () => {
  it('shows the look, the condition and the switch while editing, and nothing of it otherwise', () => {
    const html = controls();
    for (const word of ['LOOK', 'AUTOMATIC', 'Automatic: off', 'Never', 'Program']) expect(html).toContain(word);
    expect(controls(defaultDashboard(), en.dashboard, { editing: false })).not.toContain('AUTOMATIC');
  });

  it('the switch is disabled for a profile with no condition and enabled for one with', () => {
    expect(controls()).toMatch(/<button disabled=""[^>]*>Automatic: off<\/button>/);
    expect(controls(setActive(defaultDashboard(), 'work'))).not.toMatch(/<button disabled=""[^>]*>Automatic: off<\/button>/);
  });

  it('shows the hours of a profile that has a time condition', () => {
    const html = controls(setActive(defaultDashboard(), 'night'));
    expect(html).toContain('value="22:00"');
    expect(html).toContain('value="06:00"');
  });

  it('offers a ready profile only when it is missing, and never gaming', () => {
    expect(controls()).not.toContain('Ready profiles'.toUpperCase());
    const html = controls(deleteProfile(defaultDashboard(), 'night'));
    expect(html).toContain('READY PROFILES');
    expect(html).toContain('Add Night');
    expect(html).not.toContain('Gaming');
  });

  it('offers "my picture" as a look only when there is one', () => {
    expect(controls()).not.toContain('My picture');
    expect(controls(defaultDashboard(), en.dashboard, { hasCustom: true })).toContain('My picture');
  });

  it('has the same texts in every language', () => {
    for (const lang of [tr.dashboard, es.dashboard]) {
      expect(Object.keys(lang.auto).sort()).toEqual(Object.keys(en.dashboard.auto).sort());
      expect(controls(defaultDashboard(), lang)).toContain(lang.auto.autoTitle.toUpperCase());
    }
  });
});

describe('DashboardGrid', () => {
  it('shows the visible cards in order and leaves hidden ones out', () => {
    const cards = setHidden(activeProfile(defaultDashboard()).cards, 'gpu', true);
    const html = grid(cards);
    const order = [...html.matchAll(/>card-(\w+)</g)].map(m => m[1]);
    expect(order).toEqual(['cpu', 'ram', 'net', 'disk', 'spotify', 'procs', 'notes', 'timer']);
    expect(html).not.toContain('card-gpu');
  });

  it('gives a full-width card a whole row', () => {
    const html = grid(toggleSize(activeProfile(defaultDashboard()).cards, 'cpu'));
    expect(html).toMatch(/data-card-id="cpu"[^>]*grid-column:span 2/);
    expect(html).not.toMatch(/data-card-id="ram"[^>]*grid-column/);
  });

  it('has no edit controls while not editing', () => {
    expect(grid()).not.toContain('cursor-grab');
    expect(grid()).not.toContain('aria-label');
  });

  it('puts controls on every card while editing, and disables moving past the ends', () => {
    const html = grid(undefined, true);
    expect(html.match(/cursor-grab/g)).toHaveLength(9);
    expect(html.match(new RegExp(`aria-label="${t.hide}"`, 'g'))).toHaveLength(9);
    // the first card cannot move earlier, the last cannot move later
    expect(html.match(new RegExp(`aria-label="${t.moveEarlier}"[^>]*disabled`, 'g'))).toHaveLength(1);
    expect(html.match(new RegExp(`aria-label="${t.moveLater}"[^>]*disabled`, 'g'))).toHaveLength(1);
  });
});

describe('DashboardControls', () => {
  const controls = (editing: boolean, d = defaultDashboard()) => renderToStaticMarkup(createElement(DashboardControls, {
    dashboard: d, editing, t, tc: null, onChange: noop, onEditing: noop,
  }));

  it('shows the three ready profiles and the edit button', () => {
    const html = controls(false);
    for (const name of [t.presets.standard, t.presets.minimal, t.presets.monitor, t.edit]) expect(html).toContain(name);
    expect(html).not.toContain(t.hiddenCards.toUpperCase());
  });

  it('shows the edit panel with the hidden cards of the active profile', () => {
    const html = controls(true, setActive(defaultDashboard(), 'minimal'));
    expect(html).toContain(t.done);
    expect(html).toContain(t.hiddenCards.toUpperCase());
    expect(html).toContain(t.cards.procs); // hidden in "minimal"
    expect(html).toContain(t.hint);
  });

  it('offers a reset on a ready profile, but only once it was changed', () => {
    const untouched = controls(true);
    expect(untouched).toContain(t.reset);
    expect(untouched).toMatch(new RegExp(`disabled=""[^>]*>(<svg[^>]*>.*?</svg>)${t.reset}`));

    const d = defaultDashboard();
    const changed = updateActiveCards(d, setHidden(activeProfile(d).cards, 'cpu', true));
    expect(controls(true, changed)).not.toMatch(new RegExp(`disabled=""[^>]*>(<svg[^>]*>.*?</svg>)${t.reset}`));
  });

  it('has no reset on a profile the user made', () => {
    expect(controls(true, addProfile(defaultDashboard(), 'Mine'))).not.toContain(t.reset);
  });

  it('says so when no card is hidden', () => {
    expect(controls(true)).toContain(t.noneHidden);
  });
});

describe('translations', () => {
  it('have a name for every card and preset in every language', () => {
    for (const lang of [en, tr, es]) {
      for (const id of CARD_IDS) expect(lang.dashboard.cards[id]).toBeTruthy();
      for (const id of ['standard', 'minimal', 'monitor'] as const) expect(lang.dashboard.presets[id]).toBeTruthy();
      expect(lang.dashboard.newName(2)).toContain('2');
    }
  });
});
