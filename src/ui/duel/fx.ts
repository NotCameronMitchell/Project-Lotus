/**
 * Turn the engine's `duel.events` (what the last action did) into short-lived
 * visual effects: floating numbers, pulses, fading "ghost" spirits, a cast
 * spotlight, turn banners (and "Extra turn!"), the wheel's vortex and small
 * notices. Pure: `buildFx` only reads the previous and next states; the hook in
 * hooks.ts (useDuelFx) schedules/removes items.
 */
import { ELEMENT_INFO, getCardDef, getSpiritViews } from '../../engine';
import type { DuelState, GameEvent, PlayerId, SpiritView, TargetRef } from '../../engine';
import { refKey, targetName } from './logic';

const TYPE_NAME: Record<string, string> = { spirit: 'spirit', rite: 'rite', shrine: 'shrine', talisman: 'talisman' };

export interface FloatFx {
  id: number;
  /** refKey of the target: 's:<uid>' or 'p:<player>'; 'h:<player>' = hand counter, 'e:<player>' = energy. */
  at: string;
  text: string;
  cls: 'dmg' | 'heal' | 'buff' | 'info';
  delay: number;
}

/** A spirit that just left the battlefield, still drawn while it fades out. */
export interface GhostFx {
  id: number;
  view: SpiritView;
  /** Index in its row before it left. */
  index: number;
  /** fall; bounce (back to hand); perennial (falls, then returns to its owner's hand). */
  kind: 'fall' | 'bounce' | 'perennial';
  delay: number;
}

/** A temporary class on a spirit or talisman (pulse when attacking, pop when arriving, Nettle prick...). */
export interface MarkFx {
  id: number;
  uid: string;
  cls: 'attack' | 'block' | 'arrive' | 'hit' | 'buff' | 'thorns';
  delay: number;
}

export interface FlashFx {
  id: number;
  player: PlayerId;
  cls: 'hurt' | 'heal';
  delay: number;
}

export interface SpotFx {
  id: number;
  defId: string;
  owner: PlayerId;
  caption: string;
  detail?: string;
  delay: number;
  duration: number;
}

export interface BannerFx {
  id: number;
  text: string;
  sub?: string;
  mine: boolean;
  /** An extra turn (same player again): gold "Extra turn!" banner. */
  extra?: boolean;
  delay: number;
}

export interface NoticeFx {
  id: number;
  text: string;
  /** Small glyph before the text. */
  icon?: string;
  /** gold: rare, big moments (extra turn, wheel). */
  tone?: 'gold';
  delay: number;
}

/** The wheel: everything swirls back into the decks. */
export interface VortexFx {
  id: number;
  delay: number;
  duration: number;
}

export interface FxState {
  floats: FloatFx[];
  ghosts: GhostFx[];
  marks: MarkFx[];
  flashes: FlashFx[];
  spots: SpotFx[];
  banners: BannerFx[];
  notices: NoticeFx[];
  vortex: VortexFx[];
}

export const EMPTY_FX: FxState = { floats: [], ghosts: [], marks: [], flashes: [], spots: [], banners: [], notices: [], vortex: [] };

export type FxKind = keyof FxState;

/** One effect plus when it can be removed (ms after the batch starts). */
export interface FxEntry {
  kind: FxKind;
  item: FxState[FxKind][number];
  end: number;
}

export interface FxBatch {
  entries: FxEntry[];
  /** ms until the batch has finished playing (used to pace the AI). */
  total: number;
  /** ms after which a game-over overlay may appear (when the duel ended). */
  gameOverAt: number | null;
}

export interface FxOptions {
  /** 1 = normal, 0.5 = fast animations, ~0.2 = reduced motion. */
  speed: number;
  enemyName: string;
  nextId: () => number;
  /**
   * The player just dragged a spirit/talisman onto the board (it lands there):
   * skip their "You cast" spotlight for it.
   */
  quietOwnCast?: boolean;
}

function spiritIndex(state: DuelState, uid: string): { owner: PlayerId; index: number } | null {
  for (const p of ['player', 'enemy'] as const) {
    const i = state.players[p].spirits.findIndex((s) => s.uid === uid);
    if (i >= 0) return { owner: p, index: i };
  }
  return null;
}

function viewIn(state: DuelState, uid: string): SpiritView | null {
  const loc = spiritIndex(state, uid);
  if (!loc) return null;
  return getSpiritViews(state, loc.owner)[loc.index] ?? null;
}

const fmt = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** Log lines the last action added (the log is capped, so find prev's last line). */
export function newLogLines(prev: DuelState, next: DuelState): string[] {
  const last = prev.log[prev.log.length - 1];
  if (!last) return next.log.map((l) => l.text);
  const i = next.log.lastIndexOf(last);
  return i < 0 ? [] : next.log.slice(i + 1).map((l) => l.text);
}

const DAMAGE_LINE = / deals \d+ damage to |\(Nettle\)\.$/;
const RECALL_LINE = / from the Fallen pile\.$|\(Perennial\)\.$/;
const OFFER_LINE = /^(You offer|Enemy offers) up (.+)\.$/;

/**
 * Indexes (in `events`) of the events of `type` whose matching log line (the
 * engine writes exactly one line per such event, in the same order) satisfies
 * `flag`. Empty when the lines can't be matched up.
 */
function flaggedEvents(events: readonly GameEvent[], type: GameEvent['type'], lines: readonly string[], line: RegExp, flag: RegExp): Set<number> {
  const out = new Set<number>();
  const idx: number[] = [];
  events.forEach((e, i) => {
    if (e.type === type) idx.push(i);
  });
  const matched = lines.filter((l) => line.test(l));
  if (idx.length === 0 || matched.length !== idx.length) return out;
  idx.forEach((ei, k) => {
    if (flag.test(matched[k])) out.add(ei);
  });
  return out;
}

/** Build the effects for one engine action (prev → next). */
export function buildFx(prev: DuelState, next: DuelState, opts: FxOptions): FxBatch {
  const { speed, nextId } = opts;
  const ms = (n: number) => Math.round(n * speed);
  const entries: FxEntry[] = [];
  const add = <K extends FxKind>(kind: K, item: FxState[K][number], life: number) => {
    entries.push({ kind, item, end: item.delay + life });
  };
  const events: GameEvent[] = next.events ?? [];
  let t = 0;
  let total = 0;
  let gameOverAt: number | null = null;
  const bump = (end: number) => {
    total = Math.max(total, end);
  };
  const hitPlayer = (target: TargetRef, cls: FlashFx['cls'], delay: number) => {
    if (target.kind === 'player') add('flashes', { id: nextId(), player: target.player, cls, delay }, ms(700));
  };
  const ghosted = new Set<string>();
  // Damage after an attack/block in the same action lands a beat later.
  let combatBeat = false;
  const name = (p: PlayerId) => (p === 'player' ? 'You' : opts.enemyName);
  const notice = (text: string, icon?: string, tone?: 'gold', life = 1800) => {
    add('notices', { id: nextId(), text, ...(icon ? { icon } : {}), ...(tone ? { tone } : {}), delay: t }, ms(life));
    bump(t + ms(700));
  };

  // Nettle pricks and Perennial returns, told apart by the engine's log lines.
  const lines = newLogLines(prev, next);
  const pricks = flaggedEvents(events, 'damage', lines, DAMAGE_LINE, /\(Nettle\)\.$/);
  const perennials = flaggedEvents(events, 'recall', lines, RECALL_LINE, /\(Perennial\)\.$/);
  // Which fallen spirits come back (Perennial): the latest matching fall before each return.
  const returning = new Set<string>();
  for (const i of perennials) {
    const r = events[i];
    if (r.type !== 'recall') continue;
    for (let j = i - 1; j >= 0; j--) {
      const f = events[j];
      if (f.type === 'spiritFell' && f.defId === r.defId && f.owner === r.player && !returning.has(f.uid)) {
        returning.add(f.uid);
        break;
      }
    }
  }
  const pricked: Array<{ thorny: string; victim: string }> = [];

  events.forEach((e, ei) => {
    switch (e.type) {
      case 'turnStart': {
        const mine = e.player === 'player';
        // Same player again (not the first turn after the opening hands): an extra turn.
        const extra = prev.phase !== 'mulligan' && prev.active === e.player && prev.turn >= 1;
        const text = extra ? 'Extra turn!' : mine ? 'Your turn' : `${opts.enemyName}'s turn`;
        const sub = extra ? `Turn ${e.turn} · ${mine ? 'you go again' : `${opts.enemyName} goes again`}` : `Turn ${e.turn}`;
        add('banners', { id: nextId(), text, sub, mine, ...(extra ? { extra } : {}), delay: t }, ms(extra ? 1500 : 1100));
        bump(t + ms(mine ? (extra ? 1000 : 700) : 900));
        t += ms(mine ? (extra ? 450 : 250) : 450);
        break;
      }
      case 'cast': {
        const mine = e.player === 'player';
        const type = getCardDef(e.defId).type;
        if (mine && opts.quietOwnCast && (type === 'spirit' || type === 'talisman')) break;
        const dur = mine ? ms(650) : ms(1300);
        const detail = e.target ? `→ ${targetName(prev, e.target, opts.enemyName)}` : undefined;
        add(
          'spots',
          { id: nextId(), defId: e.defId, owner: e.player, caption: mine ? `You cast` : `${opts.enemyName} casts`, detail, delay: t, duration: dur },
          dur,
        );
        bump(t + dur);
        t += mine ? ms(220) : ms(700);
        break;
      }
      case 'talismanArrived':
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(900));
        bump(t + ms(500));
        break;
      case 'energyAdded': {
        const what = e.element ? ELEMENT_INFO[e.element].glyph : '✨';
        add('floats', { id: nextId(), at: `e:${e.player}`, text: `+${e.amount} ${what}`, cls: 'buff', delay: t }, ms(1100));
        notice(`${name(e.player)} ${e.player === 'player' ? 'gain' : 'gains'} ${e.amount} energy this turn`, '✨');
        break;
      }
      case 'extraTurn':
        notice(`${name(e.player)} will take an extra turn`, '⏳', 'gold', 2200);
        break;
      case 'wheel': {
        const dur = ms(1400);
        add('vortex', { id: nextId(), delay: t, duration: dur }, dur);
        notice(`Hands and Fallen piles reshuffled · each player draws ${e.draw}`, '🌀', 'gold', 2400);
        bump(t + ms(900));
        t += ms(500);
        break;
      }
      case 'search': {
        const def = getCardDef(e.defId);
        // Never reveal which card the enemy found: only its type.
        if (e.player === 'player') notice(`You find ${def.name} in your deck`, '🔍');
        else notice(`${opts.enemyName} searches its deck for a ${TYPE_NAME[def.type] ?? 'card'}`, '🔍');
        break;
      }
      case 'spiritArrived':
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(600));
        bump(t + ms(400));
        break;
      case 'shrinePlayed': {
        add('marks', { id: nextId(), uid: e.uid, cls: 'arrive', delay: t }, ms(900));
        if (e.player === 'enemy') {
          add('notices', { id: nextId(), text: `${opts.enemyName} plays ${getCardDef(e.defId).name}`, delay: t }, ms(1500));
          bump(t + ms(700));
        }
        break;
      }
      case 'attack':
        for (const uid of e.attackers) add('marks', { id: nextId(), uid, cls: 'attack', delay: t }, ms(900));
        bump(t + ms(700));
        t += ms(380);
        combatBeat = true;
        break;
      case 'block':
        for (const uid of Object.keys(e.blocks)) add('marks', { id: nextId(), uid, cls: 'block', delay: t }, ms(800));
        bump(t + ms(500));
        t += ms(320);
        combatBeat = true;
        break;
      case 'damage': {
        if (e.amount <= 0) break;
        const prick = pricks.has(ei);
        // A Nettle prick lands just after the blow that caused it.
        const at = prick ? t + ms(180) : t;
        add('floats', { id: nextId(), at: refKey(e.target), text: prick ? `-${e.amount} 🌵` : `-${e.amount}`, cls: 'dmg', delay: at }, ms(1000) + (at - t));
        if (e.target.kind === 'spirit') add('marks', { id: nextId(), uid: e.target.uid, cls: 'hit', delay: at }, ms(450) + (at - t));
        if (prick && e.source && e.target.kind === 'spirit') {
          add('marks', { id: nextId(), uid: e.source, cls: 'thorns', delay: at }, ms(700) + (at - t));
          pricked.push({ thorny: e.source, victim: e.target.uid });
        }
        hitPlayer(e.target, 'hurt', at);
        bump(at + ms(900));
        break;
      }
      case 'heal': {
        if (e.amount <= 0) break;
        add('floats', { id: nextId(), at: refKey(e.target), text: `+${e.amount}`, cls: 'heal', delay: t }, ms(1000));
        hitPlayer(e.target, 'heal', t);
        bump(t + ms(800));
        break;
      }
      case 'lifeLoss':
        add('floats', { id: nextId(), at: `p:${e.player}`, text: `-${e.amount}`, cls: 'dmg', delay: t }, ms(1000));
        hitPlayer({ kind: 'player', player: e.player }, 'hurt', t);
        bump(t + ms(800));
        break;
      case 'wilt':
        add('floats', { id: nextId(), at: `p:${e.player}`, text: `-${e.amount}`, cls: 'dmg', delay: t }, ms(1000));
        hitPlayer({ kind: 'player', player: e.player }, 'hurt', t);
        add('notices', { id: nextId(), text: `${e.player === 'player' ? 'You wilt' : `${opts.enemyName} wilts`}: empty deck`, delay: t }, ms(1600));
        bump(t + ms(900));
        break;
      case 'buff':
        if (e.power === 0 && e.toughness === 0) break;
        add('floats', { id: nextId(), at: `s:${e.uid}`, text: `${fmt(e.power)}/${fmt(e.toughness)}`, cls: e.power < 0 || e.toughness < 0 ? 'dmg' : 'buff', delay: t }, ms(1000));
        add('marks', { id: nextId(), uid: e.uid, cls: 'buff', delay: t }, ms(600));
        bump(t + ms(700));
        break;
      case 'spiritFell':
      case 'bounced': {
        if (ghosted.has(e.uid)) break;
        const view = viewIn(prev, e.uid);
        const loc = spiritIndex(prev, e.uid);
        // Only draw a ghost if it really left (and it was on the board before this action).
        if (view && loc && !spiritIndex(next, e.uid)) {
          ghosted.add(e.uid);
          const delay = t + (combatBeat ? ms(380) : ms(250));
          const kind: GhostFx['kind'] = e.type === 'bounced' ? 'bounce' : returning.has(e.uid) ? 'perennial' : 'fall';
          const life = kind === 'perennial' ? ms(900) : ms(650);
          add('ghosts', { id: nextId(), view, index: loc.index, kind, delay }, delay + life);
          bump(delay + life - ms(50));
        }
        if (e.type === 'bounced' && e.owner === 'player' && !view?.isToken) {
          add('notices', { id: nextId(), text: `${getCardDef(e.defId).name} returns to your hand`, delay: t }, ms(1500));
        }
        break;
      }
      case 'discard':
        add('notices', { id: nextId(), text: `${e.player === 'player' ? 'You discard' : `${opts.enemyName} discards`} ${getCardDef(e.defId).name}`, delay: t }, ms(1800));
        bump(t + ms(700));
        break;
      case 'recall':
        if (perennials.has(ei)) {
          const whose = e.player === 'player' ? 'your' : `${opts.enemyName}'s`;
          notice(`${getCardDef(e.defId).name} returns to ${whose} hand (Perennial)`, '🔁');
        } else {
          notice(`${e.player === 'player' ? 'You recall' : `${opts.enemyName} recalls`} ${getCardDef(e.defId).name}`);
        }
        break;
      case 'draw':
        if (e.player === 'enemy' && next.phase !== 'mulligan') {
          add('floats', { id: nextId(), at: 'h:enemy', text: `+${e.count}`, cls: 'info', delay: t }, ms(1000));
        }
        break;
      case 'gameOver':
        gameOverAt = Math.max(t, total) + ms(500);
        break;
    }
  });

  // Nettle: one notice for the whole step.
  if (pricked.length > 0) {
    const first = pricked[0];
    const thorny = viewIn(prev, first.thorny) ?? viewIn(next, first.thorny);
    const victim = viewIn(prev, first.victim) ?? viewIn(next, first.victim);
    const text =
      pricked.length === 1 && thorny && victim
        ? `${thorny.def.name} pricks ${victim.def.name} (Nettle)`
        : `Nettle pricks ${pricked.length === 1 ? 'an attacker' : `${pricked.length} spirits`} for 1 damage`;
    add('notices', { id: nextId(), text, icon: '🌵', delay: t }, ms(1800));
  }
  // Sacrifices: "You offer up X" (no event of its own: the engine logs it).
  for (const l of lines) {
    const m = OFFER_LINE.exec(l);
    if (!m) continue;
    const who = m[1].startsWith('You') ? 'You offer up' : `${opts.enemyName} offers up`;
    add('notices', { id: nextId(), text: `${who} ${m[2]}`, icon: '🩸', delay: t }, ms(1800));
    bump(t + ms(700));
  }
  return { entries, total, gameOverAt };
}

/** Insert fading ghosts back into a row of current spirit views (by their old index). */
export function withGhosts(views: SpiritView[], ghosts: readonly GhostFx[], owner: PlayerId): Array<{ view: SpiritView; ghost?: GhostFx }> {
  const out: Array<{ view: SpiritView; ghost?: GhostFx }> = views.map((view) => ({ view }));
  const present = new Set(views.map((v) => v.uid));
  const mine = ghosts.filter((g) => g.view.owner === owner && !present.has(g.view.uid)).sort((a, b) => a.index - b.index);
  for (const g of mine) {
    const at = Math.min(g.index, out.length);
    out.splice(at, 0, { view: g.view, ghost: g });
  }
  return out;
}
