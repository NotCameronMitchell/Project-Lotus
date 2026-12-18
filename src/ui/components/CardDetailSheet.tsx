import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { KEYWORDS, tryGetCardDef } from '../../engine';
import type { CardDef, Effect, Keyword } from '../../engine';
import { CardFace } from './CardFace';
import { ElementBadge } from './ElementBadge';
import { KeywordGlossary } from './KeywordChips';
import { Sheet } from './Sheet';
import { Icon, IconText } from './icons';
import { STATIC } from '../duel/copy';

export interface CardDetailOptions {
  /** Current stats (battlefield); default = printed. */
  power?: number;
  toughness?: number;
  damage?: number;
  /** Current keywords (battlefield); default = printed. */
  keywords?: readonly Keyword[];
  /** Extra buttons shown in the sheet footer (e.g. "Play"). Close the sheet with closeCardDetail(). */
  actions?: ComponentChildren;
  /**
   * Compact tray (the duel's play sheet): only the card face, at `cardWidth`,
   * so more of the board stays visible. Full details stay one long-press away.
   */
  compact?: boolean;
  cardWidth?: number;
  /**
   * The duel's `Spur` button (plan 5.7): shown when the card's Spur can be used now. Its tap
   * closes the sheet, then runs `onSpur` (which enters target mode for a targeted Spur).
   */
  spur?: { label: string; text: string; onSpur: () => void };
}

interface DetailRequest extends CardDetailOptions {
  def: CardDef;
}

// A tiny module-level channel so any card anywhere can open the shared sheet.
let current: DetailRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function lookup(id: string): CardDef | undefined {
  try {
    return tryGetCardDef(id);
  } catch {
    return undefined;
  }
}

/** Open the shared card detail sheet (rendered by <CardDetailHost/>, mounted once in App). */
export function showCardDetail(card: CardDef | string, options: CardDetailOptions = {}): void {
  const def = typeof card === 'string' ? lookup(card) : card;
  if (!def) return;
  current = { ...options, def };
  emit();
}

export function closeCardDetail(): void {
  if (!current) return;
  current = null;
  emit();
}

/** Whether the shared card detail sheet (showCardDetail) is open. */
export function useCardDetailOpen(): boolean {
  const [open, setOpen] = useState(current !== null);
  useEffect(() => {
    const l = () => setOpen(current !== null);
    listeners.add(l);
    l();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return open;
}

function allEffects(def: CardDef): Effect[] {
  const out: Effect[] = [...(def.effects ?? [])];
  for (const a of def.abilities ?? []) if (a.kind === 'trigger') out.push(...a.effects);
  return out;
}

/** Keywords worth explaining for a card: its own, granted ones, and those of tokens it creates. */
export function relatedKeywords(def: CardDef, extra: readonly Keyword[] = []): Keyword[] {
  const set = new Set<Keyword>([...(def.keywords ?? []), ...extra]);
  for (const e of allEffects(def)) {
    if (e.kind === 'grantKeyword') set.add(e.keyword);
    if (e.kind === 'summon') for (const k of lookup(e.token)?.keywords ?? []) set.add(k);
  }
  return KEYWORDS.filter((k) => set.has(k));
}

/** Token cards a card can create. */
export function relatedTokens(def: CardDef): CardDef[] {
  const ids = new Set<string>();
  for (const e of allEffects(def)) if (e.kind === 'summon') ids.add(e.token);
  return [...ids].map(lookup).filter((d): d is CardDef => !!d);
}

const RARITY_LABEL: Record<CardDef['rarity'], string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  mythic: 'Mythic',
};

const TYPE_LABEL: Record<CardDef['type'], string> = {
  spirit: 'Spirit',
  rite: 'Rite',
  shrine: 'Shrine',
  talisman: 'Talisman',
};

/** "Rare Spirit", "Mythic Talisman", "Token Spirit". */
export function cardKindLabel(def: CardDef): string {
  return def.token ? `Token ${TYPE_LABEL[def.type]}` : `${RARITY_LABEL[def.rarity]} ${TYPE_LABEL[def.type]}`;
}

/** Body of the detail view: big card, elements/rarity, keyword glossary, tokens. */
/** An offering rite (R-B3): it offers up spirits as it is cast (3.3 item 6). */
export function isOfferingRite(def: CardDef): boolean {
  return def.type === 'rite' && (def.effects ?? []).some((e) => e.kind === 'sacrifice' && e.count > 0);
}

export function CardDetailBody({ def, options = {} }: { def: CardDef; options?: CardDetailOptions }) {
  const keywords = relatedKeywords(def, options.keywords ?? []);
  const tokens = relatedTokens(def);
  if (options.compact) {
    return (
      <div class="card-detail">
        <div class="card-detail-face anim-card-pop">
          <CardFace
            card={def}
            size="lg"
            width={options.cardWidth}
            onLongPress={false}
            power={options.power}
            toughness={options.toughness}
            damage={options.damage}
            keywords={options.keywords}
          />
        </div>
        {isOfferingRite(def) && (
          <p class="small muted card-detail-note" data-testid="offering-detail">
            {STATIC.offeringDetail}
          </p>
        )}
      </div>
    );
  }
  return (
    <div class="card-detail">
      <div class="card-detail-face anim-card-pop">
        <CardFace
          card={def}
          size="lg"
          onLongPress={false}
          power={options.power}
          toughness={options.toughness}
          damage={options.damage}
          keywords={options.keywords}
        />
      </div>
      <div class="row center gap-sm card-detail-meta">
        {def.elements.map((e) => (
          <ElementBadge key={e} element={e} size="sm" showName />
        ))}
        <span class={`badge badge-${def.token ? 'common' : def.rarity}`}>{cardKindLabel(def)}</span>
      </div>
      {def.type === 'talisman' && (
        <section class="card-detail-section">
          <h3 class="section-label">Talisman</h3>
          <p class="small muted">
            A lasting object: it stays on the battlefield, but it isn't a spirit, so it can't attack, block or be damaged.
            {def.produces?.length ? ' Exhaust it for energy, like a shrine. Playing it does not use your shrine for the turn.' : ''}
          </p>
          {!!def.produces?.length && (
            <div class="card-detail-produces">
              <span>Gives energy:</span>
              {def.produces.length === 5 ? (
                <span class="badge">Any element</span>
              ) : (
                def.produces.map((e) => <ElementBadge key={e} element={e} size="sm" showName />)
              )}
            </div>
          )}
        </section>
      )}
      {isOfferingRite(def) && (
        <p class="small muted card-detail-note" data-testid="offering-detail">
          {STATIC.offeringDetail}
        </p>
      )}
      {def.rarity === 'mythic' && !def.token && (
        <p class="small muted card-detail-note">Mythic: a primal card of great power. At most one copy per deck.</p>
      )}
      {keywords.length > 0 && (
        <section class="card-detail-section">
          <h3 class="section-label">Keywords</h3>
          <KeywordGlossary keywords={keywords} />
        </section>
      )}
      {tokens.length > 0 && (
        <section class="card-detail-section">
          <h3 class="section-label">Creates</h3>
          <div class="row gap-sm wrap">
            {tokens.map((t) => (
              <CardFace key={t.id} card={t} size="md" width={128} onLongPress={false} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export interface CardDetailSheetProps extends CardDetailOptions {
  card: CardDef | string | null;
  open: boolean;
  onClose: () => void;
}

/** Controlled card detail sheet (most screens can just use showCardDetail instead). */
export function CardDetailSheet({ card, open, onClose, actions, spur, ...options }: CardDetailSheetProps) {
  const def = card === null ? undefined : typeof card === 'string' ? lookup(card) : card;
  const footer = spur ? (
    <div class="detail-spur" data-testid="detail-spur">
      <div class="detail-spur-text small">
        <IconText text={spur.text} />
      </div>
      <button
        type="button"
        class="btn btn-primary btn-md btn-block"
        data-testid="detail-spur-button"
        onClick={() => {
          onClose();
          spur.onSpur();
        }}
      >
        <Icon name="spur" /> {spur.label}
      </button>
      {actions}
    </div>
  ) : (
    actions
  );
  return (
    <Sheet
      open={open && !!def}
      onClose={onClose}
      title={def?.name}
      footer={footer}
      class={`card-detail-sheet${options.compact ? ' is-compact' : ''}`}
    >
      {def && <CardDetailBody def={def} options={options} />}
    </Sheet>
  );
}

/** Mount once (App does): renders the sheet opened by showCardDetail(). */
export function CardDetailHost() {
  const [req, setReq] = useState<DetailRequest | null>(current);
  useEffect(() => {
    const l = () => setReq(current);
    listeners.add(l);
    l();
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (!req) return null;
  const { def, ...options } = req;
  return <CardDetailSheet card={def} open onClose={closeCardDetail} {...options} />;
}
