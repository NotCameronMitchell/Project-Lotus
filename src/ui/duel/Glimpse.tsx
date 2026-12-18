/**
 * The Glimpse marker (plan 5.6, FC-02): during declareBlockers and Brink each spirit in combat
 * shows its predicted outcome if nothing changes: 🥀 (falls), `−N` (damage taken) or `?` when
 * a random pick decides it (`uncertain`, 2.2). It sits inside the tile footprint (LR-10) and
 * its text is at least 12 px. Hidden during the trigger-only says between and after blows
 * (`glimpseShown`). The life chips show each player's delta (Bars.tsx).
 */
import { IconText } from '../components/icons';
import { GLIMPSE } from './copy';
import type { GlimpseMark } from './thicket';
import { glimpseMarkText } from './thicket';

export type GlimpseUi = { text: string; kind: 'fall' | 'dmg' | 'unsure' };

/** A spirit's marker from its Glimpse outcome, or undefined when nothing happens to it. */
export function glimpseUi(m: GlimpseMark | undefined): GlimpseUi | undefined {
  if (!m) return undefined;
  const text = glimpseMarkText(m);
  if (!text) return undefined;
  return { text, kind: m.uncertain ? 'unsure' : m.falls ? 'fall' : 'dmg' };
}

export function GlimpseMarker({ name, g }: { name: string; g: GlimpseUi }) {
  const what = g.kind === 'fall' ? GLIMPSE.fallsSpoken : g.kind === 'unsure' ? GLIMPSE.unsureSpoken : g.text;
  return (
    <span class={`glimpse-mark is-${g.kind}`} data-testid="glimpse-mark" data-kind={g.kind} role="img" aria-label={GLIMPSE.markLabel(name, what)}>
      <IconText text={g.text} />
    </span>
  );
}
