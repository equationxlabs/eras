// Determinism + look checks on synthetic footage. Run: npm test
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { apply, title, LOOKS } from '../src/engine.js';
import { check } from '../src/check.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eras-test-'));
const src = path.join(dir, 'src.mp4');
// moving color bars + a tone, 2 s, vertical
spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:r=30:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src]);

const md5 = f => spawnSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-map', '0:v', '-f', 'md5', '-'], { encoding: 'utf8' }).stdout.trim();
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) fail++; };

for (const name of Object.keys(LOOKS)) {
  const a = await apply(src, { look: name, out: path.join(dir, `${name}-a.mp4`), seed: 7 });
  const b = await apply(src, { look: name, out: path.join(dir, `${name}-b.mp4`), seed: 7 });
  const c = await apply(src, { look: name, out: path.join(dir, `${name}-c.mp4`), seed: 8 });
  ok(md5(a) === md5(b), `${name}: same seed gives identical frames`);
  ok(md5(a) !== md5(c), `${name}: different seed gives different frames`);
  const r = check(a, { look: name });
  ok(r.pass, `${name}: look check passes (${r.checks.map(x => `${x.name.split(' (')[0]}=${x.value}`).join(', ')})`);
  const t = await title('Test card, with a longer second line to wrap', { look: name, out: path.join(dir, `${name}-title.mp4`), size: '540x960', duration: 1.5 });
  ok(fs.statSync(t).size > 10000, `${name}: title card renders`);
}
const full = await apply(src, { look: 'silent', out: path.join(dir, 'full.mp4'), title: 'Hello', end: 'The End', opts: { speed: '1.2' } });
const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', full], { encoding: 'utf8' }).stdout);
ok(Math.abs(dur - (3.5 + 2 / 1.2 + 3)) < 0.3, `silent with title + end card: duration ${dur.toFixed(2)}s`);

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exitCode = fail ? 1 : 0;
