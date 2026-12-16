import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import { logActor, logSegments } from './Sheets';

beforeAll(() => initGameDb());

describe('FC-10 log card chips and actor icons', () => {
  it('splits a line around the card names it mentions', () => {
    const segs = logSegments('Old Ruo casts Cinder Arrow at Mistveil Swan.');
    expect(segs.map((s) => s.text)).toEqual(['Old Ruo casts ', 'Cinder Arrow', ' at ', 'Mistveil Swan', '.']);
    expect(segs[1].defId).toBe('cinder_arrow');
    expect(segs[3].defId).toBe('mistveil_swan');
    expect(segs.map((s) => s.text).join('')).toBe('Old Ruo casts Cinder Arrow at Mistveil Swan.');
  });

  it('chips a name before a possessive', () => {
    const segs = logSegments("Pillar Sage's ability buds.");
    expect(segs.map((s) => s.text)).toEqual(['Pillar Sage', "'s ability buds."]);
    expect(segs[0].defId).toBe('pillar_sage');
  });

  it('leaves a line without card names as one text segment', () => {
    expect(logSegments('Turn 3 begins.')).toEqual([{ text: 'Turn 3 begins.' }]);
  });

  it('names the actor from the line start', () => {
    expect(logActor('You stake 2: Cinder Arrow keeps budding.')).toBe('player');
    expect(logActor("Enemy's Mistveil Swan attacks.")).toBe('enemy');
    expect(logActor('Hands and Fallen piles reshuffled.')).toBeNull();
  });
});
