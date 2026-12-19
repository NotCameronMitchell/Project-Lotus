/** The icon each Almanac note shows (its tiny illustration, and its row in the Almanac). */
import type { IconName } from '../components/icons';
import type { NoteId } from '../duel/copy';

export const NOTE_ICON: Record<NoteId, IconName> = {
  energy: 'energy',
  attack: 'attack',
  block: 'block',
  fallen: 'fallen',
  bud: 'bud',
  windsown: 'windsown',
  handsown: 'handsown',
  spur: 'spur',
  arrived: 'arrived',
  tailwind: 'tailwind',
  nip: 'nip',
  drop: 'drop',
  offering: 'offer',
  thicket: 'thicket',
  rake: 'target',
  brink: 'duel',
  tillDawn: 'tillDawn',
  ability: 'ability',
  order: 'log',
  both: 'whirl',
  stake: 'lock',
  resumeSay: 'sunrise',
};
