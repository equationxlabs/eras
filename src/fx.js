// Reusable ffmpeg filter fragments. Every random-looking thing is seeded:
// per-frame hashes of n, seeded noise, or JS-scheduled events.
import { hx, rng, even } from './util.js';

// Gate weave: the frame drifts slowly in the gate with a little per-frame jitter.
export function weave({ W, H, seed, amp = 0.003, jitter = 0.0015 }) {
  const pad = 1 + 4 * (amp + jitter);
  const W2 = even(W * pad), H2 = even(H * pad);
  const ax = (W * amp).toFixed(2), ay = (H * amp * 0.6).toFixed(2);
  const jx = (W * jitter).toFixed(2), jy = (H * jitter).toFixed(2);
  const r = rng(seed + 11);
  const p = () => (r() * 6.283).toFixed(3);
  const x = `(in_w-out_w)/2+${ax}*sin(n*0.11+${p()})+${ax}*0.5*sin(n*0.37+${p()})+${jx}*(${hx(seed, 1)}-0.5)`;
  const y = `(in_h-out_h)/2+${ay}*sin(n*0.07+${p()})+${ay}*0.5*sin(n*0.29+${p()})+${jy}*(${hx(seed, 2)}-0.5)`;
  return `scale=${W2}:${H2}:flags=bicubic,crop=${W}:${H}:x='${x}':y='${y}'`;
}

// Exposure flicker. Works on yuv or gray.
export function flicker({ seed, amount = 0.05 }) {
  const a = amount.toFixed(4);
  return `eq=brightness='${a}*(${hx(seed, 3)}-0.5)+${a}*0.35*sin(n*1.7)':eval=frame`;
}

// Grain layer as its own chain. Clumpier grain comes from rendering it smaller and upscaling.
export function grainSource({ W, H, fps, seed, amount = 40, clump = 2, fmt = 'gray', label = 'grain' }) {
  const gw = even(W / clump), gh = even(H / clump);
  return `color=c=0x808080:s=${gw}x${gh}:r=${fps},format=gray,noise=alls=${amount}:allf=t+u:all_seed=${seed % 2147483647},scale=${W}:${H}:flags=bicubic,format=${fmt},setsar=1[${label}]`;
}

// Sparse dust specks (white) as a chain; blend with screen.
export function dustSource({ W, H, fps, seed, density = 0.0006, size = 5, fmt = 'gray', label = 'dust' }) {
  const dw = even(W / size), dh = even(H / size);
  // uniform noise around mid-gray; keep only the extreme tail
  const thr = Math.round(255 - density * 255 * 160);
  return `color=c=0x808080:s=${dw}x${dh}:r=${fps},format=gray,noise=alls=100:allf=t+u:all_seed=${(seed + 977) % 2147483647},lut=c0='if(gt(val,${thr}),255,0)',scale=${W}:${H}:flags=bilinear,gblur=sigma=${(size * 0.35).toFixed(2)},lut=c0='min(255,val*3)',format=${fmt},setsar=1[${label}]`;
}

// Vertical scratches: JS-scheduled so they persist for a few frames and drift.
export function scratches({ W, H, duration, seed, rate = 0.9, color = 'white@0.35' }) {
  const r = rng(seed + 23);
  const parts = [];
  for (let t = 0; t < duration; t += 0.25) {
    if (r() > rate * 0.25) continue;
    const len = 0.15 + r() * 0.9;
    const x = Math.round(W * (0.08 + r() * 0.84));
    const w = Math.max(1, Math.round(W / 900 + r() * W / 700));
    const dark = r() < 0.35;
    const c = dark ? 'black@0.45' : color;
    const y = r() < 0.6 ? 0 : Math.round(H * r() * 0.5);
    const h = r() < 0.6 ? H : Math.round(H * (0.3 + r() * 0.5));
    parts.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${c}:t=fill:enable='between(t,${t.toFixed(2)},${(t + len).toFixed(2)})'`);
  }
  return parts;
}

// Windows of time for occasional events (light leaks, burns). Returns enable expr.
export function windows({ duration, seed, every = 4, len = [0.6, 1.6] }) {
  const r = rng(seed + 41);
  const w = [];
  let t = r() * every;
  while (t < duration) {
    const l = len[0] + r() * (len[1] - len[0]);
    w.push(`between(t,${t.toFixed(2)},${(t + l).toFixed(2)})`);
    t += l + every * (0.5 + r());
  }
  return w.length ? w.join('+') : '0';
}

// Channel mixer to monochrome with custom spectral weights.
export function mono([r, g, b]) {
  const row = c => `${c}r=${r}:${c}g=${g}:${c}b=${b}`;
  return `colorchannelmixer=${row('r')}:${row('g')}:${row('b')}`;
}

// Scale RGB channels (tint). Input must be rgb.
export function tint([r, g, b]) {
  return `colorchannelmixer=rr=${r}:gg=${g}:bb=${b}`;
}
