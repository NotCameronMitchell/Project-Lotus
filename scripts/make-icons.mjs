#!/usr/bin/env node
/**
 * Generates the app icons from one SVG lotus emblem:
 *   public/icon.svg               rounded-square icon (vector, also the favicon)
 *   public/icon-192.png           "any" purpose (transparent rounded corners)
 *   public/icon-512.png           "any" purpose
 *   public/icon-maskable-512.png  full-bleed, emblem inside the maskable safe zone
 *   public/apple-touch-icon.png   180x180, full-bleed (iOS rounds it itself)
 *
 * Rasterised with Playwright's Chromium. Usage: node scripts/make-icons.mjs
 * The emblem geometry matches src/ui/components/LotusEmblem.tsx.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

const PETAL = 'M256 344 C 194 292, 198 186, 256 128 C 314 186, 318 292, 256 344 Z';
const BACK_PETAL = 'M256 344 C 186 306, 200 230, 256 196 C 312 230, 326 306, 256 344 Z';

/**
 * @param {{ rounded?: boolean, scale?: number }} opts
 *   rounded: transparent rounded corners (else full-bleed square background)
 *   scale:   emblem size relative to the canvas
 */
function lotusSvg({ rounded = true, scale = 1 } = {}) {
  const edge = 'stroke="#2a0f3d" stroke-opacity="0.35" stroke-width="3"';
  const rx = rounded ? 112 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="75%">
      <stop offset="0%" stop-color="#3d2170"/>
      <stop offset="55%" stop-color="#1c1038"/>
      <stop offset="100%" stop-color="#0b0816"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffd6f0" stop-opacity="0.5"/>
      <stop offset="45%" stop-color="#b072ff" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#b072ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="back" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#3b1d6e"/>
      <stop offset="100%" stop-color="#9b6bd6"/>
    </linearGradient>
    <linearGradient id="outer" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#7a2f8f"/>
      <stop offset="100%" stop-color="#ee8fcd"/>
    </linearGradient>
    <linearGradient id="inner" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#c2417f"/>
      <stop offset="65%" stop-color="#ffb3dc"/>
      <stop offset="100%" stop-color="#fff2fb"/>
    </linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#4dd0e1" stop-opacity="0"/>
      <stop offset="50%" stop-color="#4dd0e1" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#4dd0e1" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <g fill="#fff">
    <circle cx="92" cy="96" r="3" opacity="0.55"/>
    <circle cx="420" cy="80" r="2.5" opacity="0.45"/>
    <circle cx="440" cy="200" r="2" opacity="0.4"/>
    <circle cx="70" cy="250" r="2" opacity="0.35"/>
  </g>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -282)">
    <circle cx="256" cy="270" r="236" fill="url(#halo)"/>
    <path d="${BACK_PETAL}" transform="rotate(-84 256 344)" fill="url(#back)"/>
    <path d="${BACK_PETAL}" transform="rotate(84 256 344)" fill="url(#back)"/>
    <path d="${PETAL}" transform="rotate(-60 256 344)" fill="url(#outer)" ${edge}/>
    <path d="${PETAL}" transform="rotate(60 256 344)" fill="url(#outer)" ${edge}/>
    <path d="${PETAL}" transform="rotate(-30 256 344)" fill="url(#inner)" ${edge}/>
    <path d="${PETAL}" transform="rotate(30 256 344)" fill="url(#inner)" ${edge}/>
    <path d="${PETAL}" fill="url(#inner)" ${edge}/>
    <path d="M256 326 L256 176" stroke="#fff" stroke-opacity="0.4" stroke-width="4" stroke-linecap="round"/>
    <circle cx="256" cy="336" r="15" fill="#ffe9a8"/>
    <path d="M112 384 Q 256 414 400 384" fill="none" stroke="url(#water)" stroke-width="9" stroke-linecap="round"/>
    <path d="M164 418 Q 256 436 348 418" fill="none" stroke="url(#water)" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
  </g>
</svg>
`;
}

const iconSvg = lotusSvg({ rounded: true, scale: 1.0 });
// Maskable: the safe zone is the central circle of 80% diameter; keep the emblem well inside it.
const maskableSvg = lotusSvg({ rounded: false, scale: 0.86 });
const appleSvg = lotusSvg({ rounded: false, scale: 1.04 });

mkdirSync(pub, { recursive: true });
writeFileSync(join(pub, 'icon.svg'), iconSvg);
console.log('wrote public/icon.svg');

const { chromium } = require('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const targets = [
    { file: 'icon-192.png', size: 192, svg: iconSvg, transparent: true },
    { file: 'icon-512.png', size: 512, svg: iconSvg, transparent: true },
    { file: 'icon-maskable-512.png', size: 512, svg: maskableSvg, transparent: false },
    { file: 'apple-touch-icon.png', size: 180, svg: appleSvg, transparent: false },
  ];
  for (const t of targets) {
    await page.setViewportSize({ width: t.size, height: t.size });
    const svg = t.svg.replace('width="512" height="512"', `width="${t.size}" height="${t.size}"`);
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${svg}</body></html>`,
    );
    await page.screenshot({ path: join(pub, t.file), omitBackground: t.transparent, clip: { x: 0, y: 0, width: t.size, height: t.size } });
    console.log(`wrote public/${t.file} (${t.size}x${t.size})`);
  }
} finally {
  await browser.close();
}
