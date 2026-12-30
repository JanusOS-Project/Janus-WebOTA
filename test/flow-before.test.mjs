// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch with programs from before the session, JBM's slots where one from before 0.0.1 put them: by the page's
 * ordinary ways its setup helper is updated first, and JanusOS goes through the new one alone. Whatever goes wrong at
 * each message is flow-faults.test.mjs's.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG, MSG } from '../lib/protocol.js';
import { SCREEN } from '../lib/remote.js';
import { OLD_PLACES, TAKEN_OVER, takenOver } from '../lib/watches.js';
import { FlowPage, use } from './flow-page.mjs';
import { program, ram, zip } from './user.mjs';

const MINUTE = 60000;
const JANUS = { program: 'janus', takenOver: true, installed: true, places: OLD_PLACES, before: ['jbm', 'janus'], moves: true,
  janusVersion: '0.0.1-1a2b3c4', version: '0.0.1-5d6e7f8', selfVersion: '0.0.1' };
const HELPER = { ...JANUS, program: 'jbm' }, BROKEN = { ...HELPER, broken: true };

const THROUGH = 'JanusOS through the JBM from before';
const all = [];
const page = (watch, o) => { const p = new FlowPage({ watch: { ...JANUS, ...watch }, ...o }); all.push(p.w); return p; };
// Whatever else a test is about
afterEach(() => { for (const w of all.splice(0)) assert.ok(!w.log.includes(THROUGH), w.log.join(' | ')); });

// The images that were written, one after the other: JBM's own update, JanusOS, its /sys
const images = (p) => p.w.flash.map((x) => /^image (\d+)$/.exec(x)?.[1]).filter(Boolean).map(Number);
const updates = (p) => images(p).filter((i) => i === IMG.JBM).length;
const screens = (p) => p.seen.filter((x, i) => x !== p.seen[i - 1]);

// As far as the news, and the press on it
async function begun(p) {
  p.press('way', 'up');
  p.press('choose');
  assert.ok(await p.until((s) => ['up-info', 'up-latest'].includes(s.name)), p.seen.join(' '));
  p.press('install');
}

// The new JBM is at its own address: picked as the page asks for it
async function picked(p) {
  assert.ok(await p.until('t-again'), p.seen.join(' '));
  assert.equal(p.s.program, 'jbm');
  p.press('choose');
}

describe('the whole way', () => {
  test('from JanusOS: the setup helper first, then JanusOS through the new one, the number compared once', async () => {
    const p = page();
    await begun(p);
    assert.ok(await p.until('helper-up'));
    assert.deepEqual([p.f.program, p.f.trust, p.f.takenOver, p.w.program], ['jbm', 'plain', true, 'jbm']);
    await picked(p);
    assert.ok(await p.until('compare'));
    assert.deepEqual([p.s.number.digits, p.s.helper, updates(p)], [p.w.trust.numbers[0], true, 1]);
    // Its slots are where they were, by the new one's word too
    assert.ok(await p.until((s, f) => f.trust === 'sealed' && f.program === 'jbm' && s.name === 'up-progress'));
    assert.deepEqual([p.f.takenOver, p.f.version, takenOver(p.f.ftab)], [true, 'Janus Boot Manager 0.0.1', true]);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
    assert.equal(p.s.version, '0.0.1');
    assert.deepEqual(screens(p), ['start', 'up-connect', 'up-info', 'up-progress', 'helper-up', 't-again', 'compare', 'up-progress', 'up-done']);
    assert.deepEqual(images(p), [IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE]);
    assert.deepEqual([p.w.trust.numbers.length, p.w.picked, p.w.before], [1, ['fake-janus', 'fake-jbm'], []]);
    // No question of a first install, and no backup in the way
    for (const s of ['before', 'backup', 't-failed', 't-model', 't-lost']) assert.ok(!p.seen.includes(s), s);
  });

  test('the same with JBM\'s slots at the places of now', async () => {
    const p = page({ places: TAKEN_OVER });
    assert.ok(await use(p, 'up'), p.seen.join(' '));
    assert.deepEqual(images(p), [IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE]);
  });

  test('the new JBM where the old one was: found by itself, and nothing to be picked', async () => {
    const p = page({ moves: false });
    await begun(p);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
    assert.ok(!p.seen.includes('t-again') && !p.seen.includes('t-lost'), p.seen.join(' '));
    assert.deepEqual([updates(p), p.w.picked.length, p.w.trust.numbers.length], [1, 1, 1]);
  });

  test('from the setup helper, JanusOS broken, not there, or good', async () => {
    for (const [watch, way] of [[BROKEN, 'fix'], [{ ...HELPER, installed: false }, 'fix'], [HELPER, 'fix'], [HELPER, 'up'], [HELPER, 'first'], [BROKEN, 'first']]) {
      const p = page(watch);
      assert.ok(await use(p, way), p.seen.join(' '));
      assert.deepEqual(images(p), [IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE], p.seen.join(' '));
      assert.equal(p.w.trust.numbers.length, 1);
      assert.ok(!p.seen.includes('backup'));
    }
  });

  test('JanusOS the newest already, and the setup helper alone from before', async () => {
    const p = page({ before: ['jbm'], janusVersion: '0.0.1' });
    await begun(p);
    assert.ok(p.seen.includes('up-latest'));
    // The JanusOS that is back after the update is no end of it
    assert.ok(await use(p, 'up'), p.seen.join(' '));
    assert.deepEqual(images(p), [IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE]);
    assert.ok(p.seen.indexOf('helper-up') < p.seen.indexOf('up-done'));
  });

  test('the setup helper new already, and JanusOS alone from before: nothing but JanusOS', async () => {
    const p = page({ before: ['janus'], version: '0.0.1' });
    await begun(p);
    // JanusOS from before cannot say where JBM is: asked for after half a minute, not after the minutes a lost link has
    const since = p.clock.t;
    await picked(p);
    assert.ok(p.clock.t - since < 40000, p.clock.t - since);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
    assert.deepEqual([images(p), p.w.trust.numbers.length], [[IMG.HCPU, IMG.SYS_SPARSE], 1]);
    assert.ok(!p.seen.includes('helper-up'));
  });

  test('a JanusOS of the user\'s own: the setup helper is the page\'s all the same', async () => {
    const p = page({ newVersion: null });
    await p.clock.settle();
    await p.press('file', zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7') }]));
    assert.ok(p.s.own.file, p.s.own.why?.reason);
    assert.ok(await use(p, 'up'), p.seen.join(' '));
    assert.deepEqual([images(p), p.w.janusVersion, p.w.version], [[IMG.JBM, IMG.HCPU], '0.0.7', '0.0.1']);
  });

  test('a program for RAM goes through the one that is there, and nothing is written', async () => {
    for (const watch of [JANUS, HELPER]) {
      const p = page(watch);
      assert.ok(await use(p, 'ram', { file: ram('JanusOS 0.9.5') }), p.seen.join(' '));
      assert.deepEqual([p.w.inRam, p.w.flash, p.w.before.length], [{ program: 'JanusOS', version: '0.9.5' }, [], 2]);
    }
  });
});

describe('the setup helper\'s update does not take', () => {
  test('the one from before is there again: said, and nothing more by itself', async () => {
    const p = page({ failTrials: 2 });
    await begun(p);
    for (const n of [1, 2]) {
      assert.ok(await p.until('t-failed'), p.seen.join(' '));
      assert.deepEqual([p.s.why, p.s.way, p.s.over], [{ reason: 'jbm-stayed', version: 'Janus Boot Manager 0.0.1-5d6e7f8' }, 'up', true]);
      assert.deepEqual([updates(p), p.w.program, p.w.installed, p.w.broken, p.flow.busy(), p.s.home], [n, 'jbm', true, false, false, true]);
      const { length } = p.w.begun;
      await p.clock.pass(20 * MINUTE);
      assert.deepEqual([p.s.name, p.w.begun.length, p.w.trust.numbers.length], ['t-failed', length, 0]);
      p.press('again');
    }
    // The third is a good one
    await picked(p);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
    assert.deepEqual(images(p), [IMG.JBM, IMG.JBM, IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE]);
  });

  test('with no JanusOS that starts', async () => {
    for (const more of [{ broken: true }, { installed: false }]) {
      const p = page({ ...HELPER, ...more, failTrials: 1 });
      p.press('way', 'fix');
      p.press('seen');
      p.press('choose');
      assert.ok(await p.until('t-failed'), p.seen.join(' '));
      assert.deepEqual([p.s.why.reason, updates(p), p.w.program], ['jbm-stayed', 1, 'jbm']);
      await p.clock.pass(5 * MINUTE);
      assert.equal(updates(p), 1);
      p.press('again');
      assert.ok(await use(p, 'fix'), p.seen.join(' '));
    }
  });

  test('gone home and come back later: JanusOS as it was, and the way begins anew', async () => {
    const p = page({ failTrials: 1 });
    await begun(p);
    assert.ok(await p.until('t-failed'));
    p.press('start');
    await p.clock.pass(1000);
    p.w.restart('janus');
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.f.conn, p.w.janusVersion, p.w.before.toSorted()], ['start', 'off', '0.0.1-1a2b3c4', ['janus', 'jbm']]);
    assert.ok(await use(p, 'up'), p.seen.join(' '));
  });

  test('a new one that does not know the watch: nothing more goes in, and the next restart brings back the one from before', async () => {
    const p = page({ foreign: true });
    await begun(p);
    await picked(p);
    assert.ok(await p.until('t-model'), p.seen.join(' '));
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, images(p), p.w.trust.numbers.length], ['t-model', [IMG.JBM], 1]);
    p.w.restart('jbm');
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.w.program, p.w.version, p.w.janusVersion, images(p)], ['janus', '0.0.1-5d6e7f8', '0.0.1-1a2b3c4', [IMG.JBM]]);
  });

  test('refused by the watch, or not whole: what it says, and the same again by a press', async () => {
    for (const id of [MSG.FILE_INIT, MSG.INIT_EXT, MSG.IMAGE_START, MSG.IMAGE_END]) {
      const p = page({ faults: { refuse: { id, code: 5, nth: 1 } } });
      await begun(p);
      assert.ok(await p.until('t-failed'), `${id}: ${p.seen.join(' ')}`);
      assert.notEqual(p.s.why.reason, 'jbm-stayed');
      const { length } = p.w.begun;
      await p.clock.pass(5 * MINUTE);
      assert.equal(p.w.begun.length, length);
      p.press('again');
      await picked(p);
      assert.ok(await p.until('up-done'), `${id}: ${p.seen.join(' ')}`);
    }
  });

  test('all there, and the old one cannot start it: its error screen, with no link. The watch restarted by hand, it goes on', async () => {
    const p = page();
    p.w.tryNew = () => {
      p.w.dev.drop();
      p.w.show(SCREEN.ERROR, { why: 'Starting the new JBM failed (-5)' });
      p.w.reachable = false;
    };
    await begun(p);
    // Not to be found, and nothing under way that would keep them here
    assert.ok(await p.until('t-again'), p.seen.join(' '));
    assert.equal(p.s.home, true);
    delete p.w.tryNew;
    p.w.restart('janus');
    assert.ok(await p.until('t-failed', MINUTE), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, updates(p)], ['jbm-stayed', 1]);
    p.press('again');
    await picked(p);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
  });

  test('its own update given up by the page after too many lost links, not without an end', async () => {
    const p = page();
    // Each time as the update has begun
    p.w.faults.onWrite = () => { if (p.w.v.screen === SCREEN.RECEIVING_SELF) p.realm.setTimeout(() => p.w.dev?.drop(), 1); };
    await begun(p);
    assert.ok(await p.until('t-failed', 60 * MINUTE), p.seen.join(' '));
    const n = updates(p);
    assert.ok(n > 2 && n < 10, n);
    await p.clock.pass(20 * MINUTE);
    assert.deepEqual([updates(p), p.w.version, p.w.before.length], [n, '0.0.1-5d6e7f8', 2]);
  });
});

describe('the new setup helper\'s number', () => {
  for (const [does, name] of [['refuses', 'refused'], ['nothing', 'nobody there']]) {
    test(`${name}: said, asked again by a press alone, and it goes on with JanusOS`, async () => {
      const p = page({ session: { user: does } });
      await begun(p);
      await picked(p);
      assert.ok(await p.until('t-refused'), p.seen.join(' '));
      await p.clock.pass(5 * MINUTE);
      assert.deepEqual([p.s.name, p.w.trust.numbers.length, images(p), p.f.conn], ['t-refused', 1, [IMG.JBM], 'off']);
      p.w.trust.user = 'allows';
      p.press('choose');
      assert.ok(await p.until('up-done'), p.seen.join(' '));
      assert.deepEqual([images(p), p.w.trust.numbers.length], [[IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE], 2]);
    });
  }

  test('let go after it: JanusOS is still there, and the next time nothing but JanusOS goes', async () => {
    const p = page({ session: { user: 'refuses' } });
    await begun(p);
    await picked(p);
    assert.ok(await p.until('t-refused'));
    p.press('start');
    p.w.restart('janus');
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.w.janusVersion, p.w.before], ['start', '0.0.1-1a2b3c4', ['janus']]);
    p.w.trust.user = 'allows';
    assert.ok(await use(p, 'up'), p.seen.join(' '));
    assert.deepEqual(images(p), [IMG.JBM, IMG.HCPU, IMG.SYS_SPARSE]);
  });
});

describe('what it waits for', () => {
  test('the charger and the battery, before the setup helper\'s update', async () => {
    for (const [battery, charging, reason] of [[80, false, 'charger'], [30, true, 'battery-low'], [null, true, 'battery-unknown']]) {
      const p = page({ battery, charging });
      await begun(p);
      assert.ok(await p.until('t-battery'), p.seen.join(' '));
      assert.equal(p.s.wait.reason, reason);
      await p.clock.pass(5 * MINUTE);
      assert.deepEqual([p.s.name, p.w.begun, p.w.flash], ['t-battery', [], []]);
      p.w.setBattery(80, true);
      await picked(p);
      assert.ok(await p.until('up-done'), p.seen.join(' '));
    }
  });

  test('its package: it does not come, and nothing is written; it comes, and it goes on', async () => {
    const p = page();
    const name = Object.keys(p.files).find((n) => /jbm-hk10promaxplus-.*update/.test(n)), file = p.files[name];
    delete p.files[name];
    await begun(p);
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.why.file, p.w.begun], ['download-failed', name, []]);
    p.files[name] = file;
    p.press('again');
    await picked(p);
    assert.ok(await p.until('up-done'), p.seen.join(' '));
  });

  test('fetched before the watch restarts for it', async () => {
    const p = page(JANUS, { fetchMs: 3000 });
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('up-info'));
    await p.clock.pass(3100);
    assert.ok(p.fetched.some((n) => /jbm-.*update/.test(n)), p.fetched.join(' '));
    // Not for a watch that has the session
    const q = page({ before: [] }, { fetchMs: 3000 });
    q.press('way', 'up');
    q.press('choose');
    assert.ok(await q.until('up-info'));
    await q.clock.pass(3100);
    assert.ok(!q.fetched.some((n) => /jbm-.*update/.test(n)), q.fetched.join(' '));
  });
});

describe('the page loaded again', () => {
  // At each step of the way, by what the watch does then
  const STEPS = { 'in JBM, before the update': (p) => p.w.program === 'jbm' && p.f.conn === 'on' && !p.w.flash.length, 'in the middle of it': (p) => p.w.v.screen === SCREEN.RECEIVING_SELF,
    'as the watch tries the new one': (p) => !!p.w.trial, 'back in JanusOS after it': (p) => p.w.log.includes('the new JBM confirmed') && p.w.program === 'janus',
    'as JBM is to be picked': (p) => p.s.name === 't-again', 'as the number is asked': (p) => p.s.name === 'compare', 'in the middle of JanusOS': (p) => p.w.v.screen === SCREEN.RECEIVING };
  for (const [name, at] of Object.entries(STEPS)) {
    test(name, async () => {
      const p = page();
      await begun(p);
      const end = p.clock.t + 10 * MINUTE;
      while (!at(p) && p.clock.t < end) {
        if (p.s.name === 't-again' && !p.s.busy) p.press('choose');
        await p.clock.pass(20);
      }
      assert.ok(at(p), p.seen.join(' '));
      await p.reload(1000);
      const n = p.w.flash.length, numbers = p.w.trust.numbers.length;
      await p.clock.pass(5 * MINUTE);
      // Nothing is written, and no number asked for, until somebody presses
      assert.deepEqual([p.w.flash.length, p.w.trust.numbers.length], [n, numbers], p.seen.join(' '));
      assert.ok(await use(p, 'up'), p.seen.join(' '));
      assert.ok(updates(p) <= 2 && p.w.before.length === 0, `${updates(p)}`);
    });
  }
});

test('before the takeover a setup helper takes no update of its own: installed through as it is, once it is agreed to', async () => {
  const p = page({ ...HELPER, takenOver: false, installed: false, before: ['jbm'] });
  assert.equal(await use(p, 'first'), true, p.seen.join(' '));
  assert.ok(p.seen.includes('before') && p.seen.includes('backup') && !p.seen.includes('helper-up'));
});
