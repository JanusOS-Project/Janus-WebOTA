// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The releases' packages on their way to the page: fetched, listed, given out, taken from the release they
 * are to be from, and let in to an install only as what the list says.
 */
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { inflateRawSync } from 'node:zlib';

import { compareNumbers, compareVersions, entryOf, needsJbm, numberOf, openPackage, pathOf, readIndex, readReleases, releaseFor, releasesWith } from '../lib/manifest.js';
import { missing } from '../lib/rules.js';
import { Files } from '../page/files.js';
import { MOST, fetchReleases } from '../tools/fetch.mjs';
import { makeFirmware } from '../tools/firmware.mjs';
import { ROOT, packagesOf } from '../tools/release.mjs';
import { makeSite } from '../tools/site.mjs';
import { makeRelease, writeSums } from './made-release.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'webota-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
let count = 0;
const place = () => join(tmp, String(++count));
const made = (o) => { const d = place(); makeRelease(d, o); return d; };
// A directory with one for each release, called as the caller likes
const several = (releases) => { const d = place(); for (const [name, o] of Object.entries(releases)) makeRelease(join(d, name), o); return d; };
const BOTH = ['hk10promax', 'hk10promaxplus'], PLUS = ['hk10promaxplus'];
const io = { crypto: webcrypto, inflate: inflateRawSync };
const quiet = () => {};
const good = async (from = made()) => { const d = place(); await makeFirmware(from, d, quiet); return d; };
const bytes = (path) => new Uint8Array(readFileSync(path));
const listOf = (dir) => readReleases(readFileSync(join(dir, 'releases.json'), 'utf8'));
// What a release's own directory gets
const files = (version, watches = BOTH) => ['NOTICE', ...packagesOf({ version, watches }).map((p) => p.file)].sort();
const aboutOf = (dir, change) => { const p = join(dir, 'release.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), ...change })); writeSums(dir); };

test('the list has each plain package of both watches, its size and its sum', async () => {
  const dir = await good(), [r, ...more] = listOf(dir);
  assert.deepEqual(more, []);
  assert.deepEqual({ ...r, models: Object.keys(r.models) }, { version: '0.0.1', date: '2026-01-02', pre: false, changes: { en: ['one', 'two'], zh: ['一', '二'] }, models: BOTH });
  for (const { model, kind, file } of packagesOf({ version: '0.0.1', watches: BOTH })) {
    assert.equal(entryOf(r, model, kind).file, file);
    const p = await openPackage(r, model, kind, bytes(join(dir, pathOf(r, model, kind))), io);
    assert.deepEqual([p.checked, p.kind, p.model, p.version], [true, kind, model, '0.0.1']);
  }
  // Nothing else is given out, and the licenses go along
  assert.deepEqual(readdirSync(dir).sort(), ['0.0.1', 'releases.json']);
  assert.deepEqual(readdirSync(join(dir, '0.0.1')).sort(), files('0.0.1'));
});

test('several releases: the newest first by number, whatever their dates, and each in a directory of its own', async () => {
  const from = several({ a: { version: '0.0.9', date: '2026-03-01', watches: PLUS }, b: { version: '0.0.10', date: '2026-02-01' }, c: { version: '0.1.0', date: '2026-01-01', pre: true },
    d: { version: '0.0.10-1a2b3c4', watches: PLUS } });
  // One from before there was a release.json, and one for a watch that is not known here
  mkdirSync(join(from, 'old'));
  makeRelease(join(from, 'other'), { version: '0.2.0', watches: ['hk10ultra'] });
  const said = [], dir = place(), all = await makeFirmware(from, dir, (line) => said.push(line));
  assert.deepEqual(all, listOf(dir));
  assert.deepEqual(all.map((r) => [r.version, r.pre, Object.keys(r.models).length]), [['0.1.0', true, 2], ['0.0.10', false, 2], ['0.0.10-1a2b3c4', false, 1], ['0.0.9', false, 1]]);
  assert.deepEqual(readdirSync(dir).sort(), ['0.0.10', '0.0.10-1a2b3c4', '0.0.9', '0.1.0', 'releases.json']);
  assert.deepEqual(readdirSync(join(dir, '0.0.9')).sort(), files('0.0.9', PLUS));
  assert.equal(said.length, 2);
  assert.match(said[0], /old: left out, it has no release\.json/);
  assert.match(said[1], /other: left out, it is for no watch known here/);
});

test('a release for one watch, whatever else is in it', async () => {
  const from = made({ watches: ['hk10ultra', ...PLUS] });
  assert.deepEqual(Object.keys(listOf(await good(from))[0].models), PLUS);
  // The other's need not be there at all
  for (const f of readdirSync(from)) if (f.includes('hk10promax-')) rmSync(join(from, f));
  writeSums(from);
  assert.deepEqual(await fetchReleases(place(), { from, log: quiet }), ['0.0.1']);
});

describe('no list is made', () => {
  const refuses = (name, change, says) => test(name, async () => {
    const from = made(), to = await good();
    const before = readFileSync(join(to, 'releases.json'), 'utf8');
    const other = change(from);
    await assert.rejects(makeFirmware(other ?? from, to, quiet), says);
    // What was there stays, and nothing half made beside it
    assert.equal(readFileSync(join(to, 'releases.json'), 'utf8'), before);
    assert.deepEqual(readdirSync(tmp).filter((f) => f.startsWith(`${to.slice(tmp.length + 1)}.`)), []);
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
  refuses('of a release.json changed after its sum', (d) => { writeFileSync(join(d, 'release.json'), readFileSync(join(d, 'release.json'), 'utf8').replace('one', 'two')); }, /release\.json is not the file/);
  for (const [what, change, says] of [['another format', { format: 2 }, /not of format 1/], ['no version', { version: '1' }, /not one like 0\.0\.1/], ['a version that is a way', { version: '0.0.1/..' }, /not one like/],
    ['no date', { date: 'today' }, /0\.0\.1 date/], ['no watch', { watches: [] }, /for no watch/], ['news in one language', { changes: { en: ['a', 'b'], zh: ['c'] } }, /not the same in both/],
    ['no news', { changes: { en: [], zh: [] } }, /not the same in both/]]) refuses(`of a release.json with ${what}`, (d) => aboutOf(d, change), says);
  refuses('of a release.json that is none', (d) => { writeFileSync(join(d, 'release.json'), 'x'); writeSums(d); }, /not JSON/);
  refuses('of two releases of one version', () => several({ a: {}, b: {} }), /0\.0\.1 twice/);
  refuses('of one good and one bad release', () => {
    const d = several({ a: {}, b: { version: '0.0.2' } });
    rmSync(join(d, 'b', 'NOTICE'));
    return d;
  }, /NOTICE is not in/);
  refuses('of none at all', () => { const d = place(); mkdirSync(d); return d; }, /no release with a release\.json/);
  refuses('of what is not there', () => place(), /there is no directory/);
  refuses('of releases for other watches alone', () => made({ watches: ['hk10ultra'] }), /no release in it is for a watch known here/);
});

describe('no package is let in', () => {
  const refuses = (name, change, reason) => test(name, async () => {
    const dir = join(await good(), '0.0.1'), [r] = listOf(join(dir, '..')), e = r.models.hk10promax.janus;
    const b = change(bytes(join(dir, e.file)), r, dir) ?? bytes(join(dir, e.file));
    await assert.rejects(openPackage(r, 'hk10promax', 'janus', b, io), { reason });
  });
  refuses('with one bit other', (b) => { b[2000] ^= 1; return b; }, 'package-altered');
  refuses('cut short', (b) => b.subarray(0, b.length - 1), 'package-altered');
  refuses('of another size than listed, its sum right', (b, r) => { r.models.hk10promax.janus.size++; }, 'package-altered');
  refuses('of a watch not listed', (b, r) => { delete r.models.hk10promax; }, 'no-package');
  refuses('of a kind not listed', (b, r) => { delete r.models.hk10promax.janus; }, 'no-package');
  refuses('listed as for the other watch', (b, r, d) => { r.models.hk10promax.janus = r.models.hk10promaxplus.janus; return bytes(join(d, r.models.hk10promax.janus.file)); }, 'package-model');
  refuses('listed as another kind', (b, r, d) => { r.models.hk10promax.janus = r.models.hk10promax.stock; return bytes(join(d, r.models.hk10promax.janus.file)); }, 'package-kind');

  test('and one that did not go through this is not written', async () => {
    const dir = await good(), [r] = listOf(dir);
    const p = await openPackage(r, 'hk10promax', 'janus', bytes(join(dir, pathOf(r, 'hk10promax', 'janus'))), io);
    const f = { conn: 'on', program: 'janus', watch: 'hk10promax', model: 'hk10promax', trust: 'sealed' };
    assert.equal(missing('update', f, p), null);
    assert.deepEqual(missing('update', f, { ...p, checked: undefined }), { reason: 'package-unchecked' });
  });
});

// A list as short as can be: each release with the kinds it has for the one watch
const entry = { file: 'a.zip', size: 1, sha256: '0'.repeat(64) };
const release = (version, o = {}) => ({ version, date: '2026-01-02', pre: false, changes: { en: ['one'], zh: ['一'] }, models: { hk10promax: { janus: entry, stock: entry } }, ...o });

test('a list that is not to be used', () => {
  const read = (o) => readReleases(JSON.stringify({ format: 1, releases: [release('0.0.1')], ...o }));
  assert.equal(read({}).length, 1);
  const refused = (o, what) => assert.throws(() => read(o), (e) => e.reason === 'manifest-bad' && (!what || e.what === what), JSON.stringify(o));
  for (const o of [{ format: 2 }, { format: undefined }, { releases: undefined }, { releases: {} }, { releases: [] }, { releases: [null] }]) refused(o);
  // Each release as strictly, in the first place and in the second
  const e = (o) => ({ models: { hk10promax: { janus: { ...entry, ...o } } } });
  for (const o of [{ version: '1' }, { version: undefined }, { version: '../0.0.1' }, { version: '0.0.1/..' }, { date: 'today' }, { pre: undefined }, { pre: 'no' }, { changes: {} }, { changes: { en: ['a'], zh: 'b' } },
    { changes: { en: [1], zh: [] } }, { models: undefined }, { models: [] }, { models: { 'HK10 Ultra': {} } }, { models: { ultra: null } }, { models: { ultra: { janus: { ...entry, sha256: 'x' } } } }, { models: { hk10promax: null } }, e({ size: 0 }), e({ size: '1' }), e({ sha256: 'A'.repeat(64) }), e({ sha256: undefined }),
    // A file that is not in the release's own directory
    e({ file: '../a.zip' }), e({ file: '0.0.1/a.zip' }), e({ file: 'https://x/a.zip' }), e({ file: '/a.zip' }), e({ file: '..\\a.zip' }), e({ file: '.a.zip' }), e({ file: 'a.txt' })]) {
    refused({ releases: [release('0.0.1', o)] });
    refused({ releases: [release('0.0.2'), release('0.0.1', o)] });
  }
  refused({ releases: [release('0.0.1'), release('0.0.1')] }, '0.0.1 twice');
  refused({ releases: [release('0.0.2'), release('0.0.1'), release('0.0.01')] }, '0.0.01 twice');
  refused({ releases: [release('0.0.9'), release('0.0.10')] }, '0.0.10 order');
  refused({ releases: [release('0.0.1-1a2b3c4'), release('0.0.1')] }, '0.0.1 order');
  for (const s of ['', '[]', 'null', '<!doctype html>']) assert.throws(() => readReleases(s), { reason: 'manifest-bad' });
});

test('a watch the list has and the library does not know: left out, and the rest goes on', () => {
  const { hk10promax } = release('0.0.1').models, read = (...releases) => readReleases(JSON.stringify({ format: 1, releases }));
  const got = read(release('0.0.4', { models: { hk11: hk10promax } }), release('0.0.3', { models: { hk11: hk10promax, hk10promax } }), release('0.0.2'), release('0.0.1', { models: {} }));
  assert.deepEqual(got.map((r) => [r.version, Object.keys(r.models)]), [['0.0.3', ['hk10promax']], ['0.0.2', ['hk10promax']]]);
  assert.equal(releaseFor(got, 'hk10promax', 'stock').version, '0.0.3');
  assert.equal(releaseFor(got, 'hk11', 'janus'), null);
  // In a list for others alone there is none, and nothing is wrong with it
  assert.deepEqual(read(release('0.0.4', { models: { hk11: hk10promax } })), []);
  // It is looked at as the others are, and its version counts
  assert.throws(() => read(release('0.0.2'), release('0.0.2', { models: { hk11: hk10promax } })), { reason: 'manifest-bad', what: '0.0.2 twice' });
});

describe('which release a package is from', () => {
  const m = 'hk10promax', only = (...kinds) => ({ models: { [m]: Object.fromEntries(kinds.map((k) => [k, entry])) } }), none = { models: { hk10promaxplus: { janus: entry, stock: entry } } };
  const LISTS = {
    usual: [release('0.0.3', { pre: true }), release('0.0.2'), release('0.0.1'), release('0.0.0')],
    pres: [release('0.0.3', { pre: true }), release('0.0.2', { pre: true })],
    newer: [release('0.0.3', none), release('0.0.2', { ...none, pre: true }), release('0.0.1'), release('0.0.0')],
    later: [release('0.0.2'), release('0.0.1', { pre: true })],
    apart: [release('0.0.2', { ...only('janus'), pre: true }), release('0.0.1', { ...only('stock'), pre: true })],
  };
  const is = (list, version, janus, helper) => test(`${list}, ${version ? `${version} chosen` : 'none chosen'}: JanusOS ${janus}, the setup helper ${helper}`, () => {
    const from = (kind) => releaseFor(LISTS[list], m, kind, version)?.version ?? null;
    assert.deepEqual([from('janus'), from('stock')], [janus, helper]);
  });
  is('usual', null, '0.0.2', '0.0.2');
  // Whatever is chosen, older or still to be tried, the setup helper is the newest that is neither
  is('usual', '0.0.0', '0.0.0', '0.0.2');
  is('usual', '0.0.1', '0.0.1', '0.0.2');
  is('usual', '0.0.3', '0.0.3', '0.0.2');
  // One that is not there any more
  is('usual', '0.0.7', '0.0.2', '0.0.2');
  is('pres', null, '0.0.3', '0.0.3');
  is('pres', '0.0.2', '0.0.2', '0.0.2');
  // Newer ones are for the other watch
  is('newer', null, '0.0.1', '0.0.1');
  is('newer', '0.0.0', '0.0.0', '0.0.1');
  is('newer', '0.0.3', '0.0.1', '0.0.1');
  is('later', '0.0.1', '0.0.1', '0.0.2');
  is('apart', null, '0.0.2', null);

  test('none for a watch no release has', () => {
    for (const model of ['hk10promaxplus', 'constructor', undefined]) assert.equal(releaseFor(LISTS.usual, model, 'janus'), null);
  });

  test('and that is what is fetched for an install', async () => {
    const dir = await good(several({ a: { version: '0.0.0' }, b: { version: '0.0.1' }, c: { version: '0.0.2', pre: true } })), got = [];
    const f = new Files({ ...io, get: async (name) => { got.push(name); return bytes(join(dir, name)); } });
    assert.equal(f.release(m, 'janus'), null);
    for (const [version, janus] of [[null, '0.0.1'], ['0.0.0', '0.0.0'], ['0.0.2', '0.0.2']]) {
      f.version = version;
      assert.deepEqual([(await f.file(m, 'janus')).version, (await f.file(m, 'stock')).version], [janus, '0.0.1']);
      assert.equal(f.release(m, 'janus').version, janus);
    }
    // Each once
    assert.deepEqual(got, ['releases.json', '0.0.1/janus-hk10promax-v0.0.1.zip', '0.0.1/jbm-hk10promax-v0.0.1-install.zip', '0.0.0/janus-hk10promax-v0.0.0.zip', '0.0.2/janus-hk10promax-v0.0.2.zip']);
    await assert.rejects(f.file('other', 'janus'), { reason: 'no-package' });
  });
});

// The same of the list of both programs: what a release of the one has, of the other, and of both together, as 0.0.1 is
const m = 'hk10promax', helper = { stock: entry, jbm: entry };
const jbm = (version, o = {}) => release(version, { dir: `jbm-${version}`, models: { [m]: helper }, ...o });
const janusos = (version, o = {}) => release(version, { dir: `janusos-${version}`, needs: { jbm: '0.0.1' }, models: { [m]: { janus: entry } }, ...o });
const joint = (version, o = {}) => ({ jbm: jbm(version, { dir: version, ...o }), janusos: janusos(version, { dir: version, needs: undefined, ...o }) });
const APP = { version: '0.0.3', date: '2026-01-04', url: 'https://github.com/JanusOS-Project/Janus-App/releases/tag/v0.0.3' };
const index = (programs, o = {}) => readIndex(JSON.stringify({ format: 2, watches: { [m]: { name: 'HK10 Pro Max' } }, programs: { jbm: [], janusos: [], ...programs }, ...o }));

test('the list of both programs: each with its own releases, and the app', () => {
  const old = joint('0.0.1'), got = index({ jbm: [jbm('0.0.10', { pre: true }), jbm('0.0.9'), old.jbm], janusos: [janusos('0.0.2'), old.janusos] }, { app: APP });
  assert.deepEqual(Object.keys(got), ['jbm', 'janusos', 'app']);
  const of = (kind) => releasesWith(got, m, kind).map((r) => pathOf(r, m, kind));
  assert.deepEqual(of('stock'), ['jbm-0.0.10/a.zip', 'jbm-0.0.9/a.zip', '0.0.1/a.zip']);
  assert.deepEqual(of('jbm'), of('stock'));
  assert.deepEqual(of('janus'), ['janusos-0.0.2/a.zip', '0.0.1/a.zip']);
  assert.deepEqual(got.janusos[0], { version: '0.0.2', date: '2026-01-02', pre: false, changes: { en: ['one'], zh: ['一'] }, dir: 'janusos-0.0.2', needs: { jbm: '0.0.1' }, models: { [m]: { janus: entry } } });
  // What a JanusOS says of the setup helper it may go through; 0.0.1 says nothing, nor does a setup helper
  assert.deepEqual([...got.janusos, got.jbm[0]].map(needsJbm), ['0.0.1', null, null]);
  assert.deepEqual(got.app, APP);
  for (const kind of ['ram', 'constructor', undefined]) assert.deepEqual(releasesWith(got, m, kind), []);
  // Nothing known of the app is not that there is none; and what a later list may have besides stops nobody
  assert.equal(index({ jbm: [old.jbm] }).app, null);
  assert.deepEqual(index({ jbm: [jbm('0.0.2', { more: 1 })], fonts: 'x' }, { more: 1, app: { ...APP, more: 1 } }).app, APP);
});

test('a list of both programs that is not to be used', () => {
  const refused = (what, programs, o) => assert.throws(() => index(programs, o), (e) => e.reason === 'manifest-bad' && e.what === what, `${what}: ${JSON.stringify([programs, o])}`);
  const good = { jbm: [jbm('0.0.1')], janusos: [janusos('0.0.1')] };
  index(good);
  for (const s of ['', '<!doctype html>']) assert.throws(() => readIndex(s), { reason: 'manifest-bad', what: 'json' });
  for (const s of ['[]', 'null', JSON.stringify({ format: 1, releases: [release('0.0.1')] })]) assert.throws(() => readIndex(s), { reason: 'manifest-bad', what: 'format' });
  assert.throws(() => readReleases(JSON.stringify({ format: 2, programs: good })), { reason: 'manifest-bad', what: 'format' });
  for (const format of [1, 3, '2', undefined]) refused('format', good, { format });
  for (const programs of [undefined, null, []]) refused('programs', good, { programs });
  refused('releases', {});
  // Each program's list as strictly, and the one's fault is not hidden by the other's being good
  for (const [name, make] of Object.entries({ jbm, janusos })) {
    for (const none of [undefined, null, {}]) refused(name, { ...good, [name]: none });
    const bad = (what, ...all) => refused(`${name} ${what}`, { ...good, [name]: all });
    bad('0.0.1 twice', make('0.0.1'), make('0.0.1'));
    bad('0.0.1 twice', make('0.0.1'), joint('0.0.1')[name]);
    bad('0.0.10 order', make('0.0.9'), make('0.0.10'));
    bad('version', make('0.0.2'), make('../0.0.1'));
    bad('0.0.1 date', make('0.0.1', { date: 'today' }));
    bad('0.0.1 pre', make('0.0.1', { pre: undefined }));
    bad('0.0.1 changes', make('0.0.1', { changes: { en: ['a'] } }));
    bad(`0.0.1 ${m} stock`, make('0.0.1', { models: { [m]: { stock: { ...entry, file: '../a.zip' } } } }));
    // A directory beside the list, and nowhere else
    for (const dir of [undefined, null, '', '.', '..', '../x', 'a/b', '/a', 'https://x', 'a\\b', '.git']) bad('0.0.1 dir', make('0.0.1', { dir }));
    for (const needs of [null, [], {}, '0.0.1', { jbm: 1 }, { jbm: 'new' }]) bad('0.0.1 needs', make('0.0.1', { needs }));
  }
  for (const app of [[], 'x', { ...APP, version: 'new' }, { ...APP, date: undefined }, { ...APP, url: undefined }, { ...APP, url: 'javascript:alert(1)' }, { ...APP, url: 'http://x/' }]) refused('app', good, { app });
});

test('a watch the list of both programs has and the library does not know', () => {
  const got = index({ jbm: [jbm('0.0.3', { models: { hk11: helper } }), jbm('0.0.2', { models: { hk11: helper, [m]: helper } })], janusos: [janusos('0.0.2', { models: { hk11: { janus: entry } } })] });
  assert.deepEqual(got.jbm.map((r) => [r.version, Object.keys(r.models)]), [['0.0.2', [m]]]);
  assert.deepEqual(got.janusos, []);
  assert.equal(releaseFor(got, m, 'janus'), null);
  assert.equal(releaseFor(got, 'hk11', 'stock'), null);
});

describe('which release a package is from, of the list of both programs', () => {
  const pre = { pre: true }, other = { models: { hk10promaxplus: { janus: entry, ...helper } } }, old = joint('0.0.1');
  const LISTS = {
    usual: { jbm: [jbm('0.0.4', pre), jbm('0.0.2'), old.jbm], janusos: [janusos('0.0.5', pre), janusos('0.0.3'), janusos('0.0.2'), old.janusos] },
    old: { jbm: [old.jbm], janusos: [old.janusos] },
    pres: { jbm: [jbm('0.0.3', pre), jbm('0.0.2', pre)], janusos: [janusos('0.0.3', pre), janusos('0.0.2', pre)] },
    newer: { jbm: [jbm('0.0.9', other), old.jbm], janusos: [janusos('0.0.9', other), old.janusos] },
    alone: { jbm: [jbm('0.0.2')] },
  };
  const is = (list, version, janus, setup) => test(`${list}, ${version ? `${version} chosen` : 'none chosen'}: JanusOS ${janus}, the setup helper ${setup}`, () => {
    const from = (kind) => releaseFor(index(LISTS[list]), m, kind, version)?.dir ?? null;
    assert.deepEqual([from('janus'), from('stock'), from('jbm')], [janus, setup, setup]);
  });
  is('usual', null, 'janusos-0.0.3', 'jbm-0.0.2');
  // The number chosen is JanusOS's. It is nothing to the setup helper, also where that has one of the same
  is('usual', '0.0.2', 'janusos-0.0.2', 'jbm-0.0.2');
  is('usual', '0.0.1', '0.0.1', 'jbm-0.0.2');
  is('usual', '0.0.5', 'janusos-0.0.5', 'jbm-0.0.2');
  is('usual', '0.0.4', 'janusos-0.0.3', 'jbm-0.0.2');
  is('old', null, '0.0.1', '0.0.1');
  is('pres', null, 'janusos-0.0.3', 'jbm-0.0.3');
  is('pres', '0.0.2', 'janusos-0.0.2', 'jbm-0.0.3');
  is('newer', null, '0.0.1', '0.0.1');
  is('alone', null, null, 'jbm-0.0.2');
});

test('the numbers of versions', () => {
  assert.deepEqual(numberOf('JanusOS 0.0.1-1a2b3c4-dirty+trace'), [0, 0, 1]);
  assert.deepEqual(numberOf('0.10'), [0, 10, 0]);
  assert.equal(numberOf('unknown'), null);
  assert.equal(numberOf(undefined), null);
  const signs = [['0.0.2', '0.0.10'], ['0.1.0', '0.0.9'], ['1.0.0', '1.0.0']].map(([a, b]) => Math.sign(compareNumbers(numberOf(a), numberOf(b))));
  assert.deepEqual(signs, [-1, 1, 0]);
  const sorted = ['0.0.1-1a2b3c4', '0.0.1-2', '0.0.1', '0.0.2-1a2b3c4', '0.0.10', '0.1.0'];
  assert.deepEqual([...sorted].reverse().sort(compareVersions), sorted);
});

// ---- fetched

/*
 * GitHub as far as fetch.mjs sees it: the API with a repository's releases, a page at a time, and at another address
 * their files. releases: { tag, dir (its files), draft, prerelease }; asked, each request as [path, its token]
 */
async function github(t, releases, { fails = () => null } = {}) {
  const asked = [], listen = (answer) => new Promise((yes) => {
    const server = createServer((q, r) => {
      asked.push([q.url, q.headers.authorization ?? null]);
      const status = fails(q.url, asked.filter(([u]) => u === q.url).length);
      const data = status ? null : answer(new URL(q.url, 'http://x'));
      r.writeHead(status ?? (data ? 200 : 404)).end(data);
    }).listen(0, '127.0.0.1', () => yes(`http://127.0.0.1:${server.address().port}`));
    t.after(() => { server.close(); server.closeAllConnections(); });
  });
  const to = await listen(({ pathname }) => {
    const [, tag, name] = pathname.split('/'), r = releases.find((x) => x.tag === tag);
    return r && existsSync(join(r.dir, name)) ? readFileSync(join(r.dir, name)) : null;
  });
  const api = await listen(({ pathname, searchParams: s }) => {
    if (pathname !== '/repos/a/b/releases') return null;
    const n = Number(s.get('per_page')), from = (Number(s.get('page')) - 1) * n;
    return JSON.stringify(releases.slice(from, from + n).map(({ tag, dir, draft = false, prerelease = false }) => ({ tag_name: tag, draft, prerelease,
      assets: (dir ? readdirSync(dir) : ['janus.zip']).map((name) => ({ name, browser_download_url: `${to}/${tag}/${name}` })) })));
  });
  return { asked, api: `${api}/repos/a/b` };
}

test('fetched from GitHub: each public release that says what it is, and listed', async (t) => {
  const { api, asked } = await github(t, [
    { tag: 'v0.0.4', dir: made({ version: '0.0.4' }), draft: true },
    { tag: 'v0.0.1', dir: made({ version: '0.0.1', watches: PLUS }) },
    { tag: 'v0.0.3', dir: made({ version: '0.0.3' }), prerelease: true },
    { tag: 'v0.0.2', dir: made({ version: '0.0.2' }) },
    { tag: 'v0.0.5', dir: made({ version: '0.0.5', watches: ['hk10ultra'] }) },
    { tag: 'first', dir: null }, { tag: 'v0.0.0', dir: null },
  ]);
  const said = [], to = place();
  assert.deepEqual(await fetchReleases(to, { api, token: 'secret', log: (line) => said.push(line) }), ['0.0.3', '0.0.2', '0.0.1']);
  assert.deepEqual(said, ['first: left out, it has no release.json', 'v0.0.0: left out, it has no release.json', 'v0.0.5: left out, it is for no watch known here']);
  assert.deepEqual(readdirSync(join(to, '0.0.3')).sort(), [...files('0.0.3'), 'SHA256SUMS', 'pre-release', 'release.json'].sort());
  assert.deepEqual(readdirSync(join(to, '0.0.1')).sort(), [...files('0.0.1', PLUS), 'SHA256SUMS', 'release.json'].sort());
  // The token is the API's alone
  assert.deepEqual([...new Set(asked.map(([url, token]) => `${url.startsWith('/repos/')} ${token}`))].sort(), ['false null', 'true Bearer secret']);
  assert.deepEqual(listOf(await good(to)).map((r) => [r.version, r.pre]), [['0.0.3', true], ['0.0.2', false], ['0.0.1', false]]);
  await assert.rejects(fetchReleases(to, { api, log: quiet }), /is there already/);
});

test('fetched from GitHub: page after page, and no more than the newest by number', async (t) => {
  const small = { program: 2000, sys: 2048, watches: PLUS }, dirs = {};
  // As they were made, which is not as they are numbered: the newest number is on the second page
  const tags = Array.from({ length: 130 }, (_, i) => `v0.${i % 2}.${i}`);
  const releases = tags.map((tag) => ({ tag, get dir() { return (dirs[tag] ??= made({ ...small, version: tag.slice(1) })); } }));
  const { api, asked } = await github(t, releases);
  const came = await fetchReleases(place(), { api, log: quiet });
  assert.equal(came.length, MOST);
  assert.deepEqual(came, Array.from({ length: MOST }, (_, i) => `0.1.${129 - 2 * i}`));
  assert.deepEqual(asked.filter(([url]) => url.startsWith('/repos/')).map(([url, token]) => [new URL(url, 'http://x').searchParams.get('page'), token]), [['1', null], ['2', null]]);
});

describe('nothing is fetched', () => {
  const stops = (name, change, says, o = {}) => test(name, async (t) => {
    const dir = made({ version: '0.0.2' }), r = { tag: 'v0.0.2', dir }, other = { tag: 'v0.0.1', dir: made() };
    change(dir, r, other);
    const { api } = await github(t, [r, other], o);
    await assert.rejects(fetchReleases(place(), { api, log: quiet }), says);
  });
  stops('of a release that is another than its tag', (d, r) => { r.tag = 'v0.0.3'; }, /v0\.0\.3: its release\.json says that it is 0\.0\.2/);
  stops('of a tag that is no version', (d, r) => { r.tag = 'nightly'; }, /nightly: the tag is not of the form/);
  stops('without a file', (d) => { rmSync(join(d, 'NOTICE')); }, /v0\.0\.2: NOTICE is not among its files/);
  stops('of a file changed after its sum', (d) => { writeFileSync(join(d, 'NOTICE'), 'other'); }, /v0\.0\.2: NOTICE is not the file SHA256SUMS has the sum of/);
  stops('of a release.json the sums say nothing of', (d) => { rmSync(join(d, 'release.json')); writeSums(d); writeFileSync(join(d, 'release.json'), '{}'); }, /SHA256SUMS says nothing of release\.json/);
  stops('of a release.json of another format', (d) => { aboutOf(d, { format: 2 }); }, /not of format 1/);
  stops('where none says what it is', (d, r, other) => { r.dir = null; other.dir = null; }, /no release with a release\.json is for a watch known here/);
  stops('where the API does not answer', () => {}, /the list of releases did not come .*403/, { fails: (url) => (url.startsWith('/repos/') ? 403 : null) });
  stops('of a file that does not come', () => {}, /v0\.0\.2: NOTICE did not come.*404/, { fails: (url) => (url.endsWith('NOTICE') ? 404 : null) });
});

test('a file that came only the second time', async (t) => {
  const { api } = await github(t, [{ tag: 'v0.0.1', dir: made() }], { fails: (url, n) => (url.endsWith('NOTICE') && n === 1 ? 502 : null) });
  assert.deepEqual(await fetchReleases(place(), { api, log: quiet }), ['0.0.1']);
});

test('taken from a directory, of one release or of several, and nothing asked of the network', async (t) => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('asked'); });
  const one = place();
  assert.deepEqual(await fetchReleases(one, { from: made(), log: quiet }), ['0.0.1']);
  assert.deepEqual(listOf(await good(one)).map((r) => r.version), ['0.0.1']);
  const to = place();
  await fetchReleases(to, { from: several({ a: { version: '0.0.1' }, b: { version: '0.0.2-1a2b3c4', pre: true } }), log: quiet });
  assert.deepEqual(listOf(await good(to)).map((r) => [r.version, r.pre]), [['0.0.2-1a2b3c4', true], ['0.0.1', false]]);
  await assert.rejects(fetchReleases(place(), { from: several({ a: {}, b: {} }), log: quiet }), /there is another 0\.0\.1/);
});

test('the site: the page, the library, the listed packages, and no others', async () => {
  const root = place(), to = join(tmp, 'site');
  for (const n of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(ROOT, n), join(root, n), { recursive: true });
  assert.throws(() => makeSite(to, root), /there is no firmware/);
  await makeFirmware(several({ a: {}, b: { version: '0.0.2', watches: PLUS } }), join(root, 'firmware'), quiet);
  writeFileSync(join(root, 'firmware', '0.0.1', 'mine.zip'), 'mine');
  mkdirSync(join(root, 'firmware', '0.0.3'));
  makeSite(to, root);
  assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'firmware', 'index.html', 'lib', 'page']);
  assert.deepEqual(readdirSync(join(to, 'firmware')).sort(), ['0.0.1', '0.0.2', 'releases.json']);
  assert.deepEqual(readdirSync(join(to, 'firmware', '0.0.1')).sort(), files('0.0.1'));
  assert.deepEqual(readdirSync(join(to, 'firmware', '0.0.2')).sort(), files('0.0.2', PLUS));
  const one = join(root, 'firmware', '0.0.1', 'janus-hk10promax-v0.0.1.zip'), b = bytes(one);
  b[100] ^= 1;
  writeFileSync(one, b);
  assert.throws(() => makeSite(place(), root), /0\.0\.1\/janus-hk10promax-v0\.0\.1\.zip is not the file of its list/);
});
