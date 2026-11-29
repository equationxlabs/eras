# eras

Period film looks for video, in one command. Silent film, 1940s noir and Super 8, each with its own title cards.

![original, silent, noir, super 8](docs/demo.gif)

*Original, then `silent`, `noir` and `super8`. Same clip, no manual grading.*

Most video tools give you parts: a grain filter, a vignette, a LUT. Getting from there to "make this look like a Chaplin short" takes an afternoon of tuning. eras ships the whole recipe for each era: film stock response, frame rate, gate weave, flicker, dust, scratches, halation, lens softness, the vignette, the sound, and a title card set in the right type.

It's built for coding agents as much as people:

- **The same seed gives the same frames.** Every bit of randomness is seeded, so a re-render matches the last one exactly. The test suite checks it.
- **It checks its own output.** `eras check` measures the render against the look (frame rate, saturation, contrast, flicker, exposure) and writes a contact sheet to look at before handing it over.
- **Plain ffmpeg.** No drawtext, libass or GPU needed. Title text is rasterized in JS, so it works on a stock ffmpeg build.

## Install

**As an agent skill** (Claude Code, Cursor, Codex and others, via [skills](https://github.com/vercel-labs/skills)):

```
npx skills add equationxlabs/eras
```

**As a Claude Code plugin:**

```
/plugin marketplace add equationxlabs/eras
/plugin install eras@eras
```

**As a CLI**, no install:

```
npx -y github:equationxlabs/eras apply clip.mp4 --look noir
```

You need Node 18+ and ffmpeg.

## Use

```bash
eras apply clip.mp4 --look silent --title "Monday. The coffee was ready." --end "The End"
eras apply clip.mp4 --look noir -o noir.mp4
eras apply clip.mp4 --look super8 --warmth 4000
eras title "The Coach Who Knew Too Much" --look noir -o card.mp4
eras check noir.mp4 --look noir
eras list
```

Then ask your agent for "make this a Chaplin short with an intertitle" or "Hitchcock this clip".

![title cards](docs/titles.jpg)

## Looks

| Look | Era | What it does |
|---|---|---|
| `silent` (alias `chaplin`) | 1915 to 1927 | Orthochromatic black and white, so reds go dark. 18 fps hand-cranked cadence, gate weave, exposure flicker, dust, scratches, soft lens, iris vignette, projector clatter. Bordered intertitles in IM Fell. Options: `--tint amber\|sepia\|blue\|rose`, `--speed 1.2`. |
| `noir` (alias `hitchcock`) | 1941 to 1958 | Panchromatic black and white with crushed blacks and bright highlights, halation bloom, hard vignette, fine grain, venetian-blind shadows drifting across the frame. Title cards in Abril Fatface caps with a slow push in. Options: `--blinds off`, `--contrast 0..2`. |
| `super8` (alias `homemovie`) | 1965 to 1982 | Warm, faded reversal-film color, 18 fps, heavy clumpy grain, color fringing, halation, light leaks, rounded projector gate. Typewriter title board. Options: `--leaks off`, `--warmth 4600`. |

Shared options: `--seed N`, `--strength 0.5..1.5`, `--audio keep|off|projector`.

eras measures the source's exposure first and sets a gamma, so dark phone footage and bright footage both land in the look's range. `--exposure off` skips it.

## Check

```
$ eras check noir.mp4 --look noir
PASS  noir  noir.mp4
  ok   frame rate: 24 (want 24 fps)
  ok   exposure (mean luma): 74.46 (want 25..225, not black or blown out)
  ok   black and white (mean saturation): 0.9 (want < 4)
  ok   contrast (YHIGH-YLOW): 132.65 (want >= 110)
  sheet: noir.sheet.jpg
```

`--json` gives the same thing as JSON. It exits with code 1 on a fail, so a script or an agent can retry.

## How it works

Each look is one file in `src/looks/`. Its `build()` returns an ffmpeg filter graph, and its `card()` draws a title card with a small rasterizer (`src/raster.js`, opentype.js outlines, 4x supersampled). Grain and dust come from seeded `noise`. Weave and flicker are per-frame hashes of the frame number. Scratches and light leaks are scheduled in JS from a seeded PRNG. Masks like the blinds and the Super 8 gate are drawn in JS and fed in as images.

To add a look, copy one of the three, change the recipe, add it to `src/looks/index.js`, and run `npm test`.

## Next

VHS, newsreel, 1970s TV, and Technicolor. Adapters for Remotion and HyperFrames so the same look runs inside those projects. Pull requests welcome.

## License

MIT, by [EquationX Labs](https://github.com/equationxlabs). Fonts: IM Fell English and Abril Fatface under the SIL Open Font License, Special Elite under Apache 2.0. Their licenses are in `fonts/`.
