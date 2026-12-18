import { KEYWORD_INFO } from '../../engine/types';
import type { Keyword } from '../../engine/types';
import { KeywordIcon } from './icons';

export interface KeywordChipsProps {
  keywords: readonly Keyword[];
  /** Glyph only (tiny), e.g. on small cards. */
  compact?: boolean;
  /** Called with the keyword when a chip is tapped (chips are static spans otherwise). */
  onChipClick?: (k: Keyword) => void;
  class?: string;
}

/** Keyword chips: glyph + name (or glyph only when compact). Title = rules text. */
export function KeywordChips({ keywords, compact, onChipClick, class: cls }: KeywordChipsProps) {
  if (keywords.length === 0) return null;
  return (
    <span class={`kw-chips ${compact ? 'kw-compact' : ''} ${cls ?? ''}`}>
      {keywords.map((k) => {
        const info = KEYWORD_INFO[k];
        const content = (
          <>
            <span class="kw-glyph">
              <KeywordIcon k={k} />
            </span>
            {!compact && <span class="kw-name">{info.name}</span>}
          </>
        );
        return onChipClick ? (
          <button
            type="button"
            key={k}
            class="kw-chip"
            title={`${info.name}: ${info.text}`}
            onClick={(e) => {
              e.stopPropagation();
              onChipClick(k);
            }}
          >
            {content}
          </button>
        ) : (
          <span key={k} class="kw-chip" title={`${info.name}: ${info.text}`}>
            {content}
          </span>
        );
      })}
    </span>
  );
}

/** Glossary rows (glyph, name, rules text) for a list of keywords. */
export function KeywordGlossary({ keywords }: { keywords: readonly Keyword[] }) {
  if (keywords.length === 0) return null;
  return (
    <dl class="kw-glossary">
      {keywords.map((k) => {
        const info = KEYWORD_INFO[k];
        return (
          <div class="kw-row" key={k}>
            <dt>
              <span class="kw-glyph">
                <KeywordIcon k={k} />
              </span>{' '}
              {info.name}
            </dt>
            <dd>{info.text}</dd>
          </div>
        );
      })}
    </dl>
  );
}
