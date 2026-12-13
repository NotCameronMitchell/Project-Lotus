/** Duel setup, turn flow, action validation/application and legal-action enumeration. */
import { cloneState } from './clone';
import { canAttack, canBlock, doDeclareAttackers, doDeclareBlockers, newCombat, resolveCombatDamage } from './combat';
import { getCardDef, getRelicDef, tryGetCardDef } from './db';
import { IllegalActionError } from './errors';
import { canPayCost, planPlayerPayment } from './payment';
import {
  checkGameOver,
  Ctx,
  does,
  drawCards,
  endDuel,
  gainLife,
  hasTrigger,
  mostNeededElement,
  moveTop,
  newSpirit,
  processPending,
  queueAllyArrive,
  queueRiteCast,
  queueWatchers,
  refLabel,
  resolveEffects,
  runStateChecks,
  settle,
  summonToken,
} from './resolve';
import { opponentOf, TURN_CAP } from './types';
import type {
  Action,
  ApplyOptions,
  CardDef,
  CardInstance,
  DuelConfig,
  DuelState,
  PlayerId,
  PlayerState,
  TargetRef,
  TargetSpec,
} from './types';
import { currentPower, hasKeyword, relicEffects } from './views';

const MAX_MULLIGANS = 3;
const OPENING_HAND = 7;

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Who acts now (plan R-P1): the player in mulligan, nobody once the duel ended;
 * otherwise the player of the head choice while a choice is open (R-P10), else the
 * player holding the say (`priority`), else the phase actor of a free step: the
 * active player in main1, main2 and declareAttackers, the defender in declareBlockers.
 */
export function whoMustAct(state: DuelState): PlayerId | null {
  if (state.phase === 'mulligan') return 'player';
  if (state.phase === 'ended') return null;
  const choice = state.choices[0];
  if (choice) return choice.player;
  if (state.priority !== null) return state.priority;
  switch (state.phase) {
    case 'main1':
    case 'main2':
    case 'declareAttackers':
    case 'brink':
      return state.active;
    case 'declareBlockers':
    case 'rustle':
    case 'dusk':
      return opponentOf(state.active);
  }
}

/**
 * Nothing holds play: no choice is open, nobody holds the say and nothing is budding.
 * Only then can Handsown cards, shrines and step actions be used (plan R-S1, R-P7).
 */
const quiet = (state: DuelState): boolean =>
  state.choices.length === 0 && state.priority === null && state.bud.length === 0;

/**
 * True if casting this card requires choosing a target (a spirit or talisman may
 * skip it when no legal target exists).
 */
export function needsTarget(def: CardDef): boolean {
  return def.target !== undefined && (def.type === 'rite' || def.type === 'spirit' || def.type === 'talisman');
}

/**
 * Legal targets for a target spec from `player`'s point of view. Spirits with
 * Veiled can't be chosen by their controller's opponent.
 */
export function targetsForSpec(state: DuelState, player: PlayerId, spec: TargetSpec): TargetRef[] {
  const out: TargetRef[] = [];
  const opp = opponentOf(player);
  const sides: PlayerId[] = spec.side === 'enemy' ? [opp] : spec.side === 'friendly' ? [player] : [opp, player];
  const spirits = spec.kinds.includes('spirit');
  const players = spec.kinds.includes('player');
  for (const side of sides) {
    if (spirits) {
      for (const s of state.players[side].spirits) {
        if (spec.exhaustedOnly && !s.exhausted) continue;
        if (spec.maxPower !== undefined && currentPower(state, s) > spec.maxPower) continue;
        if (side !== player && hasKeyword(s, getCardDef(s.defId), 'ward')) continue;
        out.push({ kind: 'spirit', uid: s.uid });
      }
    }
    if (players) out.push({ kind: 'player', player: side });
  }
  return out;
}

export const sameRef = (a: TargetRef, b: TargetRef): boolean => {
  switch (a.kind) {
    case 'player':
      return b.kind === 'player' && a.player === b.player;
    case 'spirit':
      return b.kind === 'spirit' && a.uid === b.uid;
    case 'bud':
      return b.kind === 'bud' && a.id === b.id;
  }
};

function handCard(state: DuelState, player: PlayerId, uid: string): CardInstance | undefined {
  for (const c of state.players[player].hand) if (c.uid === uid) return c;
  return undefined;
}

const isMain = (state: DuelState): boolean => state.phase === 'main1' || state.phase === 'main2';

export function getValidTargets(state: DuelState, player: PlayerId, cardUid: string): TargetRef[] {
  const c = handCard(state, player, cardUid);
  if (!c) return [];
  const def = getCardDef(c.defId);
  if (!def.target || def.type === 'shrine') return [];
  return targetsForSpec(state, player, def.target);
}

/**
 * Spirits a rite must offer up (its sacrifice effects): an offering is a cost, so
 * the rite can only be cast while you control at least that many spirits.
 */
export function riteOfferCount(def: CardDef): number {
  if (def.type !== 'rite') return 0;
  let n = 0;
  for (const e of def.effects ?? []) if (e.kind === 'sacrifice') n += Math.max(0, e.count);
  return n;
}

export function getCastableCards(state: DuelState, player: PlayerId): string[] {
  if (!isMain(state) || state.active !== player || !quiet(state)) return [];
  const out: string[] = [];
  for (const c of state.players[player].hand) {
    const def = getCardDef(c.defId);
    if (def.type === 'shrine') continue;
    if (!canPayCost(state, player, def.cost)) continue;
    if (def.type === 'rite' && def.target && targetsForSpec(state, player, def.target).length === 0) continue;
    if (state.players[player].spirits.length < riteOfferCount(def)) continue;
    out.push(c.uid);
  }
  return out;
}

export function getPlayableShrines(state: DuelState, player: PlayerId): string[] {
  if (!isMain(state) || state.active !== player || !quiet(state)) return [];
  const ps = state.players[player];
  if (ps.shrinePlayedThisTurn) return [];
  const out: string[] = [];
  for (const c of ps.hand) if (getCardDef(c.defId).type === 'shrine') out.push(c.uid);
  return out;
}

export function getLegalActions(state: DuelState, player: PlayerId): Action[] {
  if (state.phase === 'ended' || whoMustAct(state) !== player) return [];
  // WP-01 stubs (WP-03 replaces them): no choice ever opens yet, so no answer is listed;
  // with the say, `pass` is the only action (no Windsown card or Spur exists yet), and it is last.
  if (state.choices.length > 0) return [];
  if (state.priority !== null) return [{ type: 'pass', player }];
  switch (state.phase) {
    case 'mulligan': {
      const out: Action[] = [{ type: 'keepHand', player }];
      if (state.players.player.mulligans < MAX_MULLIGANS) out.push({ type: 'mulligan', player });
      return out;
    }
    case 'main1':
    case 'main2': {
      const out: Action[] = [];
      for (const uid of getPlayableShrines(state, player)) out.push({ type: 'playShrine', player, uid });
      for (const uid of getCastableCards(state, player)) {
        const def = getCardDef(handCard(state, player, uid)!.defId);
        if (def.target) {
          const targets = targetsForSpec(state, player, def.target);
          if (targets.length === 0) out.push({ type: 'cast', player, uid });
          else for (const target of targets) out.push({ type: 'cast', player, uid, target });
        } else {
          out.push({ type: 'cast', player, uid });
        }
      }
      if (state.phase === 'main1') out.push({ type: 'goToCombat', player });
      out.push({ type: 'endTurn', player });
      return out;
    }
    case 'declareAttackers':
      return state.bud.length === 0 ? [{ type: 'declareAttackers', player, attackers: [] }] : [];
    case 'declareBlockers':
      return state.bud.length === 0 ? [{ type: 'declareBlockers', player, blocks: {} }] : [];
    case 'rustle':
    case 'brink':
    case 'dusk':
      // A window is left only by passing, and its say is always held by someone.
      return [];
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** Player-facing reasons shared with the UI (plan 5.9). */
export const REASONS = {
  chooseFirst: 'Choose first.',
  budFirst: 'Let everything budding unfurl first.',
  handsown: 'Handsown rites wait for your main phase, with nothing budding.',
  mainOnly: 'This waits for your main phase, with nothing budding.',
  nothingToUnfurl: 'Nothing is budding and no window is open.',
  nothingToChoose: 'There is nothing to choose.',
  notYet: 'Not available yet.',
} as const;

const ANSWERS: ReadonlySet<Action['type']> = new Set(['orderTriggers', 'aim', 'stake']);
const ANSWER_OF: Record<'order' | 'aim' | 'stake', Action['type']> = { order: 'orderTriggers', aim: 'aim', stake: 'stake' };

export function validateAction(state: DuelState, action: Action): string | null {
  if (!action || typeof action !== 'object') return 'Malformed action.';
  if (state.phase === 'ended') return 'The duel is over.';
  const actor = whoMustAct(state);
  if (action.player !== actor) return 'It is not your turn to act.';
  const p = action.player;
  // A choice holds play: only its answer is legal (plan R-P10). WP-01 stub: no choice ever
  // opens yet, and answers are rejected until WP-03's answerChoice exists.
  const choice = state.choices[0];
  if (choice) return action.type === ANSWER_OF[choice.kind] ? REASONS.notYet : REASONS.chooseFirst;
  if (ANSWERS.has(action.type)) return REASONS.nothingToChoose;
  if (action.type === 'pass') return state.priority === p ? null : REASONS.nothingToUnfurl;
  if (action.type === 'spur' || action.type === 'rake') return REASONS.notYet;
  // With the say (something budding, or a window), nothing else is possible before WP-03:
  // no Windsown card or Spur exists yet, and step actions need a quiet Bud (R-P7).
  if (!quiet(state) && state.phase !== 'mulligan') {
    if (action.type === 'cast') {
      const c = handCard(state, p, action.uid);
      return c && getCardDef(c.defId).type === 'rite' ? REASONS.handsown : REASONS.mainOnly;
    }
    return REASONS.budFirst;
  }
  switch (action.type) {
    case 'keepHand':
      return state.phase === 'mulligan' ? null : 'You can only keep your hand before the first turn.';
    case 'mulligan':
      if (state.phase !== 'mulligan') return 'You can only mulligan before the first turn.';
      if (state.players.player.mulligans >= MAX_MULLIGANS) return 'No mulligans left.';
      return null;
    case 'playShrine': {
      if (!isMain(state)) return 'Shrines can only be played in your main phase.';
      const c = handCard(state, p, action.uid);
      if (!c) return 'That card is not in your hand.';
      if (getCardDef(c.defId).type !== 'shrine') return 'That card is not a shrine.';
      if (state.players[p].shrinePlayedThisTurn) return 'You already played a shrine this turn.';
      return null;
    }
    case 'cast': {
      if (!isMain(state)) return 'Cards can only be cast in your main phase.';
      const c = handCard(state, p, action.uid);
      if (!c) return 'That card is not in your hand.';
      const def = getCardDef(c.defId);
      if (def.type === 'shrine') return 'Shrines are played, not cast.';
      if (!canPayCost(state, p, def.cost)) return 'Not enough energy.';
      if (state.players[p].spirits.length < riteOfferCount(def)) {
        return riteOfferCount(def) === 1 ? 'You have no spirit to offer up.' : 'You have too few spirits to offer up.';
      }
      if (def.target) {
        const targets = targetsForSpec(state, p, def.target);
        if (targets.length === 0) {
          if (def.type === 'rite') return 'There is no legal target.';
          if (action.target) return 'Invalid target.';
          return null;
        }
        if (!action.target) return 'Choose a target.';
        if (!targets.some((t) => sameRef(t, action.target!))) return 'Invalid target.';
        return null;
      }
      if (action.target) return 'This card takes no target.';
      return null;
    }
    case 'goToCombat':
      return state.phase === 'main1' ? null : 'Combat can only start from your first main phase.';
    case 'declareAttackers': {
      if (state.phase !== 'declareAttackers') return 'Not the time to declare attackers.';
      if (!Array.isArray(action.attackers)) return 'Malformed attackers.';
      const seen = new Set<string>();
      for (const uid of action.attackers) {
        if (seen.has(uid)) return 'A spirit can only attack once.';
        seen.add(uid);
        if (!canAttack(state, uid)) return 'That spirit cannot attack.';
      }
      return null;
    }
    case 'declareBlockers': {
      if (state.phase !== 'declareBlockers') return 'Not the time to declare blockers.';
      if (!action.blocks || typeof action.blocks !== 'object') return 'Malformed blocks.';
      const blocked = new Set<string>();
      for (const [b, a] of Object.entries(action.blocks)) {
        if (!canBlock(state, b, a)) return 'That spirit cannot block that attacker.';
        if (blocked.has(a)) return 'An attacker can only be blocked by one spirit.';
        blocked.add(a);
      }
      return null;
    }
    case 'endTurn':
      return isMain(state) ? null : 'You can only end the turn in a main phase.';
    default:
      return 'Unknown action.';
  }
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function newPlayer(id: PlayerId, life: number, relics: string[], freeMulligans: number): PlayerState {
  return {
    id,
    life,
    maxLife: life,
    deck: [],
    hand: [],
    graveyard: [],
    shrines: [],
    spirits: [],
    talismans: [],
    pool: [],
    extraTurns: 0,
    shrinePlayedThisTurn: false,
    wiltCount: 0,
    turnsTaken: 0,
    relics: relics.slice(),
    hasCastSpirit: false,
    mulligans: 0,
    freeMulligans,
  };
}

const isShrineCard = (c: CardInstance): boolean => getCardDef(c.defId).type === 'shrine';

/** Draw an n-card opening hand with smoothing (redraw up to 3 times until it holds 2..5 shrines, when possible). */
function drawOpeningHand(ctx: Ctx, p: PlayerId, n: number): void {
  const ps = ctx.state.players[p];
  moveTop(ctx.state, p, n);
  let pool = 0;
  let shrines = 0;
  for (const c of ps.deck) {
    pool++;
    if (isShrineCard(c)) shrines++;
  }
  for (const c of ps.hand) {
    pool++;
    if (isShrineCard(c)) shrines++;
  }
  const size = Math.min(n, pool);
  const lo = Math.max(2, size - (pool - shrines));
  const hi = Math.min(5, shrines, size);
  if (lo > hi) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const k = ps.hand.filter(isShrineCard).length;
    if (k >= 2 && k <= 5) return;
    ps.deck = ctx.rng.shuffle(ps.deck.concat(ps.hand));
    ps.hand = [];
    moveTop(ctx.state, p, n);
  }
}

function openingHandBonus(state: DuelState, p: PlayerId): number {
  let n = 0;
  for (const e of relicEffects(state, p)) if (e.kind === 'openingHand') n += e.amount;
  return n;
}

export function createDuel(config: DuelConfig): DuelState {
  const state: DuelState = {
    version: 2,
    players: {
      player: newPlayer('player', config.playerLife, config.playerRelics, config.freeMulligans),
      enemy: newPlayer('enemy', config.enemyLife, config.enemyRelics, 0),
    },
    turn: 0,
    active: config.first,
    first: config.first,
    phase: 'mulligan',
    combat: null,
    winner: null,
    rng: config.seed >>> 0,
    nextUid: 1,
    events: [],
    log: [],
    bud: [],
    priority: null,
    passedBy: null,
    lastAdd: null,
    freshEnemyBud: false,
    lastUnfurled: null,
    choices: [],
    resume: null,
    turnTriggers: 0,
  };
  const ctx = new Ctx(state);
  const sides: PlayerId[] = ['player', 'enemy'];
  // Validate relic ids early (throws on unknown ids).
  for (const p of sides) for (const id of state.players[p].relics) getRelicDef(id);

  const decks: Record<PlayerId, string[]> = { player: config.playerDeck, enemy: config.enemyDeck };
  for (const p of sides) {
    const cards: CardInstance[] = decks[p].map((defId) => {
      getCardDef(defId);
      return { uid: ctx.newUid(), defId, owner: p };
    });
    state.players[p].deck = ctx.rng.shuffle(cards);
  }
  for (const p of sides) {
    drawOpeningHand(ctx, p, OPENING_HAND);
    moveTop(state, p, openingHandBonus(state, p));
  }

  // Relics.
  for (const p of sides) {
    for (const e of relicEffects(state, p)) {
      if (e.kind === 'startingLife') {
        state.players[p].life += e.amount;
        state.players[p].maxLife += e.amount;
      }
    }
  }
  for (const p of sides) {
    for (const e of relicEffects(state, p)) {
      if (e.kind === 'opponentStartDamage') {
        const o = state.players[opponentOf(p)];
        o.life = Math.max(1, o.life - e.amount);
      }
    }
  }
  for (const p of sides) {
    for (const e of relicEffects(state, p)) {
      if (e.kind === 'startingShrine') {
        const defId = `shrine_${mostNeededElement(decks[p])}`;
        if (tryGetCardDef(defId)) state.players[p].shrines.push({ uid: ctx.newUid(), defId, owner: p, exhausted: false });
      } else if (e.kind === 'startToken') {
        for (let i = 0; i < e.count; i++) summonToken(ctx, p, e.token, false, false);
      }
    }
  }

  state.events = [];
  ctx.log(`The duel begins. ${config.first === 'player' ? 'You go' : 'Enemy goes'} first.`);
  state.rng = ctx.rng.state;
  return state;
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------

/** Dawn of the active player's turn (state.turn already set). */
function beginTurn(ctx: Ctx): void {
  const st = ctx.state;
  const p = st.active;
  const ps = st.players[p];
  st.phase = 'main1';
  st.combat = null;
  ctx.emit({ type: 'turnStart', player: p, turn: st.turn });
  ctx.log(`Turn ${st.turn}: ${p === 'player' ? 'your' : "Enemy's"} turn.`);
  for (const s of ps.shrines) s.exhausted = false;
  for (const t of ps.talismans) t.exhausted = false;
  for (const s of ps.spirits) {
    s.exhausted = false;
    s.arrivedThisTurn = false;
  }
  ps.shrinePlayedThisTurn = false;
  ps.turnsTaken++;
  st.turnTriggers = 0;

  // Dawn triggers: spirits (battlefield order), then talismans.
  queueWatchers(ctx, p, 'dawn', true);
  processPending(ctx);
  if (checkGameOver(ctx)) return;

  const relics = relicEffects(st, p);
  for (const e of relics) if (e.kind === 'dawnHeal') gainLife(ctx, p, e.amount);

  let draws = st.turn === 1 ? 0 : 1;
  for (const e of relics) if (e.kind === 'extraDraw' && e.every > 0 && ps.turnsTaken % e.every === 0) draws++;
  drawCards(ctx, p, draws);
  checkGameOver(ctx);
}

/**
 * End-of-turn cleanup (damage, "this turn" effects, energy pools), then the next
 * turn: an extra turn of the active player if one is queued, else the opponent's.
 */
function endTurn(ctx: Ctx): void {
  const st = ctx.state;
  for (const p of ['player', 'enemy'] as const) {
    const ps = st.players[p];
    for (const s of ps.spirits) {
      s.damage = 0;
      s.tempPower = 0;
      s.tempToughness = 0;
      if (s.tempKeywords.length) s.tempKeywords = [];
      s.venomed = false;
    }
    if (ps.pool.length) ps.pool = [];
  }
  settle(ctx);
  if (st.phase === 'ended') return;
  if (st.turn >= TURN_CAP) {
    endDuel(ctx, 'enemy', `Turn ${TURN_CAP} is reached: the garden withers.`);
    return;
  }
  const ps = st.players[st.active];
  if (ps.extraTurns > 0) {
    ps.extraTurns--;
    ctx.log(`${does(st.active, 'take')} an extra turn.`);
  } else {
    st.active = opponentOf(st.active);
  }
  st.turn++;
  beginTurn(ctx);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function doMulligan(ctx: Ctx): void {
  const st = ctx.state;
  const ps = st.players.player;
  ps.mulligans++;
  ps.deck = ctx.rng.shuffle(ps.deck.concat(ps.hand));
  ps.hand = [];
  const n = OPENING_HAND - Math.max(0, ps.mulligans - ps.freeMulligans);
  drawOpeningHand(ctx, 'player', n);
  moveTop(st, 'player', openingHandBonus(st, 'player'));
  ctx.emit({ type: 'draw', player: 'player', count: ps.hand.length });
  ctx.log(`You take a mulligan and draw ${ps.hand.length} cards.`);
}

function doPlayShrine(ctx: Ctx, p: PlayerId, uid: string): void {
  const ps = ctx.state.players[p];
  const i = ps.hand.findIndex((c) => c.uid === uid);
  const [c] = ps.hand.splice(i, 1);
  const def = getCardDef(c.defId);
  ps.shrines.push({ uid: c.uid, defId: c.defId, owner: p, exhausted: !!def.entersExhausted });
  ps.shrinePlayedThisTurn = true;
  ctx.emit({ type: 'shrinePlayed', player: p, uid: c.uid, defId: c.defId });
  ctx.log(`${does(p, 'play')} ${def.name}.`);
}

function doCast(ctx: Ctx, p: PlayerId, uid: string, target: TargetRef | undefined): void {
  const st = ctx.state;
  const ps = st.players[p];
  const i = ps.hand.findIndex((c) => c.uid === uid);
  const [c] = ps.hand.splice(i, 1);
  const def = getCardDef(c.defId);

  // Pay: floating pool (usually first) and shrines & energy talismans, planned together.
  const pay = planPlayerPayment(ps, def.cost, ps.hand);
  if (!pay) throw new IllegalActionError('Not enough energy.');
  for (const s of pay.sources) s.exhausted = true;
  if (pay.pool.length) {
    const spent = new Set(pay.pool);
    ps.pool = ps.pool.filter((_, k) => !spent.has(k));
  }

  ctx.emit({ type: 'cast', player: p, uid, defId: c.defId, ...(target ? { target } : {}) });
  ctx.log(`${does(p, 'cast')} ${def.name}${target ? ` targeting ${refLabel(st, target)}` : ''}.`);

  const src = { controller: p, uid, defId: c.defId, target };
  if (def.type === 'spirit' || def.type === 'talisman') {
    if (def.type === 'spirit') {
      const s = newSpirit(uid, c.defId, p, false, true);
      if (!ps.hasCastSpirit) {
        for (const e of relicEffects(st, p)) {
          if (e.kind === 'firstSpiritBuff') {
            s.permPower += e.power;
            s.permToughness += e.toughness;
            ctx.emit({ type: 'buff', uid, power: e.power, toughness: e.toughness });
          }
        }
      }
      ps.hasCastSpirit = true;
      ps.spirits.push(s);
      ctx.emit({ type: 'spiritArrived', player: p, uid, defId: c.defId });
      queueAllyArrive(ctx, p, [uid]);
    } else {
      // Talismans enter ready; they are not spirits (no firstSpiritBuff, no allyArrive).
      ps.talismans.push({ uid, defId: c.defId, owner: p, exhausted: false });
      ctx.emit({ type: 'talismanArrived', player: p, uid, defId: c.defId });
    }
    // DESIGN 5.5: a card cast with no legal target still arrives, but its whole
    // arrival ability (every effect in it, not just the targeted one) does nothing.
    const fizzles = def.target !== undefined && target === undefined && hasTrigger(def, 'arrive');
    if (fizzles) ctx.log(`${def.name} has no target: its arrival ability does nothing.`);
    if (def.abilities && !fizzles) {
      for (const ab of def.abilities) {
        if (st.phase === 'ended') break;
        if (ab.kind === 'trigger' && ab.on === 'arrive') resolveEffects(ctx, ab.effects, { ...src, selfUid: uid });
      }
    }
  } else {
    if (def.effects) resolveEffects(ctx, def.effects, src);
    ps.graveyard.push(c);
    // "Whenever you cast a rite": after the rite's own effects, for each of the
    // caster's spirits (battlefield order: Riteflare, then riteCast triggers) then
    // talismans still on the battlefield.
    if (st.phase !== 'ended') queueRiteCast(ctx, p);
  }
  runStateChecks(ctx);
  processPending(ctx);
}

/**
 * `pass` (plan R-P4). WP-01 stub, replaced by WP-03's `doPass` and `closeWindow`
 * (bud.ts): the engine never gives anyone the say yet, so this only runs on hand-built
 * states. A first pass hands the say to the opponent; a second one in a row, with an
 * empty Bud, closes a window the v0.2 way (Rustle → attackers, Brink → combat damage,
 * Dusk → cleanup and the next turn) or ends a say in a free step.
 */
function doPassStub(ctx: Ctx, p: PlayerId): void {
  const st = ctx.state;
  st.lastAdd = null;
  ctx.emit({ type: 'passed', player: p });
  if (st.passedBy !== opponentOf(p)) {
    st.passedBy = p;
    st.priority = opponentOf(p);
    return;
  }
  if (st.bud.length > 0) throw new Error('Unfurling the Bud is not implemented yet (WP-03).');
  st.priority = null;
  st.passedBy = null;
  if (st.phase === 'rustle') st.phase = 'declareAttackers';
  else if (st.phase === 'brink') resolveCombatDamage(ctx);
  else if (st.phase === 'dusk') endTurn(ctx);
}

/**
 * Apply a legal action and return the new state (throws IllegalActionError otherwise). Sets state.events.
 * `opts` (stop settings, assumed passes, the options-check hook) is read from WP-03 on (plan 2.1).
 */
export function applyAction(state: DuelState, action: Action, _opts?: ApplyOptions): DuelState {
  const reason = validateAction(state, action);
  if (reason) throw new IllegalActionError(reason);
  const st = cloneState(state);
  const ctx = new Ctx(st);
  switch (action.type) {
    case 'keepHand':
      ctx.log('You keep your hand.');
      st.turn = 1;
      st.active = st.first;
      beginTurn(ctx);
      break;
    case 'mulligan':
      doMulligan(ctx);
      break;
    case 'playShrine':
      doPlayShrine(ctx, action.player, action.uid);
      break;
    case 'cast':
      doCast(ctx, action.player, action.uid, action.target);
      break;
    case 'goToCombat':
      st.phase = 'declareAttackers';
      st.combat = newCombat();
      break;
    case 'declareAttackers':
      doDeclareAttackers(ctx, action.attackers);
      break;
    case 'declareBlockers':
      doDeclareBlockers(ctx, action.blocks);
      break;
    case 'endTurn':
      endTurn(ctx);
      break;
    case 'pass':
      doPassStub(ctx, action.player);
      break;
    case 'spur':
    case 'rake':
    case 'orderTriggers':
    case 'aim':
    case 'stake':
      // Rejected by validateAction until WP-03.
      throw new IllegalActionError(REASONS.notYet);
  }
  if (st.phase !== 'ended') settle(ctx);
  st.rng = ctx.rng.state;
  return st;
}

