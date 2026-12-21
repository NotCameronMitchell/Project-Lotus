/**
 * The Almanac (FC-01): the gardener's rulebook, offline. Shown as the Herbarium's third tab and
 * as a tall sheet over any screen (Home, Settings, a note, the welcome page, the duel menu).
 * This module and its CSS form their own lazy chunk.
 *
 * P10-PROD-04: it mounts in steps, so no open is one long task at 4x: the nav and the sections
 * up to the one asked for first, then a section a frame; a keyword's card face only as it nears
 * the screen (nearScreen.ts, as the Herbarium's faces).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CardFace } from '../components/CardFace';
import { useMountWhenNear, useProgressive } from '../screens/parts/nearScreen';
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

/** A keyword's card: its slot keeps the face's size; the face mounts as it nears the screen. */
function EntryCard({ id }: { id: string }) {
  const [ref, near] = useMountWhenNear<HTMLDivElement>();
  return (
    <div class="almanac-card" ref={ref}>
      {near && <CardFace card={id} size="sm" onClick={() => showCardDetail(id)} />}
    </div>
  );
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
      {entry.card && <EntryCard id={entry.card} />}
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
  // The sections up to the target's mount at once (it is scrolled to), the rest a frame each.
  // Opened at the top (Home's link, the Herbarium tab), even the first section waits a frame:
  // the sheet and its chips lay out alone, while the sheet is still sliding up.
  const want = target?.note
    ? all.findIndex((s) => s.entries.some((e) => e.note === target.note))
    : target?.section
      ? all.findIndex((s) => s.id === target.section)
      : 0;
  const atTop = want <= 0 && !target?.entry && !target?.note;
  const shown = useProgressive(all.length, atTop ? 0 : want + 1, 1);
  // A chip tapped before its section is in scrolls there once it is.
  const [goTo, setGoTo] = useState<SectionId | null>(null);
  const goToSection = (id: SectionId) => {
    const el = root.current?.querySelector(`#${sectionDomId(id)}`) as HTMLElement | null;
    if (el) scrollToEl(el, true);
    else setGoTo(id);
  };
  useEffect(() => {
    if (!goTo) return;
    const el = root.current?.querySelector(`#${sectionDomId(goTo)}`) as HTMLElement | null;
    if (!el) return;
    setGoTo(null);
    scrollToEl(el, true);
  }, [goTo, shown]);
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
            onClick={withPress(() => goToSection(s.id))}
          >
            <Icon name={s.icon} />
            <span>{s.title}</span>
          </button>
        ))}
      </nav>
      {all.slice(0, shown).map((s) => (
        <SectionView key={s.id} section={s} target={target} />
      ))}
      {/* Room below the last section in, so a target in it can scroll to the top. */}
      {shown < all.length && <div class="almanac-pending" aria-hidden="true" />}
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
