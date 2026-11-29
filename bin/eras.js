#!/usr/bin/env node
import { apply, title, LOOKS } from '../src/engine.js';
import { check, sheet } from '../src/check.js';
import { need } from '../src/util.js';

const HELP = `eras: period film looks for video, as one command.

  eras list
  eras apply <video> --look <silent|noir|super8> [-o out.mp4] [--title "Text"] [--end "The End"]
             [--seed N] [--strength 0.5..1.5] [--audio keep|off|projector] [look options]
  eras title "<text>" --look <look> [-o card.mp4] [--size 1080x1920] [--duration 4]
  eras check <video> --look <look>      measure the look, write a contact sheet, exit 1 on fail
  eras sheet <video> [-o sheet.jpg]

Same input + same --seed gives the same frames every run.
Aliases: chaplin -> silent, hitchcock -> noir, homemovie -> super8.
`;

function parse(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o') { flags.out = argv[++i]; continue; }
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) flags[k] = argv[++i];
      else flags[k] = true;
      continue;
    }
    pos.push(a);
  }
  return { pos, flags };
}

const CORE = new Set(['look', 'out', 'seed', 'strength', 'title', 'end', 'audio', 'size', 'duration', 'title-duration', 'json', 'help']);
const lookOpts = flags => Object.fromEntries(Object.entries(flags).filter(([k]) => !CORE.has(k)));

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags } = parse(rest);
  if (!cmd || cmd === 'help' || flags.help || cmd === '--help' || cmd === '-h') { console.log(HELP); return; }
  if (cmd === 'list') {
    for (const l of Object.values(LOOKS)) {
      console.log(`${l.name.padEnd(8)} ${l.label} (${l.era}), ${l.fps} fps\n         ${l.blurb}`);
      for (const [k, v] of Object.entries(l.options || {})) console.log(`         --${k}: ${v}`);
      console.log();
    }
    return;
  }
  need('ffmpeg'); need('ffprobe');
  const common = {
    look: flags.look, out: flags.out, seed: flags.seed ? Number(flags.seed) : undefined,
    strength: flags.strength ? Number(flags.strength) : undefined, opts: lookOpts(flags), audio: flags.audio,
  };
  for (const k of Object.keys(common)) if (common[k] === undefined) delete common[k];
  if (cmd === 'apply') {
    if (!pos[0] || !flags.look) throw new Error('usage: eras apply <video> --look <name>');
    const t0 = Date.now();
    const out = await apply(pos[0], { ...common, title: flags.title, end: flags.end, titleDuration: flags['title-duration'] ? Number(flags['title-duration']) : undefined });
    console.log(`${out}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    console.log(`next: eras check "${out}" --look ${flags.look}`);
  } else if (cmd === 'title') {
    if (!pos[0] || !flags.look) throw new Error('usage: eras title "<text>" --look <name>');
    const out = await title(pos[0], { ...common, size: flags.size, duration: flags.duration ? Number(flags.duration) : undefined });
    console.log(out);
  } else if (cmd === 'check') {
    if (!pos[0] || !flags.look) throw new Error('usage: eras check <video> --look <name>');
    const r = check(pos[0], { look: flags.look, opts: lookOpts(flags) });
    if (flags.json) console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.look}  ${r.file}`);
      for (const c of r.checks) console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.value} (want ${c.want})`);
      console.log(`  sheet: ${r.sheet}\n  ${r.next}`);
    }
    process.exitCode = r.pass ? 0 : 1;
  } else if (cmd === 'sheet') {
    console.log(sheet(pos[0], flags.out));
  } else {
    throw new Error(`unknown command "${cmd}"\n\n${HELP}`);
  }
}

main().catch(e => { console.error(`eras: ${e.message}`); process.exitCode = 2; });
