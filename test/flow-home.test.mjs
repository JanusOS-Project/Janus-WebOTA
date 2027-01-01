// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Back to the start, from every screen of every way: off while something is on its way to the watch or from it, and
 * then nothing cuts it short; on wherever something is waited for that may never come. Left, nothing goes on, and
 * the same watch gets to the end the next time.
 */
import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';

import { OLD_PLACES, OTHER } from '../lib/watches.js';
import { ram } from './user.mjs';
import { SCREENS } from '../page/view.js';
import { FlowPage, home, use } from './flow-page.mjs';

const MINUTE = 60000;
const NAND = { pagesPerBlock: 64, blocks: 32 };
const STOCK = { program: 'stock', nand: NAND }, HELPER = { program: 'jbm', nand: NAND }, JANUS = { program: 'janus', installed: true, takenOver: true };
const BROKEN = { program: 'jbm', installed: true, broken: true, takenOver: true };
// Both programs from before the session: its boot manager is updated first, and is at an address of its own then
const BEFORE = { ...JANUS, before: ['jbm', 'janus'], places: OLD_PLACES, moves: true };
// The newest JanusOS, whose boot manager there is a newer one of: as it says, or as is seen in that alone
const HELPED = { ...JANUS, janusVersion: '0.0.1', version: '0.0.0', selfVersion: '0.0.1', trials: true, janusInfo: 7 }, UNSEEN = { ...HELPED, janusInfo: 6 };
const LOOK = { helper: true };
const OWN = { program: 'stock', model: 'unknown', name: 'HK12 ULTRA4', nand: NAND };
// JanusOS from RAM; and one for a watch the page does not know
const FILE = ram('JanusOS 0.9.5');
const page = (watch, o) => new FlowPage({ watch, ...(watch.model === 'unknown' && { model: OTHER.key }), ...o });

// What there is a bar on
const RUNNING = ['helper', 'helper-up', 'helper-look', 'install', 'up-progress', 'fix-install', 'backup-run', 'other-run', 'ram-load'];

// To the screen, going the way as somebody does; more(p, s), what they do otherwise
async function to(p, way, is, more = () => false, o = {}) {
  const there = () => (typeof is === 'function' ? is(p.s, p) : p.s.name === is);
  let at = false;
  // It may be there for a moment only
  const show = p._show.bind(p);
  p._show = () => { show(); at ||= there(); };
  use(p, way, { minutes: 60, file: FILE, ...o, each: (q, s) => at || more(q, s) }).catch(() => {});
  const ok = await p.clock.until(() => at || there(), 60 * MINUTE);
  p._show = show;
  // Also where it was the watch alone that got there
  at = true;
  assert.ok(ok, `${is}: ${p.seen.join(' ')}`);
}

// Let go: nothing is sent, nothing connected to, no number asked for, whatever the watch does
async function quiet(p, name) {
  const { came, connects, picked: { length } } = p.w, said = () => [p.s.name, p.w.came, p.w.connects, p.w.picked.length];
  await p.clock.pass(6000);
  assert.deepEqual([p.f.conn, p.f.task ?? null, p.flow.busy(), p.s.busy], ['off', null, false, undefined].map((x, i) => (i === 3 ? p.s.busy : x)), name);
  await p.clock.pass(15 * MINUTE);
  assert.deepEqual([...said(), p.f.conn], ['start', came, connects, length, 'off'], name);
}

// In again, and to the end
async function again(p, name) {
  Object.assign(p.w, { reachable: true, faults: {}, dark: false });
  p.w.setBattery(80, true);
  if (p.w.trust) p.w.trust.user = 'allows';
  p.files = p.whole ?? p.files;
  const way = p.f.watch === OTHER.key ? 'other' : p.w.program === 'stock' ? 'first' : 'up';
  // At the first try: nothing of the way before is left to fail on
  const failed = [], ended = p.flow._ended.bind(p.flow);
  p.flow._ended = (action, end, link) => { if (end) failed.push([action, end.why?.reason]); return ended(action, end, link); };
  assert.ok(await use(p, way), `${name}: ${p.seen.join(' ')}`);
  assert.deepEqual(failed, [], name);
  if (way !== 'other') assert.equal(p.w.program, 'janus', name);
}

/*
 * How each screen is come to: [watch, way, what the user does otherwise, the page's options]. True where
 * the watch cannot get to the end this way
 */
const choose = (p, s) => ['connect1', 'up-connect', 'other-connect1'].includes(s.name) && !s.busy && (p.press('notfound'), true);
const SCENES = {
  before: [STOCK, 'first'], connect1: [STOCK, 'first'], connect2: [STOCK, 'first'], compare: [STOCK, 'first'], backup: [STOCK, 'first'], done: [STOCK, 'first'],
  'up-connect': [JANUS, 'up'], 'up-info': [JANUS, 'up'], 'up-done': [JANUS, 'up'], 'up-latest': [{ ...JANUS, janusVersion: '0.0.1' }, 'up'],
  'up-helper': [HELPED, 'up'], 'helper-done': [UNSEEN, 'up', null, LOOK],
  'fix-nostart': [BROKEN, 'fix'], 'fix-connect': [BROKEN, 'fix'], 'fix-done': [BROKEN, 'fix'],
  't-refused': [{ ...HELPER, session: { user: 'refuses' } }, 'first'], 't-wait': [{ ...JANUS, session: { user: 'refuses' } }, 'up'],
  't-battery': [{ ...HELPER, battery: 10 }, 'first'], 't-notfound': [STOCK, 'first', choose],
  't-model': [{ ...JANUS, model: 'hk10promax' }, 'up', null, {}, true], 't-chip': [{ ...HELPER, backupOnly: true }, 'first', null, {}, true],
  't-foreign': [{ program: 'jbm', model: 'unknown', name: 'HK10 ULTRA3' }, 'first', null, { model: 'hk10ultra3' }],
  't-lost': [JANUS, 'up', (p, s) => s.name === 'up-info' && (p.w.lose(5 * MINUTE), true)],
  't-again': [{ ...JANUS, moves: true }, 'up'],
  't-failed': [HELPER, 'first', (p) => { p.whole ??= p.files; p.files = { 'index.json': p.whole['index.json'] }; }],
  'other-before': [OWN, 'other'], 'other-connect1': [OWN, 'other'], 'other-connect2': [OWN, 'other'], 'other-backup': [OWN, 'other'], 'other-choose': [OWN, 'other'],
  'other-back': [OWN, 'other'], 'other-done': [OWN, 'other'], 'other-stays': [OWN, 'other', null, { keep: true }],
  'other-look': [{ ...OWN, noDevices: true }, 'other'], 'other-stuck': [{ ...OWN, refuses: 'Not restored: The tables do not check out.' }, 'other', null, {}, true],
  'other-tell': [OWN, 'other', (p, s) => s.name === 'other-connect2' && (p.press('tell'), true)],
  'ram-file': [JANUS, 'ram'], 'ram-connect': [JANUS, 'ram'], 'ram-fit': [{ ...HELPER, model: 'unknown' }, 'ram'], 'ram-done': [JANUS, 'ram'],
  'ram-cannot': [{ ...JANUS, ramLoad: false }, 'ram', null, {}, true], 'ram-model': [{ ...JANUS, model: 'hk10promax' }, 'ram', null, {}, true],
};

test('all of them are here', () => {
  assert.deepEqual([...Object.keys(SCENES), ...RUNNING].sort(), Object.keys(SCREENS).filter((s) => !['start', 'unsupported'].includes(s)).sort());
});

describe('left', () => {
  for (const [name, [watch, way, more, o = {}, ends]] of Object.entries(SCENES)) {
    test(`from ${name}`, async () => {
      const p = page(watch, o);
      p.whole = p.files;
      await to(p, way, (s) => s.name === name && s.home, more ?? undefined, o);
      p.press('start');
      assert.equal(p.s.name, 'start');
      await quiet(p, name);
      if (!ends) await again(p, name);
    });
  }
});

// Where something is on its way: [name, watch, way, when, what the user does]
const MOMENTS = [
  ['the boot manager sent', STOCK, 'first', (s) => s.name === 'helper' && s.percent > 40],
  ['the watch restarting into it', STOCK, 'first', (s) => s.name === 'helper' && s.restarts],
  ['a backup', HELPER, 'first', (s) => s.name === 'backup-run' && s.percent > 30, { backup: true }],
  ['a first install', HELPER, 'first', (s) => s.name === 'install' && s.percent > 40],
  ['an update, before JBM', JANUS, 'up', (s, p) => s.name === 'up-progress' && p.w.program === 'jbm' && !p.f.view],
  ['an update', JANUS, 'up', (s) => s.name === 'up-progress' && s.percent > 40],
  ['the boot manager updated', BEFORE, 'up', (s) => s.name === 'helper-up' && s.percent > 40],
  ['the watch trying the new one', BEFORE, 'up', (s, p) => s.name === 'helper-up' && !!p.w.trial && p.w.reachable],
  ['the watch on its way into the new one', BEFORE, 'up', (s, p) => s.name === 'helper-up' && p.w.program === 'jbm' && p.w.log.includes('the new JBM confirmed') && p.w.reachable],
  ['the boot manager gone into, to look at it', UNSEEN, 'up', (s, p) => s.name === 'helper-look' && p.w.program === 'jbm', LOOK],
  ['the boot manager alone updated', HELPED, 'up', (s) => s.name === 'helper-up' && s.percent > 40],
  ['the watch trying it', UNSEEN, 'up', (s, p) => s.name === 'helper-up' && !!p.w.trial && p.w.reachable, LOOK],
  ['looked at once more after it', UNSEEN, 'up', (s, p) => p.w.log.filter((x) => x === 'reboot 1').length === 2, LOOK],
  ['a repair', BROKEN, 'fix', (s) => s.name === 'fix-install' && s.percent > 40],
  ['the watch checking it', BROKEN, 'fix', (s, p) => s.name === 'fix-install' && !!p.flow.finished],
  ['JanusOS starting', BROKEN, 'fix', (s, p) => s.name === 'fix-install' && p.w.program === 'janus'],
  ['another watch\'s backup', OWN, 'other', (s) => s.name === 'other-run' && s.percent > 30],
  ['a program for the RAM', JANUS, 'ram', (s) => s.name === 'ram-load' && s.percent > 40],
];

describe('something on its way', () => {
  test('from its first byte to its last there is no way back, and pressing for one changes nothing', async () => {
    for (const [watch, way, o] of [[STOCK, 'first', { backup: true }], [JANUS, 'up'], [{ ...JANUS, moves: true }, 'up'], [{ ...JANUS, forgets: true }, 'up'], [BEFORE, 'up'], [{ ...BEFORE, moves: false }, 'up'], [HELPED, 'up'], [UNSEEN, 'up', LOOK], [{ ...HELPED, janusVersion: '0.0.0' }, 'up'], [BROKEN, 'fix'], [OWN, 'other'], [JANUS, 'ram', { file: FILE }]]) {
      const said = [], ran = new Set();
      for (const pressed of [false, true]) {
        const p = page(watch), press = () => {
          // What only the time changes, changed before the press
          p.flow.tick();
          const { s } = p;
          if (s.way && !s.home) {
            if (s.name !== 'other-back') ran.add(s.name);
            p.press('start');
            assert.deepEqual([p.s.name, p.s.way], [s.name, s.way]);
            assert.ok(p.flow.busy(), 'the browser asks before it closes the page');
          }
          p.realm.setTimeout(press, 40);
        };
        if (pressed) press();
        assert.ok(await use(p, way, o), p.seen.join(' '));
        said.push(p.w.said.map((x) => x[1]).filter((x, i, all) => x !== all[i - 1]), p.seen);
      }
      assert.deepEqual(said[2], said[0]);
      assert.deepEqual(said[3], said[1]);
      assert.deepEqual([...ran].sort(), said[1].filter((x, i, all) => RUNNING.includes(x) && all.indexOf(x) === i).sort());
    }
  });

  for (const [name, watch, way, when, o] of MOMENTS) {
    test(`${name}: not to be left; but once the watch is gone for good it is, and gets there the next time`, async () => {
      const p = page(watch);
      await to(p, way, when, undefined, o);
      assert.equal(p.s.home, false);
      p.press('start');
      assert.notEqual(p.s.name, 'start');
      p.w.lose(1e9);
      // Nor back by a restart at the end of that
      p.w.trial = null;
      const { t } = p.clock;
      assert.ok(await p.until((s) => s.home, 10 * MINUTE), p.seen.join(' '));
      assert.ok(p.clock.t - t <= 5.5 * MINUTE, `after ${(p.clock.t - t) / 1000} s`);
      p.press('start');
      await quiet(p, name);
      await again(p, name);
    });
  }
});

describe('left while the page', () => {
  test('connects as they picked it: undone, no number asked for, and free for the next press', async () => {
    const p = page({ ...JANUS, faults: { slow: { at: 1, ms: 8000 } } });
    p.press('way', 'up');
    p.press('choose');
    await p.clock.pass(3000);
    assert.deepEqual([p.f.conn, p.s.home], ['connecting', true]);
    p.press('start');
    await p.clock.pass(100);
    assert.equal(p.f.conn, 'off');
    await quiet(p);
    assert.equal(p.w.trust.numbers.length, 0);
    await again(p);
  });

  test('connects to it again after it was loaded anew: the same', async () => {
    const p = page(JANUS);
    await to(p, 'up', 'up-info');
    await p.reload();
    p.w.faults = { slow: { at: p.w.connects + 1, ms: 8000 } };
    p.flow.resume();
    assert.ok(await p.until((s, f) => f.conn === 'connecting', 5000));
    assert.equal(p.s.home, true);
    p.press('start');
    await p.clock.pass(100);
    assert.equal(p.f.conn, 'off');
    await quiet(p);
    assert.equal(p.w.trust.numbers.length, 1);
    await again(p);
  });

  test('waits for the watch to be picked in the middle of an update: what is picked the next time is not written to by the one before', async () => {
    const p = page({ ...JANUS, moves: true });
    await to(p, 'up', 't-again');
    assert.equal(p.f.task, 'update');
    p.press('start');
    await p.clock.pass(1000);
    assert.equal(p.f.task, null);
    // The watch keeps its place for two minutes for who had it restart. Connected then, and nothing pressed for it
    await p.clock.pass(3 * MINUTE);
    p.connector.connect().catch(() => {});
    assert.ok(await p.until((s, f) => f.conn === 'on' && !!f.view, MINUTE), p.f.hint?.reason);
    const { length } = p.w.said;
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.w.said.length, p.f.task], [length, null]);
  });

  test('shows the number: the watch is let go as by "Cancel", and asks with another the next time', async () => {
    const p = page({ ...JANUS, session: { user: 'by hand' } });
    await to(p, 'up', 'compare');
    p.press('start');
    await p.clock.pass(100);
    assert.deepEqual([p.s.name, p.f.conn, p.s.number], ['start', 'off', undefined]);
    await quiet(p);
    await again(p);
    const [a, b, ...more] = p.w.trust.numbers;
    assert.ok(a !== b && !more.length);
  });

  test('shows another number in the middle of an update, the key lost: let go the same way', async () => {
    const p = page({ ...JANUS, forgets: true });
    await to(p, 'up', (s) => s.name === 'compare' && p.w.program === 'jbm', () => { if (p.s.name === 'up-info') p.w.trust.user = 'by hand'; });
    assert.deepEqual([p.f.task, p.s.home], ['update', true]);
    p.press('start');
    await quiet(p);
    await again(p);
  });
});

describe('left and in again at once: what was cut short says nothing to the new way', () => {
  test('a connection', async () => {
    const p = page({ ...JANUS, faults: { slow: { at: 1, ms: 8000 } } });
    p.press('way', 'up');
    p.press('choose');
    await p.clock.pass(3000);
    p.press('start');
    p.press('way', 'up');
    await p.clock.pass(2000);
    assert.deepEqual([p.s.name, p.s.notice ?? null], ['up-connect', null]);
  });

  test('an update that waited for the watch', async () => {
    const p = page({ ...JANUS, moves: true });
    await to(p, 'up', 't-again');
    const ends = [];
    p.flow._ended = (...x) => ends.push(x);
    p.press('start');
    p.press('way', 'up');
    await p.clock.pass(5000);
    assert.deepEqual([p.s.name, p.f.task, ends], ['up-connect', null, []]);
  });

  test('JanusOS started for "Later"', async () => {
    const p = page({ program: 'jbm', installed: true, takenOver: true, battery: 10 });
    await to(p, 'up', 't-battery');
    p.press('later');
    assert.deepEqual([p.f.task, p.s.home], ['start', true]);
    p.press('start');
    p.press('way', 'up');
    await p.clock.pass(5000);
    assert.equal(p.s.name, 'up-connect');
  });
});

after(() => {
  assert.deepEqual(home.wrong, []);
  // And the moment in which the watch is told to put its own firmware back
  assert.deepEqual([...home.off].sort(), [...RUNNING, 'other-back'].sort());
});
