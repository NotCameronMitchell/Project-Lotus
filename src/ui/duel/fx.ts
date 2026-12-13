/**
 * Turn the engine's `duel.events` (what the last action did) into short-lived
 * visual effects: floating numbers, pulses, fading "ghost" spirits, a cast
 * spotlight, turn banners and small notices. Pure: `buildFx` only reads the
 * previous and next states; the hook in useDuelFx.ts schedules/removes items.
 */
import { getCardDef, getSpiritViews } from '../../engine';
import type { DuelState, GameEvent, PlayerId, SpiritView, TargetRef } from '../../engine';
import { refKey, targetName } from './logic';

export interface FloatFx {
  id: number;
  /** refKey of the target: 's:<uid>' or 'p:<player>'. */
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
  kind: 'fall' | 'bounce';
  delay: number;
}

/** A temporary class on a spirit (pulse when attacking, pop when arriving...). */
export interface MarkFx {
  id: number;
  uid: string;
  cls: 'attack' | 'block' | 'arrive' | 'hit' | 'buff';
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
  delay: number;
}

export interface NoticeFx {
  id: number;
  text: string;
  delay: number;
}

export interface FxState {
  floats: FloatFx[];
  ghosts: GhostFx[];
  marks: MarkFx[];
  flashes: FlashFx[];
  spots: SpotFx[];
  banners: BannerFx[];
  notices: NoticeFx[];
}

export const EMPTY_FX: FxState = { floats: [], ghosts: [], marks: [], flashes: [], spots: [], banners: [], notices: [] };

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

  for (const e of events) {
    switch (e.type) {
      case 'turnStart': {
        const mine = e.player === 'player';
        add('banners', { id: nextId(), text: mine ? 'Your turn' : `${opts.enemyName}'s turn`, sub: `Turn ${e.turn}`, mine, delay: t }, ms(1100));
        bump(t + ms(mine ? 700 : 900));
        t += ms(mine ? 250 : 450);
        break;
      }
      case 'cast': {
        const mine = e.player === 'player';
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
        add('floats', { id: nextId(), at: refKey(e.target), text: `-${e.amount}`, cls: 'dmg', delay: t }, ms(1000));
        if (e.target.kind === 'spirit') add('marks', { id: nextId(), uid: e.target.uid, cls: 'hit', delay: t }, ms(450));
        hitPlayer(e.target, 'hurt', t);
        bump(t + ms(900));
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
          add('ghosts', { id: nextId(), view, index: loc.index, kind: e.type === 'spiritFell' ? 'fall' : 'bounce', delay }, delay + ms(650));
          bump(delay + ms(600));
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
        add('notices', { id: nextId(), text: `${e.player === 'player' ? 'You recall' : `${opts.enemyName} recalls`} ${getCardDef(e.defId).name}`, delay: t }, ms(1800));
        bump(t + ms(700));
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
