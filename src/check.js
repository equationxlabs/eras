// Checks an agent can run on its own output: does the render actually have the
// look? Measures color, contrast, flicker and cadence, and writes a contact
// sheet the agent (or a person) should look at before handing the video over.
import fs from 'node:fs';
import path from 'node:path';
import { probe, ffmpegOut, tmpdir } from './util.js';
import { getLook } from './looks/index.js';

function frameStats(file) {
  const tmp = tmpdir();
  const meta = path.join(tmp, 'stats.txt');
  const r = ffmpegOut(['-loglevel', 'error', '-i', file, '-vf', `format=yuv420p,signalstats,metadata=mode=print:file=${meta}`, '-an', '-f', 'null', '-']);
  if (r.status !== 0) throw new Error(`signalstats failed: ${r.stderr}`);
  const frames = [];
  let cur = null;
  for (const line of fs.readFileSync(meta, 'utf8').split('\n')) {
    if (line.startsWith('frame:')) { cur = {}; frames.push(cur); continue; }
    const m = line.match(/lavfi\.signalstats\.(\w+)=([\d.]+)/);
    if (m && cur) cur[m[1]] = Number(m[2]);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return frames;
}

const mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

export function sheet(file, out, { cols = 4, rows = 3 } = {}) {
  const info = probe(file);
  const n = Math.max(1, Math.round(info.duration * info.fps));
  const step = Math.max(1, Math.floor(n / (cols * rows)));
  out = out || file.replace(/\.[^.]+$/, '') + '.sheet.jpg';
  const tw = Math.min(480, info.w);
  const r = ffmpegOut(['-loglevel', 'error', '-y', '-i', file, '-vf', `select='not(mod(n\\,${step}))',scale=${tw}:-2,tile=${cols}x${rows}:padding=6:margin=6`, '-frames:v', '1', '-q:v', '3', out]);
  if (r.status !== 0) throw new Error(`contact sheet failed: ${r.stderr}`);
  return out;
}

export function check(file, { look: lookName, opts = {} } = {}) {
  const look = getLook(lookName);
  const exp = { ...look.expect };
  if (look.name === 'silent' && opts.tint && opts.tint !== 'none') exp.mono = false;
  const info = probe(file);
  const st = frameStats(file);
  const sat = mean(st.map(f => f.SATAVG));
  const yavg = mean(st.map(f => f.YAVG));
  const contrast = mean(st.map(f => f.YHIGH - f.YLOW));
  const flick = mean(st.slice(1).map((f, i) => Math.abs(f.YAVG - st[i].YAVG)));
  const checks = [];
  const add = (name, value, want, ok) => checks.push({ name, value: Number(value.toFixed(2)), want, ok });
  add('frame rate', info.fps, `${exp.fps} fps`, Math.abs(info.fps - exp.fps) < 0.6);
  add('exposure (mean luma)', yavg, '25..225, not black or blown out', yavg > 25 && yavg < 225);
  if (exp.mono) add('black and white (mean saturation)', sat, '< 4', sat < 4);
  if (exp.minSat) add('color (mean saturation)', sat, `>= ${exp.minSat}`, sat >= exp.minSat);
  if (exp.minContrast) add('contrast (YHIGH-YLOW)', contrast, `>= ${exp.minContrast}`, contrast >= exp.minContrast);
  if (exp.minFlicker) add('flicker (mean frame-to-frame luma change)', flick, `>= ${exp.minFlicker}`, flick >= exp.minFlicker);
  const sheetFile = sheet(file);
  return {
    file, look: look.name, pass: checks.every(c => c.ok), checks, sheet: sheetFile,
    next: `Open ${path.basename(sheetFile)} and confirm by eye: faces readable, nothing clipped, look matches "${look.label}".`,
  };
}
