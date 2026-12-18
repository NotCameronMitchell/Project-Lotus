/** Minimal SVG string builder for the procedural card art (compact output, no DOM). */

/** Round to 1 decimal and print compactly ("12.5", "-3", "0.4" → ".4"). */
export function f(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0';
  const s = String(r);
  if (s.startsWith('0.')) return s.slice(1);
  if (s.startsWith('-0.')) return '-' + s.slice(2);
  return s;
}

/** Points to "x,y x,y ..." (for polygon/polyline points and path data). */
export function pts(points: ReadonlyArray<readonly [number, number]>): string {
  return points.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
}

/** Closed path through the points with straight segments. */
export function polyPath(points: ReadonlyArray<readonly [number, number]>): string {
  return `M${points.map(([x, y]) => `${f(x)},${f(y)}`).join('L')}Z`;
}

/** Smooth open path through the points (quadratic curves through the midpoints). */
export function smooth(points: ReadonlyArray<readonly [number, number]>): string {
  if (points.length < 3) return `M${pts(points).replace(' ', 'L')}`;
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${f(x)},${f(y)} ${f((x + nx) / 2)},${f((y + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${f(last[0])},${f(last[1])}`;
}

export type Stop = readonly [offset: number, color: string, opacity?: number];

function stops(list: readonly Stop[]): string {
  return list
    .map(([o, c, a]) => `<stop offset="${f(o)}" stop-color="${c}"${a !== undefined && a < 1 ? ` stop-opacity="${f(a)}"` : ''}/>`)
    .join('');
}

export class Svg {
  private defs: string[] = [];
  private parts: string[] = [];
  private styles: string[] = [];
  private n = 0;

  /** A fresh id ("a", "b", ... ). */
  id(): string {
    return (this.n++).toString(36).replace(/^(\d)/, 'i$1');
  }

  add(markup: string): void {
    this.parts.push(markup);
  }

  def(markup: string): void {
    this.defs.push(markup);
  }

  /** A CSS rule for the whole picture (once per selector). */
  style(rule: string): void {
    if (!this.styles.includes(rule)) this.styles.push(rule);
  }

  /** Linear gradient (objectBoundingBox units). Default: top → bottom. Returns `url(#id)`. */
  linear(list: readonly Stop[], x1 = 0, y1 = 0, x2 = 0, y2 = 1): string {
    const id = this.id();
    const dir = x1 === 0 && y1 === 0 && x2 === 0 && y2 === 1 ? ' x2="0" y2="1"' : ` x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"`;
    this.defs.push(`<linearGradient id="${id}"${dir}>${stops(list)}</linearGradient>`);
    return `url(#${id})`;
  }

  /** Radial gradient (objectBoundingBox units). Returns `url(#id)`. */
  radial(list: readonly Stop[], cx = 0.5, cy = 0.5, r = 0.5, fx?: number, fy?: number): string {
    const id = this.id();
    const geo =
      (cx !== 0.5 ? ` cx="${f(cx)}"` : '') +
      (cy !== 0.5 ? ` cy="${f(cy)}"` : '') +
      (r !== 0.5 ? ` r="${f(r)}"` : '') +
      (fx !== undefined ? ` fx="${f(fx)}"` : '') +
      (fy !== undefined ? ` fy="${f(fy)}"` : '');
    this.defs.push(`<radialGradient id="${id}"${geo}>${stops(list)}</radialGradient>`);
    return `url(#${id})`;
  }

  /** Light gaussian blur filter; returns `url(#id)`. */
  blur(sd: number): string {
    const id = this.id();
    this.defs.push(`<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${f(sd)}"/></filter>`);
    return `url(#${id})`;
  }

  render(viewBox: string, extraAttrs = ''): string {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice"${extraAttrs}>` +
      (this.styles.length ? `<style>${this.styles.join('')}</style>` : '') +
      (this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '') +
      this.parts.join('') +
      '</svg>'
    );
  }
}

/** Escape text for SVG content. */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
