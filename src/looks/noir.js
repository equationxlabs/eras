// 1940s film noir. Panchromatic black and white with crushed blacks and hot
// highlights, a halation bloom, hard vignette, fine grain, and venetian-blind
// shadows drifting across the frame. Title cards in a heavy display serif.
import path from 'node:path';
import { weave, flicker, grainSource, mono } from '../fx.js';
import { Canvas, loadFont, drawTextBlock } from '../raster.js';
import { FONTS } from '../fonts.js';
import { even } from '../util.js';

// Diagonal blind shadow mask, wider than the frame so it can drift.
function blindsMask({ W, H, tmp, angle = -0.32, slats = 12, shadow = 0.4 }) {
  const MW = even(W * 1.5), MH = H;
  const cv = new Canvas(MW, MH, 0);
  const period = Math.max(H, W) / slats;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const soft = period * 0.12;
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const u = (x * sa + y * ca) / period;
      const f = u - Math.floor(u); // 0..1 within one slat
      const d = Math.min(Math.abs(f - 0.55), Math.abs(f - 0.55 + 1), Math.abs(f - 0.55 - 1)) * period;
      // lit band ~ 55% of the period, soft edges
      const lit = Math.max(0, Math.min(1, (period * 0.27 - d) / soft + 0.5));
      // pool of light falling off away from the window, upper left
      const r = Math.hypot((x - MW * 0.3) / MW, (y - MH * 0.35) / MH);
      const pool = Math.max(0.78, 1 - r * 0.35);
      cv.px[y * MW + x] = (shadow + (1 - shadow) * lit) * pool;
    }
  }
  const file = path.join(tmp, 'blinds.pgm');
  cv.writePGM(file);
  return { file, MW };
}

export default {
  name: 'noir',
  label: 'Film noir',
  era: '1941-1958',
  blurb: 'High-contrast B&W, crushed blacks, halation, hard vignette, venetian-blind shadows, display-serif titles.',
  fps: 24,
  audio: 'keep',
  exposure: 0.52,
  options: {
    blinds: 'venetian-blind shadows: on | off (default on)',
    contrast: 'extra contrast 0..2 (default 1)',
  },
  expect: { mono: true, minContrast: 110, fps: 24 },
  cardOpts: { blinds: 'off' }, // keep title lettering clean

  build({ W, H, duration, seed, strength = 1, opts = {}, tmp }) {
    const k = strength;
    const c = Number(opts.contrast ?? 1);
    const fps = this.fps;
    const inputs = [];
    const g = [];
    const s1 = 0.04 * c, s2 = 0.96 - 0.02 * c;
    g.push(`[0:v]fps=${fps},format=rgb24,${mono([0.36, 0.5, 0.14])},curves=all='0/0 0.1/${(0.03 - 0.015 * c).toFixed(3)} 0.35/${(0.32 - s1).toFixed(3)} 0.62/${(0.7 + s1).toFixed(3)} 0.82/${s2.toFixed(3)} 1/1',format=gray,${weave({ W, H, seed, amp: 0.0008 * k, jitter: 0.0004 * k })},${flicker({ seed, amount: 0.018 * k })},setsar=1,split[a][b]`);
    // halation: highlights bloom
    g.push(`[b]lut=c0='if(gt(val,185),val,0)',gblur=sigma=${(H / 70).toFixed(1)}[hl]`);
    g.push(`[a][hl]blend=all_mode=screen:all_opacity=${(0.4 * k).toFixed(2)}[bl]`);
    let cur = 'bl';
    if ((opts.blinds ?? 'on') !== 'off') {
      const { file, MW } = blindsMask({ W, H, tmp });
      inputs.push(['-loop', '1', '-framerate', String(fps), '-i', file]);
      const drift = ((MW - W) / Math.max(duration, 1) * 0.6).toFixed(3);
      g.push(`[1:v]format=gray,crop=${W}:${H}:x='min(${MW - W}\\,${Math.round((MW - W) * 0.1)}+t*${drift})':y=0,setsar=1[bm]`);
      g.push(`[${cur}][bm]blend=all_mode=multiply:shortest=1[bd]`);
      cur = 'bd';
    }
    g.push(grainSource({ W, H, fps, seed, amount: Math.round(16 * k), clump: 1.4 }));
    g.push(`[${cur}][grain]blend=all_mode=overlay:all_opacity=${(0.5 * k).toFixed(2)}:shortest=1,curves=all='0/0 0.4/0.44 0.7/0.9 1/1',vignette=angle=${(0.78 * Math.min(1.2, k)).toFixed(3)},format=yuv420p[vout]`);
    return { graph: g.join(';'), inputs, fps, speed: 1 };
  },

  card(text, { W, H, tmp, name = 'card' }) {
    // spotlight pool on black, heavy caps with tracking
    const cv = new Canvas(W, H, 0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot((x - W / 2) / W, (y - H * 0.48) / (H * 0.8));
      cv.px[y * W + x] = Math.max(0, 0.2 - r * 0.32);
    }
    const m = Math.min(W, H);
    const font = loadFont(FONTS.abril);
    drawTextBlock(cv, font, String(text).toUpperCase(), {
      size: m * 0.12, cx: W / 2, cy: H / 2, maxWidth: W * 0.8, maxHeight: H * 0.6, lineHeight: 1.08, tracking: 0.04, value: 248,
    });
    const file = path.join(tmp, `${name}.pgm`);
    cv.writePGM(file);
    return { file, ink: '0x000000', paper: '0xffffff', push: 0.06 };
  },
};
