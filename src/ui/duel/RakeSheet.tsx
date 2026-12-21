/**
 * The Rake sheet (plan 5.6, R-K6–R-K8): how one of your attackers splits its damage among its
 * Thicket. Opened from the `Rake` chip at your Brink, shown only when `rakeOpen`; it never
 * opens on its own.
 *
 * - One row per blocker: "needs N" (lethal, R-K4) and the 🌵 Nettle warning; tap a row to add
 *   1 damage, press and hold to clear it.
 * - With Overgrow, a `→ Old Ruo` row, enabled only once every blocker has lethal.
 * - `Auto` restores `defaultRake`; `Confirm` sends the `rake` action (only for a valid split).
 * - The body scrolls internally at 360×640 (5.12); the buttons stay in the sticky footer.
 */
import { useEffect, useState } from 'preact/hooks';
import type { DuelState, RakeSplit } from '../../engine';
import { getCardDef, getSpiritView } from '../../engine';
import { CardArt } from '../art/CardArt';
import { Button } from '../components/Button';
import { IconText } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { useLongPress } from '../components/useLongPress';
import { buzz } from '../feel';
import { BUTTON, RAKE } from './copy';
import { rakeAdd, rakeClear, rakeModel, rakeStart } from './thicket';

export interface RakeSheetProps {
  state: DuelState;
  attacker: string | null;
  enemyName: string;
  onConfirm: (attacker: string, split: RakeSplit) => void;
  onClose: () => void;
}

function Pips({ n, needs }: { n: number; needs: number }) {
  const total = Math.max(n, needs);
  return (
    <span class="rake-pips" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} class={`rake-pip ${i < n ? 'is-on' : ''} ${i < needs ? 'is-needed' : ''}`} />
      ))}
    </span>
  );
}

function RakeRowButton(props: { label: string; sub: string; warn?: string; n: number; needs: number; disabled?: boolean; defId?: string; testId: string; onAdd: () => void; onClear: () => void }) {
  const lp = useLongPress(props.disabled ? null : props.onClear, { onClick: props.disabled ? undefined : props.onAdd });
  return (
    <li>
      <button type="button" class={`rake-row ${props.disabled ? 'is-disabled' : ''}`} data-testid={props.testId} data-n={props.n} aria-disabled={props.disabled ? 'true' : undefined} {...lp}>
        {props.defId && (
          <span class="rake-row-art" aria-hidden="true">
            <CardArt def={getCardDef(props.defId)} variant="portrait" />
          </span>
        )}
        <span class="rake-row-main">
          <span class="rake-row-name">{props.label}</span>
          <span class="rake-row-sub small">{props.sub}</span>
          {props.warn && (
            <span class="rake-row-warn small">
              <IconText text={props.warn} tint />
            </span>
          )}
        </span>
        <span class="rake-row-n">
          <Pips n={props.n} needs={props.needs} />
          <span class="rake-row-num">{props.n}</span>
        </span>
      </button>
    </li>
  );
}

export function RakeSheet({ state, attacker, enemyName, onConfirm, onClose }: RakeSheetProps) {
  const [split, setSplit] = useState<RakeSplit | null>(null);
  useEffect(() => {
    setSplit(attacker ? rakeStart(state, attacker) : null);
  }, [attacker]);
  const open = !!attacker && !!split;
  const m = attacker && split ? rakeModel(state, attacker, split) : null;
  const name = attacker ? getSpiritView(state, attacker).def.name : '';
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={RAKE.title}
      class="rake-sheet"
      footer={
        m && attacker && split ? (
          <div class="rake-foot">
            <Button variant="ghost" onClick={() => setSplit(rakeStart({ ...state, combat: state.combat ? { ...state.combat, rake: {} } : null }, attacker))} data-testid="rake-auto">
              {BUTTON.auto}
            </Button>
            <Button variant="primary" disabled={!m.valid} onClick={() => onConfirm(attacker, split)} data-testid="rake-confirm">
              {BUTTON.confirm}
            </Button>
          </div>
        ) : null
      }
    >
      {m && attacker && split && (
        <div class="rake-body" data-testid="rake-sheet">
          <p class="rake-head">
            <span class="rake-attacker">{RAKE.power(name, m.power)}</span>
            <span class={`rake-left small ${m.left !== 0 ? 'is-off' : ''}`} data-testid="rake-left">
              {RAKE.left(m.left)}
            </span>
          </p>
          <p class="rake-how small muted">{RAKE.how}</p>
          <ol class="rake-rows">
            {m.rows.map((r) => (
              <RakeRowButton
                key={r.uid}
                label={r.name}
                sub={RAKE.needs(r.needs)}
                warn={r.nettle ? RAKE.nettle : undefined}
                n={r.assigned}
                needs={r.needs}
                defId={getSpiritView(state, r.uid).def.id}
                testId="rake-row"
                onAdd={() => {
                  buzz('light');
                  setSplit((cur) => (cur ? rakeAdd(state, attacker, cur, r.uid) : cur));
                }}
                onClear={() => setSplit((cur) => (cur ? rakeClear(cur, r.uid) : cur))}
              />
            ))}
            {m.overgrow && (
              <RakeRowButton
                label={RAKE.toPlayer(enemyName)}
                sub={m.playerEnabled ? '' : RAKE.playerLocked}
                n={m.toPlayer}
                needs={0}
                disabled={!m.playerEnabled}
                testId="rake-player"
                onAdd={() => setSplit((cur) => (cur ? rakeAdd(state, attacker, cur, 'player') : cur))}
                onClear={() => setSplit((cur) => (cur ? rakeClear(cur, 'player') : cur))}
              />
            )}
          </ol>
        </div>
      )}
    </Sheet>
  );
}
