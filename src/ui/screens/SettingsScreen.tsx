import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { META_KEY, RUN_KEY, savedText } from '../../run';
import { actions, getState, useStore } from '../store';
import type { Settings } from '../store';
import { ConfirmModal } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import { APP_VERSION, DOCS_URL } from '../components/version';
import { audio, buzz, cue, haptics, MUSIC_AVAILABLE, TIPS_AVAILABLE } from '../feel';
import { Segmented } from './parts/Segmented';
import './screens.css';

/** Reminder lines of the two wake settings (0b term table). */
export const WAKE_COPY = {
  light: 'Default: the game wakes you only when you hold a play that fits this moment, and sleeps through the rest.',
  wide: 'Wake me at every moment I could cast or Spur anything.',
} as const;

/** Sub-lines of the calm motion choices. */
export const CALM_COPY = {
  system: 'Follows your device: calm when it asks for reduced motion.',
  on: 'Gentle fades instead of travel, no shaking. Sounds play softer.',
  off: 'Full motion, whatever your device asks for.',
} as const;

/**
 * The export file: the saved progress and run exactly as stored (so a later
 * import, or a bug report, sees the real save), plus what made it.
 */
export function buildExport(metaText: string | null, runText: string | null, version: string, now: Date): string {
  const parse = (t: string | null): unknown => {
    if (t === null) return null;
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  };
  return JSON.stringify(
    { app: 'project-lotus', version, exportedAt: now.toISOString(), meta: parse(metaText), run: parse(runText) },
    null,
    2,
  );
}

function exportSave(): void {
  try {
    const text = buildExport(savedText(META_KEY) ?? JSON.stringify(getState().meta), savedText(RUN_KEY), APP_VERSION, new Date());
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-lotus-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    actions.showToast('Save exported');
  } catch (err) {
    console.warn('[lotus] export failed', err);
    actions.showToast('Could not export the save');
  }
}

function setSetting(partial: Partial<Settings>): void {
  actions.setSettings(partial);
  cue('ui.toggle');
}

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

function ChoiceRow({ title, sub, children }: { title: string; sub: string; children: ComponentChildren }) {
  return (
    <div class="list-item settings-choice">
      <span class="list-item-text">
        <span class="list-item-title" style={{ display: 'block' }}>
          {title}
        </span>
        <span class="list-item-sub">{sub}</span>
      </span>
      {children}
    </div>
  );
}

/** The last non-zero volume, so turning Sound back on restores it. */
let lastVolume = 0.7;

/**
 * Settings (plan 5.10, SH-03): Feel (sound, music, haptics, calm motion, fast
 * animations), Duel (wake, auto-end, tips), Data (export, a quiet Reset row
 * with a double confirm), and About.
 */
export function SettingsScreen() {
  const settings = useStore((s) => s.meta.settings);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const soundOn = settings.sfxVolume > 0;
  if (soundOn) lastVolume = settings.sfxVolume;
  const hapticsNote = haptics.note();

  return (
    <div class="screen settings-screen" data-testid="settings-screen">
      <TopBar title="Settings" onBack={() => actions.navigate('home')} />
      <div class="screen-body stack-lg">
        <section>
          <h2 class="section-label">Feel</h2>
          <div class="list">
            <ToggleRow
              title="Sound"
              sub={soundOn ? 'Sound effects for cards, combat and the Bud.' : 'Off.'}
              checked={soundOn}
              onChange={(v) => {
                const vol = v ? lastVolume || 0.7 : 0;
                audio.setVolume(vol);
                setSetting({ sfxVolume: vol });
              }}
              testId="setting-sound"
            />
            {soundOn && (
              <label class="list-item settings-slider">
                <span class="list-item-title">Volume</span>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={Math.round(settings.sfxVolume * 100)}
                  aria-label="Sound volume"
                  data-testid="setting-volume"
                  onChange={(e) => {
                    const vol = Number((e.currentTarget as HTMLInputElement).value) / 100;
                    audio.setVolume(vol);
                    setSetting({ sfxVolume: vol });
                  }}
                />
                <span class="settings-slider-value" aria-hidden="true">
                  {Math.round(settings.sfxVolume * 100)}
                </span>
              </label>
            )}
            {MUSIC_AVAILABLE && (
              <ToggleRow
                title="Music"
                sub="A quiet garden in the background."
                checked={settings.music}
                onChange={(v) => setSetting({ music: v })}
                testId="setting-music"
              />
            )}
            <ToggleRow
              title="Haptics"
              sub={hapticsNote ?? 'Small taps under your finger as you play.'}
              checked={settings.haptics}
              onChange={(v) => {
                haptics.setEnabled(v);
                setSetting({ haptics: v });
                // Inside the tap, so an iPhone ticks to show it is on.
                if (v) buzz('light');
              }}
              testId="setting-haptics"
            />
            <ChoiceRow title="Calm motion" sub={CALM_COPY[settings.calmMotion]}>
              <Segmented
                label="Calm motion"
                value={settings.calmMotion}
                onChange={(v) => setSetting({ calmMotion: v })}
                options={[
                  { value: 'system', label: 'System', testId: 'setting-calm-system' },
                  { value: 'on', label: 'On', testId: 'setting-calm-on' },
                  { value: 'off', label: 'Off', testId: 'setting-calm-off' },
                ]}
              />
            </ChoiceRow>
            <ToggleRow
              title="Fast animations"
              sub="Halves the delays between enemy moves and effects."
              checked={settings.fastAnimations}
              onChange={(v) => setSetting({ fastAnimations: v })}
              testId="setting-fast"
            />
          </div>
        </section>

        <section>
          <h2 class="section-label">Duel</h2>
          <div class="list">
            <ChoiceRow title="Wake me" sub={WAKE_COPY[settings.wake]}>
              <Segmented
                label="Wake me"
                value={settings.wake}
                onChange={(v) => setSetting({ wake: v })}
                options={[
                  { value: 'light', label: 'Light sleep', testId: 'setting-wake-light' },
                  { value: 'wide', label: 'Wide awake', testId: 'setting-wake-wide' },
                ]}
              />
            </ChoiceRow>
            <ToggleRow
              title="Auto-end"
              sub="With nothing left to play, your turn ends after a 1-second ring. Any tap stops it."
              checked={settings.autoEnd}
              onChange={(v) => setSetting({ autoEnd: v })}
              testId="setting-auto-end"
            />
            {TIPS_AVAILABLE && (
              <ToggleRow
                title="Tips"
                sub="One-time notes when something new happens."
                checked={settings.tips}
                onChange={(v) => setSetting({ tips: v })}
                testId="setting-tips"
              />
            )}
          </div>
        </section>

        <section>
          <h2 class="section-label">Data</h2>
          <div class="list">
            <button type="button" class="list-item settings-row-button" data-testid="setting-export" onClick={exportSave}>
              <span class="list-item-text">
                <span class="list-item-title" style={{ display: 'block' }}>
                  Export save
                </span>
                <span class="list-item-sub">Download your progress, settings and any run as a file.</span>
              </span>
              <span class="muted" aria-hidden="true">
                ⤓
              </span>
            </button>
            <button
              type="button"
              class="list-item settings-row-button settings-danger-row"
              data-testid="setting-reset"
              onClick={() => setResetStep(1)}
            >
              <span class="list-item-text">
                <span class="list-item-title settings-danger-title" style={{ display: 'block' }}>
                  Reset progress
                </span>
                <span class="list-item-sub">Erase petals, upgrades, unlocks, stats and any run. Settings are kept.</span>
              </span>
              <span class="muted" aria-hidden="true">
                ›
              </span>
            </button>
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
