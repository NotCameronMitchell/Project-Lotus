/**
 * Offerings (sacrifice) are a cost (CB-06 / MECH-05): real cards, real database.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { getCastableCards, validateAction } from './index';
import { build, castCard, playerRef, spiritRef, uidIn } from './testkit';

beforeAll(() => initGameDb());

const shade = ['shrine_shade', 'shrine_shade', 'shrine_shade', 'shrine_shade'];
const ember = ['shrine_ember', 'shrine_ember', 'shrine_ember', 'shrine_ember'];

describe('offering up a spirit is a cost', () => {
  it('Moongate Bargain is not a free kill on an empty board', () => {
    const s = build({ player: { hand: ['sh_moongate_bargain'], shrines: shade }, enemy: { spirits: ['elder_monolith'] } });
    expect(getCastableCards(s, 'player')).toEqual([]);
    const uid = uidIn(s, 'player', 'hand', 'sh_moongate_bargain');
    const target = spiritRef(uidIn(s, 'enemy', 'spirits', 'elder_monolith'));
    expect(validateAction(s, { type: 'cast', player: 'player', uid, target })).toBe('You have no spirit to offer up.');
    // With a spirit to offer it works: the spirit falls, the target is destroyed.
    let t = build({ player: { hand: ['sh_moongate_bargain'], shrines: shade, spirits: ['fernback_elk'] }, enemy: { spirits: ['elder_monolith'] } });
    t = castCard(t, 'sh_moongate_bargain', spiritRef(uidIn(t, 'enemy', 'spirits', 'elder_monolith')));
    expect(t.players.player.spirits).toEqual([]);
    expect(t.players.enemy.spirits).toEqual([]);
  });

  it('Feed the Bonfire and Crimson Offering need a spirit too', () => {
    const s = build({ player: { hand: ['em_feed_the_bonfire'], shrines: ember } });
    expect(getCastableCards(s, 'player')).toEqual([]);
    const c = build({ player: { hand: ['sh_crimson_offering'], shrines: shade } });
    expect(getCastableCards(c, 'player')).toEqual([]);
    let ok = build({ player: { hand: ['em_feed_the_bonfire'], shrines: ember, spirits: ['fernback_elk'] } });
    ok = castCard(ok, 'em_feed_the_bonfire', playerRef('enemy'));
    expect(ok.players.enemy.life).toBe(16);
  });

  it('a spirit whose arrival offers up another does nothing more when there is none', () => {
    let s = build({ player: { hand: ['sh_pale_lantern_drinker'], shrines: shade, deck: ['shrine_shade', 'shrine_shade', 'shrine_shade'] } });
    s = castCard(s, 'sh_pale_lantern_drinker');
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['sh_pale_lantern_drinker']);
    expect(s.players.player.hand).toHaveLength(0); // no free "draw two"
  });
});
