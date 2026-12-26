import { describe, expect, it } from 'vitest';
import {
  CARD_IDS, MAX_CONDITION_LENGTH, MAX_NAME_LENGTH, MAX_PROFILES, activeProfile, addProfile, defaultDashboard, deleteProfile,
  isPresetDefault, moveCard, moveStep, normalizeDashboard, profileLabel, renameProfile, resetProfile, setActive, setHidden,
  toggleSize, updateActiveCards, type CardLayout, type DashboardSettings,
  addPreset, missingPresets, setAppearance, setAutoEnabled, setCondition, trayProfiles,
} from '@/lib/dashboard';

const ids = (cards: CardLayout[]) => cards.map(c => c.id);
const shown = (cards: CardLayout[]) => cards.filter(c => !c.hidden).map(c => c.id);
const names = { standard: 'Standard', minimal: 'Minimal', monitor: 'Monitor', work: 'Work', night: 'Night', gaming: 'Gaming' };

describe('default dashboard', () => {
  it('has six ready profiles and starts on the standard one', () => {
    const d = defaultDashboard();
    expect(d.profiles.map(p => p.id)).toEqual(['standard', 'minimal', 'monitor', 'work', 'night', 'gaming']);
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

describe('appearance, conditions and the auto switch', () => {
  const byId = (id: string) => defaultDashboard().profiles.find(p => p.id === id)!;

  it('every ready profile starts with its auto switch off', () => {
    for (const p of defaultDashboard().profiles) expect(p.autoEnabled).toBe(false);
  });

  it('work and night come with their hours, the others have no condition', () => {
    expect(byId('work').condition).toEqual({ kind: 'time', from: '09:00', to: '18:00' });
    expect(byId('night').condition).toEqual({ kind: 'time', from: '22:00', to: '06:00' });
    for (const id of ['standard', 'minimal', 'monitor']) expect(byId(id).condition).toBeUndefined();
  });

  it('only night asks for dark mode; the rest leave the look alone', () => {
    expect(byId('night').appearance).toEqual({ mode: 'dark', theme: 'keep' });
    for (const id of ['standard', 'minimal', 'monitor', 'work']) expect(byId(id).appearance).toEqual({ mode: 'keep', theme: 'keep' });
  });

  it('gaming comes with the game condition and its switch off', () => {
    const gaming = defaultDashboard().profiles.find(p => p.id === 'gaming')!;
    expect(gaming.condition).toEqual({ kind: 'game' });
    expect(gaming.autoEnabled).toBe(false);
  });

  it('a profile saved before these fields existed opens with the defaults', () => {
    const d = normalizeDashboard({ activeId: 'old', profiles: [{ id: 'old', name: 'Old', cards: [{ id: 'cpu', size: 'half', hidden: false }] }] });
    expect(d.profiles[0].appearance).toEqual({ mode: 'keep', theme: 'keep' });
    expect(d.profiles[0].condition).toBeUndefined();
    expect(d.profiles[0].autoEnabled).toBe(false);
    expect(d.profiles[0].name).toBe('Old');
  });

  it('keeps a valid saved appearance, condition and switch', () => {
    const saved = {
      id: 'a', appearance: { mode: 'light', theme: 'custom' }, autoEnabled: true,
      condition: { kind: 'program', exe: ' game.exe ' },
    };
    const p = normalizeDashboard({ profiles: [saved] }).profiles[0];
    expect(p.appearance).toEqual({ mode: 'light', theme: 'custom' });
    expect(p.condition).toEqual({ kind: 'program', exe: 'game.exe' });
    expect(p.autoEnabled).toBe(true);
  });

  it('repairs a wrong appearance', () => {
    const p = normalizeDashboard({ profiles: [{ id: 'a', appearance: { mode: 'purple', theme: 5 } }] }).profiles[0];
    expect(p.appearance).toEqual({ mode: 'keep', theme: 'keep' });
  });

  it('drops a condition that is wrong or incomplete', () => {
    const bad = [
      { kind: 'time', from: '9:00', to: '18:00' },
      { kind: 'time', from: '24:00', to: '18:00' },
      { kind: 'time', from: '09:00' },
      { kind: 'program', exe: '   ' },
      { kind: 'song' },
      { kind: 'weather', city: 'x' },
      'time',
      null,
    ];
    for (const condition of bad) {
      const p = normalizeDashboard({ profiles: [{ id: 'a', autoEnabled: true, condition }] }).profiles[0];
      expect(p.condition).toBeUndefined();
    }
  });

  it('the switch cannot be on without a condition', () => {
    const p = normalizeDashboard({ profiles: [{ id: 'a', autoEnabled: true }] }).profiles[0];
    expect(p.autoEnabled).toBe(false);
  });

  it('only a real true turns the switch on', () => {
    const condition = { kind: 'song', match: 'x' };
    for (const autoEnabled of ['true', 1, null, undefined]) {
      expect(normalizeDashboard({ profiles: [{ id: 'a', autoEnabled, condition }] }).profiles[0].autoEnabled).toBe(false);
    }
  });

  it('shortens a long program or song text', () => {
    const p = normalizeDashboard({ profiles: [{ id: 'a', condition: { kind: 'song', match: 'x'.repeat(200) } }] }).profiles[0];
    expect(p.condition).toEqual({ kind: 'song', match: 'x'.repeat(MAX_CONDITION_LENGTH) });
  });

  it('a new profile copies the look but not the condition or the switch', () => {
    let d = setActive(defaultDashboard(), 'night');
    d = addProfile(d, 'Mine');
    const p = activeProfile(d);
    expect(p.appearance).toEqual({ mode: 'dark', theme: 'keep' });
    expect(p.condition).toBeUndefined();
    expect(p.autoEnabled).toBe(false);
    expect(byId('night').condition).toBeDefined();
  });
});

describe('editing the look, the condition and the switch', () => {
  const profileOf = (d: ReturnType<typeof defaultDashboard>, id: string) => d.profiles.find(p => p.id === id)!;

  it('changes only the look of the chosen profile', () => {
    const d = setAppearance(defaultDashboard(), 'minimal', { mode: 'dark', theme: 'custom' });
    expect(profileOf(d, 'minimal').appearance).toEqual({ mode: 'dark', theme: 'custom' });
    expect(profileOf(d, 'standard').appearance).toEqual({ mode: 'keep', theme: 'keep' });
  });

  it('a wrong look is repaired, not stored', () => {
    const d = setAppearance(defaultDashboard(), 'minimal', { mode: 'purple', theme: 3 } as never);
    expect(profileOf(d, 'minimal').appearance).toEqual({ mode: 'keep', theme: 'keep' });
  });

  it('sets a condition, and changes the hours of a ready profile', () => {
    const d = setCondition(defaultDashboard(), 'work', { kind: 'time', from: '08:30', to: '17:00' });
    expect(profileOf(d, 'work').condition).toEqual({ kind: 'time', from: '08:30', to: '17:00' });
    expect(profileOf(d, 'night').condition).toEqual({ kind: 'time', from: '22:00', to: '06:00' });
  });

  it('a wrong or empty condition removes it and turns the switch off', () => {
    let d = setAutoEnabled(defaultDashboard(), 'work', true);
    expect(profileOf(d, 'work').autoEnabled).toBe(true);
    d = setCondition(d, 'work', { kind: 'program', exe: '   ' });
    expect(profileOf(d, 'work').condition).toBeUndefined();
    expect(profileOf(d, 'work').autoEnabled).toBe(false);
    d = setAutoEnabled(setCondition(defaultDashboard(), 'work', null), 'work', true);
    expect(profileOf(d, 'work').autoEnabled).toBe(false);
  });

  it('the switch cannot go on without a condition, and goes on with one', () => {
    expect(profileOf(setAutoEnabled(defaultDashboard(), 'standard', true), 'standard').autoEnabled).toBe(false);
    const d = setAutoEnabled(defaultDashboard(), 'night', true);
    expect(profileOf(d, 'night').autoEnabled).toBe(true);
    expect(profileOf(setAutoEnabled(d, 'night', false), 'night').autoEnabled).toBe(false);
  });

  it('what is edited survives a save and load', () => {
    let d = setCondition(defaultDashboard(), 'standard', { kind: 'song', match: 'Madison' });
    d = setAutoEnabled(setAppearance(d, 'standard', { mode: 'light', theme: 'custom' }), 'standard', true);
    expect(normalizeDashboard(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it('offers the ready profiles that are missing', () => {
    expect(missingPresets(defaultDashboard())).toEqual([]);
    const old = normalizeDashboard({ profiles: [{ id: 'standard', preset: 'standard' }, { id: 'mine' }] });
    expect(missingPresets(old)).toEqual(['minimal', 'monitor', 'work', 'night', 'gaming']);
  });

  it('adds a ready profile at the end with its switch off, and keeps the active one', () => {
    const old = normalizeDashboard({ activeId: 'mine', profiles: [{ id: 'mine' }] });
    const d = addPreset(old, 'night');
    expect(d.profiles.map(p => p.id)).toEqual(['mine', 'night']);
    expect(d.activeId).toBe('mine');
    expect(d.profiles[1]).toMatchObject({ preset: 'night', autoEnabled: false, condition: { kind: 'time', from: '22:00', to: '06:00' } });
  });

  it('does not add the same ready profile twice, or past the limit', () => {
    const d = defaultDashboard();
    expect(addPreset(d, 'work')).toBe(d);
    expect(addPreset(deleteProfile(d, 'gaming'), 'gaming').profiles).toHaveLength(6);
    let full = deleteProfile(d, 'work');
    while (full.profiles.length < MAX_PROFILES) full = addProfile(full, 'x');
    expect(addPreset(full, 'work')).toBe(full);
  });

  it('gives an added ready profile its own id when the name is taken', () => {
    const d = normalizeDashboard({ profiles: [{ id: 'work' }] });
    const added = addPreset(d, 'work');
    expect(added.profiles.map(p => p.id)).toEqual(['work', 'work-2']);
  });
});

describe('the profile list for the tray menu', () => {
  const newName = (n: number) => `Profile ${n}`;

  it('lists every profile in order with the name the window shows', () => {
    let d = renameProfile(defaultDashboard(), 'minimal', 'Calm');
    d = addProfile(d, '');
    const list = trayProfiles(d, names, newName);
    expect(list.map(x => x.id)).toEqual(['standard', 'minimal', 'monitor', 'work', 'night', 'gaming', 'custom-1']);
    expect(list.map(x => x.label)).toEqual(['Standard', 'Calm', 'Monitor', 'Work', 'Night', 'Gaming', 'Profile 7']);
  });

  it('follows a change of language through the names it is given', () => {
    const tr = { ...names, work: 'İş', night: 'Gece' };
    expect(trayProfiles(defaultDashboard(), tr, newName).map(x => x.label)).toContain('Gece');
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
    expect(d.profiles).toHaveLength(7);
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

  it('reset also brings back the look, the hours and a switched-off switch', () => {
    let d = setAutoEnabled(defaultDashboard(), 'night', true);
    d = setCondition(d, 'night', { kind: 'program', exe: 'game' });
    d = setAutoEnabled(setAppearance(d, 'night', { mode: 'light', theme: 'custom' }), 'night', true);
    expect(isPresetDefault(d.profiles.find(p => p.id === 'night')!)).toBe(false);

    d = resetProfile(d, 'night');
    expect(d.profiles.find(p => p.id === 'night')).toEqual(defaultDashboard().profiles.find(p => p.id === 'night'));
    expect(isPresetDefault(d.profiles.find(p => p.id === 'night')!)).toBe(true);
  });

  it('only the switch being on already counts as a change that reset can undo', () => {
    const d = setAutoEnabled(defaultDashboard(), 'work', true);
    expect(isPresetDefault(d.profiles.find(p => p.id === 'work')!)).toBe(false);
    expect(resetProfile(d, 'work').profiles.find(p => p.id === 'work')!.autoEnabled).toBe(false);
  });

  it('reset removes a condition that a ready profile did not come with, and puts back one that was removed', () => {
    const added = setCondition(defaultDashboard(), 'standard', { kind: 'song', match: 'x' });
    expect(resetProfile(added, 'standard').profiles[0].condition).toBeUndefined();
    const removed = setCondition(defaultDashboard(), 'work', null);
    expect(resetProfile(removed, 'work').profiles.find(p => p.id === 'work')!.condition).toEqual({ kind: 'time', from: '09:00', to: '18:00' });
  });

  it('reset keeps the custom name', () => {
    const d = resetProfile(renameProfile(setAutoEnabled(defaultDashboard(), 'night', true), 'night', 'Evening'), 'night');
    expect(d.profiles.find(p => p.id === 'night')?.name).toBe('Evening');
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
    expect(d.profiles.map(p => p.id)).toEqual(['standard', 'minimal', 'work', 'night', 'gaming']);
    expect(d.activeId).toBe('standard');
    for (const id of ['minimal', 'work', 'night', 'gaming', 'standard']) d = deleteProfile(d, id);
    expect(d.profiles).toHaveLength(1);
    const same: DashboardSettings = deleteProfile(d, 'nope');
    expect(same).toBe(d);
  });
});

describe('removed artist themes', () => {
  it('become the default look', () => {
    for (const theme of ['madison', 'icardi']) {
      const saved = setAppearance(defaultDashboard(), 'minimal', { mode: 'dark', theme: theme as never });
      expect(normalizeDashboard(saved).profiles.find(p => p.id === 'minimal')?.appearance).toEqual({ mode: 'dark', theme: 'none' });
    }
  });
});
