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
import { describe, test } from 'node:test';

import { BackupReceiver, parseBackup } from '../lib/backup.js';
import { put32 } from '../lib/protocol.js';
import { OLD_PLACES, OTHER, TAKEN_OVER, WATCHES, answersAs, askDevice, checkWatch, goesByOther, ownFirmware, parseFtab, strangeTable, takenOver, watchByKey, watchByName } from '../lib/watches.js';
import { DEVICE, ModelLink, NAND, deviceInfoMessage, nandPage } from './model.mjs';

const proMax = watchByKey('hk10promax');
const proMaxPlus = watchByKey('hk10promaxplus');
const ultra3 = watchByKey('hk10ultra3');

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

test('the table: the Pro Max, the Pro Max+ and the ULTRA3, and no other', () => {
  assert.deepEqual(WATCHES.map((w) => [w.key, w.name]), [['hk10promax', 'HK10 Pro Max'], ['hk10promaxplus', 'HK10 Pro Max+'], ['hk10ultra3', 'HK10 ULTRA3']]);
  assert.equal(watchByKey('hk10ultra'), null);
  // One JBM for the first two, which a watch not known here gets too, and one for the third alone
  assert.equal(proMax.jbm, proMaxPlus.jbm);
  assert.equal(OTHER.jbm, proMax.jbm);
  assert.deepEqual(WATCHES.filter((w) => w.jbm === ultra3.jbm), [ultra3]);
  assert.ok(WATCHES.every((w) => w.jbm));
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
  // The ULTRA3's has no space at its end; neither of the others is it, nor is it one of them
  for (const name of ['HK10 ULTRA3', 'HK10 ULTRA3 ']) assert.deepEqual([watchByName(name), checkWatch(ultra3, { name })], [ultra3, []]);
  for (const w of [proMax, proMaxPlus]) {
    assert.deepEqual(checkWatch(w, { name: 'HK10 ULTRA3' }), [{ reason: 'named-other', called: 'HK10 ULTRA3', model: 'hk10ultra3' }]);
    assert.deepEqual(checkWatch(ultra3, { name: w.ble[0] }), [{ reason: 'named-other', called: w.ble[0], model: w.key }]);
  }
  // Another HK10's own firmware: nothing for it here
  for (const name of ['HK10 PRO MAX+ Call', 'HK10 ULTRA 3', 'HK10 ULTRA', 'HK10 ULTRA3+']) {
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

describe('whose slots the table runs', () => {
  const M2 = 0x200000, A = [4, 0x2c0000, M2], B = [8, 0x4c0000, M2], OLD_A = [4, 0xa40000, M2], OLD_B = [8, 0xc40000, M2];
  // The tables of the three watches' own firmware, the Pro Max's as proMaxDump() has it
  const VENDORS = { ULTRA3: [[4, 0x2c0000, 0x360000], [8, 0x620000, 0x360000]], 'Pro Max': [[4, 0x2c0000, 0x389000], [8, 0x660000, 0x389000]], 'Pro Max+': [[4, 0x2c0000, 0x3b9000], [8, 0x680000, 0x3b9000]] };
  const table = (...slots) => {
    const b = proMaxDump();
    for (const [i, base, size] of slots) { put32(b, 4 + 16 * i, base ? 0x62000000 + base : 0); put32(b, 8 + 16 * i, size); }
    return b;
  };
  const is = (b) => (takenOver(b) ? 'taken over' : '') + (strangeTable(b) ? 'strange' : '');
  const NONE = (i) => [i, 0, 0];

  test('the places written down here', () => {
    assert.deepEqual(TAKEN_OVER.map((p) => [p.ftab, p.base, p.size]), [A, B]);
    assert.deepEqual(OLD_PLACES.map((p) => [p.ftab, p.base, p.size]), [OLD_A, OLD_B]);
    assert.deepEqual([4, 8].map((i) => [i, parseFtab(proMaxDump())[i].base, parseFtab(proMaxDump())[i].size]), VENDORS['Pro Max']);
  });

  const CASES = {
    'JBM\'s two': ['taken over', A, B],
    'the two of a JBM from before 0.0.1': ['taken over', OLD_A, OLD_B],
    'a Pro Max\'s own': ['', ...VENDORS['Pro Max']],
    'a Pro Max+\'s own': ['', ...VENDORS['Pro Max+']],
    'an ULTRA3\'s own': ['', ...VENDORS.ULTRA3],
    'none at all': ['', NONE(4), NONE(8)],
    // One of each
    'JBM\'s first and the old second': ['strange', A, OLD_B],
    'the old first and JBM\'s second': ['strange', OLD_A, B],
    // One alone, the other's entry empty or the watch's own
    ...Object.fromEntries([['JBM\'s first', A, 8], ['JBM\'s second', B, 4], ['the old first', OLD_A, 8], ['the old second', OLD_B, 4]].flatMap(([name, one, other]) => [
      [`${name} alone`, ['strange', one, NONE(other)]],
      ...Object.entries(VENDORS).map(([of, slots]) => [`${name} in a ${of}'s own`, ['strange', ...slots, one]]),
      [`${name}, the other somewhere else`, ['strange', one, [other, 0x1240000, M2]]],
    ])),
    // Both, each at the other's place
    'JBM\'s two the wrong way round': ['strange', [4, B[1], M2], [8, A[1], M2]],
    'the old two the wrong way round': ['strange', [4, OLD_B[1], M2], [8, OLD_A[1], M2]],
    // The right places, and a slot of another size
    ...Object.fromEntries([0, 0x1000, M2 - 0x20000, M2 + 1, 0x389000, 0x3b9000].flatMap((size) => Object.entries({ 'JBM\'s': [A, B], 'the old': [OLD_A, OLD_B] }).flatMap(([name, [a, b]]) => [
      [`${name} first of ${size} bytes`, ['strange', [4, a[1], size], b]], [`${name} second of ${size} bytes`, ['strange', a, [8, b[1], size]]], [`${name} two of ${size} bytes`, ['strange', [4, a[1], size], [8, b[1], size]]],
    ]))),
    'one slot at the watch\'s own place, shorter than its own can be': ['strange', [4, A[1], M2 - 0x20000], [8, 0x680000, M2]],
    // Near JBM's places is not at them
    'a little beside': ['', [4, 0x2a0000, M2], [8, 0x4e0000, M2]],
  };
  for (const [name, [say, ...slots]] of Object.entries(CASES)) test(name, () => assert.equal(is(table(...slots)), say));

  test('bytes that are no table', () => {
    for (const none of [new Uint8Array(0), new Uint8Array(2048), table(A, B).subarray(0, 200), table(OLD_A, OLD_B).subarray(0, 200), table(OLD_A, B).subarray(0, 200)]) assert.equal(is(none), '');
  });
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
    janus: false, info: 6, nand: DEVICE.nand, ramLoad: true, resources: false, gate: false, moves: false, vendor: null, parts: [], jbm: null });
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
  assert.equal(d6.jbm, null);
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
  // Any other is one JBM does not know
  assert.deepEqual(checkWatch(proMax, { model: 'unknown' }), [{ reason: 'model-unknown', model: 'unknown' }]);
  assert.deepEqual(checkWatch(ultra3, { model: 'hk10ultra3' }), []);
  for (const w of [proMax, proMaxPlus]) assert.deepEqual(checkWatch(w, { model: 'hk10ultra3' }), [{ reason: 'model-other', model: 'hk10ultra3' }]);
});

test('a JBM that is for other watches: known by what it read of the watch\'s own firmware', () => {
  const on = (name, more) => ({ name: 'Janus Boot Manager', model: 'unknown', vendor: name && { name, typeId: 6300, version: '3.03' }, ...more });
  assert.deepEqual(checkWatch(ultra3, on('HK10 ULTRA3')), [{ reason: 'jbm-foreign', called: 'HK10 ULTRA3' }]);
  // The right one, whatever it read
  assert.deepEqual(checkWatch(ultra3, on('HK10 ULTRA3', { model: 'hk10ultra3' })), []);
  // Read nothing, or another name: no more than that JBM does not know it
  for (const name of [null, '', 'HK12 ULTRA4', 'HK10 PRO MAX ', 'HK10 PRO MAX+']) assert.deepEqual(checkWatch(ultra3, on(name)), [{ reason: 'model-unknown', model: 'unknown' }], name);
  // Another one picked: it is an ULTRA3 all the same
  for (const w of [proMax, proMaxPlus]) assert.deepEqual(checkWatch(w, on('HK10 ULTRA3')), [{ reason: 'model-other', model: 'hk10ultra3' }]);
  // On a Pro Max there is no JBM but its own: one that calls it unknown does not write its chip
  for (const w of [proMax, proMaxPlus]) for (const name of ['HK10 PRO MAX ', 'HK10 PRO MAX+', null]) assert.deepEqual(checkWatch(w, on(name)), [{ reason: 'model-unknown', model: 'unknown' }]);
});

test('a watch that goes by the one not known here as long as nothing is released for it', () => {
  const PLUS = ['hk10promaxplus'], ALL = WATCHES.map((w) => w.key);
  // Only one with a JBM of its own, and only once the list was read
  assert.deepEqual([undefined, [], PLUS, ALL].map((released) => goesByOther(ultra3, released)), [null, true, true, false]);
  for (const w of [proMax, proMaxPlus]) for (const released of [undefined, [], PLUS, ALL]) assert.equal(goesByOther(w, released), false);
  const named = [{ name: 'HK10 ULTRA3' }, [{ reason: 'named-other', called: 'HK10 ULTRA3', model: 'hk10ultra3' }]];
  const says = [{ name: 'Janus Boot Manager', model: 'hk10ultra3' }, [{ reason: 'model-other', model: 'hk10ultra3' }]];
  const read = [{ name: 'Janus Boot Manager', model: 'unknown', vendor: { name: 'HK10 ULTRA3' } }, [{ reason: 'model-other', model: 'hk10ultra3' }]];
  for (const [facts, bad] of [named, says, read]) {
    for (const released of [undefined, [], PLUS]) assert.deepEqual(checkWatch(OTHER, { ...facts, released }), []);
    assert.deepEqual(checkWatch(OTHER, { ...facts, released: ALL }), bad);
    // It is no Pro Max for that
    for (const released of [undefined, [], ALL]) assert.equal(checkWatch(proMax, { ...facts, released }).length, 1);
  }
  // Nothing of it is for a Pro Max, released for or not
  for (const released of [undefined, [], ALL]) {
    assert.deepEqual(checkWatch(OTHER, { name: 'HK10 PRO MAX+', released }), [{ reason: 'named-other', called: 'HK10 PRO MAX+', model: 'hk10promaxplus' }]);
    assert.deepEqual(checkWatch(OTHER, { model: 'hk10promax', released }), [{ reason: 'model-other', model: 'hk10promax' }]);
  }
});

test('the JBM beside a JanusOS, from version 7 of its answer on', async () => {
  const asked = (body) => askDevice(new ModelLink(244, { answers: { [0x88]: () => [{ id: 0x89, size: 0, code: 0, body }] } }), '');
  const v7 = (boot) => deviceInfoMessage(true, true, null, boot).slice(4);
  assert.equal(v7('0.0.2').length, 1010);
  for (const version of ['0.0.2', '0.0.1-1a2b3c4+debug', '9'.repeat(48)]) assert.equal((await asked(v7(version))).jbm, version);
  // Not known, as by JBM itself, whose own version is the answer's
  assert.equal((await asked(v7(''))).jbm, null);
  assert.equal((await asked(deviceInfoMessage(true, false, null, '').slice(4))).jbm, null);
  // Of version 6 whatever comes after, and of version 7 cut short, nothing is taken. The rest is as before
  const six = v7('0.0.2');
  six[2] = 6;
  for (const body of [six, v7('0.0.2').slice(0, 1009), v7('0.0.2').slice(0, 962)]) {
    const d = await asked(body);
    assert.equal(d.jbm, null);
    assert.deepEqual([d.version, d.janus, d.model], [DEVICE.version, true, DEVICE.model]);
  }
  // One of a version to come says at least as much
  const eight = new Uint8Array([...v7('0.0.2'), ...new Uint8Array(30).fill(1)]);
  eight[2] = 8;
  assert.equal((await asked(eight)).jbm, '0.0.2');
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
