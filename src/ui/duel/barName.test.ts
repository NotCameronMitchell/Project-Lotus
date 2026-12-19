import { describe, expect, it } from 'vitest';
import { OPPONENTS } from '../../data/opponents';
import { APP_MAX_W, barNameFit, barNameRoom } from './barName';
import { DISPLAY_FACE, NAME_FLOOR_PX, textWidth } from './tileName';

describe('WP-20: the opponent’s name in the duel bar', () => {
  it('shows every opponent whole at 360 and 390 px, with its own relics', () => {
    for (const barW of [360, 375, 390, 430, APP_MAX_W]) {
      for (const o of OPPONENTS) {
        const fit = barNameFit(o.name, barW, (o.relics ?? []).length);
        const tag = `${o.name} at ${barW}`;
        expect(fit.cut, tag).toBe(false);
        expect(fit.px, tag).toBeGreaterThanOrEqual(NAME_FLOOR_PX);
        expect(fit.lines.join(' '), tag).toBe(o.name);
        const room = barNameRoom(barW, (o.relics ?? []).length, fit.pillIcon, fit.shortPips);
        for (const line of fit.lines) expect(textWidth(line, fit.px, DISPLAY_FACE), tag).toBeLessThanOrEqual(room);
      }
    }
  });

  it('also with a Thorn’s extra relic at 390 px', () => {
    for (const o of OPPONENTS) expect(barNameFit(o.name, 390, (o.relics ?? []).length + 1).cut, o.name).toBe(false);
  });

  it('keeps a short name at 16 px on one line, with the labelled pill on a wide bar', () => {
    expect(barNameFit('Sprig', 390, 0)).toMatchObject({ px: 16, lines: ['Sprig'], pillIcon: false, shortPips: false });
    expect(barNameFit('Old Ruo', 360, 0)).toMatchObject({ px: 16, lines: ['Old Ruo'] });
  });

  it('takes two lines only when one line at 13 px cannot hold the name, breaking between words', () => {
    const f = barNameFit('The Sunken Sovereign', 360, 1);
    expect(f.lines).toHaveLength(2);
    expect(f.lines).toEqual(['The Sunken', 'Sovereign']);
    expect(textWidth('The Sunken Sovereign', 13, DISPLAY_FACE)).toBeGreaterThan(barNameRoom(360, 1, true, true));
  });

  it('cuts a name too long for two lines at 12 px', () => {
    const f = barNameFit('An Opponent Whose Name Goes On And On Past Any Phone', 360, 2);
    expect(f.cut).toBe(true);
    expect(f.px).toBe(NAME_FLOOR_PX);
  });
});
