/**
 * LR-06 (Drop 1 stop list): where a long one-word name may break. Many card names join two
 * words into one ("Knotwood", "Sparkfall", "Widowmother"). When such a word is wider than a
 * line, a name band may break it at that join and show a hyphen ("Knot-" / "wood"), as a
 * printed book would; it never breaks a word anywhere else.
 *
 * The join is found from the word's tail: a short list of plain English words that close the
 * game's compounds. Only the longest tail that leaves at least three letters in front counts,
 * so "Firecracker" breaks as "Fire-cracker" and "Sparrow" (no listed tail) never breaks; a few
 * words that only look like compounds ("Warden") are kept whole. This is display only: card data
 * is untouched.
 */

/** Words that close the game's compound names (lower case). Kept to words that read whole. */
export const COMPOUND_TAILS: ReadonlySet<string> = new Set([
  'back', 'banner', 'bark', 'bed', 'blade', 'blast', 'bloom', 'born', 'bound', 'brood', 'builder', 'cap', 'cat', 'chant',
  'cheek', 'cinder', 'claw', 'cloak', 'coil', 'coming', 'counting', 'cracker', 'crest', 'crown', 'cushion', 'deep', 'den',
  'fair', 'fall', 'father', 'feather', 'fell', 'fen', 'fin', 'finder', 'fire', 'fish', 'fist', 'flame', 'flare', 'flower',
  'fly', 'foam', 'fold', 'foot', 'forged', 'garden', 'gate', 'ghost', 'gill', 'glass', 'grave', 'green', 'grown', 'hawk',
  'heart', 'hoard', 'hoof', 'hog', 'horn', 'house', 'image', 'ink', 'jaw', 'keeper', 'knuckle', 'lake', 'lance', 'less',
  'life', 'light', 'lit', 'lore', 'mane', 'master', 'maw', 'mist', 'moor', 'moss', 'mother', 'mouse', 'night', 'pad',
  'pelt', 'pepper', 'petal', 'plume', 'pocket', 'pod', 'pool', 'puff', 'pull', 'rider', 'ringer', 'rise', 'rock', 'root',
  'rose', 'scale', 'scarab', 'scorch', 'sear', 'seed', 'seeker', 'shade', 'shrine', 'shroud', 'side', 'singer', 'spot',
  'spring', 'star', 'step', 'stone', 'stool', 'storm', 'stream', 'stride', 'swell', 'tail', 'taker', 'thing', 'trail',
  'veil', 'vine', 'wake', 'walker', 'ward', 'warden', 'warm', 'watch', 'water', 'weave', 'weed', 'well', 'where',
  'whisper', 'wing', 'wood', 'works',
]);

/** Words that end in a listed tail but are not compounds ("War-den"). */
const NOT_COMPOUND: ReadonlySet<string> = new Set(['burden', 'garden', 'golden', 'hidden', 'linden', 'maiden', 'sauropod', 'sudden', 'warden', 'wooden']);

/** The fewest letters kept on each side of a join. */
const MIN_PART = 3;

/**
 * Where `word` may break at a compound join: the index of the tail's first letter, or -1 when
 * it has none. A possessive ("Trailfinder’s") or trailing punctuation ("Umbravore,") stays with
 * the tail; a word with a hyphen of its own already breaks there and is left alone.
 */
export function compoundSplit(word: string): number {
  if (word.includes('-')) return -1;
  const core = word.replace(/(?:['’]s)?[,.!?;:]*$/, '');
  const lower = core.toLowerCase();
  if (NOT_COMPOUND.has(lower)) return -1;
  let best = -1;
  for (let i = MIN_PART; i <= lower.length - MIN_PART; i++) {
    if (!/[a-z]/.test(lower[i - 1]) || !COMPOUND_TAILS.has(lower.slice(i))) continue;
    best = i;
    break; // the first hit from the left is the longest tail
  }
  return best;
}
