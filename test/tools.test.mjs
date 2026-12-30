// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The lists that tools/ make of releases of JBM and of JanusOS, each by itself, beside 0.0.1, which had both in one: what is
 * listed, what is left out and said, and what stops it all and leaves what was there. manifest.test.mjs has the same of
 * the releases of both in one.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { inflateRawSync } from 'node:zlib';

import { needsJbm, openPackage, pathOf, readIndex, readReleases, releaseFor } from '../lib/manifest.js';
import { MOST, fetchReleases } from '../tools/fetch.mjs';
import { makeFirmware } from '../tools/firmware.mjs';
import { ROOT, packagesOf, sha256, warn } from '../tools/release.mjs';
import { makeSite } from '../tools/site.mjs';
import { github } from './github.mjs';
import { makeRelease, writeSums } from './made-release.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'webota-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
let count = 0;
const place = () => join(tmp, String(++count));
const PLUS = 'hk10promaxplus', SMALL = { program: 2000, sys: 2048, watches: [PLUS] };
const made = (o) => { const d = place(); makeRelease(d, { ...SMALL, ...o }); return d; };
// A release as GitHub has it, with the tag that its files are for
const at = (tag, o = {}) => { const [, of, version] = /^(?:(\w+)-)?v(.+)$/.exec(tag); return { tag, dir: made({ of, version, ...o }), prerelease: !!o.pre }; };
const read = (dir, name) => readFileSync(join(dir, name), 'utf8');
const quiet = () => {};
const aboutOf = (dir, change) => { const p = join(dir, 'about.json'); writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), ...change })); writeSums(dir); };

// From GitHub to the page's firmware/, as the workflow does it. to: one there already, or a new one
async function build(t, releases, { to = place(), log = quiet, ...o } = {}) {
  const from = place(), { api, appApi } = await github(t, releases, o);
  await fetchReleases(from, { api, appApi, log });
  await makeFirmware(from, to, log);
  return to;
}
const APPS = [{ tag: 'v0.0.2', at: '2026-01-03T04:05:06Z' }];
const OLD = at('v0.0.1'), JBM = at('jbm-v0.0.2', { date: '2026-02-01' }), JANUSOS = at('janusos-v0.0.3', { date: '2026-03-01', needs: { jbm: '0.0.2' }, changes: { en: ['three'], zh: ['三'] } });

test('0.0.1 alone: the list of before, byte for byte, and the new one with it in both programs', async (t) => {
  const to = await build(t, [OLD], { apps: APPS });
  const e = (file) => ({ file, size: readFileSync(join(OLD.dir, file)).length, sha256: sha256(readFileSync(join(OLD.dir, file))) });
  const stock = e(`jbm-${PLUS}-v0.0.1-install.zip`), jbm = e(`jbm-${PLUS}-v0.0.1-update.zip`), janus = e(`janus-${PLUS}-v0.0.1.zip`);
  const about = { version: '0.0.1', date: '2026-01-02', pre: false, changes: { en: ['one', 'two'], zh: ['一', '二'] } };
  // As the page that was out before 0.0.2 made it, and as those that are still open read it
  assert.equal(read(to, 'releases.json'), `${JSON.stringify({ format: 1, releases: [{ ...about, models: { [PLUS]: { stock, jbm, janus } } }] }, null, 2)}\n`);
  assert.equal(read(to, 'index.json'), `${JSON.stringify({ format: 2, watches: { [PLUS]: { name: 'HK10 Pro Max+' } },
    programs: { jbm: [{ ...about, dir: '0.0.1', models: { [PLUS]: { stock, jbm } } }], janusos: [{ ...about, dir: '0.0.1', models: { [PLUS]: { janus } } }] },
    app: { version: '0.0.2', date: '2026-01-03', url: 'https://github.com/JanusOS-Project/Janus-App/releases/tag/v0.0.2' } }, null, 2)}\n`);
  assert.deepEqual(readdirSync(to).sort(), ['0.0.1', 'index.json', 'releases.json']);
});

test('a release of the one program changes nothing of the other, nor the list of before', async (t) => {
  const was = await build(t, [OLD]), list = (dir) => readIndex(read(dir, 'index.json'));
  for (const [more, its, others] of [[JBM, 'jbm', 'janusos'], [JANUSOS, 'janusos', 'jbm']]) {
    const to = await build(t, [OLD, more]), dir = more.tag.replace('v', '');
    assert.deepEqual(list(to)[its].map((r) => r.dir), [dir, '0.0.1']);
    assert.deepEqual(list(to)[its][1], list(was)[its][0]);
    assert.deepEqual(list(to)[others], list(was)[others]);
    assert.equal(read(to, 'releases.json'), read(was, 'releases.json'));
    assert.deepEqual(readdirSync(to).sort(), ['0.0.1', dir, 'index.json', 'releases.json'].sort());
    // Its own packages, the licenses, and nothing else of it
    assert.deepEqual(readdirSync(join(to, dir)).sort(), its === 'jbm' ? ['NOTICE', `jbm-${PLUS}-v0.0.2-install.zip`, `jbm-${PLUS}-v0.0.2-update.zip`] : ['NOTICE', `janus-${PLUS}-v0.0.3.zip`]);
    for (const f of readdirSync(join(was, '0.0.1'))) assert.equal(read(to, `0.0.1/${f}`), read(was, `0.0.1/${f}`));
  }
});

test('both programs: each with its own number, what JanusOS needs, and the packages as listed', async (t) => {
  const to = await build(t, [JANUSOS, JBM, at('jbm-v0.0.3', { pre: true }), OLD, at('janusos-v0.0.2', { watches: ['hk10promax', PLUS] })]), index = readIndex(read(to, 'index.json'));
  assert.deepEqual(index.jbm.map((r) => [r.dir, r.version, r.date, r.pre, needsJbm(r)]), [['jbm-0.0.3', '0.0.3', '2026-01-02', true, null], ['jbm-0.0.2', '0.0.2', '2026-02-01', false, null], ['0.0.1', '0.0.1', '2026-01-02', false, null]]);
  assert.deepEqual(index.janusos.map((r) => [r.dir, r.version, r.date, r.pre, needsJbm(r)]), [['janusos-0.0.3', '0.0.3', '2026-03-01', false, '0.0.2'], ['janusos-0.0.2', '0.0.2', '2026-01-02', false, '0.0.1'], ['0.0.1', '0.0.1', '2026-01-02', false, null]]);
  assert.deepEqual(index.janusos[0].changes, { en: ['three'], zh: ['三'] });
  assert.deepEqual(JSON.parse(read(to, 'index.json')).watches, { hk10promax: { name: 'HK10 Pro Max' }, [PLUS]: { name: 'HK10 Pro Max+' } });
  assert.equal(index.app, null);
  for (const [kind, dir] of [['stock', 'jbm-0.0.2'], ['jbm', 'jbm-0.0.2'], ['janus', 'janusos-0.0.3']]) {
    const r = releaseFor(index, PLUS, kind);
    assert.equal(r.dir, dir);
    const p = await openPackage(r, PLUS, kind, new Uint8Array(readFileSync(join(to, pathOf(r, PLUS, kind)))), { crypto: webcrypto, inflate: inflateRawSync });
    assert.deepEqual([p.kind, p.version], [kind, r.version]);
  }
  // The list of before has 0.0.1 alone for ever
  assert.deepEqual(readReleases(read(to, 'releases.json')).map((r) => r.version), ['0.0.1']);
});

describe('left out and said, and the rest is made', () => {
  const leaves = (name, more, says) => test(name, async (t) => {
    const said = [], to = await build(t, [more(), JBM, JANUSOS, OLD], { log: (line) => said.push(line) }), index = readIndex(read(to, 'index.json'));
    assert.deepEqual([index.jbm, index.janusos].map((all) => all.map((r) => r.dir)), [['jbm-0.0.2', '0.0.1'], ['janusos-0.0.3', '0.0.1']]);
    assert.equal(said.length, 1);
    assert.match(said[0], says);
  });
  const format = (change) => { const r = at('janusos-v0.0.4'); aboutOf(r.dir, change); return r; };
  leaves('a tag with another program', () => ({ ...at('jbm-v0.0.4'), tag: 'fonts-v0.0.4' }), /^fonts-v0\.0\.4: left out, .*tag/);
  leaves('a tag that is no version', () => ({ ...at('jbm-v0.0.4'), tag: 'nightly' }), /^nightly: left out, .*tag/);
  leaves('a tag with more than a version', () => ({ ...at('jbm-v0.0.4'), tag: 'jbm-v0.0.4-rc1' }), /^jbm-v0\.0\.4-rc1: left out, .*tag/);
  leaves('a tag of one program without its about.json', () => { const r = at('jbm-v0.0.4'); rmSync(join(r.dir, 'about.json')); writeSums(r.dir); return r; }, /^jbm-v0\.0\.4: left out, it has no about\.json/);
  // The file of the one form does not stand in for that of the other
  leaves('a tag of one program with a release.json', () => ({ ...at('v0.0.4'), tag: 'jbm-v0.0.4' }), /^jbm-v0\.0\.4: left out, it has no about\.json/);
  leaves('a tag of both programs with an about.json', () => ({ ...at('jbm-v0.0.4'), tag: 'v0.0.4' }), /^v0\.0\.4: left out, it has no release\.json/);
  leaves('an about.json of a later format', () => format({ format: 3 }), /^janusos-v0\.0\.4: left out, .*format 3/);
  // Whatever else is new in it, its sums too
  leaves('an about.json of a later format, with nothing else as it is now', () => { const r = format({ format: 3, program: 'fonts', version: null, watches: {} }); writeFileSync(join(r.dir, 'SHA256SUMS'), '{}'); return r; }, /format 3/);
  leaves('a release for a watch that is not known here', () => at('jbm-v0.0.4', { watches: ['hk10ultra'] }), /^jbm-v0\.0\.4: left out, it is for no watch known here/);

  test('a key that is not known here changes nothing', async (t) => {
    const r = at('jbm-v0.0.2');
    aboutOf(r.dir, { later: { a: 1 } });
    const said = [], to = await build(t, [r], { log: (line) => said.push(line) });
    assert.deepEqual(said, []);
    assert.deepEqual(Object.keys(JSON.parse(read(to, 'index.json')).programs.jbm[0]), ['version', 'date', 'pre', 'changes', 'dir', 'models']);
  });

  test('at GitHub it is said on the run\'s page too, and nothing in it is taken for a command', (t) => {
    const lines = [], was = process.env.GITHUB_ACTIONS;
    t.mock.method(console, 'log', (line) => lines.push(line));
    t.after(() => { if (was === undefined) delete process.env.GITHUB_ACTIONS; else process.env.GITHUB_ACTIONS = was; });
    delete process.env.GITHUB_ACTIONS;
    warn('a: left out');
    assert.deepEqual(lines.splice(0), ['a: left out']);
    process.env.GITHUB_ACTIONS = 'true';
    warn('a: 5% left\r\n::error::out');
    assert.deepEqual(lines.splice(0), ['a: 5% left ::error::out', '::warning::a: 5%25 left ::error::out']);
  });
});

describe('it stops, and what was there stays', () => {
  const stops = (name, change, says) => test(name, async (t) => {
    const jbm = at('jbm-v0.0.2'), janusos = at('janusos-v0.0.2'), all = { jbm, janusos, old: OLD };
    const to = await build(t, [OLD]), was = read(to, 'index.json');
    const more = change(all) ?? [];
    await assert.rejects(build(t, [jbm, janusos, OLD, ...more], { to }), says);
    assert.equal(read(to, 'index.json'), was);
    assert.deepEqual(readdirSync(to).sort(), ['0.0.1', 'index.json', 'releases.json']);
    assert.deepEqual(readdirSync(tmp).filter((f) => f.startsWith(`${to.slice(tmp.length + 1)}.`)), []);
  });
  const file = `janus-${PLUS}-v0.0.2.zip`;
  stops('a file changed after its sum', ({ janusos: { dir } }) => { const b = readFileSync(join(dir, file)); b[b.length >> 1] ^= 1; writeFileSync(join(dir, file), b); }, /janusos-v0\.0\.2: janus-.* is not the file SHA256SUMS has the sum of/);
  stops('an about.json changed after its sum', ({ jbm: { dir } }) => writeFileSync(join(dir, 'about.json'), read(dir, 'about.json').replace('one', 'two')), /about\.json is not the file/);
  stops('a file that is missing', ({ janusos: { dir } }) => { rmSync(join(dir, file)); }, /janusos-v0\.0\.2: janus-.* is not among its files/);
  stops('the licenses that are missing', ({ jbm: { dir } }) => { rmSync(join(dir, 'NOTICE')); writeSums(dir); }, /jbm-v0\.0\.2: NOTICE is not among its files/);
  stops('the sums that are missing', ({ jbm: { dir } }) => { rmSync(join(dir, 'SHA256SUMS')); }, /jbm-v0\.0\.2: SHA256SUMS is not among its files/);
  stops('a version other than the tag\'s', ({ jbm }) => { jbm.tag = 'jbm-v0.0.3'; }, /jbm-v0\.0\.3: its about\.json says that it is jbm 0\.0\.2/);
  stops('a program other than the tag\'s', ({ jbm }) => { jbm.tag = 'janusos-v0.0.9'; aboutOf(jbm.dir, { version: '0.0.9' }); }, /janusos-v0\.0\.9: its about\.json says that it is jbm 0\.0\.9/);
  stops('a package of another version', ({ janusos: { dir } }) => { cpSync(join(made({ of: 'janusos', version: '0.0.9' }), `janus-${PLUS}-v0.0.9.zip`), join(dir, file)); writeSums(dir); }, /the program in it is 0\.0\.9, not 0\.0\.2/);
  stops('a package of the other program', ({ janusos, jbm }) => { cpSync(join(jbm.dir, `jbm-${PLUS}-v0.0.2-update.zip`), join(janusos.dir, file)); writeSums(janusos.dir); }, /package-kind/);
  for (const [what, change, says, of = 'janusos'] of [['no program', { program: undefined }, /the program is neither/], ['a program there is not', { program: 'fonts' }, /the program is neither/],
    ['a program that is a name of the language', { program: 'constructor' }, /the program is neither/], ['no needs, of JanusOS', { needs: undefined }, /what it needs of JBM/],
    ['needs without JBM', { needs: {} }, /what it needs of JBM/], ['needs of no version', { needs: { jbm: 'new' } }, /what it needs of JBM/], ['needs, of JBM', { needs: { jbm: '0.0.1' } }, /JBM needs nothing/, 'jbm'],
    ['needs of nothing, of JBM', { needs: null }, /JBM needs nothing/, 'jbm'], ['news of another number in one language', { changes: { en: ['a', 'b'], zh: ['c'] } }, /not the same in both/], ['no news', { changes: { en: [], zh: [] } }, /not the same in both/],
    ['news that are no text', { changes: { en: [1], zh: [2] } }, /changes/], ['no version', { version: 'new' }, /not one like 0\.0\.1/], ['no watch', { watches: [] }, /for no watch/], ['no date', { date: 'today' }, /date/],
    ['format 1', { format: 1 }, /not of format 2/], ['no format', { format: undefined }, /not of format 2/], ['a format that is no number', { format: '3' }, /not of format 2/]]) {
    stops(`an about.json with ${what}`, (all) => aboutOf(all[of].dir, change), says);
  }
  stops('an about.json that is none', ({ jbm: { dir } }) => { writeFileSync(join(dir, 'about.json'), 'x'); writeSums(dir); }, /not JSON/);
  stops('0.0.1 of one program beside that of both', () => [at('jbm-v0.0.1')], /there is another 0\.0\.1/);
  stops('and of the other program', () => [at('janusos-v0.0.1')], /there is another 0\.0\.1/);
  stops('two of one number', () => [at('jbm-v0.0.02')], /there is another 0\.0\.0?2/);

  // The same where nothing was fetched
  for (const [name, dirs, says] of [['two of one version', { a: { of: 'jbm' }, b: { of: 'jbm' } }, /jbm 0\.0\.1 twice/], ['one of both and one of a program', { a: {}, b: { of: 'janusos' } }, /janusos 0\.0\.1 twice/]]) {
    test(`${name}, in a directory`, async () => {
      const from = place(), to = place();
      for (const [d, o] of Object.entries(dirs)) makeRelease(join(from, d), { ...SMALL, ...o });
      await assert.rejects(makeFirmware(from, to, quiet), says);
      assert.equal(existsSync(to), false);
      await assert.rejects(fetchReleases(place(), { from, log: quiet }), /there is another 0\.0\.1/);
    });
  }
  test('a directory with both an about.json and a release.json', async () => {
    const from = made({ of: 'jbm' });
    writeFileSync(join(from, 'release.json'), '{}');
    await assert.rejects(makeFirmware(from, place(), quiet), /both an about\.json and a release\.json/);
  });
});

test('no more than the newest of each program, and 0.0.1 for ever', async (t) => {
  const dirs = {}, lazy = (tag) => ({ tag, get dir() { return (dirs[tag] ??= at(tag).dir); } });
  // Many of the one push nothing of the other out, and are on the second page of the API's. One older than 0.0.1 does not
  // come in again behind it
  const jbm = Array.from({ length: 120 }, (_, i) => lazy(`jbm-v0.1.${i}`)), janusos = [lazy('janusos-v0.0.2'), lazy('janusos-v0.0.3')];
  const { api, appApi, asked } = await github(t, [...janusos, OLD, lazy('jbm-v0.0.0'), ...jbm]), came = await fetchReleases(place(), { api, appApi, log: quiet });
  assert.deepEqual(came, [...Array.from({ length: MOST }, (_, i) => `jbm-0.1.${119 - i}`), 'janusos-0.0.3', 'janusos-0.0.2', '0.0.1']);
  assert.deepEqual([...new Set(asked.map(([url]) => url.split('/')[1]).filter((tag) => tag.startsWith('jbm-')))].length, MOST);
});

describe('the newest phone app', () => {
  const app = async (t, o) => readIndex(read(await build(t, [OLD], o), 'index.json')).app;
  const url = (tag) => `https://github.com/JanusOS-Project/Janus-App/releases/tag/${tag}`;

  test('by its number, and none that is a draft or still to be tried', async (t) => {
    const all = [{ tag: 'v0.0.9', at: '2026-01-01T23:59:59Z' }, { tag: 'v0.0.10', at: '2026-01-02T00:00:00Z' }, { tag: 'v0.0.11', at: '2026-01-05T00:00:00Z', prerelease: true }, { tag: 'v0.0.12', at: null, draft: true },
      { tag: 'v0.0.2', at: '2026-01-06T00:00:00Z' }, { tag: 'nightly', at: '2026-01-07T00:00:00Z' }];
    assert.deepEqual(await app(t, { apps: all }), { version: '0.0.10', date: '2026-01-02', url: url('v0.0.10') });
    assert.equal(await app(t, { apps: all.slice(2, 4) }), null);
    assert.equal(await app(t, { apps: [] }), null);
  });

  test('GitHub does not say it: it stops', async (t) => {
    const to = await build(t, [OLD]), was = read(to, 'index.json');
    await assert.rejects(build(t, [OLD, JBM], { to, apps: APPS, fails: (path) => (path.startsWith('/repos/a/app/') ? 403 : null) }), /the list of the app's releases did not come .*403/);
    assert.equal(read(to, 'index.json'), was);
  });

  test('of a directory: from app.json there, or left out, and nothing asked of the network', async (t) => {
    t.mock.method(globalThis, 'fetch', () => { throw new Error('asked'); });
    const from = place(), says = { version: '0.0.7', date: '2026-01-07', url: url('v0.0.7') };
    const make = async () => { const got = place(), to = place(); await fetchReleases(got, { from, log: quiet }); await makeFirmware(got, to, quiet); return JSON.parse(read(to, 'index.json')); };
    makeRelease(join(from, 'a'), { ...SMALL, of: 'jbm' });
    assert.equal('app' in await make(), false);
    writeFileSync(join(from, 'app.json'), JSON.stringify(says));
    assert.deepEqual((await make()).app, says);
    writeFileSync(join(from, 'app.json'), 'x');
    await assert.rejects(make(), /app\.json is not JSON/);
    writeFileSync(join(from, 'app.json'), JSON.stringify({ ...says, url: 'javascript:alert(1)' }));
    await assert.rejects(make(), /not to be used: app/);
  });
});

test('the site has the packages of both lists, each once held against its sum', async (t) => {
  const root = place(), to = place();
  for (const n of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(ROOT, n), join(root, n), { recursive: true });
  const firmware = await build(t, [OLD, JBM, JANUSOS], { to: join(root, 'firmware'), apps: APPS });
  writeFileSync(join(firmware, 'jbm-0.0.2', 'mine.zip'), 'mine');
  makeSite(to, root);
  const of = (dir, about) => ['NOTICE', ...packagesOf({ ...about, watches: [PLUS] }).map((p) => p.file)].map((f) => join(dir, f));
  assert.deepEqual(readdirSync(join(to, 'firmware'), { recursive: true }).filter((f) => /\w\/|json/.test(f)).sort(),
    [...of('0.0.1', { version: '0.0.1' }), ...of('jbm-0.0.2', { program: 'jbm', version: '0.0.2' }), ...of('janusos-0.0.3', { program: 'janusos', version: '0.0.3' }), 'index.json', 'releases.json'].sort());
  for (const name of ['index.json', 'releases.json']) assert.equal(read(join(to, 'firmware'), name), read(firmware, name));
  // The one for this page, and the one for a page from before
  for (const name of ['index.json', 'releases.json']) {
    const was = readFileSync(join(firmware, name));
    rmSync(join(firmware, name));
    assert.throws(() => makeSite(place(), root), new RegExp(`there is no firmware/${name.replace('.', '\\.')}`));
    writeFileSync(join(firmware, name), was);
  }
  for (const file of [`jbm-0.0.2/jbm-${PLUS}-v0.0.2-update.zip`, `janusos-0.0.3/janus-${PLUS}-v0.0.3.zip`, `0.0.1/janus-${PLUS}-v0.0.1.zip`]) {
    const was = readFileSync(join(firmware, file));
    writeFileSync(join(firmware, file), Buffer.concat([was.subarray(0, 9), Buffer.from([was[9] ^ 1]), was.subarray(10)]));
    assert.throws(() => makeSite(place(), root), new RegExp(`${file.replaceAll('.', '\\.')} is not the file of its list`));
    writeFileSync(join(firmware, file), was);
  }
});

test('ci.sh site makes all of it of a directory', () => {
  const from = place(), tree = place();
  for (const [d, o] of Object.entries({ a: {}, b: { of: 'jbm', version: '0.0.2' }, c: { of: 'janusos', version: '0.0.2' } })) makeRelease(join(from, d), { ...SMALL, ...o });
  for (const n of ['index.html', 'LICENSE', 'page', 'lib', 'tools', '.github']) cpSync(join(ROOT, n), join(tree, n), { recursive: true });
  const said = execFileSync(join(tree, '.github/ci.sh'), ['site'], { encoding: 'utf8', env: { ...process.env, JANUS_RELEASE: from, GITHUB_ACTIONS: '' } });
  assert.match(said, /jbm 0\.0\.2/);
  const index = readIndex(read(join(tree, 'out/site/firmware'), 'index.json'));
  assert.deepEqual([index.jbm, index.janusos].map((all) => all.map((r) => r.dir)), [['jbm-0.0.2', '0.0.1'], ['janusos-0.0.2', '0.0.1']]);
});
