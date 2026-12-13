/**
 * `?sfx`: the sound board (plan 6.9 QA, SH-06 check).
 *
 * Plays every cue of 6.10 with its element variants, shows the render budget
 * (time and buffer size), and has a haptics row that fires each pattern on tap,
 * so the iPhone's switch tick can be felt. Smoke visits it and fails on any
 * console error.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ELEMENT_INFO } from '../../engine/types';
import { getState } from '../store';
import { audio, BUFFER_BUDGET_BYTES, PRERENDER_BUDGET_MS } from './audio';
import type { AudioStats } from './audio';
import { HAPTIC_PATTERN_NAMES, haptics, hapticSwitch } from './haptics';
import type { BuzzResult, HapticPattern } from './haptics';
import { CUE_SPECS, ELEMENT_VARIANTS, resolveCue } from './sfx';
import type { CueBase, CueId, ElementVariant } from './sfx';
import '../screens/screens.css';

/** `?sfx` in the URL opens the sound board instead of the game. */
export function isSoundBoardRequested(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).has('sfx');
}

const GROUPS: Array<{ title: string; cues: CueBase[] }> = [
  { title: 'Taps', cues: ['ui.tap', 'ui.back', 'ui.invalid', 'ui.toggle'] },
  { title: 'Cards', cues: ['card.lift', 'card.flick', 'card.land', 'card.cast', 'shrine.play', 'energy.gain'] },
  {
    title: 'The Bud',
    cues: [
      'bud.close',
      'bud.slipin',
      'bud.unfurl',
      'bud.nip',
      'bud.drop',
      'bud.stake',
      'budding.alert',
      'spur.use',
      'bud.ability',
      'choice.open',
    ],
  },
  {
    title: 'Combat and effects',
    cues: [
      'combat.attack',
      'combat.block',
      'combat.thicket',
      'combat.hit.spirit',
      'combat.hit.player',
      'spirit.fall',
      'heal',
      'buff',
      'debuff',
    ],
  },
  { title: 'Turn flow', cues: ['turn.mine', 'turn.theirs', 'window.rustle', 'window.dusk'] },
  { title: 'Big moments', cues: ['duel.win', 'duel.lose', 'lethal.loop', 'extraTurn', 'wheel', 'wilt'] },
  {
    title: 'Garden screens',
    cues: [
      'draft.deal',
      'draft.take',
      'reseed',
      'reveal.rare',
      'reveal.mythic',
      'petals.count',
      'relic.take',
      'prune',
      'unlock',
      'tree.grow',
      'thorn.pick',
    ],
  },
];

const variantGlyph = (v: ElementVariant): string => (v === 'none' ? '○' : ELEMENT_INFO[v].glyph);
const variantName = (v: ElementVariant): string => (v === 'none' ? 'colorless' : ELEMENT_INFO[v].name);

interface Play {
  id: CueId;
  /** The element option (only `bud.ability` takes one; the families carry it in the id). */
  el?: ElementVariant;
  /** The element variant shown on the button. */
  variant?: ElementVariant;
  key: string;
}

function playsOf(base: CueBase): Play[] {
  const spec = CUE_SPECS[base] as { elements?: true };
  if (!spec.elements) return [{ id: base as CueId, key: base }];
  return ELEMENT_VARIANTS.map((v) =>
    base === 'bud.ability'
      ? { id: 'bud.ability' as CueId, el: v, variant: v, key: `${base}.${v}` }
      : { id: `${base}.${v}` as CueId, variant: v, key: `${base}.${v}` },
  );
}

const ALL_PLAYS: Play[] = GROUPS.flatMap((g) => g.cues.flatMap(playsOf));

const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;

export function SoundBoard() {
  const [stats, setStats] = useState<AudioStats>(() => audio.stats());
  const [volume, setVolume] = useState(() => {
    const v = getState().meta.settings.sfxVolume;
    return v > 0 ? v : 0.7;
  });
  const [last, setLast] = useState<{ key: string; ok: boolean } | null>(null);
  const [buzzed, setBuzzed] = useState<{ name: HapticPattern; res: BuzzResult; checked: boolean | null } | null>(null);
  const [playingAll, setPlayingAll] = useState(false);
  const loop = useRef<{ stop(): void } | null>(null);
  const allTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    audio.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    const t = setInterval(() => setStats(audio.stats()), 250);
    return () => {
      clearInterval(t);
      if (allTimer.current) clearTimeout(allTimer.current);
      loop.current?.stop();
    };
  }, []);

  const play = (p: Play): boolean => {
    audio.unlock();
    if (p.key === 'lethal.loop') {
      if (loop.current) {
        loop.current.stop();
        loop.current = null;
        setLast({ key: p.key, ok: true });
        return true;
      }
      loop.current = audio.play(p.id);
      setLast({ key: p.key, ok: !!loop.current });
      return !!loop.current;
    }
    const h = audio.play(p.id, { el: p.el });
    setLast({ key: p.key, ok: !!h });
    return !!h;
  };

  const playAll = async () => {
    audio.unlock();
    setPlayingAll(true);
    await audio.whenReady();
    let i = 0;
    const step = () => {
      if (i >= ALL_PLAYS.length) {
        setPlayingAll(false);
        return;
      }
      const p = ALL_PLAYS[i++];
      if (p.key === 'lethal.loop') {
        const h = audio.play(p.id);
        setLast({ key: p.key, ok: !!h });
        allTimer.current = setTimeout(() => {
          h?.stop();
          step();
        }, 900);
        return;
      }
      play(p);
      // Leave each cue's own rate limit room (bud.ability waits 250 ms between plays).
      const gap = resolveCue(p.id, p.el)?.spec.minGapMs ?? 0;
      allTimer.current = setTimeout(step, Math.max(180, gap + 30));
    };
    step();
  };

  const fire = (name: HapticPattern) => {
    // Inside the tap's click handler, so the iOS switch tick stays inside the gesture.
    const res = haptics.buzz(name, { force: true });
    const sw = res.path === 'ios' ? hapticSwitch() : null;
    setBuzzed({ name, res, checked: sw ? sw.checked : null });
  };

  const env = haptics.env();
  const note = haptics.note();
  const pathLabel =
    haptics.path() === 'ios' ? 'iPhone switch tick' : haptics.path() === 'vibrate' ? 'vibration' : 'none on this device';
  const overTime = stats.prerenderMs > PRERENDER_BUDGET_MS;
  const overSize = stats.bufferBytes > BUFFER_BUDGET_BYTES;

  return (
    <div class="screen sfx-board" data-testid="sfx-board">
      <div class="screen-body stack">
        <h1 class="h2">Sound board</h1>
        <p class="small muted">
          Every sound cue and haptic pattern. Sounds wake on your first tap; haptics fire on each tap of the row below.
        </p>

        <section
          class="panel stack-sm"
          data-testid="sfx-stats"
          data-ready={String(stats.ready)}
          data-prerender-ms={stats.prerenderMs}
          data-buffer-bytes={stats.bufferBytes}
          data-rendered={stats.rendered}
          data-total={stats.total}
          data-played={stats.played}
          data-render-errors={stats.renderErrors}
          data-supported={String(stats.supported)}
        >
          <div class="sfx-stat-row">
            <span>Sound</span>
            <strong>{!stats.supported ? 'not supported' : stats.unlocked ? stats.state : 'tap to wake'}</strong>
          </div>
          <div class="sfx-stat-row">
            <span>Rendered</span>
            <strong>
              {stats.rendered} / {stats.total}
            </strong>
          </div>
          <div class={`sfx-stat-row ${overTime ? 'is-bad' : ''}`}>
            <span>Render time</span>
            <strong>
              {stats.prerenderMs.toFixed(1)} ms (budget {PRERENDER_BUDGET_MS})
            </strong>
          </div>
          <div class={`sfx-stat-row ${overSize ? 'is-bad' : ''}`}>
            <span>Buffers</span>
            <strong>
              {kb(stats.bufferBytes)} (budget {kb(BUFFER_BUDGET_BYTES)}) · {stats.sampleRate} Hz
            </strong>
          </div>
          <label class="sfx-stat-row">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(volume * 100)}
              aria-label="Volume"
              data-testid="sfx-volume"
              onInput={(e) => setVolume(Number((e.currentTarget as HTMLInputElement).value) / 100)}
            />
          </label>
          <button
            type="button"
            class="btn btn-primary btn-md btn-block"
            data-testid="sfx-play-all"
            disabled={playingAll}
            onClick={() => void playAll()}
          >
            {playingAll ? 'Playing…' : 'Play every cue'}
          </button>
          {last && (
            <p class="tiny muted" data-testid="sfx-last" data-key={last.key} data-ok={String(last.ok)}>
              {last.key} {last.ok ? 'played' : 'skipped (not ready, or too soon after the last one)'}
            </p>
          )}
        </section>

        <section class="panel stack-sm" data-testid="sfx-haptics" data-path={haptics.path()}>
          <h2 class="section-label">Haptics</h2>
          <p class="small muted">
            Path: {pathLabel}
            {env.ios && env.iosMajor !== null ? ` · iOS ${env.iosMajor}` : ''}
          </p>
          {note && <p class="small sfx-note">{note}</p>}
          <div class="sfx-buttons">
            {HAPTIC_PATTERN_NAMES.map((name) => (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                key={name}
                data-testid={`haptic-${name}`}
                onClick={() => fire(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {buzzed && (
            <p
              class="tiny muted"
              data-testid="haptic-last"
              data-name={buzzed.name}
              data-played={String(buzzed.res.played)}
              data-path={buzzed.res.path}
              data-checked={buzzed.checked === null ? '' : String(buzzed.checked)}
            >
              {buzzed.name}: {buzzed.res.played ? 'fired' : 'nothing to fire on this device'}
            </p>
          )}
        </section>

        {GROUPS.map((g) => (
          <section class="panel stack-sm" key={g.title}>
            <h2 class="section-label">{g.title}</h2>
            <div class="sfx-cues">
              {g.cues.map((base) => {
                const plays = playsOf(base);
                if (plays.length === 1)
                  return (
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm sfx-cue"
                      key={base}
                      data-testid={`cue-${base}`}
                      onClick={() => play(plays[0])}
                    >
                      {base}
                    </button>
                  );
                return (
                  <div class="sfx-family" key={base}>
                    <span class="sfx-family-name">{base}</span>
                    <span class="sfx-buttons">
                      {plays.map((p) => (
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm sfx-variant"
                          key={p.key}
                          data-testid={`cue-${p.key}`}
                          aria-label={`${base}, ${variantName(p.variant ?? 'none')}`}
                          onClick={() => play(p)}
                        >
                          {variantGlyph(p.variant ?? 'none')}
                        </button>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        <a class="btn btn-secondary btn-block" href="./">
          Back to the garden
        </a>
      </div>
    </div>
  );
}
