import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

/** Width (px) of an element, kept up to date with a ResizeObserver. 0 until measured. */
export function useElementWidth<T extends HTMLElement>(): [RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** window.innerHeight, updated on resize. */
export function useViewportHeight(): number {
  const [h, setH] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight));
  useLayoutEffect(() => {
    const update = () => setH(window.innerHeight);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return h;
}

/**
 * Content-box width and height (px) of an element, kept up to date with a ResizeObserver;
 * 0×0 until measured. A callback ref, so an element that mounts later (or is replaced)
 * is measured too.
 */
export function useElementSize<T extends HTMLElement>(): [(el: T | null) => void, { width: number; height: number }] {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const stop = useRef<(() => void) | null>(null);
  const current = useRef<T | null>(null);
  const ref = useRef((el: T | null) => {
    if (el === current.current) return;
    stop.current?.();
    stop.current = null;
    current.current = el;
    if (!el) return;
    const update = () => {
      const cs = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const height = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setSize((s) => (Math.abs(s.width - width) < 0.5 && Math.abs(s.height - height) < 0.5 ? s : { width, height }));
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      stop.current = () => window.removeEventListener('resize', update);
      return;
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    stop.current = () => ro.disconnect();
  }).current;
  useLayoutEffect(() => () => stop.current?.(), []);
  return [ref, size];
}
