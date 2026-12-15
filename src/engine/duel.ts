/** Duel setup, turn flow, action validation/application and legal-action enumeration. */
import {
  afterAttacks,
  answerChoice,
  autoAdvance,
  budFull,
  canCastNow,
  castAims,
  castToBud,
  chooseOfferings,
  choiceAnswers,
  doPass,
  isSick,
  isWindow,
  openWindow,
  quiet,
  REASONS,
  riteOfferCount,
  sameRef,
  spurOptions,
  spurToBud,
  targetsForSpec,
  validateAnswer,
} from './bud';
import { cloneState } from './clone';
import { blockReason, canAttack, doDeclareAttackers, doDeclareBlockers, newCombat, openSay } from './combat';
import { getCardDef, getRelicDef, tryGetCardDef } from './db';
import { IllegalActionError } from './errors';
import { canPayCost } from './payment';
import {
  checkGameOver,
  Ctx,
  does,
  drawCards,
  endDuel,
  gainLife,
  mostNeededElement,
  moveTop,
  settle,
  summonToken,
} from './resolve';
import { queueWatchers } from './triggers';
import { opponentOf, TURN_CAP } from './types';
import type { Action, ApplyOptions, CardDef, CardInstance, DuelConfig, DuelState, PlayerId, PlayerState, TargetRef } from './types';
import { findSpirit, findTalisman, relicEffects } from './views';

export { REASONS, riteOfferCount, sameRef, targetsForSpec } from './bud';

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
 * (A window always has a say holder; a hand-built window without one falls back to
 * the player who would get its first say.)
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
 * True if casting this card requires choosing a target (a spirit or talisman may
 * skip it when no legal target exists).
 */
export function needsTarget(def: CardDef): boolean {
  return def.target !== undefined && (def.type === 'rite' || def.type === 'spirit' || def.type === 'talisman');
}

function handCard(state: DuelState, player: PlayerId, uid: string): CardInstance | undefined {
  for (const c of state.players[player].hand) if (c.uid === uid) return c;
  return undefined;
}

const isMain = (state: DuelState): boolean => state.phase === 'main1' || state.phase === 'main2';

/** `p`'s own main phase with nothing holding play: shrines, Handsown casts and step actions (R-S1, R-P7). */
const quietMain = (state: DuelState, p: PlayerId): boolean => isMain(state) && state.active === p && quiet(state);

export function getValidTargets(state: DuelState, player: PlayerId, cardUid: string): TargetRef[] {
  const c = handCard(state, player, cardUid);
  if (!c) return [];
  const def = getCardDef(c.defId);
  if (!def.target || def.type === 'shrine') return [];
  return targetsForSpec(state, player, def.target);
}

/**
 * Hand cards `player` could cast right now: timing (R-S1, so Windsown cards whenever they
 * have a say), cost, the offering, a legal target for rites, and room in the Bud (R-P9).
 */
export function getCastableCards(state: DuelState, player: PlayerId): string[] {
  if (budFull(state)) return [];
  const out: string[] = [];
  for (const c of state.players[player].hand) {
    const def = getCardDef(c.defId);
    if (def.type === 'shrine' || !canCastNow(state, player, def)) continue;
    if (!canPayCost(state, player, def.cost)) continue;
    if (castAims(state, player, def).length === 0) continue;
    out.push(c.uid);
  }
  return out;
}

export function getPlayableShrines(state: DuelState, player: PlayerId): string[] {
  if (!quietMain(state, player)) return [];
  const ps = state.players[player];
  if (ps.shrinePlayedThisTurn) return [];
  const out: string[] = [];
  for (const c of ps.hand) if (getCardDef(c.defId).type === 'shrine') out.push(c.uid);
  return out;
}

/**
 * Every legal action for `player` now (plan 2.2). While a choice is open, only its answers
 * (the "nothing new" one last). Otherwise shrines, casts (one per target), Spurs (one per
 * target), goToCombat; then the "do nothing new" action last: `pass` with the say,
 * `endTurn` in a quiet main, or the empty declaration. `rake` is never listed.
 */
export function getLegalActions(state: DuelState, player: PlayerId): Action[] {
  if (state.phase === 'ended' || whoMustAct(state) !== player) return [];
  const choice = state.choices[0];
  if (choice) return choiceAnswers(state, choice);
  if (state.phase === 'mulligan') {
    const out: Action[] = [{ type: 'keepHand', player }];
    if (state.players.player.mulligans < MAX_MULLIGANS) out.push({ type: 'mulligan', player });
    return out;
  }
  const out: Action[] = [];
  for (const uid of getPlayableShrines(state, player)) out.push({ type: 'playShrine', player, uid });
  for (const uid of getCastableCards(state, player)) {
    const def = getCardDef(handCard(state, player, uid)!.defId);
    for (const target of castAims(state, player, def)) out.push({ type: 'cast', player, uid, ...(target ? { target } : {}) });
  }
  for (const o of spurOptions(state, player)) {
    if (o.targets.length === 0) out.push({ type: 'spur', player, uid: o.uid, index: o.index });
    else for (const target of o.targets) out.push({ type: 'spur', player, uid: o.uid, index: o.index, target });
  }
  if (state.priority === player) {
    out.push({ type: 'pass', player });
  } else if (quiet(state)) {
    if (state.phase === 'main1') out.push({ type: 'goToCombat', player });
    if (isMain(state)) out.push({ type: 'endTurn', player });
    else if (state.phase === 'declareAttackers') out.push({ type: 'declareAttackers', player, attackers: [] });
    else if (state.phase === 'declareBlockers') out.push({ type: 'declareBlockers', player, blocks: {} });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const ANSWERS: ReadonlySet<Action['type']> = new Set(['orderTriggers', 'aim', 'stake']);
const ANSWER_OF: Record<'order' | 'aim' | 'stake', Action['type']> = { order: 'orderTriggers', aim: 'aim', stake: 'stake' };

/** The reason a card can't be cast at this moment (plan 5.9): Handsown rites, or other non-Windsown cards. */
function timingReason(def: CardDef): string {
  return def.type === 'rite' ? REASONS.handsown : REASONS.mainOnly;
}

/** Step actions (R-P7): a quiet Bud in a free step; windows have none. Returns the reason or null. */
function stepReason(state: DuelState, wrongPhase: string, rightPhase: boolean): string | null {
  if (isWindow(state.phase) || !rightPhase) return wrongPhase;
  if (!quiet(state)) return REASONS.budFirst;
  return null;
}

function validateCast(state: DuelState, p: PlayerId, action: Extract<Action, { type: 'cast' }>): string | null {
  const c = handCard(state, p, action.uid);
  if (!c) return 'That card is not in your hand.';
  const def = getCardDef(c.defId);
  if (def.type === 'shrine') return 'Shrines are played, not cast.';
  if (!canCastNow(state, p, def)) return timingReason(def);
  if (budFull(state)) return REASONS.budFull;
  if (!canPayCost(state, p, def.cost)) return REASONS.energy;
  const offer = riteOfferCount(def);
  if (offer > 0 && !chooseOfferings(state, p, offer)) {
    return offer === 1 ? 'You have no spirit to offer up.' : 'You have too few spirits to offer up.';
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
    // The offering never takes the rite's own target (R-B3).
    if (offer > 0 && !chooseOfferings(state, p, offer, action.target)) return 'You have too few spirits to offer up.';
    return null;
  }
  if (action.target) return 'This card takes no target.';
  return null;
}

function validateSpur(state: DuelState, p: PlayerId, action: Extract<Action, { type: 'spur' }>): string | null {
  const perm = findSpirit(state, action.uid) ?? findTalisman(state, action.uid);
  if (!perm || perm.owner !== p) return 'That is not your spirit or talisman.';
  const def = getCardDef(perm.defId);
  const ab = typeof action.index === 'number' ? def.abilities?.[action.index] : undefined;
  if (!ab || ab.kind !== 'spur') return 'It has no Spur.';
  if (perm.exhausted) return REASONS.exhausted;
  if (isSick(state, action.uid)) return REASONS.sick;
  if (budFull(state)) return REASONS.budFull;
  if (ab.life !== undefined && ab.life > 0 && !(state.players[p].life > ab.life)) return REASONS.life;
  if (!canPayCost(state, p, ab.cost)) return REASONS.energy;
  if (ab.target) {
    const targets = targetsForSpec(state, p, ab.target);
    if (targets.length === 0) return 'There is no legal target.';
    if (!action.target) return 'Choose a target.';
    if (!targets.some((t) => sameRef(t, action.target!))) return 'Invalid target.';
    return null;
  }
  if (action.target) return 'This Spur takes no target.';
  return null;
}

export function validateAction(state: DuelState, action: Action): string | null {
  if (!action || typeof action !== 'object') return 'Malformed action.';
  if (state.phase === 'ended') return 'The duel is over.';
  const actor = whoMustAct(state);
  if (action.player !== actor) return REASONS.notYourSay;
  const p = action.player;
  // A choice holds play: only its answer is legal (plan R-P10).
  const choice = state.choices[0];
  if (choice) return action.type === ANSWER_OF[choice.kind] ? validateAnswer(state, choice, action) : REASONS.chooseFirst;
  if (ANSWERS.has(action.type)) return REASONS.nothingToChoose;
  if (state.phase === 'mulligan' && action.type !== 'keepHand' && action.type !== 'mulligan') {
    return 'Keep your hand or replant first.';
  }
  switch (action.type) {
    case 'pass':
      return state.priority === p ? null : REASONS.nothingToUnfurl;
    case 'rake':
      return validateRake(state, p, action);
    case 'spur':
      return validateSpur(state, p, action);
    case 'cast':
      return validateCast(state, p, action);
    case 'keepHand':
      return state.phase === 'mulligan' ? null : 'You can only keep your hand before the first turn.';
    case 'mulligan':
      if (state.phase !== 'mulligan') return 'You can only replant before the first turn.';
      if (state.players.player.mulligans >= MAX_MULLIGANS) return 'No replants left.';
      return null;
    case 'playShrine': {
      const r = stepReason(state, 'Shrines can only be played in your main phase.', isMain(state));
      if (r) return r;
      const c = handCard(state, p, action.uid);
      if (!c) return 'That card is not in your hand.';
      if (getCardDef(c.defId).type !== 'shrine') return 'That card is not a shrine.';
      if (state.players[p].shrinePlayedThisTurn) return 'You already played a shrine this turn.';
      return null;
    }
    case 'goToCombat':
      return stepReason(state, 'Combat can only start from your first main phase.', state.phase === 'main1');
    case 'declareAttackers': {
      const r = stepReason(state, 'Not the time to declare attackers.', state.phase === 'declareAttackers');
      if (r) return r;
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
      const r = stepReason(state, 'Not the time to declare blockers.', state.phase === 'declareBlockers');
      if (r) return r;
      if (!action.blocks || typeof action.blocks !== 'object') return 'Malformed blocks.';
      // Thickets (R-K1, R-K2): any number of blockers per attacker, each checked on its own.
      const defender = opponentOf(state.active);
      for (const [b, a] of Object.entries(action.blocks)) {
        if (typeof a !== 'string' || !state.combat?.attackers.includes(a)) return 'That spirit is not attacking.';
        if (findSpirit(state, b)?.owner !== defender) return 'That spirit cannot block that attacker.';
        const why = blockReason(state, b, a);
        if (why) return why;
      }
      return null;
    }
    case 'endTurn':
      return stepReason(state, 'You can only end the turn in a main phase.', isMain(state));
    default:
      return 'Unknown action.';
  }
}

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/**
 * A manual Rake (plan R-K8): a free action at Brink, not between or after blows, for the
 * attacker's controller while they hold the say. Only its shape is checked here; the split is
 * checked against the current blockers, power and Overgrow when damage is dealt, and the
 * default Rake applies if it no longer fits (R-K8, `validRake`).
 */
function validateRake(state: DuelState, p: PlayerId, action: Extract<Action, { type: 'rake' }>): string | null {
  const c = state.combat;
  if (state.phase !== 'brink' || state.resume !== null || !c) return REASONS.rakeAtBrink;
  if (state.priority !== p || state.active !== p) return REASONS.notYourSay;
  if (typeof action.attacker !== 'string' || !c.attackers.includes(action.attacker)) return 'That spirit is not attacking.';
  if (!action.blockers || typeof action.blockers !== 'object' || !isCount(action.toPlayer)) return 'Malformed split.';
  for (const n of Object.values(action.blockers)) if (!isCount(n)) return 'Malformed split.';
  return null;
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

/** Dawn of the active player's turn (state.turn already set; plan R-T1). */
function beginTurn(ctx: Ctx): void {
  const st = ctx.state;
  const p = st.active;
  const ps = st.players[p];
  st.phase = 'main1';
  st.combat = null;
  st.priority = null;
  st.passedBy = null;
  st.lastAdd = null;
  st.resume = null;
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

  // Dawn abilities: spirits (battlefield order), then talismans (R-T1 step 2). If any bud, a
  // trigger-only say opens, AP first, and the draw waits for the empty Bud (R-P11).
  queueWatchers(ctx, p, 'dawn');
  if (settle(ctx) > 0) {
    openSay(ctx, 'draw');
    return;
  }
  if (checkGameOver(ctx)) return;
  dawnDraw(ctx);
}

/** The rest of Dawn (plan R-T1 step 4): the dawn-heal relic, the draw and the extraDraw relic. */
export function dawnDraw(ctx: Ctx): void {
  const st = ctx.state;
  const p = st.active;
  const ps = st.players[p];
  const relics = relicEffects(st, p);
  for (const e of relics) if (e.kind === 'dawnHeal') gainLife(ctx, p, e.amount);

  let draws = st.turn === 1 ? 0 : 1;
  for (const e of relics) if (e.kind === 'extraDraw' && e.every > 0 && ps.turnsTaken % e.every === 0) draws++;
  drawCards(ctx, p, draws);
  checkGameOver(ctx);
}

/**
 * Cleanup (plan R-T2), once Dusk closes: damage, "this turn" effects and both pools are
 * cleared, then a settle. If abilities budded, a trigger-only say opens with
 * `resume = 'cleanup'`, and cleanup runs again from the start once the Bud is empty, until one
 * buds nothing. Then the turn cap, then the next turn: an extra turn of the active player if
 * one is queued, else the opponent's.
 */
export function cleanup(ctx: Ctx): void {
  const st = ctx.state;
  st.combat = null;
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
  if (settle(ctx) > 0) {
    openSay(ctx, 'cleanup');
    return;
  }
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
  ctx.log(`You replant and draw ${ps.hand.length} cards.`);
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

/**
 * Apply a legal action and return the new state (throws IllegalActionError otherwise). Sets
 * state.events. Pure: the input state is never changed (plan 2.2):
 * 1. clone (events reset); 2. dispatch; 3. `autoAdvance` with `opts` (R-A1): assumed answers
 * and passes until someone must decide, play rests in a free step, or the duel ends.
 * `opts` decides only where play stops, never an outcome (2.3).
 */
export function applyAction(state: DuelState, action: Action, opts?: ApplyOptions): DuelState {
  const reason = validateAction(state, action);
  if (reason) throw new IllegalActionError(reason);
  const st = cloneState(state);
  const ctx = new Ctx(st, opts);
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
      castToBud(ctx, action.player, action.uid, action.target);
      break;
    case 'spur':
      spurToBud(ctx, action.player, action.uid, action.index, action.target);
      break;
    case 'goToCombat':
      st.combat = newCombat();
      openWindow(ctx, 'rustle');
      break;
    case 'declareAttackers':
      doDeclareAttackers(ctx, action.attackers);
      // With attack abilities budding, R-T5 waits for the empty Bud (resume 'blocks', R-T4).
      if (st.phase === 'declareAttackers' && st.resume === null) afterAttacks(ctx);
      break;
    case 'declareBlockers':
      doDeclareBlockers(ctx, action.blocks);
      if (st.phase !== 'ended') openWindow(ctx, 'brink');
      break;
    case 'endTurn':
      st.combat = null;
      openWindow(ctx, 'dusk');
      break;
    case 'pass':
      doPass(ctx, action.player);
      break;
    case 'orderTriggers':
    case 'aim':
    case 'stake':
      answerChoice(ctx, action);
      break;
    case 'rake': {
      // A free action (R-K8): stored for damage time; the say doesn't move.
      const c = st.combat!;
      c.rake = { ...c.rake, [action.attacker]: { blockers: { ...action.blockers }, toPlayer: action.toPlayer } };
      break;
    }
  }
  autoAdvance(ctx);
  st.rng = ctx.rng.state;
  return st;
}
