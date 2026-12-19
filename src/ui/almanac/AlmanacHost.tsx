/**
 * The Almanac over any screen (FC-01): the App shell mounts this host; `openAlmanac()` from
 * Home, Settings, a note or the welcome page shows the lazy Almanac sheet. Main chunk, so it
 * stays tiny: the Almanac's code and CSS load on first open (or at idle, `preloadAlmanac`).
 */
import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { actions } from '../store';
import { chunkFailed } from '../screens/parts/appUpdate';
import { closeAlmanac, useAlmanacTarget } from './nav';
import type { AlmanacTarget } from './nav';

type SheetComp = ComponentType<{ target: AlmanacTarget; onClose: () => void }>;

let sheet: SheetComp | null = null;
let pending: Promise<SheetComp> | null = null;

/** Loads the Almanac's chunk (once). The Herbarium tab uses the same chunk. */
export function preloadAlmanac(): Promise<void> {
  if (sheet) return Promise.resolve();
  pending ??= import('./Almanac').then(
    (m) => (sheet = m.AlmanacSheet),
    (err: unknown) => {
      pending = null;
      throw err;
    },
  );
  return pending.then(() => undefined);
}

export const ALMANAC_LOAD_FAILED = "The Almanac didn't load. Check your connection and try again.";

export function AlmanacHost() {
  const target = useAlmanacTarget();
  const [, setReady] = useState(0);
  useEffect(() => {
    if (!target || sheet) return undefined;
    let live = true;
    preloadAlmanac().then(
      () => live && setReady((n) => n + 1),
      (err: unknown) => {
        chunkFailed(err);
        if (!live) return;
        closeAlmanac();
        actions.showToast(ALMANAC_LOAD_FAILED);
      },
    );
    return () => {
      live = false;
    };
  }, [target]);
  if (!target || !sheet) return null;
  const Sheet = sheet;
  return <Sheet target={target} onClose={closeAlmanac} />;
}
