# Working on the page

A bug here can leave a watch that its owner cannot open again. Read [docs/design.md](docs/design.md) first, and
[docs/library.md](docs/library.md) before you change `lib/`.

## Rules that hold

- **What the watch is sent does not change in passing.** `test/install.test.mjs` compares it with the original page. If
  it fails, your change is wrong, or it is a change of behavior that needs its own commit, its own reason and a try
  on a watch. The two differences on purpose are `aside` and `alone` in `test/compare.mjs`.
- **Nothing is written while something is unknown.** Add a condition to `missing()` in `lib/rules.js`, not to a
  screen. An unknown value is a reason not to write.
- **A watch the page does not know gets no install.** `OTHER` is not in `WATCHES`, and `OTHER_TAKES` in `lib/rules.js` is all
  that can be done to it. Its own system is put back by a press only.
- **Nobody is asked for the number twice by a program.** After a number was shown, the next question needs a press.
- **`lib/` uses the language only.** No DOM, no timers, no `fetch`, no storage, no Node. Give it what it needs.
- **`lib/` has no text for users.** It throws `new DfuError('a-reason', { more })`. List the reason in `lib/reasons.js`, group
  it in `page/troubles.js` and check that its text helps.
- **Both languages, always.** Add a text to `page/texts/en.js` and `zh.js` under the same name.
- **No dependencies, no build step, nothing from another address.** Do not loosen the Content-Security-Policy.
- **`test/original/` and `test/rec/` are evidence.** Do not edit them.

`lib/session.js` was written from JanusOS's `docs/architecture/link-session.md` alone. Change the document there first, copy its
vectors to `test/session.json`, and update the sum in `test/session.test.mjs`.

## Test

Node 26 or newer, nothing to install:

```sh
node --test test/flow.test.mjs                        # one file, seconds
.github/ci.sh test                                    # everything, several minutes; JOBS=4 for more at once
.github/ci.sh page                                    # every screen in Chrome; CHROME names another binary
.github/ci.sh demo                                    # the demo of it in Chrome, half an hour
.github/ci.sh demo 2/4                                # the second of four parts of it, as on GitHub
JANUS_OS=~/janusos .github/ci.sh words                # JBM's sentences against lib/watch-words.js, from a checkout of JanusOS
node test/chrome/page.mjs out/page first battery      # two of its cases
```

To click through the page without a watch, serve the repository's root and open `/test/demo/`, from any device:

```sh
python3 -m http.server 8000                           # http://ADDRESS:8000/test/demo/
node test/chrome/demo.mjs out/demo up-zh jumps-en     # its own test, two of the cases
```

It is the page as it is, at the watch of `test/fakewatch.mjs`, in a frame with a panel beside it. A new screen of the page
needs its way there in `test/demo/states.mjs`, and a name in `test/demo/texts.mjs`; `test/demo/demo.test.mjs` says what is missing.

- Test a rule by breaking it: take the condition out, see a test fail, put it back.
- Faults have a place. `test/cases.mjs` makes them, one at each message; `test/fakewatch.mjs` is the watch.
- Time is made up in the tests (`test/clock.mjs`). Do not wait for real seconds.
- Look at the pictures in `out/page/` after a change to a screen: both languages, wide and 390 pixels, light and dark.

A made-up watch is not a watch. Say in the change what was tried on a real one, and what was not.

## Write

- Match the code around you. A comment says what the code cannot: a reason, a unit, what the watch does.
- Every source file begins with its SPDX line and copyright.
- Texts on the page are for somebody who has never installed firmware. Say what to do, in one short sentence.
- `README.md` and `README.zh-CN.md` say the same. Change both.
- Do not put addresses, serial numbers or names of real devices in a file, a test or a picture.
- A commit has a subject with the part it is about (`lib:`, `page:`, `test:`, `tools:`, `docs:`), the reason in its body and a
  `Signed-off-by` line.
