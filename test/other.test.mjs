// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch the page does not know, by the library alone: JBM sent, a backup, and its own firmware back are
 * what JanusOS's own page sends for its "unsupported model", byte by byte and at the same time, also where
 * something goes wrong; what the restore comes to on each of the watch's screens; and which program a watch
 * of any name runs. The ULTRA3 is such a watch as long as nothing is released for it, and no longer.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { inflateRawSync } from 'node:zlib';
import { Connector } from '../lib/connect.js';
import { Installer } from '../lib/install.js';
import { parseBackup } from '../lib/backup.js';
import { packageKind } from '../lib/kind.js';
import { readPackage } from '../lib/package.js';
import { ERR, MSG } from '../lib/protocol.js';
import { ANSWER, SCREEN } from '../lib/remote.js';
import { OTHER, WATCHES } from '../lib/watches.js';
import { Clock } from './clock.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { NewPage } from './new-page.mjs';
import { OriginalPage, Storage, asThen } from './original-page.mjs';
import { PACKAGES, go } from './user.mjs';

const nand = { pagesPerBlock: 4, blocks: 3 };
const WATCH = { program: 'stock', model: 'unknown', name: 'HK10 ULTRA3', nand };
const goal = { other: true, backup: true };

async function original(o) {
  try {
    return await go((x) => OriginalPage.load(x), asThen({ ...o, model: 'unsupported' }));
  } finally {
    OriginalPage.restore();
  }
}
const ours = ({ released, ...o }) => go((x) => NewPage.load(x, { strict: true, released }), { ...o, model: OTHER.key });

for (const [name, released] of [['HK10 LITE', null], [WATCH.name, ['hk10promaxplus']]]) test(`what the watch is sent is what the original page sends for a model it does not know: ${name}`, async () => {
  const is = { ...WATCH, name }, plain = await original({ watch: is, goal });
  assert.ok(plain.ok);
  assert.deepEqual(plain.presses.map((x) => x[1]).filter((x) => x !== 'connect'), ['send-jbm', 'backup', 'restore']);
  assert.deepEqual(plain.log.filter((x) => /^restarted|answer/.test(x)), ['restarted into jbm', 'answer 8 on 11', 'answer 128 on 11', 'answer 5 on 15', 'restarted into stock']);
  const cases = [['nothing wrong', {}], ['no getDevices()', { noDevices: true }], ['without a charger, low', { charging: false, battery: 3 }]];
  for (let n = 1; n <= plain.came; n++) cases.push([`link lost at message ${n}`, { faults: { dropAtWrite: n } }]);
  for (let n = 1; n <= plain.went; n++) cases.push([`answer ${n} late`, { faults: { late: { at: n, ms: 2000 } } }], [`answer ${n} twice`, { faults: { twice: n } }]);
  for (const id of ['FILE_INIT', 'IMAGE_START', 'IMAGE_PACKET', 'IMAGE_END', 'ANSWER', 'BACKUP_INFO', 'BACKUP_READ']) {
    for (const nth of [1, 2, 3]) cases.push([`${id} ${nth} refused`, { faults: { refuse: { id: MSG[id], code: ERR.UNEXPECT_STATE, nth } } }]);
  }
  const different = [];
  let ends = 0;
  for (const [what, more] of cases) {
    const o = { watch: { ...is, ...more }, goal }, a = await original(o), b = await ours({ ...o, released });
    // A chooser less where ours knows the watch again (install.test.mjs has that for all the rest)
    if (JSON.stringify(a.wire.map((x) => x[2])) !== JSON.stringify(b.wire.map((x) => x[2])) || a.ok !== b.ok) different.push(what);
    if (b.ok) ends++;
  }
  assert.deepEqual(different, []);
  assert.ok(ends > cases.length * 0.95, `${ends} of ${cases.length}`);
});

test('an ULTRA3 picked as another is sent nothing where something is released for it, or nobody has said that there is not', async () => {
  for (const [released, reason] of [[undefined, 'model-missing'], [WATCHES.map((w) => w.key), 'named-other']]) {
    const p = await at({ program: 'stock' }), pkg = await readPackage(PACKAGES['send-jbm'], inflateRawSync), file = { pkg, ...packageKind(pkg), checked: true };
    if (released) p.installer.released(released);
    assert.equal(p.installer.why('send-jbm', file, true).reason, reason);
    assert.deepEqual([(await run(p, 'send-jbm', { file, agreed: true })).thrown, p.w.begun, p.w.came], [reason, [], 0]);
    // And it is again as soon as nobody has anything for it
    p.installer.released([]);
    assert.equal(p.installer.why('send-jbm', file, true), null);
  }
});

// Our page at a watch, up to JBM's menu
async function at(watch = {}, model = OTHER.key) {
  const clock = new Clock(), w = new Watch({ ...WATCH, program: 'jbm', ...watch, clock: clock.realm() }), storage = new Storage(), realm = clock.realm();
  const installer = new Installer({ clock: realm, watch: model });
  const connector = new Connector({ installer, bluetooth: radio(w).bluetooth, storage, newAbort: () => new AbortController() });
  const p = { clock, w, storage, installer, connector, f: installer.f, until: (fn, ms = 60000) => clock.until(() => fn(installer.f), ms) };
  connector.connect().catch(() => {});
  assert.ok(await p.until((f) => f.conn === 'on' && f.program && (f.program !== 'jbm' || f.view)));
  return p;
}

// An action to its end, in the tests' time
async function run(p, action, o) {
  let end;
  p.installer.run(action, o).then((x) => { end = { end: x }; }, (e) => { end = { thrown: e.reason }; });
  assert.ok(await p.clock.until(() => end, 200000), `${action} has no end`);
  return end;
}

test('its own firmware back: the watch restarts into it, and is found there', async () => {
  for (const watch of [{}, { backupOnly: true }]) {
    const p = await at({ ...watch, granted: ['fake-stock'] });
    p.storage.setItem('janus.device.stock', 'fake-stock');
    assert.deepEqual(await run(p, 'restore'), { end: null });
    assert.ok(await p.until((f) => f.program === 'stock' && f.conn === 'on'));
    assert.equal(p.f.name, 'HK10 ULTRA3');
    assert.deepEqual(p.f.bad, []);
  }
});

test('its own firmware not back: the watch\'s own word on it, not the one its menu has anyway', async () => {
  const refuses = "The watch's two tables do not agree.";
  const p = await at({ refuses });
  assert.deepEqual((await run(p, 'restore')).end, { name: 'restore', failed: true, why: { reason: 'tables-bad', text: refuses }, lost: false, percent: 0 });
  // The watch is let out of its answer, and its link is still there: nothing is waited for
  assert.equal(p.f.view.screen, SCREEN.MENU);
  assert.ok(p.w.log.includes(`answer ${ANSWER.CANCEL} on ${SCREEN.RESTORE_REFUSED}`));
  assert.equal(p.installer.expect, null);
  const q = await at({ fails: 'Writing the table failed (-5): it may not start.' });
  assert.deepEqual((await run(q, 'restore')).end.why, { reason: 'tables-broken', code: -5 });
  assert.equal(q.f.view.screen, SCREEN.RESTORE_FAILED);
  // Refused as it is asked for, by a JBM that has none
  const r = await at();
  r.w.takenOver = true;
  assert.deepEqual((await run(r, 'restore')).end.why.reason, 'button-refused');
  // One word not known here
  const s = await at({ refuses: 'The moon is full.' });
  assert.deepEqual((await run(s, 'restore')).end.why, { reason: 'watch-said', text: 'The moon is full.' });
  // Nor does it restart, nor say why
  const t = await at();
  t.w.restore = () => t.w.show(SCREEN.RESTORING);
  assert.deepEqual((await run(t, 'restore')).end.why.reason, 'screen-missing');
});

test('where the next start did it and could not, JBM is there again and says why', async () => {
  const p = await at({ backupOnly: true, fails: 'the two tables do not agree' });
  assert.deepEqual(await run(p, 'restore'), { end: null });
  assert.ok(await p.until((f) => f.conn === 'off', 200000));
  await p.clock.pass(1000);
  p.connector.connect().catch(() => {});
  assert.ok(await p.until((f) => f.program === 'jbm' && f.view));
  assert.equal(p.f.view.why, 'Not restored: the two tables do not agree.');
});
