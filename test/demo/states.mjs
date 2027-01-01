// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What the demo's user can choose, as tables: what the watch is, what happens to it, and how to get to each
 * of the page's screens.
 */
import { OLD_PLACES, TAKEN_OVER } from '../../lib/watches.js';
import { HELPER, HELPERS, NEWEST, RELEASES } from '../releases.mjs';

const { version: newest } = NEWEST, { version: pre } = RELEASES.find((r) => r.pre);
const [{ version: older }, { version: oldest }] = RELEASES.slice(RELEASES.indexOf(NEWEST) + 1);
// One that no release is, more than all of them
const none = RELEASES[0].version.replace(/\d+$/, (n) => Number(n) + 1);

// Those from before the newest do not say which boot manager is beside them
const janus = (janusVersion) => ({ program: 'janus', installed: true, takenOver: true, janusVersion, janusInfo: [older, oldest].includes(janusVersion) ? 6 : 7 });
const { version: helper } = HELPERS[HELPERS.indexOf(HELPER) + 1];

// Each state's options of fakewatch.mjs; auto has none, but goes by the button
export const STATES = {
  auto: null,
  stock: { program: 'stock' },
  oldest: janus(oldest),
  older: janus(older),
  newest: janus(newest),
  pre: janus(pre),
  newer: janus(none),
  test: janus(`${newest}-1a2b3c4`),
  // Which of the two programs there is a newer one of, where JanusOS says which boot manager it has; and where it does
  // not, and is the newest; and one whose new boot manager does not start the first time
  helper: { ...janus(newest), version: helper },
  janus: { ...janus(older), janusInfo: 7, version: HELPER.version },
  both: { ...janus(older), janusInfo: 7, version: helper },
  unseen: { ...janus(newest), janusInfo: 6, version: helper },
  stayed: { ...janus(older), janusInfo: 7, version: helper, failTrials: 1 },
  broken: { program: 'jbm', installed: true, takenOver: true, broken: true },
  half: { program: 'jbm', takenOver: true },
  promax: { program: 'stock', model: 'hk10promax' },
  // One with a boot manager of its own, and the same with that of the other two on it, which does not know it
  ultra3: { program: 'stock', model: 'hk10ultra3' },
  foreign: { program: 'jbm', model: 'unknown', name: 'HK10 ULTRA3' },
  // One the page does not know, and one it knows with a flash chip that JBM only reads
  unknown: { program: 'stock', model: 'unknown', name: 'HK10 LITE' },
  chip: { program: 'stock', model: 'hk10promaxplus', backupOnly: true },
  // For a program from RAM: the boot manager on one the page does not know, and one that was built without it
  kept: { program: 'jbm', model: 'unknown', name: 'HK10 LITE' },
  noram: { program: 'jbm', installed: true, takenOver: true, ramLoad: false, version: oldest },
  // Both programs from before the number, whose boot manager is updated first; and a partition table there cannot be,
  // which nothing is written with
  before: { ...janus(oldest), before: ['jbm', 'janus'], places: OLD_PLACES, moves: true, version: oldest },
  strange: { ...janus(oldest), places: [TAKEN_OVER[0], OLD_PLACES[1]] },
};

// The state auto stands for, by the way that a button of the page begins
export const AUTO = { first: 'stock', up: 'older', fix: 'broken', other: 'unknown', ram: 'newest' };

const AWAY_MS = 4000;
// What a watch says that does not put its own system back
const STAYS = 'The tables do not check out.';
const stays = (d) => { d.watch.w.refuses = STAYS; };

/*
 * What can happen, by the panel's button: do it; on, whether it is so now, for one that is undone by the same
 * button; linked, for one that takes a link to happen to
 */
export const EVENTS = {
  lose: { linked: true, do: (d) => d.watch.away(AWAY_MS) },
  gone: { on: (d) => d.watch.gone, do: (d) => d.watch.setGone(!d.watch.gone) },
  low: { do: (d) => d.watch.setLow() },
  charger: { on: (d) => !d.watch.w.charging, do: (d) => d.watch.setCharger(!d.watch.w.charging) },
  crash: { linked: true, do: (d) => d.watch.w.crash() },
  restart: { do: (d) => d.watch.restarts() },
  refuse: { on: (d) => d.watch.refuses > 0, do: (d) => { d.watch.refuses = d.watch.refuses ? 0 : 1; } },
  stays: { on: (d) => !!d.watch.w.refuses, do: (d) => { if (d.watch.w.refuses) d.watch.w.refuses = null; else stays(d); } },
  // These three are the browser's, asked as the page is loaded: so it starts over
  download: { on: (d) => d.browser.fails, do: (d) => d.begin(d.state, { fails: !d.browser.fails }) },
  none: { on: (d) => d.browser.none, do: (d) => d.begin(d.state, { none: !d.browser.none }) },
  forgets: { on: (d) => d.browser.forgets, do: (d) => d.begin(d.state, { forgets: !d.browser.forgets }) },
  reload: { do: (d) => d.load() },
};

/*
 * The way to each of the page's screens: by the way whose button is pressed; from the state, auto if none is
 * named; the browser's options of begin(); at, what is done on a screen on the way; press, what is pressed there
 * in place of the usual (NEXT); model, the one picked, if not the Pro Max+ or another one; file, which of the made-up ones is picked (packages.mjs), by the model of the watch
 */
const first = (o) => ({ way: 'first', ...o }), up = (o) => ({ way: 'up', ...o }), fix = (o) => ({ way: 'fix', ...o }), other = (o) => ({ way: 'other', ...o });
// Picked once: the page reads it, and has a button to go on then
const ram = (o) => ({ way: 'ram', file: (model) => `ram-${model}`, at: { 'ram-file': (d) => d.press('program') }, ...o });
export const JUMPS = {
  start: {}, unsupported: { browser: { none: true } },
  before: first(), connect1: first(), helper: first(), connect2: first(), compare: first(), backup: first(), 'backup-run': first({ press: { backup: ['backup'] } }), install: first(), done: first(),
  'up-connect': up(), 'up-info': up(), 'up-helper': up({ state: 'helper' }), 'up-latest': up({ state: 'newest' }), 'helper-look': up({ state: 'unseen', press: { 'up-latest': ['renew'] } }), 'helper-done': up({ state: 'helper' }), 'helper-up': up({ state: 'before' }), 'up-progress': up(), 'up-done': up(),
  'fix-nostart': fix(), 'fix-connect': fix(), 'fix-install': fix(), 'fix-done': fix(),
  'other-before': other(), 'other-connect1': other(), 'other-connect2': other(), 'other-backup': other(), 'other-run': other(), 'other-choose': other(), 'other-back': other(),
  'other-look': other({ browser: { forgets: true } }), 'other-stuck': other({ at: { 'other-choose': stays } }), 'other-tell': other({ at: { 'other-choose': stays }, press: { 'other-stuck': ['tell'] } }),
  'other-done': other(), 'other-stays': other({ press: { 'other-choose': ['keep'] } }),
  'ram-file': ram(), 'ram-connect': ram(), 'ram-cannot': ram({ state: 'noram' }), 'ram-model': ram({ file: (model) => `ram-${model === 'hk10promax' ? 'hk10promaxplus' : 'hk10promax'}` }),
  'ram-fit': ram({ state: 'kept', file: () => 'ram-none' }), 'ram-load': ram(), 'ram-done': ram(),
  't-notfound': first({ press: { connect1: ['notfound'] } }),
  't-refused': up({ at: { start: (d) => { d.watch.refuses = 1; } } }),
  't-wait': up({ at: { start: (d) => { d.watch.refuses = 3; } } }),
  // A watch whose two programs have an address each
  't-again': up({ at: { 'up-connect': (d) => { d.watch.w.moves = true; } } }),
  't-lost': fix({ at: { 'fix-install': (d) => d.watch.away(3 * AWAY_MS) } }),
  't-battery': fix({ at: { 'fix-connect': (d) => d.watch.setLow() } }),
  't-model': first({ state: 'promax' }),
  't-chip': first({ state: 'chip' }),
  't-foreign': first({ state: 'foreign', model: 'hk10ultra3' }),
  't-failed': up({ browser: { fails: true } }),
};

// What somebody presses who only wants to go on: data-press, and its value
const CHOOSE = () => ['choose'];
export const NEXT = {
  start: (way) => [`way=${way === 'fix' ? 'up' : way}`], before: () => ['agree', 'go'],
  connect1: CHOOSE, connect2: CHOOSE, 'fix-connect': CHOOSE, 't-refused': CHOOSE,
  'up-connect': (way) => [way === 'fix' ? 'nostart' : 'choose'], 'fix-nostart': () => ['seen'],
  backup: () => ['install'], 'up-info': () => ['install'], 'up-helper': () => ['renew'],
  'other-before': () => ['agree', 'go'], 'other-connect1': CHOOSE, 'other-connect2': CHOOSE, 'other-backup': () => ['backup'], 'other-choose': () => ['putback'],
  'ram-file': () => ['run'], 'ram-connect': CHOOSE,
};
