// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch whose partition table is none there can be: one slot of JBM's alone, one of the places it has now and one of
 * those from before 0.0.1, or of another size. By no way of the page is anything written to it, whatever the user picks
 * and presses; it can be backed up, and load a program into its RAM.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { OLD_PLACES, OTHER, TAKEN_OVER } from '../lib/watches.js';
import { FlowPage, use } from './flow-page.mjs';
import { PACKAGES, program, ram, zip } from './user.mjs';

const MINUTE = 60000;
const nand = { pagesPerBlock: 4, blocks: 3 };
const MIXED = [TAKEN_OVER[0], OLD_PLACES[1]];
const JBM = { program: 'jbm', takenOver: true, installed: true, places: MIXED, nand }, JANUS = { ...JBM, program: 'janus' };
const LONG = { pagesPerBlock: 64, blocks: 32 };

// Every watch of every test, and at its end what was written to them, or asked of them that writes
const all = [];
const page = (watch, o) => { const p = new FlowPage({ watch, ...o }); all.push(p.w); return p; };
afterEach(() => { for (const w of all.splice(0)) assert.deepEqual([w.flash, w.log.filter((x) => / in$|^answer (5|7|128) /.test(x))], [[], []], w.log.join(' | ')); });

// The way as far as the page's word on it
async function told(p, way, o) {
  assert.equal(await use(p, way, { minutes: 5, tries: 1, ...o }), false);
  assert.deepEqual([p.s.name, p.s.why?.reason, p.s.alert, p.s.home, p.flow.busy()], ['t-failed', 'table-unknown', true, true, false], p.seen.join(' '));
}

describe('by every way', () => {
  const WAYS = {
    'an update': ['up', JANUS], 'an update, by an address of its own': ['up', { ...JANUS, moves: true }], 'the boot manager, picked for an update': ['up', JBM],
    'a repair': ['fix', { ...JBM, broken: true }], 'an install cut half way': ['fix', { ...JBM, installed: false }], 'a repair of one that runs': ['fix', JANUS],
    'a first install': ['first', JBM], 'a first install over JanusOS': ['first', JANUS],
    'the other two mixed': ['fix', { ...JBM, places: [OLD_PLACES[0], TAKEN_OVER[1]] }],
    ...Object.fromEntries([...TAKEN_OVER, ...OLD_PLACES].flatMap((p) => [[`a slot at ${p.base.toString(16)} alone`, ['fix', { ...JBM, places: [p] }]], [`one at ${p.base.toString(16)} alone, with JanusOS`, ['up', { ...JANUS, places: [p] }]]])),
    ...Object.fromEntries([TAKEN_OVER, OLD_PLACES].flatMap((two) => [0, 1].map((i) => [`the slot at ${two[i].base.toString(16)} too short`, ['fix', { ...JBM, places: two.map((p, k) => (k === i ? { ...p, size: 0x1e0000 } : p)) }]]))),
    'by a boot manager from before the session': ['up', { ...JBM, before: ['jbm'] }], 'by one that is to be updated otherwise': ['fix', { ...JBM, before: ['jbm', 'janus'], broken: true }],
  };
  for (const [name, [way, watch]] of Object.entries(WAYS)) {
    test(name, async () => {
      const p = page(watch);
      await told(p, way);
      // Before anything is read or pressed for what cannot be, and with nothing fetched but what goes by itself
      for (const s of ['up-info', 'up-latest', 'backup', 'other-backup', 'fix-install', 'install', 'up-progress', 't-chip', 't-model']) assert.ok(!p.seen.includes(s), p.seen.join(' '));
      assert.match(p.s.why.version, watch.program === 'janus' ? /^JanusOS / : /^Janus Boot Manager /);
      // Whatever can be pressed, and it stays so
      for (const press of ['install', 'putback', 'skipbackup', 'go', 'again', 'nostart', 'install']) {
        p.press(press);
        await p.clock.pass(MINUTE);
        assert.deepEqual([p.s.name, p.s.why?.reason, p.w.begun], ['t-failed', 'table-unknown', []], press);
      }
      await p.reload(1000);
      assert.ok(await p.until('t-failed', MINUTE), p.seen.join(' '));
      assert.equal(p.s.why.reason, 'table-unknown');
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
  });

  test('known only once JanusOS has restarted into it: refused there, before the first byte', async () => {
    const p = page({ ...JANUS, moves: false });
    Object.defineProperty(p.w, 'places', { get() { return this.program === 'jbm' ? MIXED : TAKEN_OVER; } });
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('up-info'));
    p.press('install');
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.w.program, p.w.begun], ['table-unknown', 'jbm', []]);
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, p.w.begun], ['t-failed', []]);
  });

  test('the wrong model picked is said first, and then this', async () => {
    const p = page({ ...JBM, model: 'hk10promax' });
    assert.equal(await use(p, 'fix', { minutes: 2 }), false);
    assert.deepEqual([p.s.name, p.s.found], ['t-model', 'hk10promax']);
    p.press('swap');
    assert.ok(await p.until('t-failed', 5000));
    assert.equal(p.s.why.reason, 'table-unknown');
  });
});

describe('a backup', () => {
  test('by a press, and nothing after it', async () => {
    for (const way of ['fix', 'first']) {
      const p = page(JBM);
      await told(p, way);
      p.press('chip');
      assert.ok(await p.until('other-run', 5000), way);
      assert.ok(p.s.over);
      assert.ok(await p.until('t-failed'));
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.s.why.reason, p.s.kept, p.s.back, p.backups.length, p.w.program], ['t-failed', 'table-unknown', true, false, 1, 'jbm'], way);
      assert.ok(!p.seen.includes('other-choose'));
    }
  });

  test('no place picked for it, stopped, or cut short', async () => {
    const p = page({ ...JBM, nand: LONG });
    await told(p, 'fix');
    p.place = async () => null;
    p.press('chip');
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.s.why.reason, p.s.kept], ['t-failed', 'table-unknown', false]);
    p.place = async () => ({ open: async () => ({ keep: (x) => p.backups.push(x) }) });
    p.press('chip');
    assert.ok(await p.until((s) => s.name === 'other-run' && s.percent > 5));
    p.press('stop');
    assert.ok(await p.until('t-failed', MINUTE));
    assert.deepEqual([p.s.why.reason, p.s.kept, p.backups.length], ['table-unknown', false, 0]);
    // The link lost on the way: from its start again by itself
    p.press('chip');
    assert.ok(await p.until((s) => s.name === 'other-run' && s.percent > 5));
    p.w.dev.drop();
    assert.ok(await p.until((s) => s.name === 't-failed' && s.kept, 60 * MINUTE), p.seen.join(' '));
    assert.equal(p.backups.length, 1);
  });
});

test('a program for RAM, from the boot manager and from JanusOS', async () => {
  for (const watch of [JBM, JANUS]) {
    const p = page(watch);
    assert.ok(await use(p, 'ram', { file: ram('JanusOS 0.9.5') }), p.seen.join(' '));
    assert.deepEqual(p.w.inRam, { program: 'JanusOS', version: '0.9.5' });
  }
});

test('a watch the page has nothing for may have any table: backed up as every one', async () => {
  const p = page({ ...JBM, model: 'unknown', name: 'HK12 ULTRA4' }, { model: OTHER.key });
  assert.ok(await use(p, 'other', { keep: true }), p.seen.join(' '));
  assert.deepEqual([p.f.model, p.f.strangeTable, p.backups.length], ['unknown', false, 1]);
  assert.ok(!p.seen.includes('t-failed'), p.seen.join(' '));
});
