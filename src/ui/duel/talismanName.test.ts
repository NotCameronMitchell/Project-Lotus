import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data/cards';
import { MIN_SQUEEZE, NAME_FLOOR_PX, chipNameFit, chipNameRoom, textWidth } from './tileName';

const TALISMANS = CARDS.filter((c) => c.type === 'talisman');
/** The rooms a named chip has: alone (any phone), two beside Spur gems at 390 and 360, two at 390 and 360. */
const ROOMS = [chipNameRoom(1, 390), chipNameRoom(2, 390, true), chipNameRoom(2, 360, true), chipNameRoom(2, 390), chipNameRoom(2, 360)];

describe('talisman chip names (Close 2 V2)', () => {
  it('has rooms for one chip and for two at both phone sizes', () => {
    expect(ROOMS).toEqual([140, 92, 70, 100, 86]);
    expect(TALISMANS.length).toBeGreaterThan(30);
  });

  it('shows every talisman name whole, or cut after a whole word, in at most two lines that fit', () => {
    let whole = 0;
    for (const room of ROOMS) {
      for (const def of TALISMANS) {
        const fit = chipNameFit(def.name, room);
        const at = `${def.name} @ ${room}`;
        expect(fit.lines.length, at).toBeGreaterThanOrEqual(1);
        expect(fit.lines.length, at).toBeLessThanOrEqual(2);
        // each line fits its room at the 12 px floor, squeezed no more than MIN_SQUEEZE
        fit.lines.forEach((line, i) => {
          expect(fit.squeeze[i], at).toBeGreaterThanOrEqual(MIN_SQUEEZE);
          expect(textWidth(`${line}${fit.hy[i] ? '-' : ''}`, NAME_FLOOR_PX) * fit.squeeze[i], `${at}: "${line}"`).toBeLessThanOrEqual(room + 0.01);
        });
        const shown = fit.lines.map((l, i) => l + (fit.hy[i] ? '' : ' ')).join('').replace(/\s+/g, ' ').trim();
        if (!fit.cut) {
          // whole: the lines are the name, broken between words (or at a compound's join)
          expect(shown.replace(/- /g, '-'), at).toBe(def.name);
          whole++;
          continue;
        }
        // cut: an ellipsis after whole words, never inside one ("Patient Wate…")
        expect(shown.endsWith('\u2026'), at).toBe(true);
        const kept = shown.slice(0, -1).trimEnd();
        expect(def.name.startsWith(kept), at).toBe(true);
        const next = def.name.slice(kept.length);
        expect(next === '' || /^[\s]/.test(next) || kept.endsWith('-'), `${at}: cut inside a word after "${kept}"`).toBe(true);
        // and never on a small word ("First Coin of / the…")
        expect(/\b(a|an|the|of|to|in|on|at|and|or|that|by|for|with)$/i.test(kept), `${at}: cut after "${kept}"`).toBe(false);
      }
    }
    // most names show whole; at 92 and 140 px every one of them
    expect(whole).toBeGreaterThan(TALISMANS.length * 4.5);
    for (const def of TALISMANS) for (const room of [ROOMS[0], ROOMS[1]]) expect(chipNameFit(def.name, room).cut, `${def.name} @ ${room}`).toBe(false);
  });

  it('shows the names the review saw cut mid-word whole', () => {
    for (const name of ['Patient Water-Clock', 'Bone Wind-Chime', 'Teapot of Second Steeping']) {
      for (const room of ROOMS.slice(0, 2)) expect(chipNameFit(name, room).cut, `${name} @ ${room}`).toBe(false);
    }
    expect(chipNameFit('Patient Water-Clock', 92).lines).toEqual(['Patient Water-', 'Clock']);
    expect(chipNameFit('Bone Wind-Chime', 140).lines).toEqual(['Bone Wind-Chime']);
  });
});
