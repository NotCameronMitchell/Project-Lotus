import { describe, expect, it, vi } from 'vitest';
import { buzz, cue, cuesSince, feelActivity, pressFeedback, withPress } from './index';
import { pressedByPerson } from './press';
import { CUE_TRAIL_MAX } from './state';
import * as audio from './audio';

describe('the press language (AF-13)', () => {
  it('adds ui.tap (or the named cue) only when the action asked for no sound of its own', () => {
    const a = { cues: 3, buzzes: 1 };
    expect(pressFeedback(a, a, {})).toEqual({ sound: 'ui.tap', haptic: null });
    expect(pressFeedback(a, a, { sound: 'ui.back' })).toEqual({ sound: 'ui.back', haptic: null });
    expect(pressFeedback(a, a, { sound: null, haptic: 'light' })).toEqual({ sound: null, haptic: 'light' });
    expect(pressFeedback(a, { cues: 4, buzzes: 1 }, { haptic: 'light' })).toEqual({ sound: null, haptic: 'light' });
    expect(pressFeedback(a, { cues: 4, buzzes: 2 }, { haptic: 'light' })).toEqual({ sound: null, haptic: null });
  });

  it('a tap plays its tick after the handler, inside the same call (so iOS ticks)', () => {
    // A person's tap (a dispatched event is never trusted, so stand in for one).
    const tapped = { type: 'click', isTrusted: true };
    const played: string[] = [];
    const spy = vi.spyOn(audio, 'playCue').mockImplementation((id) => {
      played.push(id);
      return null;
    });
    try {
      const plain = vi.fn();
      const before = feelActivity();
      withPress(plain, { haptic: 'light' })(tapped);
      expect(plain).toHaveBeenCalledTimes(1);
      expect(played).toEqual(['ui.tap']);
      const after = feelActivity();
      expect(after.cues - before.cues).toBe(1);
      expect(after.buzzes - before.buzzes).toBe(1);

      // An action with its own sound and haptic (a draft take) gets no generic tick on top.
      played.length = 0;
      const take = () => {
        cue('draft.take');
        buzz('medium');
      };
      const b2 = feelActivity();
      withPress(take, { haptic: 'light' })(tapped);
      expect(played).toEqual(['draft.take']);
      const a2 = feelActivity();
      expect(a2.cues - b2.cues).toBe(1);
      expect(a2.buzzes - b2.buzzes).toBe(1);

      // A handler that throws still gets its tick, and the error still surfaces.
      played.length = 0;
      expect(() => withPress(() => { throw new Error('boom'); }, { sound: 'ui.back' })(null)).toThrow('boom');
      expect(played).toEqual(['ui.back']);
    } finally {
      spy.mockRestore();
    }
  });

  it('a press a script made (el.click()) still sounds but adds no haptic: it is outside any gesture', () => {
    const played: string[] = [];
    const spy = vi.spyOn(audio, 'playCue').mockImplementation((id) => {
      played.push(id);
      return null;
    });
    try {
      expect(pressedByPerson(new Event('click'))).toBe(false);
      expect(pressedByPerson({ isTrusted: true })).toBe(true);
      expect(pressedByPerson(null)).toBe(true);
      const before = feelActivity();
      withPress(() => {}, { haptic: 'light' })(new Event('click'));
      expect(played).toEqual(['ui.tap']);
      expect(feelActivity().buzzes - before.buzzes).toBe(0);
      withPress(() => {}, { haptic: 'light' })({ isTrusted: true });
      expect(feelActivity().buzzes - before.buzzes).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps a trail of the cue ids asked for, the press language’s own included (SH-05 smoke counter)', () => {
    const spy = vi.spyOn(audio, 'playCue').mockImplementation(() => null);
    try {
      const mark = feelActivity().cues;
      expect(cuesSince(mark)).toEqual([]);
      cue('reseed');
      withPress(() => {})(null);
      withPress(() => cue('tree.grow'))(null);
      expect(cuesSince(mark)).toEqual(['reseed', 'ui.tap', 'tree.grow']);
      // Bounded: a mark older than the trail sees only the last CUE_TRAIL_MAX ids.
      const old = feelActivity().cues;
      for (let i = 0; i < CUE_TRAIL_MAX + 5; i++) cue('ui.tap');
      cue('prune');
      const since = cuesSince(old);
      expect(since.length).toBe(CUE_TRAIL_MAX);
      expect(since[since.length - 1]).toBe('prune');
      expect(cuesSince(feelActivity().cues)).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});
