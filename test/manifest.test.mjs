// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The release's packages on their way to the page: fetched, listed, given out, and let in to an
 * install only as what the list says.
 */
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { inflateRawSync } from 'node:zlib';

import { compareNumbers, entryOf, numberOf, openPackage, readManifest } from '../lib/manifest.js';
import { missing } from '../lib/rules.js';
import { fetchRelease } from '../tools/fetch.mjs';
import { makeFirmware } from '../tools/firmware.mjs';
import { ROOT, packagesOf, readRelease } from '../tools/release.mjs';
import { serve } from '../tools/serve.mjs';
import { makeSite } from '../tools/site.mjs';
import { makeRelease, writeSums } from './made-release.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'webota-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
let count = 0;
const place = () => join(tmp, String(++count));
const made = (o) => { const d = place(); makeRelease(d, o); return d; };
const RELEASE = { version: '0.0.1', date: '2026-01-02', watches: ['hk10promax', 'hk10promaxplus'], changes: { en: ['one'], zh: ['一'] } };
const io = { crypto: webcrypto, inflate: inflateRawSync };
const good = async () => { const d = place(); await makeFirmware(made(), d, RELEASE); return d; };
const bytes = (path) => new Uint8Array(readFileSync(path));

test('the list has each plain package of both watches, its size and its sum', async () => {
  const dir = await good(), m = readManifest(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const { watches, ...rest } = RELEASE;
  assert.deepEqual({ ...m, models: Object.keys(m.models) }, { format: 1, ...rest, models: watches });
  for (const { model, kind, file } of packagesOf(RELEASE)) {
    assert.equal(entryOf(m, model, kind).file, file);
    const p = await openPackage(m, model, kind, bytes(join(dir, file)), io);
    assert.deepEqual([p.checked, p.kind, p.model, p.version], [true, kind, model, '0.0.1']);
  }
  // Nothing else is given out, and the licenses go along
  assert.deepEqual(readdirSync(dir).sort(), ['NOTICE', 'manifest.json', ...packagesOf(RELEASE).map((p) => p.file)].sort());
});

test('the release of release.json can be listed', () => {
  const r = readRelease();
  assert.equal(readManifest(JSON.stringify({ format: 1, ...r, models: {} })).version, r.version);
});

test('a list of one watch\'s packages, whatever else is released', async () => {
  const one = { ...RELEASE, watches: ['hk10promaxplus'] }, to = place(), from = made();
  assert.deepEqual(Object.keys((await makeFirmware(from, to, one)).models), ['hk10promaxplus']);
  assert.ok(readdirSync(to).every((f) => !f.includes('hk10promax-')));
  // The other's need not be there at all
  for (const f of readdirSync(from)) if (f.includes('hk10promax-')) rmSync(join(from, f));
  writeSums(from);
  await fetchRelease(place(), from, one);
  for (const watches of [undefined, [], ['hk10ultra']]) {
    const d = place(), path = join(d, 'release.json');
    mkdirSync(d);
    writeFileSync(path, JSON.stringify({ ...RELEASE, watches }));
    assert.throws(() => readRelease(path), /the watches are not some of hk10promax, hk10promaxplus/);
  }
});

describe('no list is made', () => {
  const refuses = (name, change, says) => test(name, async () => {
    const from = made(), to = place();
    await makeFirmware(made(), to, RELEASE);
    const before = readFileSync(join(to, 'manifest.json'), 'utf8');
    const release = change(from) ?? RELEASE;
    await assert.rejects(makeFirmware(from, to, release), says);
    // What was there stays
    assert.equal(readFileSync(join(to, 'manifest.json'), 'utf8'), before);
  });
  const file = 'janus-hk10promax-v0.0.1.zip', other = 'janus-hk10promaxplus-v0.0.1.zip';
  refuses('without one of the files', (d) => { rmSync(join(d, file)); }, /janus-hk10promax-v0\.0\.1\.zip is not in/);
  refuses('without the sums', (d) => { rmSync(join(d, 'SHA256SUMS')); }, /SHA256SUMS is not in/);
  refuses('without the licenses', (d) => { rmSync(join(d, 'NOTICE')); writeSums(d); }, /NOTICE is not in/);
  refuses('of a file changed after its sum', (d) => { const b = bytes(join(d, file)); b[b.length >> 1] ^= 1; writeFileSync(join(d, file), b); }, /not the file SHA256SUMS has the sum of/);
  refuses('of a file the sums say nothing of', (d) => {
    writeFileSync(join(d, 'SHA256SUMS'), readFileSync(join(d, 'SHA256SUMS'), 'utf8').split('\n').filter((l) => !l.endsWith(file)).join('\n'));
  }, /says nothing of janus-hk10promax-v0\.0\.1\.zip/);
  refuses('of one watch\'s package under the other\'s name', (d) => { writeFileSync(join(d, file), bytes(join(d, other))); writeSums(d); }, /package-model/);
  refuses('of JBM\'s update under the install\'s name', (d) => {
    writeFileSync(join(d, 'jbm-hk10promax-v0.0.1-install.zip'), bytes(join(d, 'jbm-hk10promax-v0.0.1-update.zip')));
    writeSums(d);
  }, /package-kind/);
  refuses('of programs of another version', (d) => {
    const x = made({ version: '0.0.2' });
    writeFileSync(join(d, file), bytes(join(x, 'janus-hk10promax-v0.0.2.zip')));
    writeSums(d);
  }, /the program in it is 0\.0\.2, not 0\.0\.1/);
});

describe('no package is let in', () => {
  const refuses = (name, change, reason) => test(name, async () => {
    const dir = await good(), m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), e = m.models.hk10promax.janus;
    const b = change(bytes(join(dir, e.file)), m, dir) ?? bytes(join(dir, e.file));
    await assert.rejects(openPackage(m, 'hk10promax', 'janus', b, io), { reason });
  });
  refuses('with one bit other', (b) => { b[2000] ^= 1; return b; }, 'package-altered');
  refuses('cut short', (b) => b.subarray(0, b.length - 1), 'package-altered');
  refuses('of another size than listed, its sum right', (b, m) => { m.models.hk10promax.janus.size++; }, 'package-altered');
  refuses('of a watch not listed', (b, m) => { delete m.models.hk10promax; }, 'no-package');
  refuses('of a kind not listed', (b, m) => { delete m.models.hk10promax.janus; }, 'no-package');
  refuses('listed as for the other watch', (b, m, d) => { m.models.hk10promax.janus = m.models.hk10promaxplus.janus; return bytes(join(d, m.models.hk10promax.janus.file)); }, 'package-model');
  refuses('listed as another kind', (b, m, d) => { m.models.hk10promax.janus = m.models.hk10promax.stock; return bytes(join(d, m.models.hk10promax.janus.file)); }, 'package-kind');

  test('and one that did not go through this is not written', async () => {
    const dir = await good(), m = readManifest(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    const p = await openPackage(m, 'hk10promax', 'janus', bytes(join(dir, m.models.hk10promax.janus.file)), io);
    const f = { conn: 'on', program: 'janus', watch: 'hk10promax', model: 'hk10promax', trust: 'sealed' };
    assert.equal(missing('update', f, p), null);
    assert.deepEqual(missing('update', f, { ...p, checked: undefined }), { reason: 'package-unchecked' });
  });
});

test('a list that is not to be used', () => {
  const m = () => ({ format: 1, ...RELEASE, models: { hk10promax: { janus: { file: 'a.zip', size: 1, sha256: '0'.repeat(64) } } } });
  assert.ok(readManifest(JSON.stringify(m())));
  const e = (o) => ({ models: { hk10promax: { janus: { ...m().models.hk10promax.janus, ...o } } } });
  for (const o of [{ format: 2 }, { format: undefined }, { version: '1' }, { version: undefined }, { date: 'today' }, { changes: {} }, { changes: { en: ['a'], zh: 'b' } },
    { changes: { en: [1], zh: [] } }, { models: undefined }, { models: [] }, { models: { ultra: {} } }, { models: { hk10promax: null } }, e({ file: '../a.zip' }), e({ file: 'https://x/a.zip' }),
    e({ file: '.a.zip' }), e({ file: 'a.txt' }), e({ size: 0 }), e({ size: '1' }), e({ sha256: 'A'.repeat(64) }), e({ sha256: undefined })]) {
    assert.throws(() => readManifest(JSON.stringify({ ...m(), ...o })), { reason: 'manifest-bad' }, JSON.stringify(o));
  }
  for (const s of ['', '[]', 'null', '<!doctype html>']) assert.throws(() => readManifest(s), { reason: 'manifest-bad' });
});

test('the numbers of versions', () => {
  assert.deepEqual(numberOf('JanusOS 0.0.1-1a2b3c4-dirty+trace'), [0, 0, 1]);
  assert.deepEqual(numberOf('0.10'), [0, 10, 0]);
  assert.equal(numberOf('unknown'), null);
  assert.equal(numberOf(undefined), null);
  const signs = [['0.0.2', '0.0.10'], ['0.1.0', '0.0.9'], ['1.0.0', '1.0.0']].map(([a, b]) => Math.sign(compareNumbers(numberOf(a), numberOf(b))));
  assert.deepEqual(signs, [-1, 1, 0]);
});

test('the release fetched, from a directory and over http, and listed', async (t) => {
  const from = made(), web = await serve(from);
  t.after(() => web.server.close());
  for (const where of [from, web.url]) {
    const to = place();
    await fetchRelease(to, where, RELEASE);
    assert.deepEqual(readdirSync(to).sort(), ['NOTICE', 'SHA256SUMS', ...packagesOf(RELEASE).map((p) => p.file)].sort());
    await makeFirmware(to, place(), RELEASE);
  }
  rmSync(join(from, 'NOTICE'));
  await assert.rejects(fetchRelease(place(), web.url, RELEASE), /NOTICE did not come.*404/);
  writeFileSync(join(from, 'NOTICE'), 'other');
  await assert.rejects(fetchRelease(place(), web.url, RELEASE), /NOTICE is not the file SHA256SUMS has the sum of/);
});

test('the site: the page, the library, the listed packages, and no others', async () => {
  const root = place(), to = join(tmp, 'site');
  const { cpSync } = await import('node:fs');
  for (const n of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(ROOT, n), join(root, n), { recursive: true });
  assert.throws(() => makeSite(to, root), /there is no firmware/);
  await makeFirmware(made(), join(root, 'firmware'), RELEASE);
  writeFileSync(join(root, 'firmware', 'mine.zip'), 'mine');
  makeSite(to, root);
  assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'firmware', 'index.html', 'lib', 'page']);
  assert.ok(!existsSync(join(to, 'firmware', 'mine.zip')));
  assert.equal(readdirSync(join(to, 'firmware')).length, 8);
  const one = join(root, 'firmware', 'janus-hk10promax-v0.0.1.zip'), b = bytes(one);
  b[100] ^= 1;
  writeFileSync(one, b);
  assert.throws(() => makeSite(place(), root), /not the file of its list/);
});
