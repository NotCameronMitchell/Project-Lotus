import { describe, expect, it, vi } from 'vitest';
import { buzz, cue, feelActivity, pressFeedback, withPress } from './index';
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
    const played: string[] = [];
    const spy = vi.spyOn(audio, 'playCue').mockImplementation((id) => {
      played.push(id);
      return null;
    });
    try {
      const plain = vi.fn();
      const before = feelActivity();
      withPress(plain, { haptic: 'light' })(new Event('click'));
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
      withPress(take, { haptic: 'light' })(new Event('click'));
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
});
