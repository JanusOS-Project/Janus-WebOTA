// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The packages the page has (page/files.js): which of the two programs' releases they are from, what is fetched for
 * them, and which JanusOS there is to choose.
 */
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';

import { Files } from '../page/files.js';
import { madeIndex } from './made-index.mjs';

const m = 'hk10promax', needs = (jbm) => ({ needs: { jbm } });
const LISTS = {
  jbm: [{ version: '0.0.5', pre: true }, { version: '0.0.4' }, { version: '0.0.1', joint: true }],
  janusos: [{ version: '0.0.3', pre: true, ...needs('0.0.4') }, { version: '0.0.2', ...needs('0.0.1') }, { version: '0.0.1', joint: true }],
};
function files(all) {
  const there = madeIndex(all), got = [];
  return Object.assign(new Files({ crypto: webcrypto, inflate: inflateRawSync, get: async (name) => { got.push(name); return there[name]; } }), { fetched: got });
}

test('what is fetched for an install: the JanusOS chosen, and the newest setup helper whichever that is', async () => {
  const f = files(LISTS);
  assert.deepEqual([f.release(m, 'janus'), f.versions(m), f.needs(m)], [null, null, null]);
  for (const [version, janus, least] of [[null, '0.0.2', '0.0.1'], ['0.0.1', '0.0.1', null], ['0.0.3', '0.0.3', '0.0.4']]) {
    f.version = version;
    const file = await f.file(m, 'janus');
    assert.deepEqual([file.version, file.needs, file.checked, (await f.file(m, 'stock')).version, (await f.file(m, 'jbm')).version], [janus, least, true, '0.0.4', '0.0.4']);
    assert.deepEqual([f.release(m, 'janus').version, f.needs(m)], [janus, least]);
  }
  // Each once, and the list of the releases of both in one not at all
  assert.deepEqual(f.fetched, ['index.json', `janusos-0.0.2/janus-${m}-v0.0.2.zip`, `jbm-0.0.4/jbm-${m}-v0.0.4-install.zip`, `jbm-0.0.4/jbm-${m}-v0.0.4-update.zip`,
    `0.0.1/janus-${m}-v0.0.1.zip`, `janusos-0.0.3/janus-${m}-v0.0.3.zip`]);
  await assert.rejects(f.file('other', 'janus'), { reason: 'no-package' });
});

test('a JanusOS that no setup helper here is new enough for is not to be had: nothing could install it', async () => {
  const f = files({ ...LISTS, janusos: [{ version: '0.0.4', ...needs('0.0.6') }, { version: '0.0.3', pre: true, ...needs('0.0.5') }, ...LISTS.janusos.slice(1)] });
  await f.manifest();
  assert.deepEqual(f.versions(m).map((r) => [r.version, r.is]), [['0.0.2', 'newest'], ['0.0.1', null]]);
  for (const version of [null, '0.0.4', '0.0.3']) {
    f.version = version;
    assert.equal(f.release(m, 'janus').version, '0.0.2');
  }
});

test('no release of the one program, or of the other: none of its packages, and no error', async () => {
  for (const [name, has, none] of [['jbm', 'janus', ['stock', 'jbm']], ['janusos', 'stock', ['janus']]]) {
    const f = files({ ...LISTS, [name]: [] });
    await f.manifest();
    for (const kind of none) {
      assert.equal(f.release(m, kind), null);
      await assert.rejects(f.file(m, kind), { reason: 'no-package' });
    }
    assert.ok(name === 'jbm' ? f.versions(m).every((r) => r.version === '0.0.1') : f.release(m, has));
  }
});

test('a file of the user\'s own says that it is theirs, and needs nothing', async () => {
  const f = files(LISTS), own = await f.take(madeIndex([{ version: '0.0.9' }])[`0.0.9/janus-${m}-v0.0.9.zip`]);
  await f.manifest();
  assert.deepEqual([own.own, own.needs, own.version, f.needs(m)], [true, undefined, '0.0.9', null]);
  assert.equal(await f.file(m, 'janus'), own);
});
