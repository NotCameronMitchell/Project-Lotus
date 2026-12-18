import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { ELEMENT_INFO, getGameDb } from '../../../engine';
import type { RelicDef, RunState } from '../../../engine';
import { Button } from '../../components/Button';
import { CardFace } from '../../components/CardFace';
import { ElementBadge } from '../../components/ElementBadge';
import { RelicInfo } from '../../components/RelicChip';
import { TopBar } from '../../components/TopBar';
import { Icon } from '../../components/icons';
import { EnergyCurve } from './EnergyCurve';
import { FAN_CARD_W, FAN_EDGE, deckStripStats, fanByElement, fanRows, fanTurn } from './deckStrip';
import { useElementWidth } from './useSize';
import { plural } from './deckInfo';
import { metaMomentOnce } from './moments';

function relicDef(id: string): RelicDef | undefined {
  try {
    return getGameDb().relics[id];
  } catch {
    return undefined;
  }
}

/** Cuts `ids` into consecutive rows of the given lengths. */
function splitRows(ids: string[], lengths: number[]): string[][] {
  let at = 0;
  return lengths.map((n) => ids.slice(at, (at += n)));
}

function groupName(key: string): string {
  if (key === 'none') return 'Colorless';
  if (key === 'dual') return 'Dual shrines';
  return ELEMENT_INFO[key as keyof typeof ELEMENT_INFO]?.name ?? key;
}

/**
 * "Garden planted" (plan FC-22): between the Sowing and the Moonpath, once per run.
 * The Keepsake rising from its box (when the Keepsake upgrade gave one), the deck fanned by
 * element, its curve, the shrine split, and **Walk the Moonpath**. An element with more
 * cards than one fan fits across the screen fans in rows (WP-21: 23 spells, `fanRows`).
 * The Keepsake sits under the title, above the fans: its reveal is timed from arrival
 * (lid 500 ms, rise 650 ms, `relic.take` at 700 ms), and 23 fanned spells reach past the
 * fold of a phone (P6b review: at 390x844 it played off screen).
 */
export function Planted({ run, onWalk, onHome }: { run: RunState; onWalk: () => void; onHome: () => void }) {
  const fans = fanByElement(run.deck);
  const stats = deckStripStats(run);
  const keepsake = run.relics[0] ? relicDef(run.relics[0]) : undefined;
  const [fansRef, fansWidth] = useElementWidth<HTMLElement>();

  useEffect(() => {
    if (!keepsake) return undefined;
    // Once per run: coming back from Home to the planted garden stays quiet (SH-05).
    const t = setTimeout(() => metaMomentOnce('keepsake.reveal', String(run.seed)), 700);
    return () => clearTimeout(t);
  }, []);

  let dealt = 0;
  return (
    <div class="screen screen-fixed planted-screen" data-testid="planted-screen">
      <TopBar title="Garden planted" onBack={onHome} backLabel="Home (your run is saved)" petals={false} />
      <div class="screen-body stack">
        <header class="planted-hero">
          <span class="planted-emblem anim-card-pop" aria-hidden="true">
            <Icon name="lotus" class="tint" />
          </span>
          <h1 class="planted-title">Your garden is planted</h1>
          <p class="small muted">
            {plural(stats.count, 'seed')} sown. The Moonpath waits.
          </p>
        </header>

        {keepsake && (
          <section class="panel panel-glow planted-keepsake" data-testid="planted-keepsake" aria-label="Keepsake">
            <div class="planted-keepsake-box" aria-hidden="true">
              <span class="relic-box-lid" />
              <span class="planted-keepsake-glyph">{keepsake.glyph}</span>
            </div>
            <div class="planted-keepsake-body">
              <span class="tiny faint">Keepsake</span>
              <span class="relic-option-name">{keepsake.name}</span>
              <RelicInfo relic={keepsake} />
            </div>
          </section>
        )}

        <section class="planted-fans" aria-label="Your deck by element" data-testid="planted-fans" ref={fansRef}>
          {fans.map((g) => (
            <div class="planted-fan" key={g.key}>
              <div class="planted-fan-head">
                {g.key !== 'none' && g.key !== 'dual' ? (
                  <ElementBadge element={g.key} size="sm" />
                ) : (
                  <span class="colorless-mark" aria-hidden="true" />
                )}
                <span class="el-group-name">{groupName(g.key)}</span>
                <span class="el-group-count">×{g.ids.length}</span>
              </div>
              <div class="planted-fan-rows">
                {splitRows(g.ids, fanRows(g.ids.length, fansWidth)).map((row, r) => {
                  const mid = (row.length - 1) / 2;
                  const turn = fanTurn(row.length);
                  return (
                    <div
                      class="planted-fan-cards"
                      key={r}
                      style={{ '--n': row.length, '--edge': `${row.length > 1 ? FAN_EDGE : 0}px` } as JSX.CSSProperties}
                    >
                      {row.map((id, i) => {
                        const order = dealt++;
                        return (
                          <span
                            key={`${id}-${i}`}
                            class="planted-fan-card"
                            style={{ '--r': `${(i - mid) * turn}deg`, '--d': order } as JSX.CSSProperties}
                          >
                            <CardFace card={id} size="sm" width={FAN_CARD_W} />
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <section class="panel stack-sm" aria-label="Curve and shrines">
          <EnergyCurve deck={run.deck} height={40} />
          <div class="row wrap gap-xs planted-shrines" data-testid="planted-shrines">
            <span class="tiny faint">Shrines:</span>
            {stats.shrines.map(({ e, n }) => (
              <ElementBadge key={e} element={e} size="sm" count={n} />
            ))}
            {stats.duals > 0 && <span class="tiny muted">+ {stats.duals} dual</span>}
          </div>
        </section>

      </div>
      <div class="screen-footer">
        <Button variant="primary" size="lg" block icon="🌙" onClick={onWalk} data-testid="walk-moonpath">
          Walk the Moonpath
        </Button>
      </div>
    </div>
  );
}
