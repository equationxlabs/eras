// Tiny grayscale rasterizer: text (via opentype.js outlines) and simple shapes,
// written out as binary PGM so ffmpeg can read it without drawtext/libass.
import fs from 'node:fs';
import opentype from 'opentype.js';

const SS = 4; // supersampling per axis

export class Canvas {
  constructor(w, h, fill = 0) {
    this.w = w; this.h = h;
    this.px = new Float32Array(w * h).fill(fill / 255);
  }

  // Fill polygons (list of closed point lists, device px) with nonzero winding.
  fillPaths(polys, value = 255, alpha = 1) {
    const edges = [];
    let minY = Infinity, maxY = -Infinity;
    for (const poly of polys) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if (a[1] === b[1]) continue;
        edges.push(a[1] < b[1] ? [a[0], a[1], b[0], b[1], 1] : [b[0], b[1], a[0], a[1], -1]);
        minY = Math.min(minY, a[1], b[1]); maxY = Math.max(maxY, a[1], b[1]);
      }
    }
    if (!edges.length) return;
    const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(this.h - 1, Math.ceil(maxY));
    const cov = new Float32Array(this.w);
    const v = value / 255;
    for (let y = y0; y <= y1; y++) {
      cov.fill(0);
      for (let s = 0; s < SS; s++) {
        const sy = y + (s + 0.5) / SS;
        const xs = [];
        for (const e of edges) {
          if (sy < e[1] || sy >= e[3]) continue;
          xs.push([e[0] + (sy - e[1]) * (e[2] - e[0]) / (e[3] - e[1]), e[4]]);
        }
        if (xs.length < 2) continue;
        xs.sort((p, q) => p[0] - q[0]);
        let wind = 0;
        for (let i = 0; i < xs.length - 1; i++) {
          wind += xs[i][1];
          if (wind === 0) continue;
          const xa = Math.max(0, xs[i][0]), xb = Math.min(this.w, xs[i + 1][0]);
          if (xb <= xa) continue;
          // horizontal coverage with exact fractional ends
          const ia = Math.floor(xa), ib = Math.floor(xb);
          if (ia === ib) { cov[ia] += (xb - xa) / SS; continue; }
          cov[ia] += (ia + 1 - xa) / SS;
          for (let x = ia + 1; x < ib; x++) cov[x] += 1 / SS;
          if (ib < this.w) cov[ib] += (xb - ib) / SS;
        }
      }
      const row = y * this.w;
      for (let x = 0; x < this.w; x++) {
        const c = Math.min(1, cov[x]) * alpha;
        if (c > 0) this.px[row + x] = this.px[row + x] * (1 - c) + v * c;
      }
    }
  }

  rect(x, y, w, h, value = 255, alpha = 1) {
    this.fillPaths([[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], value, alpha);
  }

  // Outline rectangle of thickness t.
  frame(x, y, w, h, t, value = 255, alpha = 1) {
    const outer = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    const inner = [[x + t, y + t], [x + t, y + h - t], [x + w - t, y + h - t], [x + w - t, y + t]];
    this.fillPaths([outer, inner], value, alpha);
  }

  diamond(cx, cy, r, value = 255) {
    this.fillPaths([[[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]], value);
  }

  writePGM(file) {
    const head = Buffer.from(`P5\n${this.w} ${this.h}\n255\n`);
    const body = Buffer.alloc(this.w * this.h);
    for (let i = 0; i < body.length; i++) body[i] = Math.round(Math.max(0, Math.min(1, this.px[i])) * 255);
    fs.writeFileSync(file, Buffer.concat([head, body]));
  }
}

// Flatten an opentype path into polygons.
function pathToPolys(path, steps = 12) {
  const polys = [];
  let cur = [], px = 0, py = 0, sx = 0, sy = 0;
  for (const c of path.commands) {
    if (c.type === 'M') { if (cur.length > 2) polys.push(cur); cur = [[c.x, c.y]]; px = sx = c.x; py = sy = c.y; }
    else if (c.type === 'L') { cur.push([c.x, c.y]); px = c.x; py = c.y; }
    else if (c.type === 'Q') {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        cur.push([u * u * px + 2 * u * t * c.x1 + t * t * c.x, u * u * py + 2 * u * t * c.y1 + t * t * c.y]);
      }
      px = c.x; py = c.y;
    } else if (c.type === 'C') {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        cur.push([
          u * u * u * px + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          u * u * u * py + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        ]);
      }
      px = c.x; py = c.y;
    } else if (c.type === 'Z') { if (cur.length > 2) polys.push(cur); cur = []; px = sx; py = sy; }
  }
  if (cur.length > 2) polys.push(cur);
  return polys;
}

const fontCache = new Map();
export function loadFont(file) {
  if (!fontCache.has(file)) fontCache.set(file, opentype.parse(fs.readFileSync(file).buffer.slice(0)));
  return fontCache.get(file);
}

// Greedy word wrap to maxWidth at fontSize. Honors explicit \n.
export function wrap(font, text, size, maxWidth, tracking = 0) {
  const lines = [];
  for (const para of String(text).split(/\n|\\n/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (line && measure(font, test, size, tracking) > maxWidth) { lines.push(line); line = word; }
      else line = test;
    }
    lines.push(line);
  }
  return lines;
}

export function measure(font, text, size, tracking = 0) {
  return font.getAdvanceWidth(text, size, { kerning: true }) + tracking * size * Math.max(0, text.length - 1);
}

// Draw centered multi-line text block; returns its bounding box.
export function drawTextBlock(cv, font, text, { size, cx, cy, maxWidth, lineHeight = 1.25, tracking = 0, value = 255, fit = true, maxHeight }) {
  let lines = wrap(font, text, size, maxWidth, tracking);
  // shrink to fit if one word is wider than the box or the block is too tall
  if (fit) {
    while (size > 12 && (
      lines.some(l => measure(font, l, size, tracking) > maxWidth) ||
      (maxHeight && lines.length * size * lineHeight > maxHeight)
    )) { size *= 0.94; lines = wrap(font, text, size, maxWidth, tracking); }
  }
  const lh = size * lineHeight;
  const total = lh * (lines.length - 1);
  const asc = (font.ascender / font.unitsPerEm) * size, desc = (-font.descender / font.unitsPerEm) * size;
  const capMid = (asc - desc) / 2 * 0.72; // optical centering of the baseline
  const polys = [];
  lines.forEach((line, i) => {
    const w = measure(font, line, size, tracking);
    let x = cx - w / 2;
    const y = cy - total / 2 + i * lh + capMid;
    if (tracking) {
      for (const ch of line) {
        polys.push(...pathToPolys(font.getPath(ch, x, y, size)));
        x += font.getAdvanceWidth(ch, size) + tracking * size;
      }
    } else {
      polys.push(...pathToPolys(font.getPath(line, x, y, size, { kerning: true })));
    }
  });
  cv.fillPaths(polys, value);
  return { lines, size, top: cy - total / 2 - asc, bottom: cy + total / 2 + desc };
}
