import { useState } from 'preact/hooks';
import { actions, useStore } from '../store';
import { Button } from '../components/Button';
import { ConfirmModal } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import { APP_VERSION, DOCS_URL } from '../components/version';

function ToggleRow({
  title,
  sub,
  checked,
  onChange,
  testId,
}: {
  title: string;
  sub?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}) {
  return (
    <label class="list-item" data-testid={testId}>
      <span class="list-item-text">
        <span class="list-item-title" style={{ display: 'block' }}>
          {title}
        </span>
        {sub && <span class="list-item-sub">{sub}</span>}
      </span>
      <span class="toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
        <span class="toggle-track" />
      </span>
    </label>
  );
}

/** Settings: animation speed, reset progress (double confirm), version, docs link. (Sound returns with audio.) */
export function SettingsScreen() {
  const settings = useStore((s) => s.meta.settings);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);

  return (
    <div class="screen settings-screen" data-testid="settings-screen">
      <TopBar title="Settings" onBack={() => actions.navigate('home')} />
      <div class="screen-body stack-lg">
        <section>
          <h2 class="section-label">Game</h2>
          <div class="list">
            <ToggleRow
              title="Fast animations"
              sub="Halves the delays between enemy moves and effects."
              checked={settings.fastAnimations}
              onChange={(v) => actions.setSettings({ fastAnimations: v })}
              testId="setting-fast"
            />
            {/* No audio yet: the Sound switch is hidden until there is something to switch. */}
          </div>
        </section>

        <section>
          <h2 class="section-label">Progress</h2>
          <div class="panel stack-sm">
            <p class="small muted">
              Erase all petals, upgrades, unlocks and stats, and abandon the current run. Settings are kept.
            </p>
            <Button variant="danger" onClick={() => setResetStep(1)}>
              Reset progress
            </Button>
          </div>
        </section>

        <section>
          <h2 class="section-label">About</h2>
          <div class="list">
            <div class="list-item">
              <span class="list-item-text">
                <span class="list-item-title">Version</span>
              </span>
              <span class="muted">{APP_VERSION}</span>
            </div>
            <a class="list-item" href={DOCS_URL} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
              <span class="list-item-text">
                <span class="list-item-title" style={{ display: 'block', color: 'var(--text)' }}>
                  Rules &amp; design notes
                </span>
                <span class="list-item-sub">docs/DESIGN.md — how duels, runs and the Lotus Tree work</span>
              </span>
              <span class="muted" aria-hidden="true">
                ↗
              </span>
            </a>
          </div>
          <p class="tiny faint text-center" style={{ marginTop: '14px' }}>
            Project Lotus · an original card duel in a moonlit garden.
          </p>
        </section>
      </div>

      <ConfirmModal
        open={resetStep === 1}
        title="Reset all progress?"
        message="Your petals, Lotus Tree upgrades, unlocks, stats and any run in progress will be erased."
        confirmLabel="Continue"
        danger
        onCancel={() => setResetStep(0)}
        onConfirm={() => setResetStep(2)}
      />
      <ConfirmModal
        open={resetStep === 2}
        title="Are you completely sure?"
        message="This cannot be undone. The garden will start over from seed."
        confirmLabel="Erase everything"
        danger
        onCancel={() => setResetStep(0)}
        onConfirm={() => {
          setResetStep(0);
          actions.resetProgress();
        }}
      />
    </div>
  );
}
