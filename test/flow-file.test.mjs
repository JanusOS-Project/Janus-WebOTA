// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A boot manager from a file of the user's own: it goes the way of an update, with all that is checked there, in place of
 * the release's; or the page says why it does not, and sends nothing.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { jbmOf, program, zip } from './user.mjs';

const MINUTE = 60000, PLUS = 'hk10promaxplus';
const LISTS = { jbm: [{ version: '0.0.2' }], janusos: [{ version: '0.0.2', needs: { jbm: '0.0.1' } }] };
const files = firmware(LISTS);
const UPDATE = (version, model = PLUS) => zip([{ id: IMG.JBM, data: jbmOf(model, 9000, version) }], model);
const INSTALL = (version, model = PLUS) => zip([{ id: IMG.HCPU, data: jbmOf(model, 9000, version) }], model);

// has, the boot manager's version, and info, 7 for a JanusOS that says it; the watch has takes of the file once it was sent
const janus = (has, takes, more) => ({ program: 'janus', takenOver: true, installed: true, janusInfo: 7, newInfo: 7, version: has, janusVersion: '0.0.2', selfVersion: takes, newVersion: null, trials: true, ...more });
const all = [];
const page = (watch, o) => { const p = new FlowPage({ watch, files, ...o }); all.push(p.w); return p; };
const images = (w) => w.flash.map((x) => /^image (\d+)$/.exec(x)?.[1]).filter(Boolean).map(Number);
const ofHelper = (p) => p.fetched.filter((x) => x.includes('/jbm-'));
const JANUS = [IMG.HCPU, IMG.SYS_SPARSE];

// Nothing began on too little charge, whatever the test is about
afterEach(() => { for (const w of all.splice(0)) assert.ok(w.begun.every((b) => w.program === 'stock' || b.program === 'stock' || (b.charging && b.battery >= 50)), JSON.stringify(w.begun)); });

async function connected(p, file, way = 'up') {
  await p.press('file', file);
  assert.ok(p.s.own.file, p.s.own.why?.reason);
  p.press('way', way);
  if (way === 'first') {
    p.press('agree', true);
    p.press('go');
  }
  p.press('choose');
  assert.ok(await p.until((s, f) => f.conn === 'on' && !s.busy && s.name !== 'compare', MINUTE), p.seen.join(' '));
  await p.clock.pass(100);
}

describe('it is used', () => {
  test('beside the newest JanusOS: offered as theirs, sent by one press, and nothing else', async () => {
    const p = page(janus('0.0.2', '0.0.5'));
    await connected(p, UPDATE('0.0.5'));
    assert.deepEqual([p.s.name, p.s.helper], ['up-helper', { has: '0.0.2', version: '0.0.5', changes: undefined, own: true, is: 'newer' }]);
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual(p.w.flash, []);
    p.press('renew');
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.deepEqual([p.s.helper, p.s.renewed, images(p.w), p.w.version, p.w.program, ofHelper(p)], ['0.0.5', true, [IMG.JBM], '0.0.5', 'janus', []]);
  });

  test('a JanusOS that does not say its boot manager: looked at first, and updated then', async () => {
    const p = page(janus('0.0.2', '0.0.5', { janusInfo: 6, newInfo: 6 }));
    await connected(p, UPDATE('0.0.5'));
    assert.deepEqual([p.s.name, p.s.helper.is], ['up-latest', 'unknown']);
    p.press('renew');
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.deepEqual([p.s.renewed, images(p.w), p.w.version, ofHelper(p)], [true, [IMG.JBM], '0.0.5', []]);
  });

  test('with a newer JanusOS, and where one is put right: it goes first, and once', async () => {
    for (const [way, more] of [['up', { janusVersion: '0.0.1' }], ['fix', { program: 'jbm', broken: true }], ['fix', { program: 'jbm', installed: false }]]) {
      const p = page(janus('0.0.1', '0.0.5', more));
      await p.press('file', UPDATE('0.0.5'));
      assert.ok(await use(p, way), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion, ofHelper(p)], [[IMG.JBM, ...JANUS], '0.0.5', '0.0.2', []], JSON.stringify(more));
    }
  });

  // What the page comes to with the link lost at message at: the ways' end, each trouble on it, and the watch after it
  const lostAt = async (at, way, watch, file) => {
    const p = page({ ...watch, faults: { dropAtWrite: at } }, { files: firmware({ ...LISTS, jbm: [{ version: file ? '0.0.2' : '0.0.5' }] }) }), whys = [];
    if (file) await p.press('file', file);
    const ok = await use(p, way, { each: (x, s) => { if (s.name === 't-failed') whys.push(s.why.reason); } });
    return { ok, whys, version: p.w.version, runs: p.w.program, images: images(p.w) };
  };
  test('the link lost at every other message of it: what comes of it is what comes of the release\'s', async () => {
    for (const [way, watch, file] of [['up', janus('0.0.1', '0.0.5', { janusVersion: '0.0.1' }), UPDATE('0.0.5')], ['first', { program: 'stock', version: '0.0.5', newVersion: null }, INSTALL('0.0.5')]]) {
      for (let at = 1; at <= 59; at += 2) {
        const theirs = await lostAt(at, way, watch, file);
        assert.ok(theirs.ok && theirs.runs === 'janus' && theirs.version === '0.0.5', `${way}, ${at}`);
        assert.deepEqual(theirs, await lostAt(at, way, watch, null), `${way}, ${at}`);
      }
    }
  });

  test('one from before the session is updated with it', async () => {
    const p = page({ ...janus('0.0.3', '0.0.5'), before: ['jbm'], program: 'jbm' });
    await p.press('file', UPDATE('0.0.5'));
    assert.ok(await use(p, 'fix'), p.seen.join(' '));
    assert.deepEqual([images(p.w)[0], ofHelper(p)], [IMG.JBM, []]);
  });

  test('the first install with a file for that', async () => {
    const p = page({ program: 'stock', version: '0.0.5', newVersion: null });
    await p.press('file', INSTALL('0.0.5'));
    assert.ok(await use(p, 'first'), p.seen.join(' '));
    assert.deepEqual([p.seen.includes('t-failed'), ofHelper(p), p.w.program], [false, [], 'janus']);
  });
});

describe('what is checked of an update is checked of it', () => {
  test('charger and charge: waited for, and nothing sent before', async () => {
    for (const [battery, charging, reason] of [[49, true, 'battery-low'], [80, false, 'charger'], [null, true, 'battery-unknown']]) {
      const p = page(janus('0.0.2', '0.0.5', { battery, charging }));
      await connected(p, UPDATE('0.0.5'));
      p.press('renew');
      assert.ok(await p.until('t-battery', 5 * MINUTE), p.seen.join(' '));
      assert.deepEqual([p.s.wait.reason, p.w.flash], [reason, []]);
    }
  });

  test('another watch: not sent, whatever was picked before', async () => {
    const p = page(janus('0.0.2', '0.0.5'));
    await connected(p, UPDATE('0.0.5', 'hk10promax'));
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.s.found, p.w.flash], ['t-model', PLUS, []]);
  });

  test('a program that is not linked for the watch: not sent', async () => {
    const p = page(janus('0.0.2', '0.0.5')), data = new Uint8Array(9000);
    data.set(program(9000, 'Janus Boot Manager 0.0.5'));
    data.fill(0, 0, 8);
    await connected(p, zip([{ id: IMG.JBM, data }], PLUS));
    p.press('renew');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.w.flash], ['package-not-linked', []]);
  });

  test('the watch goes back to the one from before: said, and not sent again by itself', async () => {
    const p = page(janus('0.0.2', '0.0.5', { failTrials: 1 }));
    await connected(p, UPDATE('0.0.5'));
    p.press('renew');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.why.reason, images(p.w)], ['jbm-stayed', [IMG.JBM]]);
  });
});

describe('it is not used: why, and nothing is sent', () => {
  const not = async (watch, file, why, way) => {
    const p = page(watch);
    await connected(p, file, way);
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual(p.s.why, why);
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.name, p.w.flash, p.w.begun], ['t-failed', [], []]);
    // Without it the same watch goes on
    p.press('start');
    await p.press('file');
    assert.ok(await use(p, way ?? 'up'), p.seen.join(' '));
    return p;
  };

  test('the package of a first install, and a boot manager there', async () => {
    for (const way of ['up', 'first']) await not(janus('0.0.2', '0.0.2'), INSTALL('0.0.5'), { reason: 'package-kind', kind: 'stock' }, way);
    await not(janus('0.0.2', '0.0.2', { program: 'jbm', broken: true }), INSTALL('0.0.5'), { reason: 'package-kind', kind: 'stock' });
  });

  test('the package of an update, and the watch has its own system', async () => {
    await not({ program: 'stock' }, UPDATE('0.0.5'), { reason: 'package-kind', kind: 'jbm' }, 'first');
  });

  test('one that is no newer, or no release yet of the same number', async () => {
    for (const offered of ['0.0.2', '0.0.1', '0.0.2-1a2b3c4'])
      await not(janus('0.0.2', '0.0.2'), UPDATE(offered), { reason: 'jbm-newest', version: 'Janus Boot Manager 0.0.2', offered });
  });

  test('the same, known only in the boot manager: JanusOS is started from there by a press', async () => {
    const p = page(janus('0.0.2', '0.0.2', { janusInfo: 6, newInfo: 6 }));
    await connected(p, UPDATE('0.0.2'));
    p.press('renew');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.starts, p.w.flash], ['jbm-newest', true, []]);
    p.press('later');
    await p.clock.pass(MINUTE);
    assert.equal(p.w.program, 'janus');
  });

  test('before the takeover the watch takes no other', async () => {
    for (const file of [UPDATE('0.0.5'), INSTALL('0.0.5')]) await not({ program: 'jbm', version: '0.0.2', newVersion: null }, file, { reason: 'not-taken-over' }, 'first');
  });

  test('newer than the one there, and too old for the JanusOS to come', async () => {
    const p = page(janus('0.0.1', '0.0.2', { janusVersion: '0.0.1' }), { files: firmware({ jbm: [{ version: '0.0.4' }], janusos: [{ version: '0.0.2', needs: { jbm: '0.0.4' } }] }) });
    await connected(p, UPDATE('0.0.2'));
    p.press('install');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why, p.w.flash], [{ reason: 'jbm-behind', version: '0.0.2', needs: '0.0.4' }, []]);
  });
});

test('a watch without a JanusOS here: its boot manager from a file all the same', async () => {
  const p = page(janus('0.0.2', '0.0.5', { model: 'hk10ultra3' }), { model: 'hk10ultra3', files: firmware({ jbm: LISTS.jbm, janusos: [{ version: '0.0.2', watches: [PLUS] }] }) });
  await p.clock.settle();
  await connected(p, UPDATE('0.0.5', 'hk10ultra3'));
  assert.equal(p.s.name, 'up-helper');
  p.press('renew');
  assert.ok(await p.until('helper-done'), p.seen.join(' '));
  assert.deepEqual([images(p.w), p.w.version], [[IMG.JBM], '0.0.5']);
});

test('a file that is none, or damaged, or for no watch here: said as it is picked', async () => {
  const good = UPDATE('0.0.5'), bad = good.slice();
  bad[5000] ^= 1;
  const p = page(janus('0.0.2', '0.0.5'));
  for (const [file, reason] of [[new Uint8Array(100), 'not-a-zip'], [good.subarray(0, good.length / 2), 'not-a-zip'], [bad, 'zip-broken'], [UPDATE('0.0.5', 'hk11'), 'package-model'],
    [UPDATE('0.0.5', ''), 'package-model-missing'], [zip([{ id: IMG.HCPU, data: program(9000, 'Somebody else 1.0') }], PLUS), 'package-kind'], [zip([{ id: IMG.JBM, data: program(9000, 'JanusOS 0.0.5') }], PLUS), 'package-kind']]) {
    await p.press('file', file);
    assert.deepEqual([p.s.own.file, p.s.own.why.reason, p.flow.files.own], [null, reason, null]);
  }
});
