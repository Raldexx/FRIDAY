import { describe, expect, it } from 'vitest';
import {
  CARD_IDS, MAX_NAME_LENGTH, MAX_PROFILES, activeProfile, addProfile, defaultDashboard, deleteProfile,
  isPresetDefault, moveCard, moveStep, normalizeDashboard, profileLabel, renameProfile, resetProfile, setActive, setHidden,
  toggleSize, updateActiveCards, type CardLayout, type DashboardSettings,
} from '@/lib/dashboard';

const ids = (cards: CardLayout[]) => cards.map(c => c.id);
const shown = (cards: CardLayout[]) => cards.filter(c => !c.hidden).map(c => c.id);
const names = { standard: 'Standard', minimal: 'Minimal', monitor: 'Monitor' };

describe('default dashboard', () => {
  it('has three ready profiles and starts on the standard one', () => {
    const d = defaultDashboard();
    expect(d.profiles.map(p => p.id)).toEqual(['standard', 'minimal', 'monitor']);
    expect(d.activeId).toBe('standard');
  });

  it('standard is the screen the app had before: every card, in the old order and widths', () => {
    const cards = activeProfile(defaultDashboard()).cards;
    expect(shown(cards)).toEqual(['cpu', 'ram', 'gpu', 'net', 'disk', 'spotify', 'procs', 'notes', 'timer']);
    expect(cards.filter(c => c.size === 'full').map(c => c.id)).toEqual(['procs']);
  });

  it('every profile lists every card exactly once', () => {
    for (const p of defaultDashboard().profiles) {
      expect(ids(p.cards).slice().sort()).toEqual([...CARD_IDS].sort());
    }
  });

  it('minimal and monitor show only some cards', () => {
    const d = defaultDashboard();
    expect(shown(d.profiles[1].cards)).toEqual(['cpu', 'ram', 'spotify']);
    expect(shown(d.profiles[2].cards)).toEqual(['cpu', 'ram', 'gpu', 'net', 'disk', 'procs']);
  });
});

describe('normalizeDashboard', () => {
  it('gives the defaults for nothing or for garbage', () => {
    for (const bad of [undefined, null, 'x', 5, [], {}, { profiles: [] }, { profiles: 'no' }]) {
      expect(normalizeDashboard(bad)).toEqual(defaultDashboard());
    }
  });

  it('keeps a saved layout', () => {
    const d = defaultDashboard();
    const saved = { ...d, activeId: 'monitor' };
    expect(normalizeDashboard(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it('drops unknown cards and duplicates, and appends missing cards', () => {
    const d = normalizeDashboard({
      activeId: 'a',
      profiles: [{ id: 'a', cards: [{ id: 'ram' }, { id: 'nope' }, { id: 'ram' }, { id: 'cpu', hidden: true, size: 'full' }] }],
    });
    const cards = d.profiles[0].cards;
    expect(ids(cards).slice(0, 2)).toEqual(['ram', 'cpu']);
    expect(ids(cards).slice().sort()).toEqual([...CARD_IDS].sort());
    expect(cards[1]).toEqual({ id: 'cpu', size: 'full', hidden: true });
    expect(cards.find(c => c.id === 'gpu')).toEqual({ id: 'gpu', size: 'half', hidden: false });
  });

  it('repairs wrong values', () => {
    const d = normalizeDashboard({
      activeId: 'zzz',
      profiles: [
        { id: 'a', name: '   ', preset: 'weird', cards: [{ id: 'cpu', size: 'huge', hidden: 'yes' }] },
        { id: 'a', name: 'duplicate id' },
        { id: '', name: 'no id' },
        { name: 'missing id' },
      ],
    });
    expect(d.profiles).toHaveLength(1);
    expect(d.activeId).toBe('a');
    expect(d.profiles[0].name).toBeUndefined();
    expect(d.profiles[0].preset).toBeUndefined();
    expect(d.profiles[0].cards[0]).toEqual({ id: 'cpu', size: 'half', hidden: false });
  });

  it('shortens long names and limits the number of profiles', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, name: 'x'.repeat(100) }));
    const d = normalizeDashboard({ profiles: many });
    expect(d.profiles).toHaveLength(MAX_PROFILES);
    expect(d.profiles[0].name).toHaveLength(MAX_NAME_LENGTH);
  });
});

describe('moving and changing cards', () => {
  const cards = defaultDashboard().profiles[0].cards;

  it('a moved card takes the place of the card it is dropped on, in both directions', () => {
    expect(ids(moveCard(cards, 'cpu', 'gpu')).slice(0, 4)).toEqual(['ram', 'gpu', 'cpu', 'net']);
    expect(ids(moveCard(cards, 'gpu', 'cpu')).slice(0, 4)).toEqual(['gpu', 'cpu', 'ram', 'net']);
  });

  it('ignores a move that makes no sense and does not change the original', () => {
    const before = ids(cards);
    expect(moveCard(cards, 'cpu', 'cpu')).toBe(cards);
    expect(moveCard(cards, 'cpu', 'nope' as never)).toBe(cards);
    moveCard(cards, 'cpu', 'timer');
    expect(ids(cards)).toEqual(before);
  });

  it('steps over hidden cards', () => {
    const withHidden = setHidden(cards, 'ram', true);
    expect(shown(moveStep(withHidden, 'cpu', 1)).slice(0, 3)).toEqual(['gpu', 'cpu', 'net']);
  });

  it('does not step past either end', () => {
    expect(moveStep(cards, 'cpu', -1)).toBe(cards);
    expect(moveStep(cards, 'timer', 1)).toBe(cards);
  });

  it('toggles the width and hides or shows a card', () => {
    const wide = toggleSize(cards, 'cpu');
    expect(wide.find(c => c.id === 'cpu')?.size).toBe('full');
    expect(toggleSize(wide, 'cpu').find(c => c.id === 'cpu')?.size).toBe('half');
    const hidden = setHidden(cards, 'net', true);
    expect(shown(hidden)).not.toContain('net');
    expect(shown(setHidden(hidden, 'net', false))).toContain('net');
  });
});

describe('profiles', () => {
  it('a new profile is a copy of the active one and becomes active', () => {
    let d = defaultDashboard();
    d = setActive(d, 'minimal');
    d = addProfile(d, 'My view');
    expect(d.profiles).toHaveLength(4);
    expect(d.activeId).toBe('custom-1');
    expect(activeProfile(d).name).toBe('My view');
    expect(activeProfile(d).preset).toBeUndefined();
    expect(shown(activeProfile(d).cards)).toEqual(['cpu', 'ram', 'spotify']);
  });

  it('the copy is independent of the original', () => {
    let d = addProfile(defaultDashboard(), 'Copy');
    d = updateActiveCards(d, setHidden(activeProfile(d).cards, 'cpu', true));
    expect(shown(d.profiles[0].cards)).toContain('cpu');
    expect(shown(activeProfile(d).cards)).not.toContain('cpu');
  });

  it('new profile ids never clash, and the number of profiles is limited', () => {
    let d = defaultDashboard();
    d = addProfile(d, 'a');
    d = addProfile(d, 'b');
    d = deleteProfile(d, 'custom-1');
    d = addProfile(d, 'c');
    expect(new Set(d.profiles.map(p => p.id)).size).toBe(d.profiles.length);
    for (let i = 0; i < 30; i++) d = addProfile(d, 'x');
    expect(d.profiles).toHaveLength(MAX_PROFILES);
  });

  it('setActive ignores an unknown profile', () => {
    const d = defaultDashboard();
    expect(setActive(d, 'nope')).toBe(d);
    expect(setActive(d, 'monitor').activeId).toBe('monitor');
  });

  it('changing the cards only touches the active profile', () => {
    const d = updateActiveCards(setActive(defaultDashboard(), 'minimal'), []);
    expect(d.profiles.find(p => p.id === 'minimal')?.cards).toEqual([]);
    expect(d.profiles.find(p => p.id === 'standard')?.cards.length).toBe(CARD_IDS.length);
  });

  it('renaming sets a name, an empty name goes back to the preset name', () => {
    let d = renameProfile(defaultDashboard(), 'minimal', '  Work  ');
    const p = () => d.profiles.find(x => x.id === 'minimal')!;
    expect(profileLabel(p(), names, 'Profile')).toBe('Work');
    d = renameProfile(d, 'minimal', '   ');
    expect(profileLabel(p(), names, 'Profile')).toBe('Minimal');
  });

  it('a custom profile without a name uses the fallback', () => {
    const d = addProfile(defaultDashboard(), '');
    expect(profileLabel(activeProfile(d), names, 'Profile')).toBe('Profile');
  });

  it('a ready profile can be put back to its original layout', () => {
    const original = defaultDashboard();
    let d = setActive(original, 'minimal');
    const changed = toggleSize(setHidden(activeProfile(d).cards, 'ram', true), 'cpu');
    d = updateActiveCards(d, changed);
    expect(isPresetDefault(activeProfile(d))).toBe(false);

    d = resetProfile(d, 'minimal');
    expect(activeProfile(d).cards).toEqual(original.profiles[1].cards);
    expect(isPresetDefault(activeProfile(d))).toBe(true);
  });

  it('resetting only touches that profile and keeps its custom name', () => {
    let d = renameProfile(defaultDashboard(), 'monitor', 'My monitor');
    d = updateActiveCards(setActive(d, 'standard'), setHidden(activeProfile(d).cards, 'cpu', true));
    d = resetProfile(d, 'monitor');
    expect(d.profiles.find(p => p.id === 'monitor')?.name).toBe('My monitor');
    expect(shown(d.profiles[0].cards)).not.toContain('cpu'); // standard was not reset
  });

  it('a profile made by the user has no original to go back to', () => {
    const d = addProfile(defaultDashboard(), 'Mine');
    expect(isPresetDefault(activeProfile(d))).toBe(false);
    expect(resetProfile(d, 'custom-1')).toBe(d);
    expect(resetProfile(d, 'nope')).toBe(d);
  });

  it('deleting the active profile activates the first one, the last one cannot be deleted', () => {
    let d = setActive(defaultDashboard(), 'monitor');
    d = deleteProfile(d, 'monitor');
    expect(d.profiles.map(p => p.id)).toEqual(['standard', 'minimal']);
    expect(d.activeId).toBe('standard');
    d = deleteProfile(deleteProfile(d, 'minimal'), 'standard');
    expect(d.profiles).toHaveLength(1);
    const same: DashboardSettings = deleteProfile(d, 'nope');
    expect(same).toBe(d);
  });
});
