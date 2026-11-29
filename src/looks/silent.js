// Silent film, about 1915 to 1927. Orthochromatic black and white (red reads dark),
// 18 fps hand-cranked cadence, gate weave, exposure flicker, dust and scratches,
// a soft lens, and an iris vignette. Intertitles in a bordered serif card.
import path from 'node:path';
import { weave, flicker, grainSource, dustSource, scratches, mono, tint } from '../fx.js';
import { Canvas, loadFont, drawTextBlock } from '../raster.js';
import { FONTS } from '../fonts.js';

const TINTS = {
  none: null,
  amber: [1.0, 0.82, 0.55], // interiors, daylight
  sepia: [1.0, 0.88, 0.7],
  blue: [0.62, 0.78, 1.0], // night scenes
  rose: [1.0, 0.76, 0.78],
};

export default {
  name: 'silent',
  label: 'Silent film',
  era: '1915-1927',
  blurb: 'Orthochromatic B&W, 18 fps, gate weave, flicker, dust, scratches, iris vignette, intertitles.',
  fps: 18,
  audio: 'projector',
  exposure: 0.5,
  options: {
    tint: `none | ${Object.keys(TINTS).filter(k => k !== 'none').join(' | ')} (period tinting, default none)`,
    speed: 'playback speed-up, like an under-cranked camera (default 1.0; 1.2 for slapstick)',
  },
  expect: { mono: true, minFlicker: 0.5, fps: 18 },

  build({ W, H, duration, seed, strength = 1, opts = {} }) {
    const k = strength;
    const speed = Number(opts.speed || 1);
    const tn = TINTS[opts.tint || 'none'];
    if (tn === undefined) throw new Error(`unknown tint "${opts.tint}". Options: ${Object.keys(TINTS).join(', ')}`);
    const fps = this.fps;
    const steps = [
      `setpts=PTS/${speed}`,
      `fps=${fps}`,
      'format=rgb24',
      mono([0.16, 0.5, 0.34]), // orthochromatic: weak in red, so lips and skin read darker
      // print stock: lifted blacks, rolled-off whites, a touch of midtone punch
      `curves=all='0/0.06 0.22/0.2 0.5/0.55 0.78/0.86 1/0.95'`,
      'format=gray',
      `gblur=sigma=${(H / 1080 * 1.1 * k).toFixed(2)}`,
      weave({ W, H, seed, amp: 0.0035 * k, jitter: 0.002 * k }),
      flicker({ seed, amount: 0.07 * k }),
      'setsar=1',
    ];
    const g = [];
    g.push(`[0:v]${steps.join(',')}[base]`);
    g.push(grainSource({ W, H, fps, seed, amount: Math.round(38 * k), clump: 2 }));
    g.push(dustSource({ W, H, fps, seed, density: 0.0005 * k, size: Math.max(3, Math.round(W / 220)) }));
    g.push(`[base][grain]blend=all_mode=overlay:all_opacity=${(0.55 * k).toFixed(2)}:shortest=1[g1]`);
    g.push(`[g1][dust]blend=all_mode=screen:all_opacity=${(0.8 * k).toFixed(2)}:shortest=1[g2]`);
    const tail = [
      ...scratches({ W, H, duration, seed, rate: 0.8 * k }),
      `vignette=angle=${(0.62 * Math.min(1.3, k)).toFixed(3)}`,
      `vignette=angle=0.35:mode=forward`,
    ];
    if (tn) tail.push('format=rgb24', tint(tn));
    tail.push('format=yuv420p');
    g.push(`[g2]${tail.join(',')}[vout]`);
    return { graph: g.join(';'), fps, speed };
  },

  // Intertitle: black card, double rule border with corner diamonds, cream serif text.
  card(text, { W, H, tmp, name = 'card' }) {
    const cv = new Canvas(W, H, 8);
    const m = Math.min(W, H);
    const inset = m * 0.07, t1 = Math.max(2, m * 0.006), gap = m * 0.018, t2 = Math.max(1, m * 0.0025);
    cv.frame(inset, inset, W - 2 * inset, H - 2 * inset, t1, 225);
    const i2 = inset + t1 + gap;
    cv.frame(i2, i2, W - 2 * i2, H - 2 * i2, t2, 225);
    for (const [x, y] of [[i2, i2], [W - i2, i2], [i2, H - i2], [W - i2, H - i2]]) cv.diamond(x, y, m * 0.018, 225);
    const font = loadFont(FONTS.fell);
    const box = drawTextBlock(cv, font, text, {
      size: m * 0.11, cx: W / 2, cy: H / 2, maxWidth: W - 2 * i2 - m * 0.16, maxHeight: H - 2 * i2 - m * 0.3, lineHeight: 1.28, value: 235,
    });
    // ornamental rules above and below the text
    const rw = Math.min(W * 0.32, m * 0.4), rh = Math.max(1, m * 0.003);
    for (const y of [box.top - m * 0.06, box.bottom + m * 0.06]) {
      cv.rect(W / 2 - rw / 2, y - rh / 2, rw, rh, 210);
      cv.diamond(W / 2, y, m * 0.012, 225);
    }
    const file = path.join(tmp, `${name}.pgm`);
    cv.writePGM(file);
    return { file, ink: '0x0b0b0b', paper: '0xf1ead8' };
  },
};
