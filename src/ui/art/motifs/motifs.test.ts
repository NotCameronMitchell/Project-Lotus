import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CARDS } from '../../../data/cards';
import { initGameDb } from '../../../data';
import { cardArtSvg, clearCardArtCache } from '../CardArt';
import { ART_VERSION, finalVersion, isStaleKey, rasterKey, renderedVersion } from '../raster';
import { buildScene } from '../scene';
import { Svg } from '../svg';
import * as CHUNK from '../subjects/art-subjects';
import { MOTIF_VERSION, SUBJECT_VERSIONS, chunkTag, needsChunk, setSubjectChunk } from '../subjects/registry';
import { MOTIF_KINDS, type MotifKind, riteMotifKind } from './kind';
import { MOTIFS } from './motifs';
import type { MotifPlace } from './types';

const rites = CARDS.filter((c) => c.type === 'rite');
const useChunk = () => {
  setSubjectChunk({ SUBJECTS: CHUNK.SUBJECTS, MOTIFS: CHUNK.MOTIFS, makeKit: CHUNK.makeKit });
  clearCardArtCache();
};

beforeAll(initGameDb);
afterEach(() => {
  setSubjectChunk(null);
  clearCardArtCache();
});

describe('rite motif kinds (7.2 step 4)', () => {
  it('give every rite one of the 15 motifs', () => {
    expect(MOTIF_KINDS).toHaveLength(15);
    for (const c of rites) expect(MOTIF_KINDS, c.id).toContain(riteMotifKind(c));
  });

  it('use every motif but heal (heal only ever follows another effect on a rite today)', () => {
    const used = new Set<MotifKind>(rites.map(riteMotifKind));
    expect([...MOTIF_KINDS].filter((k) => !used.has(k))).toEqual(['heal']);
    expect(rites.some((c) => c.effects?.some((e) => e.kind === 'heal'))).toBe(true);
  });

  it('name the headline effect, not a cost paid first', () => {
    const byId = new Map(rites.map((c) => [c.id, c]));
    // a Nip rite shows the closing bud
    expect(riteMotifKind(byId.get('bd_before_it_opens')!)).toBe('nip');
    for (const c of rites) {
      const first = c.effects?.[0];
      if (first?.kind === 'sacrifice' && c.effects!.length > 1) expect(riteMotifKind(c)).not.toBe('buff');
    }
  });
});

describe('motif drawings', () => {
  const place = (seed: number): MotifPlace => ({ color: '#8ff0ff', bright: '#e8ffff', rx: 95, ry: 26, subjectY: -88, subjectR: 46, seed });

  it('are drawn for every kind, well-formed, without NaN, and deterministic', () => {
    expect(Object.keys(MOTIFS).sort()).toEqual([...MOTIF_KINDS].sort());
    for (const kind of MOTIF_KINDS) {
      const def = MOTIFS[kind];
      expect(def.kind).toBe(kind);
      for (const seed of [0, 0.37, 0.999]) {
        const draw = () => {
          const s = new Svg();
          const parts = def.draw(CHUNK.makeKit(s, { el: 'tide', ink: '#141028', light: '#ffffff', glow: '#8ff0ff', foliage: ['#4f9a4a', '#9ade7a', '#22562c'], particles: ['#ffffff'], dark: false }), place(seed));
          return parts.back + '|' + parts.front;
        };
        const a = draw();
        expect(a, kind).not.toMatch(/NaN|undefined|Infinity/);
        expect(a.length, kind).toBeGreaterThan(200);
        expect(a.length, kind).toBeLessThan(14 * 1024);
        // no blur filters: rites are many and the raster budget is per card
        expect(a, kind).not.toContain('filter=');
        expect(draw()).toBe(a);
      }
    }
  });

  it('show on every rite once the chunk is in, and change the art', () => {
    for (const c of rites) {
      expect(buildScene(c).subject.motif).toBe(false);
    }
    const before = new Map(rites.map((c) => [c.id, cardArtSvg(c)]));
    useChunk();
    for (const c of rites) {
      expect(buildScene(c).subject.motif, c.id).toBe(true);
      const svg = cardArtSvg(c);
      expect(svg).not.toBe(before.get(c.id));
      expect(svg.endsWith('</svg>')).toBe(true);
      for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${m[1]}"`);
    }
  });

  it('leave the scenery where it was (the motif draws no random numbers)', () => {
    const c = rites.find((r) => !SUBJECT_VERSIONS[r.id])!;
    const bare = buildScene(c);
    useChunk();
    const withMotif = buildScene(c);
    expect(withMotif.portrait).toEqual(bare.portrait);
    expect(withMotif.subject.top).toBeCloseTo(bare.subject.top, 6);
  });
});

describe('rite raster versions', () => {
  it('carry the motif version, with the emoji stand-in apart', () => {
    const id = rites.find((r) => !SUBJECT_VERSIONS[r.id])!.id;
    expect(needsChunk(id)).toBe(true);
    expect(chunkTag(id)).toBe(`m${MOTIF_VERSION}`);
    expect(finalVersion(id)).toBe(`${ART_VERSION}.m${MOTIF_VERSION}`);
    expect(renderedVersion(id)).toBe(`${ART_VERSION}.e`);
    expect(isStaleKey(rasterKey(`${ART_VERSION}.e`, 'full', 288, id))).toBe(true);
    useChunk();
    expect(renderedVersion(id)).toBe(finalVersion(id));
    expect(isStaleKey(rasterKey(finalVersion(id), 'full', 288, id))).toBe(false);
    // a drawn rite carries both versions
    expect(chunkTag('pr_second_moonrise')).toBe(`s${SUBJECT_VERSIONS.pr_second_moonrise}m${MOTIF_VERSION}`);
    // spirits are not rites
    expect(chunkTag('sh_hushwing_owl')).toBe(`s${SUBJECT_VERSIONS.sh_hushwing_owl}`);
  });
});
