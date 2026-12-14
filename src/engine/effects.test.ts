import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canAttack,
  getCastableCards,
  getCardDef,
  getLegalActions,
  getSpiritView,
  getSpiritViews,
  getValidTargets,
  needsTarget,
  validateAction,
} from './index';
import type { DuelState, PlayerId } from './index';
import type { BuildSpec } from './testkit';
import { build, castCard, playerRef, spiritRef, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const ALL_SHRINES = ['shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_ember', 'shrine_stone'];
const lots = [...ALL_SHRINES, ...ALL_SHRINES, ...ALL_SHRINES];

function setup(spec: BuildSpec): DuelState {
  return build({
    ...spec,
    player: { deck: ['pebble', 'pebble', 'pebble'], shrines: lots, ...spec.player },
    enemy: { deck: ['pebble', 'pebble', 'pebble'], shrines: lots, ...spec.enemy },
  });
}

describe('targeting', () => {
  it('needsTarget reflects the target spec', () => {
    expect(needsTarget(getCardDef('flare'))).toBe(true);
    expect(needsTarget(getCardDef('ember_imp'))).toBe(true);
    expect(needsTarget(getCardDef('insight'))).toBe(false);
    expect(needsTarget(getCardDef('moss_bear'))).toBe(false);
  });

  it('enumerates sides and kinds relative to the caster', () => {
    const s = setup({ player: { hand: ['flare', 'mend', 'peck'], spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup', 'big_oak'] } });
    const flare = getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'flare'));
    expect(flare).toHaveLength(5); // 2 enemy spirits + enemy + own spirit + you
    expect(flare).toContainEqual(playerRef('enemy'));
    expect(flare).toContainEqual(playerRef('player'));
    const mend = getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'mend'));
    expect(mend).toEqual([spiritRef(sp(s, 'player', 'moss_bear')), playerRef('player')]);
    // maxPower 2: only the 2-power pup.
    const peck = getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'peck'));
    expect(peck).toEqual([spiritRef(sp(s, 'enemy', 'cinder_pup'))]);
    expect(getValidTargets(s, 'player', 'nope')).toEqual([]);
    // From the enemy's point of view, 'enemy' means the player's things.
    const e = setup({ active: 'enemy', enemy: { hand: ['peck'] }, player: { spirits: ['cinder_pup', 'moss_bear'] } });
    expect(getValidTargets(e, 'enemy', uidIn(e, 'enemy', 'hand', 'peck'))).toEqual([spiritRef(sp(e, 'player', 'cinder_pup'))]);
  });

  it('maxPower uses current computed power', () => {
    const s = setup({ player: { hand: ['peck'] }, enemy: { spirits: ['cinder_pup', 'flame_herald'] } });
    // Herald pumps the Ember pup to 3 power; the herald itself is 1 power.
    const t = getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'peck'));
    expect(t).toEqual([spiritRef(sp(s, 'enemy', 'flame_herald'))]);
  });

  it('exhaustedOnly', () => {
    const s = setup({ player: { hand: ['snare'] }, enemy: { spirits: ['cinder_pup', { defId: 'moss_bear', exhausted: true }] } });
    const snare = uidIn(s, 'player', 'hand', 'snare');
    expect(getValidTargets(s, 'player', snare)).toEqual([spiritRef(sp(s, 'enemy', 'moss_bear'))]);
    expect(validateAction(s, { type: 'cast', player: 'player', uid: snare, target: spiritRef(sp(s, 'enemy', 'cinder_pup')) })).toMatch(/target/i);
    const after = castCard(s, 'snare', spiritRef(sp(s, 'enemy', 'moss_bear')));
    expect(after.players.enemy.spirits.map((x) => x.defId)).toEqual(['cinder_pup']);
    expect(after.players.enemy.graveyard.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(after.players.player.graveyard.map((x) => x.defId)).toEqual(['snare']);
  });

  it('a rite with no legal target cannot be cast', () => {
    const s = setup({ player: { hand: ['snare', 'peck'] }, enemy: { spirits: ['big_oak'] } });
    expect(getCastableCards(s, 'player')).toEqual([]);
    expect(validateAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'snare') })).toMatch(/target/i);
    expect(getLegalActions(s, 'player').filter((a) => a.type === 'cast')).toEqual([]);
  });

  it('a targeted card requires a valid target when one exists', () => {
    const s = setup({ player: { hand: ['flare', 'insight'] }, enemy: { spirits: ['cinder_pup'] } });
    const flare = uidIn(s, 'player', 'hand', 'flare');
    expect(validateAction(s, { type: 'cast', player: 'player', uid: flare })).toMatch(/target/i);
    expect(validateAction(s, { type: 'cast', player: 'player', uid: flare, target: spiritRef('nope') })).toMatch(/target/i);
    expect(
      validateAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'insight'), target: playerRef('enemy') }),
    ).toMatch(/no target/i);
    // One cast action per legal target.
    const casts = getLegalActions(s, 'player').filter((a) => a.type === 'cast' && a.uid === flare);
    expect(casts).toHaveLength(3); // enemy spirit, Enemy, you
    for (const a of getLegalActions(s, 'player')) expect(validateAction(s, a)).toBeNull();
  });

  it('a spirit with an arrival target can be cast without one only when none exists', () => {
    let s = setup({ player: { hand: ['bloom_mender', 'bloom_mender'] } });
    const m = uidIn(s, 'player', 'hand', 'bloom_mender');
    expect(validateAction(s, { type: 'cast', player: 'player', uid: m })).toBeNull();
    expect(getLegalActions(s, 'player').filter((a) => a.type === 'cast')).toEqual([
      { type: 'cast', player: 'player', uid: m },
      { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'bloom_mender', 1) },
    ]);
    s = castCard(s, 'bloom_mender');
    // WP-03 pin rewrite: the spirit arrives with a fresh uid (R-B4); read it from the battlefield.
    const m1 = sp(s, 'player', 'bloom_mender');
    expect(m1).not.toBe(m);
    expect(getSpiritView(s, m1).power).toBe(1); // arrival did nothing
    // Now a friendly spirit exists: the second mender must target it.
    const m2 = uidIn(s, 'player', 'hand', 'bloom_mender');
    expect(validateAction(s, { type: 'cast', player: 'player', uid: m2 })).toMatch(/target/i);
    s = castCard(s, 'bloom_mender', spiritRef(m1));
    expect(getSpiritView(s, m1)).toMatchObject({ power: 2, toughness: 3 });
  });

  it('a targeted arrival with no legal target does nothing at all (not even its untargeted effects)', () => {
    let s = setup({ player: { life: 10, hand: ['crown_reaper'], deck: ['pebble'], shrines: ['shrine_shade', 'shrine_shade'] } });
    s = castCard(s, 'crown_reaper');
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['crown_reaper']);
    expect(s.players.player.life).toBe(10);
    expect(s.players.player.hand).toHaveLength(0);
    expect(s.log.some((l) => /no target/.test(l.text))).toBe(true);
    // With a target, every effect resolves.
    let t = setup({
      player: { life: 10, hand: ['crown_reaper'], deck: ['pebble'], shrines: ['shrine_shade', 'shrine_shade'] },
      enemy: { spirits: ['moss_bear'] },
    });
    t = castCard(t, 'crown_reaper', spiritRef(sp(t, 'enemy', 'moss_bear')));
    expect(t.players.enemy.spirits).toHaveLength(0);
    expect(t.players.player.life).toBe(7);
    expect(t.players.player.hand).toHaveLength(1);
  });

  it('effects on a departed target do nothing; other effects still resolve', () => {
    let s = setup({ player: { hand: ['bolt_and_think'] }, enemy: { spirits: ['moss_bear'] } });
    const bear = sp(s, 'enemy', 'moss_bear');
    s = castCard(s, 'bolt_and_think', spiritRef(bear));
    expect(s.players.enemy.hand.map((c) => c.defId)).toEqual(['moss_bear']); // bounced
    expect(s.events.filter((e) => e.type === 'damage')).toEqual([]); // damage fizzled
    expect(s.players.player.hand).toHaveLength(1); // drew
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['bolt_and_think']);
  });
});

describe('effects', () => {
  it('damage to players and spirits', () => {
    let s = setup({ player: { hand: ['flare', 'flare'] }, enemy: { spirits: ['moss_bear'] } });
    s = castCard(s, 'flare', playerRef('enemy'));
    expect(s.players.enemy.life).toBe(17);
    expect(s.log.at(-1)!.text).toBe('Flare deals 3 damage to Enemy.');
    expect(s.log.some((l) => l.text === 'You cast Flare targeting Enemy.')).toBe(true);
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'moss_bear')));
    expect(s.players.enemy.spirits).toHaveLength(0);
    // WP-03 pin rewrite: the cast buds and unfurls in one action; the effect events keep their order (2.3).
    expect(s.events.map((e) => e.type)).toEqual(['cast', 'budAdded', 'passed', 'unfurled', 'damage', 'spiritFell']);
  });

  it('heal: players gain life uncapped; spirits lose damage', () => {
    let s = setup({ player: { hand: ['mend', 'heal_self', 'team_heal'], spirits: [{ defId: 'big_oak', damage: 3 }, { defId: 'moss_bear', damage: 2 }] } });
    s = castCard(s, 'heal_self');
    expect(s.players.player.life).toBe(23);
    expect(s.players.player.maxLife).toBe(20);
    s = castCard(s, 'mend', spiritRef(sp(s, 'player', 'big_oak')));
    expect(getSpiritView(s, sp(s, 'player', 'big_oak')).damage).toBe(0);
    s = castCard(s, 'team_heal');
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear')).damage).toBe(0);
  });

  it('draw', () => {
    let s = setup({ player: { hand: ['insight'] } });
    s = castCard(s, 'insight');
    expect(s.players.player.hand).toHaveLength(2);
    expect(s.players.player.deck).toHaveLength(1);
    expect(s.events).toContainEqual({ type: 'draw', player: 'player', count: 2 });
  });

  it('discard: the opponent discards at random', () => {
    let s = setup({ player: { hand: ['whisper', 'whisper'] }, enemy: { hand: ['moss_bear', 'flare', 'insight'] } });
    s = castCard(s, 'whisper');
    expect(s.players.enemy.hand).toHaveLength(1);
    expect(s.players.enemy.graveyard).toHaveLength(2);
    expect(s.events.filter((e) => e.type === 'discard')).toHaveLength(2);
    s = castCard(s, 'whisper');
    expect(s.players.enemy.hand).toHaveLength(0);
    expect(s.players.enemy.graveyard).toHaveLength(3);
    // Random choice varies with the seed.
    const picks = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      const r = castCard(setup({ seed, player: { hand: ['whisper'] }, enemy: { hand: ['moss_bear', 'flare', 'insight', 'pebble'] } }), 'whisper');
      picks.add(r.players.enemy.hand.map((c) => c.defId).sort().join());
    }
    expect(picks.size).toBeGreaterThan(2);
  });

  it('buff this turn vs permanent; temporary buffs expire at end of turn', () => {
    let s = setup({ player: { hand: ['surge'], spirits: ['moss_bear'] } });
    const bear = sp(s, 'player', 'moss_bear');
    s = castCard(s, 'surge', spiritRef(bear));
    expect(getSpiritView(s, bear)).toMatchObject({ power: 5, toughness: 5 });
    expect(s.events).toContainEqual({ type: 'buff', uid: bear, power: 2, toughness: 2 });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(getSpiritView(s, bear)).toMatchObject({ power: 3, toughness: 3 });
    // Permanent buff via an arrival trigger stays.
    let p = setup({ player: { hand: ['bloom_mender'], spirits: ['moss_bear'] } });
    p = castCard(p, 'bloom_mender', spiritRef(sp(p, 'player', 'moss_bear')));
    p = applyAction(p, { type: 'endTurn', player: 'player' });
    expect(getSpiritView(p, sp(p, 'player', 'moss_bear'))).toMatchObject({ power: 4, toughness: 4 });
  });

  it('negative toughness buffs make spirits fall', () => {
    let s = setup({ player: { hand: ['wither'] }, enemy: { spirits: ['cinder_pup', 'moss_bear', 'night_asp'] } });
    s = castCard(s, 'wither');
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(getSpiritView(s, sp(s, 'enemy', 'moss_bear')).toughness).toBe(1);
  });

  it('grantKeyword: permanent and this turn', () => {
    let s = setup({ player: { hand: ['wings', 'haste', 'cinder_pup'], spirits: ['moss_bear'] } });
    const bear = sp(s, 'player', 'moss_bear');
    s = castCard(s, 'wings', spiritRef(bear));
    expect(getSpiritView(s, bear).keywords).toEqual(['drift']);
    s = castCard(s, 'cinder_pup');
    const pup = sp(s, 'player', 'cinder_pup');
    expect(canAttack(s, pup)).toBe(false);
    s = castCard(s, 'haste');
    expect(getSpiritView(s, pup).keywords).toEqual(['swift']);
    expect(getSpiritView(s, bear).keywords).toEqual(['drift', 'swift']);
    expect(canAttack(s, pup)).toBe(true);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(getSpiritView(s, pup).keywords).toEqual([]);
    expect(getSpiritView(s, bear).keywords).toEqual(['drift']);
  });

  it('destroy: all enemy spirits, fall triggers, tokens vanish', () => {
    let s = setup({ player: { hand: ['purge'] }, enemy: { hand: [], spirits: ['fall_burner', 'sprout', { defId: 'sprout', isToken: true }] } });
    s = castCard(s, 'purge');
    expect(s.players.enemy.spirits).toHaveLength(0);
    // The non-token 'sprout' card (built as a card here) goes to the pile; the token vanishes.
    expect(s.players.enemy.graveyard.map((c) => c.defId)).toEqual(['fall_burner', 'sprout']);
    expect(s.players.player.life).toBe(19); // Fall Burner's fall trigger
    expect(s.events.filter((e) => e.type === 'spiritFell')).toHaveLength(3);
  });

  it('bounce returns a card to its owner hand; modifiers are lost', () => {
    let s = setup({
      player: { hand: ['ebb', 'ebb'], spirits: [{ defId: 'moss_bear', permPower: 2, permKeywords: ['venom'], damage: 1 }] },
      enemy: { spirits: [{ defId: 'sprout', isToken: true }] },
    });
    const bear = sp(s, 'player', 'moss_bear');
    s = castCard(s, 'ebb', spiritRef(bear));
    expect(s.players.player.spirits).toHaveLength(0);
    expect(s.players.player.hand.find((c) => c.uid === bear)).toEqual({ uid: bear, defId: 'moss_bear', owner: 'player' });
    expect(s.events).toContainEqual({ type: 'bounced', uid: bear, defId: 'moss_bear', owner: 'player' });
    s = castCard(s, 'moss_bear');
    // WP-03 pin rewrite: re-cast, it is a new object with a fresh uid (R-B4).
    const again = sp(s, 'player', 'moss_bear');
    expect(again).not.toBe(bear);
    expect(getSpiritView(s, again)).toMatchObject({ power: 3, toughness: 3, damage: 0, keywords: [], arrivedThisTurn: true });
    // Tokens vanish.
    const tok = s.players.enemy.spirits[0].uid;
    s = castCard(s, 'ebb', spiritRef(tok));
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(s.players.enemy.hand).toHaveLength(0);
    expect(s.players.enemy.graveyard).toHaveLength(0);
  });

  it('exhaust', () => {
    let s = setup({ player: { hand: ['chill'] }, enemy: { spirits: ['moss_bear'] } });
    s = castCard(s, 'chill', spiritRef(sp(s, 'enemy', 'moss_bear')));
    expect(s.players.enemy.spirits[0].exhausted).toBe(true);
  });

  it('summon creates tokens that arrived this turn; dead tokens vanish', () => {
    let s = setup({ player: { hand: ['gather', 'ripple'] } });
    s = castCard(s, 'gather');
    const toks = s.players.player.spirits;
    expect(toks).toHaveLength(3);
    expect(toks.every((t) => t.isToken && t.arrivedThisTurn && t.defId === 'sprout' && t.owner === 'player')).toBe(true);
    expect(new Set(toks.map((t) => t.uid)).size).toBe(3);
    expect(canAttack(s, toks[0].uid)).toBe(false);
    s = castCard(s, 'ripple');
    expect(s.players.player.spirits).toHaveLength(0);
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['gather', 'ripple']);
  });

  it('summon via an arrival trigger', () => {
    let s = setup({ player: { hand: ['sprout_caller'] } });
    s = castCard(s, 'sprout_caller');
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['sprout_caller', 'sprout', 'sprout']);
  });

  it('drain and loseLife', () => {
    let s = setup({ player: { hand: ['siphon', 'pact'] } });
    s = castCard(s, 'siphon');
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.life).toBe(22);
    s = castCard(s, 'pact');
    expect(s.players.player.life).toBe(20);
    expect(s.players.player.hand).toHaveLength(2);
    expect(s.events).toContainEqual({ type: 'lifeLoss', player: 'player', amount: 2 });
  });

  it('loseLife can end the duel (you lose)', () => {
    const s = castCard(setup({ player: { hand: ['pact'], life: 2 } }), 'pact');
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('enemy');
    expect(s.players.player.hand).toHaveLength(0); // the draw after the loss never happens
  });

  it('rampShrine prefers the element the hand needs; respects exhausted; nothing if none', () => {
    let s = setup({ player: { hand: ['grow', 'mist_heron', 'insight'], deck: ['pebble', 'shrine_ember', 'shrine_tide', 'shrine_bloom'], shrines: ['shrine_bloom'] } });
    s = castCard(s, 'grow');
    const last = s.players.player.shrines.at(-1)!;
    expect(last.defId).toBe('shrine_tide');
    expect(last.exhausted).toBe(false);
    expect(s.players.player.deck.map((c) => c.defId)).toEqual(['pebble', 'shrine_ember', 'shrine_bloom']);
    let t = setup({ player: { hand: ['grow_slow'], deck: ['shrine_ember'], shrines: ['shrine_bloom'] } });
    t = castCard(t, 'grow_slow');
    expect(t.players.player.shrines.at(-1)).toMatchObject({ defId: 'shrine_ember', exhausted: true });
    let u = setup({ player: { hand: ['grow'], deck: ['pebble'], shrines: ['shrine_bloom'] } });
    u = castCard(u, 'grow');
    expect(u.players.player.shrines).toHaveLength(1);
    expect(u.players.player.deck).toHaveLength(1);
  });

  it('recall returns a random spirit card from the Fallen pile', () => {
    let s = setup({ player: { hand: ['exhume', 'exhume'], graveyard: ['flare', 'moss_bear', 'insight'] } });
    s = castCard(s, 'exhume');
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['exhume', 'moss_bear']);
    expect(s.events).toContainEqual({ type: 'recall', player: 'player', defId: 'moss_bear' });
    s = castCard(s, 'exhume'); // no spirits left: nothing happens
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['moss_bear']);
  });

  it('allSpirits, randomEnemySpirit', () => {
    let s = setup({ player: { hand: ['ripple', 'scatter', 'scatter'], spirits: ['pebble', 'moss_bear'] }, enemy: { spirits: ['sprout', 'cinder_pup'] } });
    s = castCard(s, 'ripple');
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['cinder_pup']);
    s = castCard(s, 'scatter');
    expect(s.players.enemy.spirits).toHaveLength(0);
    s = castCard(s, 'scatter'); // no enemy spirits: nothing
    expect(s.events.filter((e) => e.type === 'damage')).toEqual([]);
    expect(s.players.player.spirits).toHaveLength(1);
  });

  it('allFriendlySpirits and otherFriendlySpirits', () => {
    let s = setup({ player: { hand: ['rally', 'war_chief'], spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup'] } });
    s = castCard(s, 'rally');
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear')).power).toBe(4);
    expect(getSpiritView(s, sp(s, 'enemy', 'cinder_pup')).power).toBe(2);
    s = castCard(s, 'war_chief');
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear')).power).toBe(5);
    expect(getSpiritView(s, sp(s, 'player', 'war_chief')).power).toBe(1);
  });
});

describe('triggers', () => {
  it('arrive with a target', () => {
    let s = setup({ player: { hand: ['ember_imp', 'ember_imp'] }, enemy: { spirits: ['cinder_pup'] } });
    s = castCard(s, 'ember_imp', spiritRef(sp(s, 'enemy', 'cinder_pup')));
    expect(s.players.enemy.spirits).toHaveLength(0);
    s = castCard(s, 'ember_imp', playerRef('enemy'));
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.spirits).toHaveLength(2);
  });

  it('arrive without a target', () => {
    let s = setup({ player: { hand: ['pond_sage'] } });
    s = castCard(s, 'pond_sage');
    expect(s.players.player.hand).toHaveLength(1);
  });

  it('dawn triggers at the start of their controller turn only', () => {
    let s = setup({ player: { spirits: ['dawn_lily'], life: 10 }, enemy: { spirits: ['dawn_lily'], life: 10 } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.enemy.life).toBe(11);
    expect(s.players.player.life).toBe(10);
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.life).toBe(11);
  });

  it('fall triggers from rite destruction resolve after the rite', () => {
    let s = setup({ player: { hand: ['flare'] }, enemy: { spirits: ['fall_burner'] } });
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'fall_burner')));
    expect(s.players.player.life).toBe(19);
  });

  it('dawn trigger can end the duel before the draw', () => {
    let s = setup({ enemy: { spirits: ['self_burner'], life: 3 } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('player');
    expect(s.players.enemy.hand).toHaveLength(0);
  });
});

describe('anthems & relics', () => {
  it('anthems buff other friendly spirits matching the element', () => {
    const s = setup({
      player: { spirits: ['flame_herald', 'cinder_pup', 'moss_bear', 'twin_flame', { defId: 'ember_mote', isToken: true }] },
      enemy: { spirits: ['cinder_pup'] },
    });
    const v = getSpiritViews(s, 'player');
    expect(v.map((x) => [x.defId, x.power, x.toughness])).toEqual([
      ['flame_herald', 1, 1],
      ['cinder_pup', 3, 3],
      ['moss_bear', 3, 3],
      ['twin_flame', 3, 3],
      ['ember_mote', 2, 2],
    ]);
    expect(getSpiritView(s, sp(s, 'enemy', 'cinder_pup')).power).toBe(2);
  });

  it('element-less anthems apply to all other friendly spirits; anthems stack', () => {
    const s = setup({ player: { spirits: ['banner_stone', 'banner_stone', 'moss_bear'] } });
    expect(getSpiritViews(s, 'player').map((x) => x.power)).toEqual([2, 2, 5]);
  });

  it('losing an anthem source can make damaged spirits fall', () => {
    let s = setup({ player: { hand: ['flare'] }, enemy: { spirits: ['frail_banner', { defId: 'sprout', damage: 1, isToken: true }] } });
    expect(getSpiritView(s, s.players.enemy.spirits[1].uid).toughness).toBe(2);
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'frail_banner')));
    expect(s.players.enemy.spirits).toHaveLength(0);
  });

  it('relic elementAnthem (with and without element)', () => {
    const s = setup({
      player: { relics: ['ember_anthem', 'all_anthem'], spirits: ['cinder_pup', 'moss_bear', { defId: 'ember_mote', isToken: true }] },
      enemy: { spirits: ['cinder_pup'] },
    });
    expect(getSpiritViews(s, 'player').map((x) => [x.power, x.toughness])).toEqual([
      [3, 3],
      [3, 4],
      [2, 2],
    ]);
    expect(getSpiritView(s, sp(s, 'enemy', 'cinder_pup'))).toMatchObject({ power: 2, toughness: 2 });
  });

  it('firstSpiritBuff applies only to the first spirit cast', () => {
    let s = setup({ player: { relics: ['first_buff'], hand: ['gather', 'cinder_pup', 'moss_bear'] } });
    s = castCard(s, 'gather'); // tokens don't count
    s = castCard(s, 'cinder_pup');
    s = castCard(s, 'moss_bear');
    expect(getSpiritView(s, sp(s, 'player', 'cinder_pup'))).toMatchObject({ power: 3, toughness: 3 });
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear'))).toMatchObject({ power: 3, toughness: 3 });
    expect(getSpiritView(s, sp(s, 'player', 'sprout'))).toMatchObject({ power: 1, toughness: 1 });
    expect(s.players.player.hasCastSpirit).toBe(true);
    // It is permanent.
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(getSpiritView(s, sp(s, 'player', 'cinder_pup')).power).toBe(3);
  });

  it('effectDamageBonus boosts rite and ability damage, not combat', () => {
    let s = setup({ player: { relics: ['dmg_bonus'], hand: ['flare', 'ember_imp', 'ripple'], spirits: ['moss_bear'] }, enemy: { spirits: ['big_oak', 'pebble'] } });
    s = castCard(s, 'flare', playerRef('enemy'));
    expect(s.players.enemy.life).toBe(16);
    s = castCard(s, 'ember_imp', playerRef('enemy'));
    expect(s.players.enemy.life).toBe(13);
    s = castCard(s, 'ripple'); // 2 to every spirit
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['big_oak']);
    expect(getSpiritView(s, sp(s, 'enemy', 'big_oak')).damage).toBe(2);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'moss_bear')] });
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    expect(s.players.enemy.life).toBe(10);
  });

  it('dawnHeal heals at each of your dawns', () => {
    let s = setup({ player: { relics: ['dawn_heal'], life: 10 }, enemy: { relics: [] } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(s.players.player.life).toBe(10);
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.life).toBe(11);
  });

  it('extraDraw draws an extra card on turns that are multiples of every', () => {
    let s = setup({ player: { relics: ['extra_draw2'], turnsTaken: 1, deck: Array(10).fill('pebble') } });
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }); // player's 2nd turn
    expect(s.players.player.turnsTaken).toBe(2);
    expect(s.players.player.hand).toHaveLength(2);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }); // 3rd turn
    expect(s.players.player.hand).toHaveLength(3);
  });
});
