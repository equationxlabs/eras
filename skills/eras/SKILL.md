---
name: eras
description: Give a video a period film look (silent film / Chaplin, 1940s film noir / Hitchcock, Super 8 home movie) with matching title cards, using ffmpeg. Use when someone asks to make a clip look old, vintage, black and white, silent-era, noir, detective, 8mm, Super 8, home movie, 1920s, 1940s or 1970s, or wants an intertitle or period title card. Renders are seeded, and the skill checks its own output before handing it over.
---

# Eras: period film looks

Run everything with `npx -y github:equationxlabs/eras` (call it `eras` below). It needs Node 18+ and ffmpeg on PATH. If `ffmpeg -version` fails, ask the user to install it (`brew install ffmpeg` or `apt install ffmpeg`) and stop.

## 1. Pick the look

| Ask sounds like | Look |
|---|---|
| Chaplin, silent film, 1920s, Keaton, old movie, intertitles | `silent` |
| Hitchcock, film noir, detective, 1940s, Bogart, black and white drama | `noir` |
| Super 8, 8mm, home movie, 1970s family film, vintage summer | `super8` |

Run `eras list` to see every look and its options. If the user wants an era that isn't listed (VHS, newsreel, 70s TV), say it isn't in eras yet and offer the closest look.

## 2. Render

```
eras apply <video> --look <look> -o <out.mp4> [--title "Opening card"] [--end "The End"]
```

Useful options:
- `--seed N` changes the grain, flicker and scratches. The same seed always gives the same frames, so keep it when you redo a render.
- `--strength 0.5..1.5` scales the whole effect.
- `--audio keep|off|projector`. Silent defaults to projector noise; noir and super8 keep the original sound.
- silent: `--tint amber|sepia|blue|rose`, `--speed 1.2` for slapstick pacing.
- noir: `--blinds off` removes the venetian-blind shadows, `--contrast 0..2`.
- super8: `--leaks off`, `--warmth 3800` (lower is warmer).

For a standalone card: `eras title "Text" --look noir -o card.mp4 --size 1080x1920 --duration 4`.

Keep title text short: one sentence, written the way that era would say it. Silent intertitles are narration or dialogue ("Meanwhile, across town..."). Noir titles are the film's name. Super 8 titles are a place and a year.

## 3. Check before you hand it over

```
eras check <out.mp4> --look <look>
```

It measures frame rate, exposure, saturation, contrast and flicker against the look, and writes `<out>.sheet.jpg`, a contact sheet of 12 frames. Exit code 1 means a check failed.

Then open the contact sheet and look at it. Confirm faces are readable, nothing important is crushed to black or blown out, and the title text is fully inside the frame. If a check fails or the sheet looks wrong, adjust (`--strength`, `--contrast`, `--blinds off`) and render again before telling the user it's done.

Tell the user which look and seed you used, the output path, and the check result in one or two lines.
