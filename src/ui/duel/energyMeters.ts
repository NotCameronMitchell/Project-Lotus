/**
 * LR-09: the energy row as one pip meter per element. Shrines, energy talismans and the
 * floating pool of one element share a meter: ready sources first (filled pips), then
 * exhausted ones (hollow), then the pool's glowing pips. A dual shrine, or a talisman that
 * makes one of several elements, gets a meter of its own (its energy is either element).
 * Pure: the row renders it and remembers each meter's ready count to flash spent pips.
 */
import { ELEMENTS, ELEMENT_INFO, getCardDef, hasSay, isSick, isWindsown, spurOptions } from '../../engine';
import type { DuelState, Element, PlayerId, PlayerState, SpiritInPlay, TalismanInPlay } from '../../engine';

export type PipKind = 'shrine' | 'talisman' | 'pool';

export interface EnergyPip {
  kind: PipKind;
  /** Filled: ready to pay (pool pips always are). */
  on: boolean;
}

export interface EnergyMeter {
  /** `tide`, `ember+tide` (a dual source) or `any` (floating energy of any element). */
  key: string;
  elements: readonly Element[];
  /** The meter's glyphs: one per element, ✨ for any. */
  glyph: string;
  /** "Tide", "Ember or Tide", "Any element". */
  name: string;
  /** A source card to show on long-press (the first shrine's, else the first talisman's). */
  defId: string | null;
  /** Every source uid in the meter (the stake prompt's payment outline). */
  uids: string[];
  /** Ready pips (sources and pool) and all pips. */
  ready: number;
  total: number;
  /** Floating energy in this meter. */
  pool: number;
  pips: EnergyPip[];
}

const ANY: Element[] = [];

function keyOf(elements: readonly Element[]): string {
  return elements.length === 0 ? 'any' : elements.join('+');
}

function rank(m: EnergyMeter): number {
  if (m.key === 'any') return 100;
  const a = ELEMENTS.indexOf(m.elements[0]);
  if (m.elements.length === 1) return a;
  return 10 + a + ELEMENTS.indexOf(m.elements[1]) / 10;
}

/** The player's energy meters in wheel order (dual meters after singles, `any` last). */
export function energyMeters(ps: Pick<PlayerState, 'shrines' | 'talismans' | 'pool'>): EnergyMeter[] {
  const map = new Map<string, EnergyMeter & { sources: Array<{ kind: PipKind; on: boolean; shrine: boolean }> }>();
  const meter = (elements: readonly Element[]) => {
    const key = keyOf(elements);
    let m = map.get(key);
    if (!m) {
      const sorted = elements.slice().sort((a, b) => ELEMENTS.indexOf(a) - ELEMENTS.indexOf(b));
      m = {
        key,
        elements: sorted,
        glyph: sorted.length === 0 ? '✨' : sorted.map((e) => ELEMENT_INFO[e].glyph).join(''),
        name: sorted.length === 0 ? 'Any element' : sorted.map((e) => ELEMENT_INFO[e].name).join(' or '),
        defId: null,
        uids: [],
        ready: 0,
        total: 0,
        pool: 0,
        pips: [],
        sources: [],
      };
      map.set(key, m);
    }
    return m;
  };
  for (const s of ps.shrines) {
    const def = getCardDef(s.defId);
    const els = def.elements.slice().sort((a, b) => ELEMENTS.indexOf(a) - ELEMENTS.indexOf(b));
    const m = meter(els);
    m.sources.push({ kind: 'shrine', on: !s.exhausted, shrine: true });
    m.uids.push(s.uid);
    if (!m.defId) m.defId = s.defId;
  }
  for (const t of ps.talismans) {
    const def = getCardDef(t.defId);
    const makes = def.produces ?? [];
    if (makes.length === 0) continue;
    const els = ELEMENTS.every((e) => makes.includes(e)) ? ANY : makes.slice().sort((a, b) => ELEMENTS.indexOf(a) - ELEMENTS.indexOf(b));
    const m = meter(els);
    m.sources.push({ kind: 'talisman', on: !t.exhausted, shrine: false });
    m.uids.push(t.uid);
    if (!m.defId) m.defId = t.defId;
  }
  for (const p of ps.pool) {
    const m = meter(p === 'any' ? ANY : [p]);
    m.pool++;
  }
  const out: EnergyMeter[] = [];
  for (const m of map.values()) {
    // Ready first (shrines before talismans), then spent, then the pool's glowing pips.
    const ready = m.sources.filter((s) => s.on).sort((a, b) => Number(b.shrine) - Number(a.shrine));
    const spent = m.sources.filter((s) => !s.on).sort((a, b) => Number(b.shrine) - Number(a.shrine));
    const pips: EnergyPip[] = [
      ...ready.map((s) => ({ kind: s.kind, on: true })),
      ...spent.map((s) => ({ kind: s.kind, on: false })),
      ...Array.from({ length: m.pool }, () => ({ kind: 'pool' as const, on: true })),
    ];
    const { sources: _sources, ...rest } = m;
    out.push({ ...rest, pips, ready: ready.length + m.pool, total: pips.length });
  }
  return out.sort((a, b) => rank(a) - rank(b));
}

/**
 * The pips that just went out: for each meter, the indexes that were filled with the
 * previous ready count and are hollow now (ready sources come first, so they are the
 * slots from the new ready count up to the old one, among source pips).
 */
export function spentPips(prev: ReadonlyMap<string, number>, meters: readonly EnergyMeter[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const m of meters) {
    const sourceReady = m.ready - m.pool;
    const before = prev.get(m.key);
    if (before === undefined || before <= sourceReady) continue;
    const sources = m.total - m.pool;
    const idx: number[] = [];
    for (let i = sourceReady; i < Math.min(before, sources); i++) idx.push(i);
    if (idx.length) out.set(m.key, idx);
  }
  return out;
}

/** Each meter's ready source count (what `spentPips` compares against next time). */
export function readySources(meters: readonly EnergyMeter[]): Map<string, number> {
  return new Map(meters.map((m) => [m.key, m.ready - m.pool]));
}

/**
 * Whether `perm` holds a Spur its controller could use once they have the say: ready, not
 * sick (R-S9: a spirit that arrived this turn without Swift can't Spur), and with a life cost,
 * if any, that leaves them alive (R-S8). Energy, targets and the Bud's room are left to the
 * moment of the say, as with a held Windsown card.
 */
function holdsSpur(state: DuelState, player: PlayerId, perm: SpiritInPlay | TalismanInPlay): boolean {
  if (perm.exhausted || isSick(state, perm.uid)) return false;
  const life = state.players[player].life;
  return (getCardDef(perm.defId).abilities ?? []).some((a) => a.kind === 'spur' && !(a.life !== undefined && a.life > 0 && !(life > a.life)));
}

/**
 * The Tailwind chip (0b: "Ready energy you're holding that can carry a Windsown card or Spur
 * in"): your ready energy, outside your own time (your main phase with nothing budding),
 * while you hold a Windsown card or a Spur you could use. While you hold the say the Spur half
 * is the engine's own list of usable Spurs (the gems' "ready"), so the chip never promises a
 * Spur the rules forbid. Null when there is none to show.
 */
export function tailwindOf(state: DuelState, ready: number, player: PlayerId = 'player'): number | null {
  if (ready <= 0 || state.phase === 'mulligan' || state.phase === 'ended') return null;
  const ownTime = state.active === player && (state.phase === 'main1' || state.phase === 'main2') && state.bud.length === 0;
  if (ownTime) return null;
  const ps = state.players[player];
  const windsown = ps.hand.some((c) => isWindsown(getCardDef(c.defId)));
  if (windsown) return ready;
  const spur = hasSay(state, player) ? spurOptions(state, player).length > 0 : [...ps.spirits, ...ps.talismans].some((p) => holdsSpur(state, player, p));
  return spur ? ready : null;
}
