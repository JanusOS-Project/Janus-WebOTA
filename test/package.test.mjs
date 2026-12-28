// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Packages made, zipped and read back; and the recordings in rec/ as the library makes them now.
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

import { SPARSE_END, SPARSE_MAGIC, checkHcpu, imageData, readPackage, unsparse } from '../lib/package.js';
import { leavesFlash, packageKind } from '../lib/kind.js';
import { IMG, PACKET_HEAD, put16, put32, u16, u32 } from '../lib/protocol.js';
import { hostScenarios } from './host-scenarios.mjs';
import { makePackage, sparse, writeZip } from './make.mjs';
import { pattern } from './model.mjs';
import { recording, scenarios } from './scenarios.mjs';

// Signed with a key of its own: nothing here checks it
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const own = { root: randomBytes(32), sigHash: randomBytes(32), privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }) };

test('a package read back', async () => {
  const images = [{ id: IMG.HCPU, data: pattern(5000, 1) }, { id: IMG.RES, data: pattern(3000, 2) }];
  const zip = writeZip(makePackage(images, own));
  const pkg = await readPackage(zip.buffer);
  assert.equal(pkg.ctrl.length, 32 + 50 + 263 * 2 + 256);
  assert.deepEqual(pkg.images.map((i) => i.id), [IMG.HCPU, IMG.RES]);
  pkg.images.forEach((img, k) => assert.deepEqual(imageData(img.body), images[k].data));
  assert.equal(pkg.ini.common.flash_type, 'nand');
  // The test pattern is no program for the watch
  assert.equal(checkHcpu(pkg.images[0].body).ok, false);
});

test('a deflated entry goes through the inflate it is given', async () => {
  // One entry of a stored zip, made a deflated one
  const text = pattern(5000, 3), z = deflateRawSync(text);
  const zip = writeZip({ 'a/b.bin': new Uint8Array(z) });
  const dir = u32(zip, zip.length - 6);
  put16(zip, 8, 8);
  put16(zip, dir + 10, 8);
  assert.equal(u16(zip, dir + 10), 8);
  const { readZip } = await import('../lib/package.js');
  const files = await readZip(zip, async (b) => new Uint8Array(inflateRawSync(b)));
  assert.deepEqual(files['a/b.bin'], text);
});

test('a package says which watch it is for, or does not', async () => {
  const program = new Uint8Array(5000);
  program.set(new TextEncoder().encode('JanusOS 0.0.1+trace\0'), 3000);
  const kind = async (model) => packageKind(await readPackage(writeZip(
    makePackage([{ id: IMG.HCPU, data: program }], own, undefined, {}, model)).buffer));
  assert.deepEqual(await kind('hk10promaxplus'),
    { kind: 'code', program: 'janus', version: '0.0.1+trace', model: 'hk10promaxplus' });
  assert.equal((await kind(undefined)).model, null);
});

test('the version found where the name comes more than once, or never', async () => {
  const kindOf = async (text) => {
    const d = pattern(9000, 5);
    d.set(new TextEncoder().encode(text), 7000);
    return packageKind(await readPackage(writeZip(makePackage([{ id: IMG.HCPU, data: d }], own))));
  };
  // "Janus" begins, but no version follows; then the program's own line
  assert.equal((await kindOf('JJanusOS %s\0Janus Boot\0JanusOS 1.2.3\0')).version, '1.2.3');
  assert.equal((await kindOf('JanusOS 1.2.3 no end')).kind, null);
  assert.equal((await kindOf('nothing')).kind, null);
  // JBM's name comes first in a program that has both, as JBM knows of JanusOS
  assert.equal((await kindOf('JanusOS 1.0\0Janus Boot Manager 0.2\0')).kind, 'stock');
});

test('a program from RAM that leaves the flash alone: a JanusOS that says so in its version, and no other; nothing is said of what is none', async () => {
  const of = async (text) => {
    const d = pattern(9000, 5);
    d.set(new TextEncoder().encode(`${text}\0`), 7000);
    return leavesFlash(packageKind(await readPackage(writeZip(makePackage([{ id: IMG.RAM, data: d }], own)))));
  };
  for (const [name, want] of [['JanusOS 0.9.0', false], ['JanusOS 0.9.0-1a2b3c4', false], ['JanusOS 0.9.0-1a2b3c4+trace', false], ['JanusOS 0.9.0-ram', false],
    ['JanusOS 0.9.0+ram', true], ['JanusOS 0.9.0-1a2b3c4+ram', true], ['JanusOS 0.9.0-1a2b3c4+ramtrace', true], ['JanusOS 0.9.0-1a2b3c4+record', true],
    ['Janus Boot Manager 0.2', null], ['Janus Boot Manager 0.2+ram', null], ['Blinky 1.0', null], ['JanusOS', null]]) assert.equal(await of(name), want, name);
  for (const none of [{ program: 'janus', version: null }, { program: null, version: null }, { program: null, version: '0.9.0' }, { program: 'stock', version: '0.9.0' }]) assert.equal(leavesFlash(none), null);
});

test('/sys in pages: pages of 0xff left out wherever they are, and put back', () => {
  // 10 pages and 100 bytes: pages 0, 5 and 10 with bytes, page 6 all 0xff but its last
  const page = 2048, data = new Uint8Array(10 * page + 100).fill(0xff);
  data.fill(1, 0, page);
  data.fill(2, 5 * page, 6 * page);
  data[7 * page - 1] = 3;
  data.fill(4, 10 * page);
  const form = sparse(data);
  assert.equal(u32(form, 0), SPARSE_MAGIC);
  assert.equal(u32(form, 4), data.length);
  assert.equal(u32(form, 8), page);
  assert.equal(form.length, 16 + 3 * (4 + page) + 4 + 100 + 4);
  assert.deepEqual([0, 1, 2, 3].map((k) => u32(form, 16 + k * (4 + page))), [0, 5 * page, 6 * page, 10 * page]);
  assert.equal(u32(form, form.length - 4), SPARSE_END);
  const back = unsparse(form);
  assert.deepEqual(back.data, data);
  assert.equal(back.pages, 4);
  // All 0xff: the head and the end alone
  assert.equal(sparse(new Uint8Array(5000).fill(0xff)).length, 20);
  // Broken: a page out of order, bytes past the end
  const bad = form.slice();
  put32(bad, 16 + (4 + page), 0);
  assert.throws(() => unsparse(bad));
  assert.throws(() => unsparse(new Uint8Array([...form, 0])));
  // A page size of 0, or no end: refused, not read for ever
  const zero = form.slice();
  put32(zero, 8, 0);
  assert.throws(() => unsparse(zero));
  assert.throws(() => unsparse(form.subarray(0, form.length - 4)));
});

test('a program for the watch, its stack in SRAM or PSRAM', () => {
  const body = (sp, reset) => {
    const b = new Uint8Array(PACKET_HEAD + 8);
    put32(b, PACKET_HEAD, sp);
    put32(b, PACKET_HEAD + 4, reset);
    return b;
  };
  // As JanusOS and JBM are linked, and as the watch's own firmware is
  assert.ok(checkHcpu(body(0x60639a30, 0x100038f9)).ok);
  assert.ok(checkHcpu(body(0x20044000, 0x10020001)).ok);
  assert.equal(checkHcpu(body(0x30000000, 0x10000001)).ok, false);
  assert.equal(checkHcpu(body(0x60000000, 0x60000001)).ok, false);
});

test('the recordings are what the library sends now, byte for byte', async () => {
  const recs = { ...await scenarios(), ...await hostScenarios() };
  const files = readdirSync(new URL('rec/', import.meta.url)).sort();
  assert.deepEqual(files, Object.keys(recs).map((n) => `${n}.rec`).sort());
  for (const [name, rec] of Object.entries(recs)) assert.deepEqual(rec, recording(name), name);
});
