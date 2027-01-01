// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Whatever goes wrong on a way through the page: with somebody who only presses what the page offers
 * them, each way gets to its end, and nothing is ever begun on a watch that is not ready for it.
 */
import assert from 'node:assert/strict';
import { describe, test as one } from 'node:test';
import { Worker } from 'node:worker_threads';

import { OLD_PLACES } from '../lib/watches.js';
import { parts } from './part.mjs';

// Two thirds of all that the tests take: divided by itself, where the others are by their files (.github/ci.sh)
const mine = parts(), test = (name, fn) => { if (mine()) one(name, fn); };

const JANUS = { program: 'janus', takenOver: true, installed: true };
// Both programs from before the session, JBM's slots where one from before 0.0.1 put them, and the new JBM at an
// address of its own; and each of the two alone
const BEFORE = { before: ['jbm', 'janus'], places: OLD_PLACES, moves: true };
// A newer JBM than the one there, which has the session: updated along, or by itself. JanusOS says which JBM it has, or not
const APART = { version: '0.0.0', selfVersion: '0.0.1', trials: true }, UNSEEN = { ...APART, janusInfo: 6 }, SEEN = { ...APART, janusInfo: 7 };
const worker = (way, what, more) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./flow-worker.mjs', import.meta.url), { workerData: { way, what, more }, execArgv: ['--no-warnings'] });
  w.once('message', resolve);
  w.once('error', reject);
});

describe('to the end all the same', { concurrency: 6 }, () => {
  // most, how many of the cases take a second number at most, where it is not a crash that asks for one
  const all = (name, way, what, more, least, most = 15) => test(name, async (t) => {
    const r = await worker(way, what, more);
    t.diagnostic(`${name}: ${r.cases} cases, ${r.numbers} with a second number`);
    assert.deepEqual(r.wrong, []);
    assert.deepEqual(r.not, []);
    assert.ok(r.cases >= least, r.cases);
    if (what === 'faults') assert.ok(r.numbers <= most && r.asked <= 3, `${r.numbers} with a second number, at most ${r.asked}`);
  });
  for (const way of ['stock', 'stock-again', 'takeover', 'backup', 'update', 'repair', 'repair-empty']) {
    all(`${way}, faults`, way, 'faults', {}, 400);
    all(`${way}, refusals`, way, 'refusals', {}, 500);
  }
  for (const way of ['stock', 'update', 'repair']) all(`${way}, faults, JanusOS as another device`, way, 'faults', { moves: true }, 400);
  // Reset at any message: one number more, and one pick where the page cannot know the address it comes back at.
  // With its one pick each: an update from JanusOS finds it again by itself at the end, whatever happened to JBM
  for (const [way, moves, picks] of [['update', false, 2], ['update', true, 3], ['repair', false, 3], ['repair', true, 3], ['takeover', false, 3], ['takeover', true, 3]]) {
    test(`${way}, reset${moves ? ', JanusOS as another device' : ''}`, async (t) => {
      const r = await worker(way, 'resets', { moves });
      t.diagnostic(`${way}, reset, ${moves ? 'two devices' : 'one device'}: ${r.cases} cases, at most ${r.asked} numbers, ${r.picked} picks and ${r.s} s`);
      assert.deepEqual([r.wrong, r.not], [[], []]);
      assert.ok(r.cases >= 20 && r.asked === 2 && r.picked <= picks && r.s < 600, JSON.stringify(r));
    });
  }
  all('two or three at once', '', 600, {}, 400);
  all('two or three at once, programs from before the session', '', 300, BEFORE, 200);
  // JBM updated first, and then JanusOS: the way there, whatever happens on it
  for (const way of ['update', 'repair', 'repair-empty']) {
    all(`${way}, faults, from before the session`, way, 'faults', BEFORE, 500);
    all(`${way}, refusals, from before the session`, way, 'refusals', BEFORE, 500);
    all(`${way}, faults, from before the session, and the first new JBM does not start`, way, 'faults', { ...BEFORE, failTrials: 1 }, 500);
  }
  // With JanusOS there already as the page has it, whose number nothing is left of once such a JBM has run
  all('update, faults, JBM alone from before', 'update', 'faults', { ...BEFORE, before: ['jbm'], janusVersion: '0.0.1' }, 500, Infinity);
  all('update, faults, JanusOS alone from before', 'update', 'faults', { ...BEFORE, before: ['janus'] }, 400);
  // The page may meet the new JBM on its trial then, which ends with the number there
  for (const way of ['update', 'repair-empty']) all(`${way}, faults, from before the session, the new JBM where the old one was`, way, 'faults', { ...BEFORE, moves: false }, 500, 80);
  for (const [name, more] of [['update', BEFORE], ['repair', BEFORE], ['update', { ...BEFORE, before: ['jbm'] }], ['update', { ...BEFORE, failTrials: 1 }]]) {
    test(`${name}, reset, ${JSON.stringify({ before: more.before, failTrials: more.failTrials })}`, async (t) => {
      const r = await worker(name, 'resets', more);
      t.diagnostic(`${name}, reset: ${r.cases} cases, at most ${r.asked} numbers, ${r.picked} picks and ${r.s} s`);
      assert.deepEqual([r.wrong, r.not], [[], []]);
      assert.ok(r.cases >= 40 && r.asked <= 3 && r.picked <= 5 && r.s < 900, JSON.stringify(r));
    });
  }
  // The same with both programs of now; and JBM alone, looked at and updated: no JanusOS through one that is too old for
  // it, no JBM twice without a press, and nothing said at the end that is not so (flow-worker.mjs apart())
  all('update, faults, a newer boot manager', 'update', 'faults', { ...UNSEEN, needs: '0.0.1' }, 800);
  all('update, faults, a newer boot manager, as another device', 'update', 'faults', { ...SEEN, moves: true }, 800);
  all('update, refusals, a newer boot manager', 'update', 'refusals', { ...SEEN, needs: '0.0.1' }, 500);
  all('repair, faults, a newer boot manager', 'repair', 'faults', UNSEEN, 700);
  all('the boot manager, faults', 'helper', 'faults', UNSEEN, 400);
  all('the boot manager, faults, one that JanusOS sees', 'helper', 'faults', { ...SEEN, moves: true }, 400);
  all('the boot manager, refusals', 'helper', 'refusals', UNSEEN, 500);
  all('two or three at once, a newer boot manager', '', 200, SEEN, 120);
  for (const onward of [false, true]) all(`two or three at once, a newer boot manager that does not start at first${onward ? ', and they go on without it' : ''}`, '', 200, { ...UNSEEN, failTrials: 1, onward }, 120);
  for (const [way, more] of [['update', { ...UNSEEN, needs: '0.0.1' }], ['update', { ...SEEN, moves: true }], ['update', { ...SEEN, failTrials: 1 }], ['helper', UNSEEN], ['helper', { ...SEEN, moves: true }], ['helper', { ...UNSEEN, failTrials: 1 }]]) {
    test(`${way}, reset, ${JSON.stringify(more)}`, async (t) => {
      const r = await worker(way, 'resets', more);
      t.diagnostic(`${way}, reset: ${r.cases} cases, at most ${r.asked} numbers, ${r.picked} picks and ${r.s} s`);
      assert.deepEqual([r.wrong, r.not], [[], []]);
      assert.ok(r.cases >= 20 && r.asked <= 3 && r.picked <= 5 && r.s < 900, JSON.stringify(r));
    });
  }
});

/*
 * A program for the RAM: whatever goes wrong, and on any charge, it runs in the end and nothing is written. JBM is
 * found by itself but where JanusOS has gone into it as another device
 */
describe('a program for the RAM', { concurrency: 6 }, () => {
  for (const way of ['load-ram', 'load-ram, a JBM']) {
    for (const [what, more, least] of [['faults', {}, 250], ['faults', JANUS, 250], ['faults', { ...JANUS, moves: true }, 250], ['refusals', {}, 500], ['resets', JANUS, 20]]) {
      test(`${way}, ${what}, ${JSON.stringify(more)}`, async (t) => {
        const r = await worker(way, what, more);
        t.diagnostic(`${way}, ${what}: ${r.cases} cases, at most ${r.asked} numbers, ${r.picked} picks and ${r.s} s`);
        assert.deepEqual([r.wrong, r.not], [[], []]);
        assert.ok(r.cases >= least && r.asked <= 2, JSON.stringify(r));
      });
    }
    test(`${way}, a watch as it may be`, async () => {
      const r = await worker(way, 'states', {});
      assert.deepEqual(r.wrong, []);
      // For another watch by its own word, or one that does not say which it is, not within its 3 s either
      assert.ok(r.not.length >= 2 && r.not.every((n) => /: the watch says it is "hk10(promax|ultra3)": .* ram-model $|: (the watch says it is ""|each answer after 4000 ms): .*t-failed/.test(n)), r.not.join('\n'));
    });
  }
});

describe('a watch not as it has to be', { concurrency: 6 }, () => {
  for (const way of ['stock', 'takeover', 'backup', 'update', 'repair']) {
    test(way, async () => {
      const r = await worker(way, 'states', {});
      assert.deepEqual(r.wrong, []);
      // What does not get to its end waits for charge, or is another watch, or does not say which, not
      // within its 3 s either, or cannot be taken over, however often it is tried: and nothing else
      for (const n of r.not) assert.match(n, /: battery \S+, (on|off) the charger: .* t-battery $|: the (watch says it is|other model picked).*: .*t-model $|: (the watch says it is ""|each answer after 4000 ms|the takeover fails): .*t-failed/);
      // Of 14 without another charge to come: those of too little, not known or off the charger
      assert.equal(r.not.filter((n) => / t-battery /.test(n)).length, 11, r.not.join('\n'));
      assert.ok(r.not.some((n) => / t-model /.test(n)));
    });
  }
});
