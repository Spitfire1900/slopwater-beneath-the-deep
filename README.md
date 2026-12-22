# Slopwater: Beneath the Deep

A first-person horror game that runs in the browser from a single file.

November 1986. Sounding Station Four has not answered for nine days, and your sister was on the crew. Whatever is still down there has no eyes. It hunts by sound, and it has learned to talk.

![It stops in front of you and listens](media/listening.jpg)

## Play

**[Play it in your browser](https://spitfire1900.github.io/slopwater-beneath-the-deep/)**

Or download [`index.html`](index.html) and open it. Nothing to install, no server needed. Wear headphones.

It needs a desktop browser with WebGL 2, a keyboard and a mouse. It has been tested in Chrome only.

**Contains:** jump scares, flashing lights (there is a setting to reduce them), bodies, and the death of a family member.

| Key | |
| --- | --- |
| WASD, mouse | Move, look |
| Shift | Run (loud) |
| C | Crouch or stand (quiet) |
| Space | Hold your breath |
| E | Use, open, take, hide |
| F, R | Lamp on and off, wind it (noisy) |
| Left click | Throw a bottle |
| Right click | Hand sonar, once found |
| T | Answer |
| Tab | Notes, reels, map |

There are three difficulty levels, autosaves, subtitles and five endings.

![The main corridor](media/corridor.jpg)

## Build

```
npm install
npm run build
```

This writes `index.html`, with the code, voices and fonts inside it.

- `src/` is the game. `decks.js` has the maps and scripted events, `ai.js` the creature, `foley.js` the footsteps and handling sounds, `story.js` the written text (spoilers).
- `voice/` has the spoken lines and the scripts that render them. The finished audio is included, so you only need this to change a line.
- `tools/` has the test scripts, including a bot that plays the game: `node tools/play.mjs <cut|quiet|transmit> <gentle|standard|cruel> <speed>`. They expect Chrome at `/usr/bin/google-chrome`.

To change a spoken line, edit `voice/lines.json`, then:

```
cd voice
mkdir -p model
base=https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/libritts_r/medium
curl -L -o model/m.onnx $base/en_US-libritts_r-medium.onnx
curl -L -o model/m.onnx.json $base/en_US-libritts_r-medium.onnx.json
docker build -t slopwater-voices .
docker run --rm -v "$PWD":/w -w /w slopwater-voices python synth.py
python3 pack.py
```

## Licence

Copyright (C) 2026 Kyle Gottfried. Licensed under the [GNU General Public License, version 3](LICENSE), or (at your option) any later version. There is no warranty.

The fonts, voices and three.js keep their own licences, listed in [THIRD_PARTY.md](THIRD_PARTY.md).

## Credits

Everything you see and hear is generated in code, apart from the fonts and the voices.
