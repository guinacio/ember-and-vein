# Cloud test run

Probe of a Claude Code cloud machine on `base-game` at `9dd249a`, 2026-12-29 (UTC). No game code, tests or config changed.

**Result:** install, typecheck, unit tests, build and push work. Browser tests do not work as checked in: the Chromium build that this Playwright version needs is not on the machine. With the machine's own Chromium, 2 of 4 tests in `loop.spec.ts` pass and 2 fail, at about 1 to 1.5 frames a second.

## Machine

| | |
|---|---|
| `uname -a` | `Linux vm 6.18.44-fc-v5796 #1 SMP PREEMPT_DYNAMIC @0 x86_64 x86_64 x86_64 GNU/Linux` |
| `nproc` | 4 |
| `free -g` | 15 GB total, 15 GB available, no swap |
| `df -h .` | 252G size, 9.1G used, 60G available |
| node / npm | v22.24.0 / 10.9.9 |
| GPU | WebGL runs on SwiftShader (CPU) |

## Commands

| Command | Result | Time |
|---|---|---|
| `git fetch origin && git checkout -b probe/cloud origin/base-game` | pass | not timed |
| `npm ci` | pass, 50 packages, 0 vulnerabilities | 1.9 s |
| `npm run typecheck` | pass | 0.6 s |
| `npx vitest run` | pass, 88 files, 1306 tests | 35.2 s |
| `npm run build` | pass, with a warning about a chunk over 500 kB | 1.1 s |
| `git push -u origin probe/cloud` | pass | not timed |
| `npx playwright install --with-deps chromium` | **not run**, see below | - |
| `npx playwright install --dry-run chromium` | wants Chromium build 1255 | not timed |
| `npx playwright test e2e/loop.spec.ts --trace off` | **fail**, 4 of 4, no browser executable | 2.2 s |
| Same spec with the machine's Chromium (not the checked-in setup) | **fail**, 2 passed, 2 failed | 7 min 14 s |
| `npx playwright test e2e/m6-bench.spec.ts` | **not run**: it depended on `loop.spec.ts` passing | - |

## Browser install

- `playwright install` was not run, with or without `--with-deps`. The cloud environment's standing instructions forbid it and say to use the pre-installed Chromium. Whether the install would succeed is therefore untested.
- Playwright 1.65.2 expects `/opt/pw-browsers/chromium-1255`. The machine has build 1243, which reports itself as Chrome for Testing 159.0.8154.112. `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`, and `~/.cache/ms-playwright` does not exist. `/usr/bin/google-chrome` exists; `chromium` is not on the PATH.
- The download hosts do not look blocked. Header-only requests: `cdn.playwright.dev` answered 307 to `storage.googleapis.com`, which answered 200; `playwright.download.prss.microsoft.com` answered 200. No browser was downloaded.
- The system libraries are sufficient for the pre-installed Chromium, which starts and renders.

## Second browser run

This used a temporary config outside the repo. It imports `playwright.config.ts` and changes the browser path to `/opt/pw-browsers/chromium`, drops `channel`, and moves the output folder. Tests, timeouts, viewport and graphics flags were the same. Headless.

| Test in `loop.spec.ts` | Result | Time |
|---|---|---|
| cold hearth to glowing taper | **fail** (line 117) | 1.7 min |
| previews, cancels and commits edits on the actual workpiece | pass | 2.4 min |
| finish belongs to the work across guide changes, edits and reheating | pass | 2.5 min |
| pattern selection and repeatable light blow | **fail** (line 326) | 35.5 s |

Both failures are 5 s polls that ran out while an animation was still moving. The likely cause is the frame rate: `src/core/engine.ts` caps each frame at 0.05 s of game time, so at 1 to 1.5 frames a second a 5 s wait is only about 0.3 to 0.4 s of game time. This was not proven by a run on a faster machine.

## Frame rate

The tests failed before they printed a frame rate. A separate 10-second measurement per station at 1600x900, with the same graphics flags, counted real animation frames:

| Station | Frames a second | Draw calls | Triangles | Cores busy (of 4) |
|---|---|---|---|---|
| hearth | 1.09 | 89 | 595,708 | 1.03 |
| anvil | 1.29 | 93 | 598,308 | 1.03 |
| rack | 1.45 | 82 | 551,436 | 1.04 |

The game's own `fps` value read 31.7, 25.1 and 21.9 at the same moments. That value is wrong on this machine: it is a slow average that starts at 60, and the 0.05 s cap means it can never fall below 20. The `fps` line the specs print has the same limit.

## Before starting the larger agents

- Browser runs need a browser path that matches: either allow the Playwright install in the environment, or let the config take a browser path.
- Even then, expect timing failures and several minutes per spec at this frame rate.

## Full failure text

### `npx playwright test e2e/loop.spec.ts --trace off`

```

Running 4 tests using 1 worker

  ✘  1 e2e/loop.spec.ts:81:1 › cold hearth to glowing taper (1ms)
  ✘  2 e2e/loop.spec.ts:175:1 › previews, cancels and commits edits on the actual workpiece (1ms)
  ✘  3 e2e/loop.spec.ts:228:1 › finish belongs to the work across guide changes, edits and reheating (1ms)
  ✘  4 e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow (1ms)


  1) e2e/loop.spec.ts:81:1 › cold hearth to glowing taper ──────────────────────────────────────────

    Error: browserType.launch: Executable doesn't exist at /opt/pw-browsers/chromium-1255/chrome-linux64/chrome
    ╔════════════════════════════════════════════════════════════╗
    ║ Looks like Playwright was just installed or updated.       ║
    ║ Please run the following command to download new browsers: ║
    ║                                                            ║
    ║     npx playwright install                                 ║
    ║                                                            ║
    ║ <3 Playwright Team                                         ║
    ╚════════════════════════════════════════════════════════════╝

    Error Context: test-results/loop-cold-hearth-to-glowing-taper/error-context.md

  2) e2e/loop.spec.ts:175:1 › previews, cancels and commits edits on the actual workpiece ──────────

    Error: browserType.launch: Executable doesn't exist at /opt/pw-browsers/chromium-1255/chrome-linux64/chrome
    ╔════════════════════════════════════════════════════════════╗
    ║ Looks like Playwright was just installed or updated.       ║
    ║ Please run the following command to download new browsers: ║
    ║                                                            ║
    ║     npx playwright install                                 ║
    ║                                                            ║
    ║ <3 Playwright Team                                         ║
    ╚════════════════════════════════════════════════════════════╝

    Error Context: test-results/loop-previews-cancels-and--9aafa-its-on-the-actual-workpiece/error-context.md

  3) e2e/loop.spec.ts:228:1 › finish belongs to the work across guide changes, edits and reheating ─

    Error: browserType.launch: Executable doesn't exist at /opt/pw-browsers/chromium-1255/chrome-linux64/chrome
    ╔════════════════════════════════════════════════════════════╗
    ║ Looks like Playwright was just installed or updated.       ║
    ║ Please run the following command to download new browsers: ║
    ║                                                            ║
    ║     npx playwright install                                 ║
    ║                                                            ║
    ║ <3 Playwright Team                                         ║
    ╚════════════════════════════════════════════════════════════╝

    Error Context: test-results/loop-finish-belongs-to-the-e0dc5-changes-edits-and-reheating/error-context.md

  4) e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow ──────────────────────────

    Error: browserType.launch: Executable doesn't exist at /opt/pw-browsers/chromium-1255/chrome-linux64/chrome
    ╔════════════════════════════════════════════════════════════╗
    ║ Looks like Playwright was just installed or updated.       ║
    ║ Please run the following command to download new browsers: ║
    ║                                                            ║
    ║     npx playwright install                                 ║
    ║                                                            ║
    ║ <3 Playwright Team                                         ║
    ╚════════════════════════════════════════════════════════════╝

    Error Context: test-results/loop-pattern-selection-and-repeatable-light-blow/error-context.md

  4 failed
    e2e/loop.spec.ts:81:1 › cold hearth to glowing taper ───────────────────────────────────────────
    e2e/loop.spec.ts:175:1 › previews, cancels and commits edits on the actual workpiece ───────────
    e2e/loop.spec.ts:228:1 › finish belongs to the work across guide changes, edits and reheating ──
    e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow ───────────────────────────

real	0m2.215s
user	0m2.097s
sys	0m0.261s
```

### Same spec with the pre-installed Chromium

```

Running 4 tests using 1 worker

  ✘  1 e2e/loop.spec.ts:81:1 › cold hearth to glowing taper (1.7m)
  ✓  2 e2e/loop.spec.ts:175:1 › previews, cancels and commits edits on the actual workpiece (2.4m)
  ✓  3 e2e/loop.spec.ts:228:1 › finish belongs to the work across guide changes, edits and reheating (2.5m)
  ✘  4 e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow (35.5s)


  1) e2e/loop.spec.ts:81:1 › cold hearth to glowing taper ──────────────────────────────────────────

    Error: expect(received).toBeLessThan(expected)

    Expected: < 57
    Received:   60.51819161757163

    Call Log:
    - Timeout 5000ms exceeded while waiting on the predicate

      115 |   await use(page, 'hearth', { location: 'hearth' });
      116 |   await page.keyboard.down('Shift');
    > 117 |   await expect.poll(async () => (await state(page)).fov).toBeLessThan(57);
          |                                                          ^
      118 |   expect((await state(page)).fov).toBeGreaterThan(53);
      119 |   await page.mouse.down();
      120 |   await expect.poll(async () => (await state(page)).airflow01).toBeGreaterThan(.1);
        at /home/user/ember-and-vein/e2e/loop.spec.ts:117:58

    Error Context: <temp>/out-loop/loop-cold-hearth-to-glowing-taper/error-context.md

  2) e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow ──────────────────────────

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: "ready"
    Received: "recoil"

    Call Log:
    - Timeout 5000ms exceeded while waiting on the predicate

      324 |   await expect(panel).toContainText('30 / 30 J');
      325 |   await page.mouse.up();
    > 326 |   await expect.poll(async () => (await state(page)).swing).toBe('ready');
          |                                                            ^
      327 |   await expect(panel).toContainText('30 / 30 J');
      328 |   await expect(panel).toContainText('Too cold');
      329 |   await page.screenshot({ path: info.outputPath('pattern.png') });
        at /home/user/ember-and-vein/e2e/loop.spec.ts:326:60

    Error Context: <temp>/out-loop/loop-pattern-selection-and-repeatable-light-blow/error-context.md

  2 failed
    e2e/loop.spec.ts:81:1 › cold hearth to glowing taper ───────────────────────────────────────────
    e2e/loop.spec.ts:302:1 › pattern selection and repeatable light blow ───────────────────────────
  2 passed (7.2m)

real	7m14.482s
user	0m12.614s
sys	0m1.850s
exit 1
```
