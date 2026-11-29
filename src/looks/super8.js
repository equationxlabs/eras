// Super 8 home movie, about 1965 to 1982. Warm, faded reversal-film color,
// 18 fps, heavy clumpy grain, soft lens with color fringing, halation,
// light leaks that flare in and out, and a rounded projector gate.
import path from 'node:path';
import { weave, flicker, grainSource, windows } from '../fx.js';
import { Canvas, loadFont, drawTextBlock } from '../raster.js';
import { FONTS } from '../fonts.js';
import { even } from '../util.js';

function gateMask({ W, H, tmp }) {
  const cv = new Canvas(W, H, 0);
  const rx = W / 2, ry = H / 2, rad = Math.min(W, H) * 0.09, soft = Math.min(W, H) * 0.022;
  const ix = rx - rad - W * 0.012, iy = ry - rad - H * 0.008;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = Math.max(0, Math.abs(x - rx) - ix), dy = Math.max(0, Math.abs(y - ry) - iy);
    const d = Math.hypot(dx, dy) - rad; // signed distance to rounded rect edge
    const edge = Math.max(0, Math.min(1, 0.5 - d / soft));
    const v = Math.hypot((x - rx) / W, (y - ry) / H); // hot center, falloff
    cv.px[y * W + x] = edge * Math.max(0.62, 1.04 - v * 0.75);
  }
  const file = path.join(tmp, 'gate.pgm');
  cv.writePGM(file);
  return file;
}

export default {
  name: 'super8',
  label: 'Super 8 home movie',
  era: '1965-1982',
  blurb: 'Warm faded color, 18 fps, clumpy grain, color fringing, halation, light leaks, rounded gate.',
  fps: 18,
  audio: 'keep',
  exposure: 0.5,
  options: {
    leaks: 'light leaks: on | off (default on)',
    warmth: 'color temperature in kelvin, lower is warmer (default 4600)',
  },
  expect: { mono: false, minSat: 12, fps: 18 },

  build({ W, H, duration, seed, strength = 1, opts = {}, tmp }) {
    const k = strength;
    const fps = this.fps;
    const warmth = Number(opts.warmth || 4600);
    const inputs = [['-loop', '1', '-framerate', String(fps), '-i', gateMask({ W, H, tmp })]];
    const shift = Math.max(1, Math.round(W / 540 * k));
    const g = [];
    g.push(`[0:v]fps=${fps},hue=s=${(1 + 0.22 * k).toFixed(2)},${flicker({ seed, amount: 0.06 * k })},gblur=sigma=${(H / 1080 * 1.6 * k).toFixed(2)},${weave({ W, H, seed, amp: 0.005 * k, jitter: 0.003 * k })},format=gbrp,colortemperature=temperature=${warmth}:mix=${(0.75 * Math.min(1, k)).toFixed(2)},curves=r='0/0.07 0.5/0.56 1/0.97':g='0/0.05 0.5/0.5 1/0.93':b='0/0.1 0.5/0.43 1/0.82',rgbashift=rh=${shift}:bh=-${shift}:edge=smear,setsar=1,split[a][b]`);
    g.push(`[b]format=rgb24,lutrgb=r='if(gt(val,200),val,0)':g='if(gt(val,200),val*0.7,0)':b=0,format=gbrp,gblur=sigma=${(H / 60).toFixed(1)}[hl]`);
    g.push(`[a][hl]blend=all_mode=screen:all_opacity=${(0.45 * k).toFixed(2)}[bl]`);
    g.push(grainSource({ W, H, fps, seed, amount: Math.round(44 * k), clump: 2.6, fmt: 'gbrp' }));
    g.push(`[bl][grain]blend=all_mode=overlay:all_opacity=${(0.6 * k).toFixed(2)}:shortest=1[gr]`);
    let cur = 'gr';
    if ((opts.leaks ?? 'on') !== 'off') {
      const lw = even(W / 4), lh = even(H / 4);
      const en = windows({ duration, seed, every: 5, len: [0.7, 1.8] });
      g.push(`gradients=s=${lw}x${lh}:c0=0xff6a1a:c1=0xffc46b:c2=0x200800:c3=0x000000:nb_colors=4:type=radial:speed=0.03:seed=${seed % 4294967295}:rate=${fps},scale=${W}:${H}:flags=bicubic,gblur=sigma=${(H / 40).toFixed(1)},format=gbrp,setsar=1[lk]`);
      g.push(`[${cur}][lk]blend=all_mode=screen:all_opacity=${(0.55 * k).toFixed(2)}:shortest=1:enable='${en}'[lt]`);
      cur = 'lt';
    }
    g.push(`[1:v]format=gray,format=gbrp,setsar=1[gm]`);
    g.push(`[${cur}][gm]blend=all_mode=multiply:shortest=1,format=yuv420p[vout]`);
    return { graph: g.join(';'), inputs, fps, speed: 1 };
  },

  // Typewriter label on a cream title board, like a home-movie title kit.
  card(text, { W, H, tmp, name = 'card' }) {
    const cv = new Canvas(W, H, 236);
    const m = Math.min(W, H);
    // faint ruled board texture
    for (let y = m * 0.1; y < H; y += m * 0.09) cv.rect(0, y, W, Math.max(1, m * 0.002), 222);
    const font = loadFont(FONTS.elite);
    drawTextBlock(cv, font, text, {
      size: m * 0.11, cx: W / 2, cy: H / 2, maxWidth: W * 0.78, maxHeight: H * 0.6, lineHeight: 1.3, value: 0,
    });
    const file = path.join(tmp, `${name}.pgm`);
    cv.writePGM(file);
    return { file, ink: '0x24140a', paper: '0xead9b6' };
  },
};
