// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The version somebody chooses: which there are for their watch, how long the choice holds, and what an update
 * makes of it at a watch that has an older one, the same or a newer one.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { RELEASES } from './releases.mjs';
import { program, zip } from './user.mjs';

// The programs' versions are the packages' own: the made-up watch reads them there
const files = await firmware(RELEASES.map((r) => ({ ...r })));
const STOCK = { program: 'stock', newVersion: null }, BROKEN = { program: 'jbm', installed: true, broken: true, takenOver: true, newVersion: null };
const janus = (janusVersion) => ({ program: 'janus', installed: true, takenOver: true, janusVersion, newVersion: null });
const page = (watch, o) => new FlowPage({ watch, files, ...o });

async function connected(p) {
  p.press('way', 'up');
  p.press('choose');
  assert.ok(await p.until((s, f) => f.conn === 'on' && !s.busy && s.name !== 'compare', 60000), p.seen.join(' '));
  await p.clock.pass(100);
}
const listed = (p) => p.s.choice.versions.map((r) => [r.version, r.is]);
const news = ({ name, has, version, older = false, newer = false, same = false, newest = null, choice }) => ({ name, has, version, older, newer, same, newest, picked: choice.picked });

describe('at the start', () => {
  test('the versions for the watch picked, the newest that is no pre-release first chosen; another watch picks anew', async () => {
    const p = page(STOCK);
    // Until the list is here there is none to be had, and the place for it
    assert.deepEqual([p.s.choice.versions, p.s.choice.picked], [null, undefined]);
    await p.clock.settle();
    assert.deepEqual(listed(p), [['0.0.3', 'pre'], ['0.0.2', 'newest'], ['0.0.1', null], ['0.0.0', null]]);
    assert.equal(p.s.choice.picked, '0.0.2');
    p.press('version', '0.0.3');
    assert.equal(p.s.choice.picked, '0.0.3');
    // The same watch pressed once more is no change
    p.press('model', 'hk10promaxplus');
    assert.equal(p.s.choice.picked, '0.0.3');
    p.press('version', '0.0.0');
    p.press('model', 'hk10promax');
    assert.deepEqual([listed(p), p.s.choice.picked, p.s.none], [[['0.0.3', 'pre']], '0.0.3', false]);
    // One that this watch does not have, and one that nobody has
    for (const version of ['0.0.1', '0.0.9', '', undefined]) {
      p.press('version', version);
      assert.equal(p.s.choice.picked, '0.0.3');
    }
    p.press('model', 'hk10promaxplus');
    assert.equal(p.s.choice.picked, '0.0.2');
  });

  test('a list for watches that this page does not know: said, and none to choose', async () => {
    const list = JSON.parse(new TextDecoder().decode(files['releases.json'])), [r] = list.releases;
    const text = JSON.stringify({ ...list, releases: [{ ...r, models: { hk11: r.models.hk10promax } }] }), p = page(STOCK, { files: { ...files, 'releases.json': new TextEncoder().encode(text) } });
    await p.clock.settle();
    for (const model of ['hk10promaxplus', 'hk10promax']) {
      p.press('model', model);
      assert.deepEqual([p.s.none, p.s.watches, p.s.choice.versions], [true, [], []]);
    }
  });

  test('it holds over a reload, on a way and before one, and not in another visit', async () => {
    const p = page(janus('0.0.1'));
    await p.clock.settle();
    p.press('version', '0.0.0');
    await p.reload(1000);
    await p.clock.settle();
    assert.deepEqual([p.s.name, p.s.choice.picked], ['start', '0.0.0']);
    await connected(p);
    await p.reload(1000);
    assert.ok(await p.until('up-info'));
    assert.equal(p.s.version, '0.0.0');
    p.press('start');
    assert.equal(p.s.choice.picked, '0.0.0');
    // What a browser keeps for longer has nothing of it
    const q = page(janus('0.0.1'));
    await q.clock.settle();
    assert.equal(q.s.choice.picked, '0.0.2');
  });

  test('chosen, the first install and the repair have it, and the setup helper is the newest all the same', async () => {
    for (const [watch, way] of [[STOCK, 'first'], [BROKEN, 'fix']]) {
      for (const version of ['0.0.3', '0.0.1', '0.0.0']) {
        const p = page(watch);
        await p.clock.settle();
        p.press('version', version);
        assert.ok(await use(p, way), p.seen.join(' '));
        assert.deepEqual([p.s.version, p.w.janusVersion], [version, version]);
        assert.deepEqual(p.fetched.filter((f) => f.includes('/jbm-')), way === 'first' ? ['0.0.2/jbm-hk10promaxplus-v0.0.2-install.zip'] : []);
      }
    }
  });

  test('another one chosen once the first was fetched: that is what goes to the watch', async () => {
    const p = page(janus('0.0.0'));
    await connected(p);
    for (const version of ['0.0.1', '0.0.3']) {
      p.press('version', version);
      await p.clock.pass(2000);
      // On its way while they read
      assert.equal(p.fetched.at(-1), `${version}/janus-hk10promaxplus-v${version}.zip`);
    }
    p.press('version', '0.0.1');
    p.press('install');
    // Nor is it changed under way
    p.press('version', '0.0.3');
    assert.ok(await p.until('up-progress'));
    p.press('version', '0.0.3');
    assert.equal(p.s.version, '0.0.1');
    assert.ok(await p.until('up-done'));
    assert.equal(p.w.janusVersion, '0.0.1');
    // And the next one is not the one that went there before
    p.press('start');
    p.press('version', '0.0.0');
    assert.ok(await use(p, 'up'));
    assert.equal(p.w.janusVersion, '0.0.0');
  });
});

describe('an update', () => {
  // [on the watch, chosen, what the page says of it]
  const INFO = { name: 'up-info', newest: false };
  const CASES = [
    ['0.0.1', null, { ...INFO, version: '0.0.2', newest: true }], ['0.0.0', '0.0.1', { ...INFO, version: '0.0.1' }], ['0.0.1', '0.0.3', { ...INFO, version: '0.0.3' }],
    ['0.0.2-1a2b3c4', null, { ...INFO, version: '0.0.2', newest: true }],
    // The same: the newest, and one that is not
    ['0.0.2', null, { name: 'up-latest', version: '0.0.2' }], ['0.0.2', '0.0.2', { name: 'up-latest', version: '0.0.2' }], ['0.0.1', '0.0.1', { name: 'up-latest', version: '0.0.1', same: true }], ['0.0.3', '0.0.3', { name: 'up-latest', version: '0.0.3', same: true }],
    // Older than the watch's: no news as long as nobody wants it
    ['0.0.3', null, { name: 'up-latest', version: '0.0.2', newer: true }], ['0.0.4', null, { name: 'up-latest', version: '0.0.2', newer: true }], ['0.1.0-1a2b3c4', null, { name: 'up-latest', version: '0.0.2', newer: true }],
    ['0.0.3', '0.0.2', { ...INFO, version: '0.0.2', older: true, newest: true }], ['0.0.2', '0.0.0', { ...INFO, version: '0.0.0', older: true }], ['0.0.4', '0.0.3', { ...INFO, version: '0.0.3', older: true }],
  ];
  for (const [has, chosen, says] of CASES) {
    test(`${has} on the watch, ${chosen ?? 'none'} chosen`, async () => {
      const p = page(janus(has));
      await p.clock.settle();
      if (chosen) p.press('version', chosen);
      await connected(p);
      // With what the watch has as what is chosen where there is nothing to do, so that any other can be
      assert.deepEqual(news(p.s), { has, older: false, newer: false, same: false, newest: null, picked: says.name === 'up-latest' ? has : says.version, ...says });
    });
  }

  test('nothing to do, and another one chosen there: each of them can be, and back again', async () => {
    const p = page(janus('0.0.4'));
    await connected(p);
    assert.deepEqual(listed(p), [['0.0.4', 'here'], ['0.0.3', 'pre'], ['0.0.2', 'newest'], ['0.0.1', null], ['0.0.0', null]]);
    for (const [version] of listed(p).slice(1)) {
      p.press('version', version);
      assert.deepEqual([p.s.name, p.s.version, p.s.older, p.s.choice.picked, p.s.choice.versions.length], ['up-info', version, true, version, 4]);
    }
    const q = page(janus('0.0.2'));
    await connected(q);
    q.press('version', '0.0.1');
    assert.equal(q.s.name, 'up-info');
    q.press('version', '0.0.2');
    assert.equal(q.s.name, 'up-latest');
    q.press('version', '0.0.1');
    q.press('install');
    assert.ok(await q.until('up-done'));
    assert.deepEqual([q.s.version, q.w.janusVersion], ['0.0.1', '0.0.1']);
  });

  test('a file of their own stands in place of the choice, and says so where it is older too', async () => {
    const own = (version) => zip([{ id: IMG.HCPU, data: program(9000, `JanusOS ${version}`) }]), p = page(janus('0.0.2'));
    await p.clock.settle();
    p.press('version', '0.0.1');
    await p.press('file', own('0.0.1-abc'));
    assert.equal(p.s.choice.own.version, '0.0.1-abc');
    await connected(p);
    assert.deepEqual([p.s.name, p.s.own, p.s.older, p.s.choice.own.version], ['up-info', true, true, '0.0.1-abc']);
    // Put away, what they chose is there again
    await p.press('file');
    assert.deepEqual([p.s.name, p.s.own, p.s.choice.own, p.s.version], ['up-info', undefined, null, '0.0.1']);
    // A setup helper of their own is no JanusOS: the choice stays
    await p.press('file', zip([{ id: IMG.HCPU, data: program(9000, 'Janus Boot Manager 0.0.9') }]));
    assert.deepEqual([p.s.choice.own, p.s.version], [null, '0.0.1']);
  });
});
