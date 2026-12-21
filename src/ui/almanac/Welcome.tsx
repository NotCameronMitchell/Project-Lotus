/**
 * The welcome page (FC-01, 5.11), shown once on Home in place of the emblem: the 3-panel
 * welcome for a new player, or "What's new in the Bud" for anyone who played before (v0.2 or
 * v0.3.0). Home's menu stays below it, so New run, the Herbarium and Settings work at once.
 * Both pages are kept in the Almanac's First steps. Its own small chunk, loaded only when
 * Home has a page to show.
 */
import { useState } from 'preact/hooks';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { WELCOME, WELCOME_UI, WHATS_NEW } from './welcomeText';
import type { WelcomeKind } from './welcomeKind';
import './welcome.css';

/**
 * `brief` (P10-PROD-09): on a short screen with a run under way, What's new starts as a one-line
 * banner (its title, Read and Got it), so Home's menu and the next foe stay on screen. Read
 * opens the full card.
 */
export function WelcomeCard({ kind, onDone, onAlmanac, brief = false }: { kind: WelcomeKind; onDone: () => void; onAlmanac: () => void; brief?: boolean }) {
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(!brief);
  if (kind === 'whatsNew' && !open) {
    return (
      <section class="welcome-card whats-new-brief panel" data-testid="whats-new" data-brief="true" aria-labelledby="whats-new-title">
        <Icon name="bud" class="welcome-title-icon" />
        <h2 class="whats-new-brief-title" id="whats-new-title">
          {WHATS_NEW.title}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)} data-testid="whats-new-read">
          {WELCOME_UI.read}
        </Button>
        <Button variant="primary" size="sm" onClick={onDone} data-testid="welcome-done">
          {WELCOME_UI.gotIt}
        </Button>
      </section>
    );
  }
  if (kind === 'whatsNew') {
    return (
      <section class="welcome-card panel" data-testid="whats-new" aria-labelledby="whats-new-title">
        <h2 class="welcome-title" id="whats-new-title">
          <Icon name="bud" class="welcome-title-icon" />
          {WHATS_NEW.title}
        </h2>
        <ul class="welcome-lines">
          {WHATS_NEW.lines.map((l, i) => (
            <li key={i}>
              <Icon name={WHATS_NEW.icons[i] ?? 'bud'} class="welcome-line-icon" />
              <span>{l}</span>
            </li>
          ))}
        </ul>
        <div class="welcome-actions">
          <Button variant="ghost" icon={<Icon name="almanac" />} onClick={onAlmanac} data-testid="welcome-almanac">
            {WELCOME_UI.openAlmanac}
          </Button>
          <Button variant="primary" onClick={onDone} data-testid="welcome-done">
            {WELCOME_UI.gotIt}
          </Button>
        </div>
      </section>
    );
  }
  const p = WELCOME[page];
  const last = page === WELCOME.length - 1;
  return (
    <section class="welcome-card panel" data-testid="welcome" data-page={page + 1} aria-labelledby="welcome-title" aria-live="polite">
      <div class="welcome-medal" aria-hidden="true">
        <Icon name={p.icon} />
      </div>
      <h2 class="welcome-title" id="welcome-title">
        {p.title}
      </h2>
      <p class="welcome-line">{p.line}</p>
      <div class="welcome-dots" role="img" aria-label={WELCOME_UI.page(page + 1, WELCOME.length)}>
        {WELCOME.map((_, i) => (
          <span key={i} class={`welcome-dot${i === page ? ' is-on' : ''}`} />
        ))}
      </div>
      <div class="welcome-actions">
        {last ? (
          <Button variant="ghost" icon={<Icon name="almanac" />} onClick={onAlmanac} data-testid="welcome-almanac">
            {WELCOME_UI.openAlmanac}
          </Button>
        ) : (
          <Button variant="ghost" onClick={onDone} data-testid="welcome-skip">
            {WELCOME_UI.skip}
          </Button>
        )}
        <Button variant="primary" onClick={last ? onDone : () => setPage(page + 1)} data-testid={last ? 'welcome-done' : 'welcome-next'}>
          {last ? WELCOME_UI.begin : WELCOME_UI.next}
        </Button>
      </div>
    </section>
  );
}
