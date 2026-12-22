![Slopwater: Beneath the Deep](media/keyart.jpg)

# Slopwater: Beneath the Deep

A first-person horror game that runs in the browser from a single file.

November 1986. Sounding Station Four has not answered for nine days, and your sister was on the crew. You are going down alone. Keep quiet.

## Play

**[Play it in your browser](https://spitfire1900.github.io/slopwater-beneath-the-deep/)**

Or download [`index.html`](index.html) and open it. Nothing to install, no server needed. Wear headphones.

On a computer it needs a keyboard, a mouse and a browser with WebGL 2. On an iPhone or iPad, open the link above in Safari and hold it sideways: touch controls appear by themselves. For full screen, use Share, then Add to Home Screen.

It has been tested in desktop Chrome and in WebKit, the engine behind Safari, but not yet on a real iPhone.

**Contains:** jump scares, flashing lights (there is a setting to reduce them), bodies, and themes of grief.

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

On a touch screen, your left thumb walks (push further to run), your right thumb looks, and everything else is a button.

There are three difficulty levels, autosaves, subtitles and more than one ending.

## Build

```
npm install
npm run build
```

This writes `index.html`, with the code, voices and fonts inside it.

- `src/` is the game. `decks.js` has the maps and scripted events, `ai.js` what hunts you, `foley.js` the footsteps and handling sounds, `story.js` the written text (spoilers).
- `voice/` has the spoken lines and the scripts that render them. The finished audio is included, so you only need this to change a line.
- `tools/` has the test scripts, including a bot that plays the game (`play.mjs`), and `keyart.mjs`, which renders the banner above. They expect Chrome at `/usr/bin/google-chrome`.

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
