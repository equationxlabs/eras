import fs from 'node:fs';
import path from 'node:path';
import { probe, ffmpeg, ffmpegOut, tmpdir, even, ENCODE, AENC } from './util.js';
import { LOOKS, getLook } from './looks/index.js';

const hex = h => [1, 3, 5].map(i => parseInt(h.replace('0x', '#').slice(i, i + 2), 16));

function audioChain(mode, { dur, seed, fps, speed, hasAudio }) {
  if (mode === 'keep' && hasAudio) {
    const tempo = speed !== 1 ? `,atempo=${speed}` : '';
    return `[0:a]aresample=48000,aformat=channel_layouts=stereo${tempo},atrim=duration=${dur.toFixed(3)}[aout]`;
  }
  if (mode === 'projector') {
    // shutter clatter at the frame rate over a soft motor bed
    return `anoisesrc=d=${dur.toFixed(3)}:c=pink:r=48000:a=0.5:seed=${seed % 2147483647},highpass=f=180,lowpass=f=3200,tremolo=f=${fps}:d=0.9,volume=0.5,aformat=channel_layouts=stereo[aout]`;
  }
  return `anullsrc=r=48000:cl=stereo,atrim=duration=${dur.toFixed(3)}[aout]`;
}

// Mean luma of the source (0..1), sampled on small frames. Used to set a gamma so
// dark phone footage and bright footage both land in the look's intended range.
function meanLuma(input) {
  const r = ffmpegOut(['-loglevel', 'error', '-i', input, '-vf', 'fps=2,scale=160:-2,format=yuv420p,signalstats,metadata=mode=print:file=-', '-an', '-f', 'null', '-']);
  const v = [...String(r.stdout).matchAll(/YAVG=([\d.]+)/g)].map(m => Number(m[1]));
  if (!v.length) return null;
  return Math.min(0.95, Math.max(0.05, (v.reduce((a, b) => a + b, 0) / v.length - 16) / 219));
}

async function renderLook(look, srcArgs, info, { out, seed, strength, opts, audio, tmp }) {
  const built = look.build({ ...info, seed, strength, opts, tmp });
  const speed = built.speed || 1;
  const dur = info.duration / speed;
  const inputs = [...srcArgs, ...(built.inputs || []).flat()];
  // every look starts from [0:v]; normalize size and pixel aspect first
  const gamma = info.exposure && look.exposure ? Math.min(1.7, Math.max(0.7, Math.log(look.exposure) / Math.log(info.exposure))) : 1;
  const eqg = Math.abs(gamma - 1) > 0.03 ? `,eq=gamma=${(1 / gamma).toFixed(3)}` : '';
  const vgraph = `[0:v]scale=${info.W}:${info.H}:flags=bicubic,setsar=1${eqg}[src];` + built.graph.replace('[0:v]', '[src]');
  const graph = `${vgraph};${audioChain(audio, { dur, seed, fps: built.fps, speed, hasAudio: info.audio })}`;
  if (process.env.ERAS_DEBUG) fs.writeFileSync(path.join(tmp, 'graph.txt'), graph.replaceAll(';', ';\n'));
  await ffmpeg([...inputs, '-filter_complex', graph, '-map', '[vout]', '-map', '[aout]', '-t', dur.toFixed(3), '-r', String(built.fps), ...ENCODE, ...AENC, out]);
  return out;
}

// Make a clean title card clip, then run it through the look so it gets the same grain/weave/flicker.
async function renderCard(look, text, { W, H, duration, seed, strength, opts, audio, tmp, name, out }) {
  const card = look.card(text, { W, H, tmp, name });
  const [ir, ig, ib] = hex(card.ink), [pr, pg, pb] = hex(card.paper);
  const lut = (a, b) => `'${a}+(${b - a})*val/255'`;
  const fps = look.fps;
  const frames = Math.round(duration * fps);
  let vf = `format=gray,format=rgb24,lutrgb=r=${lut(ir, pr)}:g=${lut(ig, pg)}:b=${lut(ib, pb)}`;
  if (card.push) vf += `,scale=${even(W * 2)}:${even(H * 2)},zoompan=z='1+${card.push}*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${fps}`;
  const clean = path.join(tmp, `${name}-clean.mp4`);
  await ffmpeg(['-loop', '1', '-framerate', String(fps), '-t', duration.toFixed(3), '-i', card.file, '-vf', `${vf},format=yuv420p`, '-frames:v', String(frames), '-c:v', 'libx264', '-crf', '8', '-pix_fmt', 'yuv420p', clean]);
  const info = { W, H, duration, audio: false, fps };
  return renderLook(look, ['-i', clean], info, { out, seed: seed + 101, strength, opts: { ...opts, speed: 1, ...(look.cardOpts || {}) }, audio: audio === 'keep' ? 'off' : audio, tmp });
}

async function concat(parts, out, tmp) {
  if (parts.length === 1) { fs.renameSync(parts[0], out); return out; }
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, parts.map(p => `file '${p.replaceAll("'", "'\\''")}'`).join('\n'));
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out]);
  return out;
}

export async function apply(input, { look: lookName, out, seed = 1915, strength = 1, opts = {}, title, end, titleDuration = 3.5, audio } = {}) {
  const look = getLook(lookName);
  const src = probe(input);
  const W = even(src.w), H = even(src.h);
  const tmp = tmpdir();
  out = path.resolve(out || input.replace(/\.[^.]+$/, '') + `.${look.name}.mp4`);
  const mode = audio || look.audio;
  const common = { seed, strength, opts, audio: mode, tmp };
  try {
    const parts = [];
    if (title) parts.push(await renderCard(look, title, { W, H, duration: titleDuration, ...common, name: 'title', out: path.join(tmp, 'p0.mp4') }));
    const srcArgs = ['-i', input];
    const info = { W, H, duration: src.duration, audio: src.audio, fps: src.fps, exposure: opts.exposure === 'off' ? null : meanLuma(input) };
    parts.push(await renderLook(look, srcArgs, info, { ...common, out: path.join(tmp, 'p1.mp4') }));
    if (end) parts.push(await renderCard(look, end, { W, H, duration: Math.min(titleDuration, 3), ...common, name: 'end', out: path.join(tmp, 'p2.mp4') }));
    await concat(parts, out, tmp);
  } finally {
    if (!process.env.ERAS_KEEP) fs.rmSync(tmp, { recursive: true, force: true });
    else console.error('kept temp files in', tmp);
  }
  return out;
}

export async function title(text, { look: lookName, out, size = '1080x1920', duration = 4, seed = 1915, strength = 1, opts = {}, audio } = {}) {
  const look = getLook(lookName);
  const [W, H] = size.split('x').map(Number).map(even);
  const tmp = tmpdir();
  out = path.resolve(out || `${look.name}-title.mp4`);
  try {
    await renderCard(look, text, { W, H, duration, seed, strength, opts, audio: audio || (look.audio === 'projector' ? 'projector' : 'off'), tmp, name: 'title', out });
  } finally {
    if (!process.env.ERAS_KEEP) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return out;
}

export { LOOKS };
