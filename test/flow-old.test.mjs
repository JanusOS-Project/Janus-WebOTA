// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch with a setup helper from before 0.0.1, whose places on the flash are not this page's: neither its own
 * firmware nor one of ours. By no way of the page is anything written to it, whatever the user picks and presses; it
 * can be backed up, and load a program into its RAM.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { OLD_PLACES, OTHER, TAKEN_OVER } from '../lib/watches.js';
import { FlowPage, use } from './flow-page.mjs';
import { PACKAGES, program, ram, zip } from './user.mjs';

const MINUTE = 60000;
const nand = { pagesPerBlock: 4, blocks: 3 };
const JBM = { program: 'jbm', takenOver: true, installed: true, places: OLD_PLACES, nand }, JANUS = { ...JBM, program: 'janus' };
const LONG = { pagesPerBlock: 64, blocks: 32 };

// Every watch of every test, and at its end what was written to them, or asked of them that writes
const all = [];
const page = (watch, o) => { const p = new FlowPage({ watch, ...o }); all.push(p.w); return p; };
afterEach(() => { for (const w of all.splice(0)) assert.deepEqual([w.flash, w.log.filter((x) => / in$|^answer (5|7|128) /.test(x))], [[], []], w.log.join(' | ')); });

// The way as far as the page's word on it
async function told(p, way, o) {
  assert.equal(await use(p, way, { minutes: 5, tries: 1, ...o }), false);
  assert.deepEqual([p.s.name, p.s.why?.reason, p.s.alert, p.s.home, p.flow.busy()], ['t-failed', 'old-places', true, true, false], p.seen.join(' '));
}

describe('by every way', () => {
  const WAYS = {
    'an update': ['up', JANUS], 'an update, by an address of its own': ['up', { ...JANUS, moves: true }], 'the setup helper, picked for an update': ['up', JBM],
    'a repair': ['fix', { ...JBM, broken: true }], 'an install cut half way': ['fix', { ...JBM, installed: false }], 'a repair of one that runs': ['fix', JANUS],
    'a first install': ['first', JBM], 'a first install over JanusOS': ['first', JANUS],
    'one of its two slots': ['fix', { ...JBM, places: [TAKEN_OVER[0], OLD_PLACES[1]] }], 'the other': ['fix', { ...JBM, places: [OLD_PLACES[0]] }],
    'a newer helper there, which does not know such a watch': ['up', { ...JBM, model: 'unknown' }],
    'another model': ['other', { ...JBM, model: 'unknown' }, OTHER.key], 'another model, with JanusOS': ['other', { ...JANUS, model: 'unknown' }, OTHER.key],
  };
  for (const [name, [way, watch, model]] of Object.entries(WAYS)) {
    test(name, async () => {
      const p = page(watch, { model });
      await told(p, way);
      // Before anything is read or pressed for what cannot be, and with nothing fetched but what goes by itself
      for (const s of ['up-info', 'up-latest', 'backup', 'other-backup', 'fix-install', 'install', 'up-progress', 't-chip', 't-model']) assert.ok(!p.seen.includes(s), p.seen.join(' '));
      assert.match(p.s.why.version, watch.program === 'janus' ? /^JanusOS / : /^Janus Boot Manager /);
      // Whatever can be pressed, and it stays so
      for (const press of ['install', 'putback', 'skipbackup', 'go', 'again', 'nostart', 'install']) {
        p.press(press);
        await p.clock.pass(MINUTE);
        assert.deepEqual([p.s.name, p.s.why?.reason, p.w.begun], ['t-failed', 'old-places', []], press);
      }
      await p.reload(1000);
      assert.ok(await p.until('t-failed', MINUTE), p.seen.join(' '));
      assert.equal(p.s.why.reason, 'old-places');
    });
  }

  test('with a package of the user\'s own', async () => {
    for (const file of [PACKAGES.install, PACKAGES['send-jbm'], zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7') }])]) {
      for (const [way, watch] of [['first', JBM], ['fix', JBM], ['up', JANUS]]) {
        const p = page(watch);
        await p.clock.settle();
        await p.press('file', file);
        assert.ok(p.s.own.file, p.s.own.why?.reason);
        await told(p, way);
      }
    }
    const p = page({ ...JBM, model: 'unknown' }, { model: OTHER.key });
    await p.press('file', PACKAGES['send-jbm']);
    await told(p, 'other');
  });

  test('known only once JanusOS has restarted into it: refused there, before the first byte', async () => {
    const p = page({ ...JANUS, moves: false });
    Object.defineProperty(p.w, 'places', { get() { return this.program === 'jbm' ? OLD_PLACES : TAKEN_OVER; } });
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('up-info'));
    p.press('install');
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.w.program, p.w.begun], ['old-places', 'jbm', []]);
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, p.w.begun], ['t-failed', []]);
  });

  test('the wrong model picked is said first, and then this', async () => {
    const p = page({ ...JBM, model: 'hk10promax' });
    assert.equal(await use(p, 'fix', { minutes: 2 }), false);
    assert.deepEqual([p.s.name, p.s.found], ['t-model', 'hk10promax']);
    p.press('swap');
    assert.ok(await p.until('t-failed', 5000));
    assert.equal(p.s.why.reason, 'old-places');
  });
});

describe('a backup', () => {
  test('by a press, and nothing after it', async () => {
    for (const [way, model, watch] of [['fix', undefined, JBM], ['first', undefined, JBM], ['other', OTHER.key, { ...JBM, model: 'unknown' }]]) {
      const p = page(watch, { model });
      await told(p, way);
      p.press('chip');
      assert.ok(await p.until('other-run', 5000), way);
      assert.ok(p.s.over);
      assert.ok(await p.until('t-failed'));
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.s.why.reason, p.s.kept, p.s.back, p.backups.length, p.w.program], ['t-failed', 'old-places', true, false, 1, 'jbm'], way);
      assert.ok(!p.seen.includes('other-choose'));
    }
  });

  test('no place picked for it, stopped, or cut short', async () => {
    const p = page({ ...JBM, nand: LONG });
    await told(p, 'fix');
    p.place = async () => null;
    p.press('chip');
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.s.why.reason, p.s.kept], ['t-failed', 'old-places', false]);
    p.place = async () => ({ open: async () => ({ keep: (x) => p.backups.push(x) }) });
    p.press('chip');
    assert.ok(await p.until((s) => s.name === 'other-run' && s.percent > 5));
    p.press('stop');
    assert.ok(await p.until('t-failed', MINUTE));
    assert.deepEqual([p.s.why.reason, p.s.kept, p.backups.length], ['old-places', false, 0]);
    // The link lost on the way: from its start again by itself
    p.press('chip');
    assert.ok(await p.until((s) => s.name === 'other-run' && s.percent > 5));
    p.w.dev.drop();
    assert.ok(await p.until((s) => s.name === 't-failed' && s.kept, 60 * MINUTE), p.seen.join(' '));
    assert.equal(p.backups.length, 1);
  });
});

test('a program for RAM, from the setup helper and from JanusOS', async () => {
  for (const watch of [JBM, JANUS]) {
    const p = page(watch);
    assert.ok(await use(p, 'ram', { file: ram('JanusOS 0.9.5') }), p.seen.join(' '));
    assert.deepEqual(p.w.inRam, { program: 'JanusOS', version: '0.9.5' });
  }
});
