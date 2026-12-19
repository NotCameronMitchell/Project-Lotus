/**
 * Low life (plan AF-14). At 5 life or less your heart cracks, a faint red vignette rims the
 * board and a slow heartbeat plays (with a haptic where the device vibrates). It grows
 * stronger when lethal is on the board: the Glimpse shows a loss that reaches your life, or
 * the enemy's spirits that can attack hold power enough to end the duel. Pure, so the tests
 * pin it; DuelBoard plays the sound and sets the vignette.
 */
import type { SpiritView } from '../../engine';

/** Life at or under this is low. */
export const LOW_LIFE = 5;

/** off: nothing; low: life is low; lethal: and lethal is on the board. */
export type LifeAlarm = 'off' | 'low' | 'lethal';

/** The heartbeat's extra gain for each alarm (the `lethal.loop` cue). */
export const HEARTBEAT_GAIN: Record<Exclude<LifeAlarm, 'off'>, number> = { low: 0.55, lethal: 1 };

/** Power the enemy's spirits could swing with (Rooted spirits can't attack). */
export function boardPower(views: readonly SpiritView[]): number {
  let sum = 0;
  for (const v of views) if (v.power > 0 && !v.keywords.includes('rooted')) sum += v.power;
  return sum;
}

/** Whether your life shows the cracked heart. */
export const isCracked = (life: number): boolean => life > 0 && life <= LOW_LIFE;

/**
 * The alarm for your life now. A Glimpse loss that reaches your life is lethal at any life;
 * otherwise the alarm starts at LOW_LIFE, and is lethal when the enemy's board could finish it.
 */
export function lifeAlarm(life: number, enemyPower: number, glimpseLethal: boolean, over: boolean): LifeAlarm {
  if (over || life <= 0) return 'off';
  if (glimpseLethal) return 'lethal';
  if (life > LOW_LIFE) return 'off';
  return enemyPower >= life ? 'lethal' : 'low';
}
