/**
 * The Almanac (FC-01): the gardener's rulebook, offline. Shown as the Herbarium's third tab and
 * as a tall sheet over any screen (Home, Settings, a note, the welcome page, the duel menu).
 * This module and its CSS form their own lazy chunk.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CardFace } from '../components/CardFace';
import { showCardDetail } from '../components/CardDetailSheet';
import { Icon, IconText } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { withPress } from '../feel/press';
import { ALMANAC_SUB, ALMANAC_TITLE, ALMANAC_UI, sections } from './content';
import type { Entry, Section } from './content';
import type { AlmanacTarget, SectionId } from './nav';
import { onSeenChange, seenNote } from './seen';
import './almanac.css';

const sectionDomId = (id: SectionId) => `almanac-${id}`;
const entryDomId = (section: SectionId, id: string) => `almanac-${section}-${id}`;

/** Scrolls the element into view inside its scrolling ancestor, below the sticky nav. */
function scrollToEl(el: HTMLElement | null, smooth: boolean): void {
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
}

function EntryView({ section, entry, target }: { section: SectionId; entry: Entry; target: boolean }) {
  const isNote = entry.note !== undefined;
  const unmet = isNote && !seenNote(entry.note as string);
  return (
    <article
      class={`almanac-entry${entry.card ? ' has-card' : ''}${target ? ' is-target' : ''}`}
      id={entryDomId(section, entry.id)}
      data-entry={entry.id}
      data-note={entry.note}
      data-testid={isNote ? `almanac-note-${entry.note}` : undefined}
    >
      {entry.card && (
        <div class="almanac-card">
          <CardFace card={entry.card} size="sm" onClick={() => showCardDetail(entry.card as string)} />
        </div>
      )}
      <div class="almanac-entry-text">
        <h3 class="almanac-entry-title">
          {entry.icon && <Icon name={entry.icon} class="almanac-entry-icon" />}
          <span>{entry.title}</span>
          {unmet && <span class="almanac-tag">{ALMANAC_UI.notMet}</span>}
        </h3>
        {entry.lines.map((l, i) => (
          <p key={i} class={i === 0 ? 'almanac-line' : 'almanac-line is-more'}>
            <IconText text={l} />
          </p>
        ))}
      </div>
    </article>
  );
}

function SectionView({ section, target }: { section: Section; target: AlmanacTarget | undefined }) {
  return (
    <section class="almanac-section" id={sectionDomId(section.id)} data-section={section.id} aria-labelledby={`${sectionDomId(section.id)}-h`}>
      <h2 class="almanac-section-title" id={`${sectionDomId(section.id)}-h`}>
        <span class="almanac-medal" aria-hidden="true">
          <Icon name={section.icon} />
        </span>
        <span>{section.title}</span>
      </h2>
      <p class="almanac-intro">{section.intro}</p>
      <div class="almanac-entries">
        {section.entries.map((e) => (
          <EntryView key={e.id} section={section.id} entry={e} target={!!target?.note && e.note === target.note} />
        ))}
      </div>
    </section>
  );
}

/** The Almanac's body: the section chips and every section. */
export function AlmanacView({ target }: { target?: AlmanacTarget }) {
  const all = useMemo(sections, []);
  const root = useRef<HTMLDivElement>(null);
  const [, setRev] = useState(0);
  useEffect(() => onSeenChange(() => setRev((r) => r + 1)), []);
  useEffect(() => {
    if (!target) return;
    const at = (sel: string) => root.current?.querySelector(sel) as HTMLElement | null;
    const el = target.note
      ? at(`[data-note="${target.note}"]`)
      : target.section && target.entry
        ? (at(`#${entryDomId(target.section, target.entry)}`) ?? at(`#${sectionDomId(target.section)}`))
        : target.section
          ? at(`#${sectionDomId(target.section)}`)
          : null;
    // After the first layout, so the sheet or tab has its height.
    const raf = requestAnimationFrame(() => scrollToEl(el, false));
    return () => cancelAnimationFrame(raf);
  }, [target?.section, target?.entry, target?.note]);
  return (
    <div class="almanac" data-testid="almanac" ref={root}>
      <p class="almanac-sub">{ALMANAC_SUB}</p>
      <nav class="almanac-nav" aria-label={ALMANAC_UI.sections}>
        {all.map((s) => (
          <button
            key={s.id}
            type="button"
            class="almanac-chip"
            data-testid={`almanac-nav-${s.id}`}
            onClick={withPress(() => scrollToEl(root.current?.querySelector(`#${sectionDomId(s.id)}`) as HTMLElement | null, true))}
          >
            <Icon name={s.icon} />
            <span>{s.title}</span>
          </button>
        ))}
      </nav>
      {all.map((s) => (
        <SectionView key={s.id} section={s} target={target} />
      ))}
    </div>
  );
}

/** The Almanac as a tall sheet over the current screen. */
export function AlmanacSheet({ target, onClose }: { target: AlmanacTarget; onClose: () => void }) {
  return (
    <Sheet
      open
      onClose={onClose}
      class="almanac-sheet"
      title={
        <span class="almanac-sheet-title" data-testid="almanac-sheet">
          <Icon name="almanac" />
          {ALMANAC_TITLE}
        </span>
      }
    >
      <AlmanacView target={target} />
    </Sheet>
  );
}

export default AlmanacView;
