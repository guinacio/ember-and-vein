# A film of the Journey

`npm run journey` plays the whole Journey without a browser. This plays the same script again in a page, with the game's picture, words and sound, and cuts a film out of it. No one sits at the mouse, and nothing is recorded in real time: each picture takes as long as it needs.

The `saves` step generates chapter fixtures from the script. It has no access to a player’s [browser saves](../../docs/players-guide.md#saving-your-work).

It needs a graphics card and [ffmpeg](https://ffmpeg.org), on the path or with its file in the environment variable `FFMPEG`. Everything it makes goes into `tools/film/out/`, which git ignores.

```sh
npm run film -- saves           # Play the Journey once and keep each chapter's save. It takes minutes
npm run film -- scout           # Play the chapters that have a shot in a page, and write down every input. Or name chapters: scout 0 5
npm run film -- shoot           # Film every shot of film.json. Or name some: shoot fire drill
npm run film -- cut             # Join them, with captions: out/ember-and-vein.mp4, and a small one for a chat
npm run film -- cut --draft     # The same, quick and rough: out/draft.mp4
```

Chapters count from 0, as in `tests/journey-whole.test.ts`. When the game or the script has changed, start again from `saves`. A shot says how many steps did not go as the script had them. A few are harmless. Many mean that the inputs are old.

## Choosing shots

`scout` leaves two things to choose from: `N.sheet.jpg`, a small picture every six seconds with its step on it, and `N.notes.txt`, what the script was doing at which step. A step is 0.05 s. [film.json](./film.json) then holds:

- **`shots`**: `chapter`, and the steps `from` and `to`. With `glide` nobody plays: at step `from` the camera goes from one stance to another (`[x, y, z, yaw, pitch]`) in so many `seconds`, without the HUD. `press` is a key that closes what is open first.
- **`clips`**, in the film's order: a `shot`, `from` and `to` in it, `fade` into it from the one before, and `still`, how long its last picture stays (all in seconds). `gain` is in dB. A caption is a `line`, with a `day` above it. A title card has a `title`, `sub` and `small`, and stands on black without a `shot`. `at` is when the words come, and `stays` for how long.
- **`gain`** for the whole film's sound (dB), and **`crf`**, the picture's quality (less is better and larger).

## What is not as it was played

The script stands somewhere, then somewhere else. In the film the player walks there, on ground that is free. Everything else is what the script's hands did.
