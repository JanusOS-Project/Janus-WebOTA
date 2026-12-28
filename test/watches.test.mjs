// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The table of watches, and what the page says when the watch is not the one picked: by its
 * Bluetooth name and JBM's take on the model, nothing else; the model the page does
 * not know, nothing checked; the partitions, from what JBM read of the watch's own
 * firmware's partition table and the watch's own ftab; and the picked one in the backup file's
 * head.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BackupReceiver, parseBackup } from '../lib/backup.js';
import { put32 } from '../lib/protocol.js';
import { OLD_PLACES, OTHER, TAKEN_OVER, WATCHES, answersAs, askDevice, checkWatch, oldPlaces, ownFirmware, parseFtab, takenOver, watchByKey, watchByName } from '../lib/watches.js';
import { DEVICE, ModelLink, NAND, deviceInfoMessage, nandPage } from './model.mjs';

const proMax = watchByKey('hk10promax');
const proMaxPlus = watchByKey('hk10promaxplus');

// The real one of a Pro Max: what matters of it
function proMaxDump() {
  const b = new Uint8Array(2048);
  put32(b, 0, 0x53454346);
  const rows = [[0, 0x62000000, 0x20000], [1, 0x12005000, 0x2000], [3, 0x62060000, 0x10000],
    [4, 0x622c0000, 0x389000], [5, 0x12000000, 0x10000], [7, 0x62060000, 0x10000],
    [8, 0x62660000, 0x389000], [9, 0x20010000, 0x10000]];
  for (const [i, base, size] of rows) { put32(b, 4 + 16 * i, base); put32(b, 8 + 16 * i, size); }
  return b;
}

// The watch's own firmware's partition table on a Pro Max, as JBM reads it
// (jbm/watch/vendor.h)
const PRO_MAX_FAL = [
  { name: 'secure_data', base: 0x80000, size: 0x20000 }, { name: 'upay_safety', base: 0xa0000, size: 0x20000 },
  { name: 'sys', base: 0xc0000, size: 0x200000 }, { name: 'solution_code_Y', base: 0x660000, size: 0x389000 },
  { name: 'root', base: 0xa00000, size: 0x3c20000 }, { name: 'dyn', base: 0x4620000, size: 0x1d20000 },
  { name: 'music', base: 0x6340000, size: 0x18c0000 },
];

test('the table: the Pro Max and the Pro Max+, and no other', () => {
  assert.deepEqual(WATCHES.map((w) => w.key), ['hk10promax', 'hk10promaxplus']);
  assert.equal(watchByKey('hk10ultra3'), null);
});

test('the Bluetooth name', () => {
  assert.equal(watchByName('HK10 PRO MAX '), proMax);
  // As Chrome on Linux has it, BlueZ having taken the space off
  assert.equal(watchByName('HK10 PRO MAX'), proMax);
  assert.equal(watchByName('HK10 PRO MA'), null);
  assert.equal(watchByName('HK10 PRO MAX+'), proMaxPlus);
  assert.equal(watchByName('HK10 PRO MAX+  '), proMaxPlus);
  assert.deepEqual(checkWatch(proMax, { name: 'HK10 PRO MAX ' }), []);
  assert.deepEqual(checkWatch(proMax, { name: 'HK10 PRO MAX' }), []);
  // The Pro Max+ is the page's now: the Pro Max is not it, and it is not the Pro Max
  assert.deepEqual(checkWatch(proMax, { name: 'HK10 PRO MAX+' }), [{ reason: 'named-other', called: 'HK10 PRO MAX+', model: 'hk10promaxplus' }]);
  assert.deepEqual(checkWatch(proMaxPlus, { name: 'HK10 PRO MAX+' }), []);
  assert.deepEqual(checkWatch(proMaxPlus, { name: 'HK10 PRO MAX' }), [{ reason: 'named-other', called: 'HK10 PRO MAX', model: 'hk10promax' }]);
  // Another HK10's own firmware: nothing for it here
  for (const name of ['HK10 PRO MAX+ Call', 'HK10 ULTRA 3']) {
    assert.equal(watchByName(name), null, name);
    assert.deepEqual(checkWatch(proMax, { name }), [{ reason: 'named-unknown', called: name }]);
  }
  // Nor for any other, whatever it is called; none of it speaks against a watch picked as not known
  for (const name of ['HK9', 'HK11 PRO', 'HK12 ULTRA4', 'Watch 9', 'HK10 PRO MAX+ Call']) {
    assert.deepEqual(checkWatch(proMax, { name }), [{ reason: 'named-unknown', called: name }]);
    assert.deepEqual(checkWatch(OTHER, { name, model: 'unknown' }), []);
  }
  assert.deepEqual(checkWatch(OTHER, { name: 'HK10 PRO MAX+' }), [{ reason: 'named-other', called: 'HK10 PRO MAX+', model: 'hk10promaxplus' }]);
  assert.deepEqual(checkWatch(OTHER, { name: 'Janus Boot Manager', model: 'hk10promax' }), [{ reason: 'model-other', model: 'hk10promax' }]);
  assert.ok(!WATCHES.includes(OTHER) && !watchByKey(OTHER.key));
  // The watch's own firmware by its name: whatever is not one of ours, and has a name at all
  for (const name of ['HK10 PRO MAX', 'HK12 ULTRA4', 'Watch 9', 'janus']) assert.equal(ownFirmware(name), true, name);
  for (const name of ['JanusOS', 'Janus Boot Manager', 'Janus Boot Ma', '', ' ', null, undefined]) assert.equal(ownFirmware(name), false, String(name));
  // JBM's name says nothing of the watch
  assert.deepEqual(checkWatch(proMax, { name: 'Janus Boot Manager' }), []);
  // No name: nothing to say
  assert.deepEqual(checkWatch(proMax, {}), []);
});

test('the ftab: read, but nothing of it checked, nor the NAND ID', () => {
  assert.deepEqual(parseFtab(proMaxDump())[4], { base: 0x2c0000, size: 0x389000 });
  assert.equal(parseFtab(proMaxDump())[1], undefined);
  assert.equal(parseFtab(new Uint8Array(2048)), null);
  // Not a mismatch: a Pro Max+'s slot B, no table at all, another chip; the name alone tells
  const plus = proMaxDump();
  put32(plus, 4 + 16 * 8, 0x62680000);
  for (const facts of [{ ftab: plus }, { ftab: new Uint8Array(2048) }, { nandId: Uint8Array.of(0xc8, 0x81, 0xc8) }])
    assert.deepEqual(checkWatch(proMax, facts), []);
});

test('whose slots the table runs: ours, those of a JBM from before 0.0.1, or neither', () => {
  const table = (...slots) => {
    const b = proMaxDump();
    for (const [i, base, size] of slots) { put32(b, 4 + 16 * i, 0x62000000 + base); put32(b, 8 + 16 * i, size); }
    return b;
  };
  const is = (b) => (takenOver(b) ? 'ours' : '') + (oldPlaces(b) ? 'old' : '');
  const M2 = 0x200000, A = [4, 0x2c0000, M2], B = [8, 0x4c0000, M2], OLD_A = [4, 0xa40000, M2], OLD_B = [8, 0xc40000, M2];
  assert.deepEqual(TAKEN_OVER.map((p) => [p.ftab, p.base, p.size]), [A, B]);
  assert.deepEqual(OLD_PLACES.map((p) => [p.ftab, p.base]), [OLD_A.slice(0, 2), OLD_B.slice(0, 2)]);
  assert.equal(is(table(A, B)), 'ours');
  // The watch's own firmware's: the first slot at the same place, and longer
  const vendors = { 'Pro Max': [], 'Pro Max+': [[4, 0x2c0000, 0x3b9000], [8, 0x680000, 0x3b9000]] };
  for (const [name, slots] of Object.entries(vendors)) {
    assert.equal(parseFtab(table(...slots))[4].base, A[1]);
    assert.equal(is(table(...slots)), '', name);
    // One of ours is not both, and each counts by its place and its size
    assert.equal(is(table(...slots, A)), '', `${name}, one`);
    assert.equal(is(table(...slots, B)), '', `${name}, the other`);
    // Of the old ones either is enough, whatever the other is
    for (const slot of [OLD_A, OLD_B, [4, 0xa40000, 0x389000], [8, 0xc40000, 0x1000]]) assert.equal(is(table(...slots, slot)), 'old', `${name}, ${slot}`);
  }
  for (const size of [0x389000, 0x3b9000, M2 - 0x20000, M2 + 1, 0]) for (const slots of [[[4, A[1], size], B], [A, [8, B[1], size]]]) assert.equal(is(table(...slots)), '', `${size}`);
  for (const base of [0x660000, 0x2a0000, 0x4e0000, 0]) for (const slots of [[[4, base, M2], B], [A, [8, base, M2]]]) assert.equal(is(table(...slots)), '', `${base}`);
  assert.equal(is(table([4, B[1], M2], [8, A[1], M2])), '');
  assert.equal(is(table(A, OLD_B)), 'old');
  assert.equal(is(table(OLD_A, B)), 'old');
  assert.equal(is(table(OLD_A, OLD_B)), 'old');
  // The one's place in the other's entry is neither's
  assert.equal(is(table([4, OLD_B[1], M2], [8, OLD_A[1], M2])), '');
  for (const none of [new Uint8Array(0), new Uint8Array(2048), table(A, B).subarray(0, 200), table(OLD_A, OLD_B).subarray(0, 200)]) assert.equal(is(none), '');
});

test('the ftab read from JBM, and the picked watch in the file', async () => {
  const b = new BackupReceiver(new ModelLink(244), { watch: 'hk10promax' });
  await b.info();
  const two = await b.peek(1, 2);
  assert.deepEqual(two, new Uint8Array([...nandPage(1).data, ...nandPage(2).data]));
  // Read past a peek, the backup is still whole and in order
  await b.run();
  await b.end(true);
  const parts = b.fileParts();
  const file = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { file.set(p, o); o += p.length; }
  const { geometry, pages } = parseBackup(file);
  assert.equal(geometry.watch, 'hk10promax');
  assert.equal(pages.length, NAND.pagesPerBlock * NAND.blocks);
  // The made-up NAND holds no ftab
  assert.equal(parseFtab(two), null);
});

test("JBM's own take", async () => {
  const d = await askDevice(new ModelLink(244), 'hk10promax');
  assert.deepEqual(d, { model: DEVICE.model, version: DEVICE.version, nandId: DEVICE.nandId, ftab: DEVICE.ftab,
    janus: false, info: 6, nand: DEVICE.nand, ramLoad: true, resources: false, gate: false, moves: false, vendor: null, parts: [] });
  const answering = (body) => new ModelLink(244, { answers: { [0x88]: () => [{ id: 0x89, size: 0, code: 0, body }] } });
  // Version 6: the whole version, past the 31 bytes before, and the watch's own firmware read
  const full = 'Janus Boot Manager 0.0.1-0123456-dirty';
  const vendor = { name: 'HK10 PRO MAX ', typeId: 6248, version: '3.03', parts: PRO_MAX_FAL };
  const v6 = deviceInfoMessage(true, false, vendor).slice(4);
  for (let i = 0; i < full.length; i++) v6[349 + i] = full.charCodeAt(i);
  const d6 = await askDevice(answering(v6), '');
  assert.equal(d6.version, full);
  assert.deepEqual(d6.vendor, { name: 'HK10 PRO MAX ', typeId: 6248, version: '3.03' });
  assert.deepEqual(d6.parts, PRO_MAX_FAL);
  // Version 5: the version of 32, the watch's own firmware not read
  const v5 = deviceInfoMessage().slice(4, 4 + 349);
  v5[2] = 5;
  const d5 = await askDevice(answering(v5), '');
  assert.equal(d5.version, DEVICE.version);
  assert.deepEqual([d5.vendor, d5.parts, d5.ramLoad], [null, [], true]);
  // Without the flag: no program into RAM
  const off = deviceInfoMessage().slice(4);
  off[348] = 0;
  assert.equal((await askDevice(answering(off), '')).ramLoad, false);
  // A JBM older than version 5: no flags, whatever follows the geometry, nor in 348 bytes
  const v4 = deviceInfoMessage().slice(4);
  v4[2] = 4;
  const v4d = await askDevice(answering(v4), '');
  assert.equal(v4d.ramLoad, false);
  assert.deepEqual(v4d.nand, DEVICE.nand);
  assert.equal((await askDevice(answering(v4.slice(0, 348)), '')).ramLoad, false);
  // Older than version 4: no geometry, whatever follows the ftab
  const v3 = deviceInfoMessage().slice(4);
  v3[2] = 3;
  const old = await askDevice(answering(v3), '');
  assert.equal(old.info, 3);
  assert.equal(old.nand, null);
  assert.equal(old.ramLoad, false);
  // JanusOS answering instead, which tells no NAND ID nor geometry: not a mismatch
  const j = await askDevice(new ModelLink(244, { device: 'janus' }), '');
  assert.equal(j.janus, true);
  assert.equal(j.nand, null);
  assert.deepEqual(checkWatch(proMax, { model: 'hk10promax', nandId: new Uint8Array(0) }), []);
  // Not ready, or no answer at all (the watch's own firmware): nothing known
  assert.equal(await askDevice(new ModelLink(244, { device: 'none' }), '', { tries: 2, pollMs: 1 }), null);
  assert.equal(await askDevice(new ModelLink(244, { answers: { [0x88]: () => [] } }), '', { timeoutMs: 20 }), null);

  assert.deepEqual(checkWatch(proMax, { model: 'hk10promax' }), []);
  assert.deepEqual(checkWatch(proMaxPlus, { model: 'hk10promaxplus' }), []);
  assert.deepEqual(checkWatch(proMax, { model: 'hk10promaxplus' }), [{ reason: 'model-other', model: 'hk10promaxplus' }]);
  // Any other, an Ultra 3's too, is one JBM does not know
  assert.deepEqual(checkWatch(proMax, { model: 'unknown' }), [{ reason: 'model-unknown', model: 'unknown' }]);
});

test('whether the program that answers is the one in the file', () => {
  const file = { program: 'janus', version: '0.9.5-12-gabcdef012-with-changes' }, says = `JanusOS ${file.version}`;
  assert.ok(says.length > 31);
  assert.equal(answersAs({ info: 6, version: says }, file), true);
  // A program from before the whole version was in the answer
  assert.equal(answersAs({ info: 5, version: says.slice(0, 31) }, file), true);
  assert.equal(answersAs({ info: 6, version: says.slice(0, 31) }, file), false);
  for (const version of [undefined, 'JanusOS 0.9.5', says.replace('JanusOS', 'Janus Boot Manager')]) assert.equal(answersAs({ info: 6, version }, file), false);
  assert.equal(answersAs({ info: 6, version: says.replace('JanusOS', 'Janus Boot Manager') }, { ...file, program: 'jbm' }), true);
  // One that says no version is known by none
  assert.equal(answersAs({ info: 6, version: 'JanusOS null' }, { program: 'janus', version: null }), false);
});
