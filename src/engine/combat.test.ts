import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canAttack,
  canBlock,
  couldBlock,
  getLegalActions,
  getSpiritView,
  IllegalActionError,
  validateAction,
  whoMustAct,
} from './index';
import type { BuildSpec, SpiritSpec } from './testkit';
import type { DuelState, PlayerId } from './index';
import { build, castCard, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);

/** Player attacks with the given spirits (from main1). */
function attack(s: DuelState, attackers: string[]): DuelState {
  s = applyAction(s, { type: 'goToCombat', player: s.active });
  return applyAction(s, { type: 'declareAttackers', player: s.active, attackers });
}

function setup(spec: BuildSpec): DuelState {
  return build({ ...spec, player: { deck: ['pebble', 'pebble'], ...spec.player }, enemy: { deck: ['pebble', 'pebble'], ...spec.enemy } });
}

describe('attacking', () => {
  it('summoning sickness: arrived spirits cannot attack unless swift', () => {
    let s = setup({ player: { hand: ['cinder_pup', 'spark_hare'], shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember'] } });
    s = castCard(s, 'cinder_pup');
    s = castCard(s, 'spark_hare');
    const pup = sp(s, 'player', 'cinder_pup');
    const hare = sp(s, 'player', 'spark_hare');
    expect(s.players.player.spirits.every((x) => x.arrivedThisTurn)).toBe(true);
    expect(canAttack(s, pup)).toBe(false);
    expect(canAttack(s, hare)).toBe(true);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(validateAction(s, { type: 'declareAttackers', player: 'player', attackers: [pup] })).not.toBeNull();
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [hare] });
    expect(s.players.enemy.life).toBe(18); // no blockers -> resolved immediately
    expect(s.phase).toBe('main2');
    // Next own turn the pup can attack.
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(canAttack(s, pup)).toBe(false); // not the active player
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.spirits.every((x) => !x.arrivedThisTurn)).toBe(true);
    expect(canAttack(s, pup)).toBe(true);
  });

  it('rooted and exhausted spirits cannot attack', () => {
    const s = setup({ player: { spirits: ['stone_wall', { defId: 'cinder_pup', exhausted: true }, 'moss_bear'] } });
    expect(canAttack(s, sp(s, 'player', 'stone_wall'))).toBe(false);
    expect(canAttack(s, sp(s, 'player', 'cinder_pup'))).toBe(false);
    expect(canAttack(s, sp(s, 'player', 'moss_bear'))).toBe(true);
  });

  it('attacking exhausts unless vigil', () => {
    let s = setup({ player: { spirits: ['moss_bear', 'watch_owl'] } });
    s = attack(s, [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'watch_owl')]);
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear')).exhausted).toBe(true);
    expect(getSpiritView(s, sp(s, 'player', 'watch_owl')).exhausted).toBe(false);
    expect(s.players.enemy.life).toBe(15);
    expect(s.events.find((e) => e.type === 'attack')).toEqual({
      type: 'attack',
      player: 'player',
      attackers: [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'watch_owl')],
    });
  });

  it('declareAttackers([]) skips to main 2; goToCombat only from main 1', () => {
    let s = setup({ player: { spirits: ['moss_bear'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(s.phase).toBe('declareAttackers');
    expect(getLegalActions(s, 'player')).toEqual([{ type: 'declareAttackers', player: 'player', attackers: [] }]);
    expect(validateAction(s, { type: 'endTurn', player: 'player' })).not.toBeNull();
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [] });
    expect(s.phase).toBe('main2');
    expect(s.combat).toBeNull();
    expect(validateAction(s, { type: 'goToCombat', player: 'player' })).not.toBeNull();
    expect(getLegalActions(s, 'player').some((a) => a.type === 'goToCombat')).toBe(false);
  });

  it('rejects duplicate and enemy attackers', () => {
    let s = setup({ player: { spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup'] } });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    const bear = sp(s, 'player', 'moss_bear');
    expect(validateAction(s, { type: 'declareAttackers', player: 'player', attackers: [bear, bear] })).not.toBeNull();
    expect(validateAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'enemy', 'cinder_pup')] })).not.toBeNull();
    expect(validateAction(s, { type: 'declareAttackers', player: 'player', attackers: ['nope'] })).not.toBeNull();
    expect(() => applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [] })).toThrow(IllegalActionError);
  });
});

describe('blocking', () => {
  it('goes to declareBlockers when a block is possible; the defender acts', () => {
    let s = setup({ player: { spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup'] } });
    const bear = sp(s, 'player', 'moss_bear');
    const pup = sp(s, 'enemy', 'cinder_pup');
    s = attack(s, [bear]);
    expect(s.phase).toBe('declareBlockers');
    expect(whoMustAct(s)).toBe('enemy');
    expect(s.combat).toEqual({ attackers: [bear], blocks: {}, blocked: [], rake: {}, second: null });
    expect(canBlock(s, pup, bear)).toBe(true);
    expect(getLegalActions(s, 'enemy')).toEqual([{ type: 'declareBlockers', player: 'enemy', blocks: {} }]);
    expect(getLegalActions(s, 'player')).toEqual([]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [pup]: bear } });
    expect(s.phase).toBe('main2');
    expect(s.combat).toBeNull();
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(s.players.enemy.graveyard.map((c) => c.defId)).toEqual(['cinder_pup']);
    expect(getSpiritView(s, bear).damage).toBe(2);
    expect(s.players.enemy.life).toBe(20);
  });

  it('no blocks means the attackers hit the defending player', () => {
    let s = setup({ player: { spirits: ['moss_bear'] }, enemy: { spirits: ['cinder_pup'] } });
    s = attack(s, [sp(s, 'player', 'moss_bear')]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    expect(s.players.enemy.life).toBe(17);
    expect(s.events).toContainEqual({ type: 'damage', target: { kind: 'player', player: 'enemy' }, amount: 3, source: sp(s, 'player', 'moss_bear') });
  });

  it('auto-skips the block step when no block is possible', () => {
    // Only exhausted / non-drift blockers vs a drift attacker.
    let s = setup({ player: { spirits: ['mist_heron'] }, enemy: { spirits: ['moss_bear', { defId: 'tall_willow', exhausted: true }] } });
    s = attack(s, [sp(s, 'player', 'mist_heron')]);
    expect(s.phase).toBe('main2');
    expect(s.players.enemy.life).toBe(18);
  });

  it('drift can only be blocked by drift or canopy', () => {
    let s = setup({ player: { spirits: ['mist_heron', 'moss_bear'] }, enemy: { spirits: ['cinder_pup', 'tall_willow', 'mist_heron'] } });
    const heron = sp(s, 'player', 'mist_heron');
    const bear = sp(s, 'player', 'moss_bear');
    const [pup, willow, eheron] = [sp(s, 'enemy', 'cinder_pup'), sp(s, 'enemy', 'tall_willow'), sp(s, 'enemy', 'mist_heron')];
    expect(couldBlock(s, pup, heron)).toBe(false);
    expect(couldBlock(s, willow, heron)).toBe(true);
    expect(couldBlock(s, eheron, heron)).toBe(true);
    expect(couldBlock(s, pup, bear)).toBe(true);
    expect(canBlock(s, pup, bear)).toBe(false); // not in combat yet
    s = attack(s, [heron, bear]);
    expect(canBlock(s, pup, heron)).toBe(false);
    expect(canBlock(s, willow, heron)).toBe(true);
    expect(canBlock(s, eheron, heron)).toBe(true);
    expect(canBlock(s, pup, bear)).toBe(true);
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [pup]: heron } })).not.toBeNull();
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [willow]: heron, [pup]: bear } })).toBeNull();
  });

  it('enforces block limits and blocker legality', () => {
    let s = setup({
      player: { spirits: ['moss_bear', 'cinder_pup'] },
      enemy: { spirits: ['tall_willow', 'stone_wall', { defId: 'big_oak', exhausted: true }] },
    });
    const bear = sp(s, 'player', 'moss_bear');
    const pupP = sp(s, 'player', 'cinder_pup');
    const [willow, wall, oak] = [sp(s, 'enemy', 'tall_willow'), sp(s, 'enemy', 'stone_wall'), sp(s, 'enemy', 'big_oak')];
    s = attack(s, [bear]);
    // Two blockers on one attacker: a Thicket (R-K1).
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [willow]: bear, [wall]: bear } })).toBeNull();
    // Exhausted blocker.
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [oak]: bear } })).not.toBeNull();
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [willow]: bear, [oak]: bear } })).not.toBeNull();
    // Blocking a non-attacker / own spirit as blocker.
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [willow]: pupP } })).not.toBeNull();
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [pupP]: bear } })).not.toBeNull();
    // Rooted spirits can block.
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [wall]: bear } })).toBeNull();
    // Only the defender declares blocks.
    expect(validateAction(s, { type: 'declareBlockers', player: 'player', blocks: {} })).not.toBeNull();
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [wall]: bear } });
    expect(s.events).toContainEqual({ type: 'block', player: 'enemy', blocks: { [wall]: bear } });
    expect(getSpiritView(s, wall).damage).toBe(3);
    expect(s.players.enemy.life).toBe(20);
  });

  it('a blocker blocks at most one attacker (one key per blocker)', () => {
    let s = setup({ player: { spirits: ['moss_bear', 'cinder_pup'] }, enemy: { spirits: ['big_oak'] } });
    const [bear, pup] = [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'cinder_pup')];
    const oak = sp(s, 'enemy', 'big_oak');
    s = attack(s, [bear, pup]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [oak]: pup } });
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['moss_bear']);
    expect(getSpiritView(s, oak).damage).toBe(2);
  });
});

describe('combat damage keywords', () => {
  function blockedCombat(attacker: SpiritSpec, blocker: SpiritSpec, extra: BuildSpec = {}) {
    let s = setup({ ...extra, player: { spirits: [attacker], ...extra.player }, enemy: { spirits: [blocker], ...extra.enemy } });
    const a = s.players.player.spirits[0].uid;
    const b = s.players.enemy.spirits[0].uid;
    s = attack(s, [a]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [b]: a } });
    return { s, a, b };
  }

  it('overgrow sends excess damage to the defending player', () => {
    const { s } = blockedCombat('thorn_boar', 'tall_willow'); // 5 power vs 4 toughness
    expect(s.players.enemy.life).toBe(19);
    expect(s.players.enemy.spirits).toHaveLength(0);
  });

  it('overgrow accounts for damage already on the blocker', () => {
    const { s } = blockedCombat('thorn_boar', { defId: 'tall_willow', damage: 2 });
    expect(s.players.enemy.life).toBe(17);
  });

  it('overgrow with no excess deals nothing to the player', () => {
    const { s, b } = blockedCombat('thorn_boar', 'stone_wall'); // 5 vs 0/5
    expect(s.players.enemy.life).toBe(20);
    expect(s.players.enemy.spirits.find((x) => x.uid === b)).toBeUndefined();
  });

  it('venom + overgrow: 1 damage is lethal, the rest tramples over', () => {
    const { s } = blockedCombat('blight_vine', 'big_oak'); // 3 power venom overgrow vs 5/5
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(s.players.player.spirits).toHaveLength(0); // the oak's 5 damage kills the 3/3 vine
  });

  it('venom destroys any spirit it damages, both ways', () => {
    const { s } = blockedCombat('night_asp', 'big_oak');
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(s.players.player.spirits).toHaveLength(0);
    const r = blockedCombat('big_oak', 'night_asp');
    expect(r.s.players.player.spirits).toHaveLength(0);
    expect(r.s.players.enemy.spirits).toHaveLength(0);
  });

  it('venom with 0 power deals no damage and does not destroy', () => {
    const { s } = blockedCombat({ defId: 'night_asp', tempPower: -1 }, 'moss_bear');
    expect(s.players.enemy.spirits).toHaveLength(1);
    expect(s.players.enemy.spirits[0].damage).toBe(0);
  });

  it('lifebond heals its controller by the damage it deals (attacking or blocking)', () => {
    let s = setup({ player: { spirits: ['hearth_ram'], life: 10 } });
    s = attack(s, [sp(s, 'player', 'hearth_ram')]);
    expect(s.players.player.life).toBe(12);
    expect(s.players.enemy.life).toBe(18);
    const r = blockedCombat('big_oak', 'hearth_ram', { enemy: { life: 5 } });
    expect(r.s.players.enemy.life).toBe(7);
    expect(r.s.players.enemy.spirits).toHaveLength(0);
  });

  it('power floors at zero for damage', () => {
    let s = setup({ player: { spirits: [{ defId: 'moss_bear', tempPower: -5 }] } });
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear')).power).toBe(0);
    s = attack(s, [sp(s, 'player', 'moss_bear')]);
    expect(s.players.enemy.life).toBe(20);
  });
});

describe('combat triggers & ordering', () => {
  it('attack triggers resolve on declaration', () => {
    let s = setup({ player: { spirits: ['war_drum'] }, enemy: { spirits: ['cinder_pup'] } });
    const drum = sp(s, 'player', 'war_drum');
    s = attack(s, [drum]);
    expect(s.phase).toBe('declareBlockers');
    expect(getSpiritView(s, drum).power).toBe(3);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} });
    expect(s.players.enemy.life).toBe(17);
  });

  it('strike triggers fire only when damaging a player', () => {
    let s = setup({ player: { spirits: ['raid_fox'] } });
    s = attack(s, [sp(s, 'player', 'raid_fox')]);
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.player.life).toBe(21);
    const b = setup({ player: { spirits: ['raid_fox'] }, enemy: { spirits: ['big_oak'] } });
    let s2 = attack(b, [sp(b, 'player', 'raid_fox')]);
    s2 = applyAction(s2, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(b, 'enemy', 'big_oak')]: sp(b, 'player', 'raid_fox') } });
    expect(s2.players.enemy.life).toBe(20);
    expect(s2.players.player.life).toBe(20);
  });

  it('fall triggers resolve; self effects of a fallen spirit do nothing', () => {
    let s = setup({ player: { spirits: ['grave_moth'] }, enemy: { spirits: ['big_oak'] } });
    const moth = sp(s, 'player', 'grave_moth');
    s = attack(s, [moth]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'big_oak')]: moth } });
    expect(s.players.player.spirits).toHaveLength(0);
    expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['grave_moth']);
    expect(s.players.player.hand).toHaveLength(1); // drew a card
  });

  it('strike triggers resolve before fall triggers', () => {
    let s = setup({ player: { spirits: ['raid_fox', 'grave_moth'] }, enemy: { spirits: ['big_oak'] } });
    const fox = sp(s, 'player', 'raid_fox');
    const moth = sp(s, 'player', 'grave_moth');
    s = attack(s, [moth, fox]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'big_oak')]: moth } });
    const fell = s.events.findIndex((e) => e.type === 'spiritFell');
    const drain = s.events.findIndex((e) => e.type === 'lifeLoss');
    const draw = s.events.findIndex((e) => e.type === 'draw');
    expect(fell).toBeGreaterThanOrEqual(0);
    expect(drain).toBeGreaterThan(fell);
    expect(draw).toBeGreaterThan(drain);
  });

  it('fall triggers chain through state-based checks', () => {
    // Dusk Rat falls -> 1 damage to all spirits -> the other 1/1s fall too.
    let s = setup({ player: { spirits: ['dusk_rat', 'pebble'] }, enemy: { spirits: ['big_oak', 'sprout'] } });
    const rat = sp(s, 'player', 'dusk_rat');
    s = attack(s, [rat]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'big_oak')]: rat } });
    expect(s.players.player.spirits).toHaveLength(0);
    expect(s.players.enemy.spirits.map((x) => x.defId)).toEqual(['big_oak']);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
  });

  it('lethal combat ends the duel', () => {
    let s = setup({ player: { spirits: ['big_oak'] }, enemy: { life: 5 } });
    s = attack(s, [sp(s, 'player', 'big_oak')]);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('player');
    expect(s.events.at(-1)).toEqual({ type: 'gameOver', winner: 'player' });
    expect(whoMustAct(s)).toBeNull();
    expect(getLegalActions(s, 'player')).toEqual([]);
    expect(getLegalActions(s, 'enemy')).toEqual([]);
    expect(validateAction(s, { type: 'endTurn', player: 'player' })).not.toBeNull();
    expect(canAttack(s, sp(s, 'player', 'big_oak'))).toBe(false);
  });

  it('combat damage that kills the defender ends the duel before strike triggers resolve', () => {
    // Reckless Raider: on strike, deals 5 damage to its controller. The enemy is already dead.
    let s = setup({ player: { spirits: ['reckless_raider'], life: 3 }, enemy: { life: 2 } });
    s = attack(s, [sp(s, 'player', 'reckless_raider')]);
    expect(s.players.enemy.life).toBeLessThanOrEqual(0);
    expect(s.players.player.life).toBe(3);
    expect(s.winner).toBe('player');
    expect(s.phase).toBe('ended');
    // Mirror: the enemy attacks.
    let e = setup({ active: 'enemy', enemy: { spirits: ['reckless_raider'], life: 3 }, player: { life: 2 } });
    e = attack(e, [sp(e, 'enemy', 'reckless_raider')]);
    expect(e.winner).toBe('enemy');
    expect(e.players.enemy.life).toBe(3);
  });

  it('a strike trigger that kills its own controller still loses when the defender survives', () => {
    let s = setup({ player: { spirits: ['reckless_raider'], life: 3 }, enemy: { life: 10 } });
    s = attack(s, [sp(s, 'player', 'reckless_raider')]);
    expect(s.players.enemy.life).toBe(7);
    expect(s.winner).toBe('enemy');
  });

  it('a fall trigger cannot bring back a player who combat damage put at 0', () => {
    // Enemy at 2 chump-blocks the Bear with a Dusk Leech (fall: drain 1) while the Raid Fox hits for 2.
    let s = setup({ player: { spirits: ['moss_bear', 'raid_fox'] }, enemy: { life: 2, spirits: ['dusk_leech'] } });
    s = attack(s, [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'raid_fox')]);
    expect(whoMustAct(s)).toBe('enemy');
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'dusk_leech')]: sp(s, 'player', 'moss_bear') } });
    expect(s.winner).toBe('player');
    expect(s.players.enemy.life).toBeLessThanOrEqual(0);
    expect(s.players.player.life).toBe(20); // neither the drain nor the Fox's strike resolved
    expect(s.players.enemy.spirits).toHaveLength(0); // the blocker still fell
    expect(s.log.some((l) => l.text === "Enemy's Dusk Leech falls.")).toBe(true);
  });

  it("a lethal attack is not turned into a loss by the blocker's fall trigger", () => {
    // Player at 1 attacks for lethal; the enemy chumps with Fall Burner (fall: 1 damage to opponent).
    let s = setup({ player: { life: 1, spirits: ['moss_bear', 'cinder_pup'] }, enemy: { life: 2, spirits: ['fall_burner'] } });
    s = attack(s, [sp(s, 'player', 'moss_bear'), sp(s, 'player', 'cinder_pup')]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'fall_burner')]: sp(s, 'player', 'moss_bear') } });
    expect(s.winner).toBe('player');
    expect(s.players.player.life).toBe(1);
  });

  it('fall triggers after combat still resolve and can win the duel when nobody died to damage', () => {
    // Enemy at 1 blocks with Fall Burner; the player at 1 survives combat damage but the trigger kills them.
    let s = setup({ player: { life: 1, spirits: ['moss_bear'] }, enemy: { life: 5, spirits: ['fall_burner'] } });
    s = attack(s, [sp(s, 'player', 'moss_bear')]);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'fall_burner')]: sp(s, 'player', 'moss_bear') } });
    expect(s.players.player.life).toBe(0);
    expect(s.winner).toBe('enemy');
  });

  it('both players at 0 or less at the same check: the player loses', () => {
    const s = setup({ player: { life: 0 }, enemy: { life: -1 } });
    const after = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(after.winner).toBe('enemy');
    expect(after.phase).toBe('ended');
  });

  it('lifebond in the same combat can save the attacker side', () => {
    let s = setup({ player: { spirits: ['hearth_ram', 'reckless_raider'], life: 4 }, enemy: { life: 10 } });
    s = attack(s, [sp(s, 'player', 'hearth_ram'), sp(s, 'player', 'reckless_raider')]);
    // 4 + 2 (lifebond) - 5 (raider) = 1
    expect(s.players.player.life).toBe(1);
    expect(s.players.enemy.life).toBe(5);
    expect(s.phase).toBe('main2');
  });

  it('enemy turn combat works symmetrically', () => {
    let s = setup({ active: 'enemy', enemy: { spirits: ['moss_bear'] }, player: { spirits: ['cinder_pup'] } });
    const bear = sp(s, 'enemy', 'moss_bear');
    const pup = sp(s, 'player', 'cinder_pup');
    expect(canAttack(s, pup)).toBe(false);
    s = attack(s, [bear]);
    expect(whoMustAct(s)).toBe('player');
    s = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [pup]: bear } });
    expect(s.players.player.spirits).toHaveLength(0);
    expect(s.log.some((l) => l.text === "Enemy's Moss Bear attacks.")).toBe(true);
    expect(s.log.some((l) => l.text === "Your Cinder Pup blocks Enemy's Moss Bear.")).toBe(true);
  });
});
