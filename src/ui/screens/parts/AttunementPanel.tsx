import { ELEMENTS, ELEMENT_INFO, tryGetCardDef } from '../../../engine';
import type { Element, RunState } from '../../../engine';
import { canReattune, isEnergyTalisman, shrineTarget } from '../../../run';
import { actions } from '../../store';
import { Button } from '../../components/Button';
import { ElementBadge } from '../../components/ElementBadge';
import { showCardDetail } from '../../components/CardDetailSheet';
import { basicShrines, draftedShrines, groupDeck, pipCounts, plural, shrineRuleText, zeroByElement } from './deckInfo';
import { Segmented } from './Segmented';
import { Icon } from '../../components/icons';
import { openAlmanac } from '../../almanac/nav';

/** Stacked share bar (one segment per element, proportional to `values`). */
function ShareBar({ values, label }: { values: Record<Element, number>; label: string }) {
  const total = ELEMENTS.reduce((s, e) => s + values[e], 0);
  return (
    <div class="share-row">
      <span class="share-label tiny faint">{label}</span>
      <div
        class="share-bar"
        role="img"
        aria-label={`${label}: ${
          ELEMENTS.filter((e) => values[e] > 0)
            .map((e) => `${ELEMENT_INFO[e].name} ${values[e]}`)
            .join(', ') || 'none'
        }`}
      >
        {total === 0 ? (
          <span class="share-empty" />
        ) : (
          ELEMENTS.filter((e) => values[e] > 0).map((e) => (
            <span key={e} class={`share-seg el-grad el-${e}`} style={{ flexGrow: values[e] }} />
          ))
        )}
      </div>
    </div>
  );
}

export interface AttunementPanelProps {
  run: RunState;
  /** Read-only (e.g. while a duel is in progress). */
  locked?: boolean;
}

/**
 * Shrine attunement (DESIGN 6.4): Auto/Manual toggle, per-element shrine counts
 * with −/+ in manual mode, pip counts, and the target vs current total.
 */
export function AttunementPanel({ run, locked }: AttunementPanelProps) {
  const manual = run.attunement === 'manual';
  const pips = pipCounts(run.deck);
  const shrines = { ...zeroByElement(), ...run.shrines };
  const duals = groupDeck(draftedShrines(run));
  const dualTotal = duals.reduce((s, d) => s + d.count, 0);
  // Energy talismans are extra energy sources on top of the shrine target (listed, not counted).
  const energyTalismans = groupDeck(run.deck.filter((id) => isEnergyTalisman(tryGetCardDef(id))));
  const total = basicShrines(run) + dualTotal;
  const target = shrineTarget(run);
  const diff = total - target;

  // Shrine share including the elements dual shrines provide (each dual counts half for each element).
  const shrineShare = { ...shrines };
  for (const d of duals) for (const e of d.def.elements) shrineShare[e] += d.count / d.def.elements.length;

  const shown = manual || locked ? ELEMENTS : ELEMENTS.filter((e) => pips[e] > 0 || shrines[e] > 0);
  const rows = shown.length > 0 ? shown : ELEMENTS;

  return (
    <section class="panel attune" aria-label="Shrine attunement">
      <div class="row between attune-head">
        <div class="grow">
          <h2 class="h3">Shrine attunement</h2>
          <p class="tiny muted">
            {locked
              ? 'Attunement can be changed between duels.'
              : manual
                ? 'Set each element’s basic shrines with − and +.'
                : 'Basic shrines follow the pips in your deck.'}
          </p>
        </div>
        <Segmented
          label="Attunement mode"
          block={false}
          disabled={locked}
          value={run.attunement}
          onChange={(m) => actions.setAttunementMode(m)}
          options={[
            { value: 'auto', label: 'Auto', testId: 'attune-auto' },
            { value: 'manual', label: 'Manual', testId: 'attune-manual' },
          ]}
        />
      </div>

      <div class={`attune-total ${diff === 0 ? 'is-ok' : 'is-off'}`} data-testid="attune-total">
        <div class="attune-total-num">
          <span class="attune-big">{total}</span>
          <span class="muted small"> / {target} shrines</span>
        </div>
        <div class="tiny attune-total-note">
          {diff === 0 ? (
            <span class="good">✓ Matches your deck size</span>
          ) : (
            <span class="warn">
              ⚠ {diff > 0 ? `${plural(diff, 'shrine')} more` : `${plural(-diff, 'shrine')} fewer`} than this deck wants
            </span>
          )}
        </div>
        {!locked && canReattune(run) && (
          // Auto, yet off the rule (a run saved before the rule changed): Auto is already
          // chosen, so tapping it does nothing; this attunes in one tap.
          <Button variant="secondary" size="sm" onClick={() => actions.reattune()} data-testid="attune-now">
            Attune to {target}
          </Button>
        )}
      </div>

      <div class="attune-rows">
        {rows.map((e) => (
          <div class="attune-row" key={e} data-element={e}>
            <ElementBadge element={e} size="md" />
            <div class="grow attune-row-text">
              <span class="attune-el-name">{ELEMENT_INFO[e].name}</span>
              <span class="tiny faint">{plural(pips[e], 'pip')}</span>
            </div>
            {manual && !locked ? (
              <div class="stepper">
                <button
                  type="button"
                  class="stepper-btn"
                  aria-label={`One fewer ${ELEMENT_INFO[e].name} shrine`}
                  data-testid={`shrine-minus-${e}`}
                  disabled={shrines[e] <= 0}
                  onClick={() => actions.adjustShrine(e, -1)}
                >
                  −
                </button>
                <span class="stepper-value" aria-live="polite">
                  {shrines[e]}
                </span>
                <button
                  type="button"
                  class="stepper-btn"
                  aria-label={`One more ${ELEMENT_INFO[e].name} shrine`}
                  data-testid={`shrine-plus-${e}`}
                  onClick={() => actions.adjustShrine(e, 1)}
                >
                  +
                </button>
              </div>
            ) : (
              <span class="attune-count">
                <span class="stepper-value">{shrines[e]}</span>
                <span class="tiny faint"> {shrines[e] === 1 ? 'shrine' : 'shrines'}</span>
              </span>
            )}
          </div>
        ))}
      </div>

      {duals.length + energyTalismans.length > 0 && (
        <div class="attune-duals">
          <span class="tiny faint">
            {energyTalismans.length === 0
              ? 'Dual shrines in your deck (count toward the total):'
              : duals.length === 0
                ? 'Energy talismans in your deck (extra energy on top of the total):'
                : 'Dual shrines (count toward the total) and energy talismans (extra energy) in your deck:'}
          </span>
          <div class="row wrap gap-xs">
            {[...duals, ...energyTalismans].map((d) => (
              <button type="button" key={d.id} class="chip" onClick={() => showCardDetail(d.def)}>
                <span aria-hidden="true">{d.def.glyph}</span> {d.def.name}
                {d.count > 1 && <b> ×{d.count}</b>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div class="share">
        <ShareBar label="Pips" values={pips} />
        <ShareBar label="Shrines" values={shrineShare} />
      </div>
      <p class="tiny faint" data-testid="attune-rule">
        {shrineRuleText()}
      </p>
      {/* LR-19: pips are explained once, in the Almanac. */}
      <Button variant="ghost" size="sm" icon={<Icon name="almanac" />} onClick={() => openAlmanac({ section: 'cards', entry: 'pips' })} data-testid="attune-pips">
        About pips
      </Button>
    </section>
  );
}

/** Small "⚠ shrines off" chip for other screens (null when the count matches); it opens the Shrines tab. */
export function ShrineWarning({ run, onClick }: { run: RunState; onClick?: () => void }) {
  const total = basicShrines(run) + draftedShrines(run).length;
  const target = shrineTarget(run);
  if (total === target) return null;
  return (
    <button type="button" class="chip chip-warn" onClick={onClick} data-testid="shrine-warning">
      ⚠ {total} shrines · deck wants {target}
    </button>
  );
}
