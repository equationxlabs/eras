import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Seeded PRNG (mulberry32). Same seed, same numbers, every run.
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per-frame hash in ffmpeg expression syntax, in [0,1). Uses frame number n.
export function hx(seed, k, v = 'n') {
  const off = ((seed * 0.6180339887 + k * 7.31) % 100).toFixed(4);
  const s = `sin(${v}*12.9898+${off})*43758.5453`;
  return `(${s}-floor(${s}))`;
}

export function need(bin) {
  const r = spawnSync(bin, ['-version'], { encoding: 'utf8' });
  if (r.error) throw new Error(`${bin} not found. Install ffmpeg (brew install ffmpeg, apt install ffmpeg, or ffmpeg.org).`);
}

export function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffprobe failed on ${file}: ${r.stderr.trim()}`);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find(s => s.codec_type === 'video');
  if (!v) throw new Error(`no video stream in ${file}`);
  const [fn, fd] = (v.avg_frame_rate || v.r_frame_rate || '30/1').split('/').map(Number);
  let w = v.width, h = v.height;
  const rot = Number(v.tags?.rotate ?? v.side_data_list?.find(d => d.rotation !== undefined)?.rotation ?? 0);
  if (Math.abs(rot) === 90 || Math.abs(rot) === 270) [w, h] = [h, w];
  return {
    w, h,
    fps: fd ? fn / fd : 30,
    duration: Number(j.format.duration || v.duration || 0),
    audio: j.streams.some(s => s.codec_type === 'audio'),
  };
}

export function ffmpeg(args, { quiet = true } = {}) {
  const full = ['-hide_banner', '-y', ...(quiet ? ['-loglevel', 'error'] : []), ...args];
  if (process.env.ERAS_DEBUG) console.error('ffmpeg', full.map(a => (/\s|[;'[\]]/.test(a) ? JSON.stringify(a) : a)).join(' '));
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', full, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}):\n${err.trim().split('\n').slice(-8).join('\n')}`))));
  });
}

export function ffmpegOut(args) {
  return spawnSync('ffmpeg', ['-hide_banner', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
}

export function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'eras-'));
}

export const even = x => Math.max(2, Math.round(x / 2) * 2);

export const ENCODE = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
export const AENC = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2'];
