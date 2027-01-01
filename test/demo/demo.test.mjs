// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What of the demo can be seen without a browser: that its page is the page, that its tables and words are whole,
 * that its packages are packages, and that it is not given out with the site. ../chrome/demo.mjs goes through it.
 */
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import test, { after } from 'node:test';
import { inflateRawSync } from 'node:zlib';

import { packageKind } from '../../lib/kind.js';
import { compareNumbers, numberOf, openPackage, pathOf, readIndex } from '../../lib/manifest.js';
import { readPackage } from '../../lib/package.js';
import { WATCHES } from '../../lib/watches.js';
import { SCREENS } from '../../page/view.js';
import { makeFirmware } from '../../tools/firmware.mjs';
import { ROOT } from '../../tools/release.mjs';
import { makeSite } from '../../tools/site.mjs';
import { makeRelease } from '../made-release.mjs';
import { LISTS, NEWEST, RELEASES } from '../releases.mjs';
import { DemoClock } from './clock.mjs';
import * as shim from './crypto/node.mjs';
import { madeFiles, madeFirmware } from './packages.mjs';
import { AUTO, EVENTS, JUMPS, NEXT, STATES } from './states.mjs';
import { WORDS, words } from './texts.mjs';
import { DemoWatch } from './watch.mjs';

const DEMO = join(ROOT, 'test', 'demo');
const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const policy = (html) => /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];

const FILES = madeFiles(madeFirmware(LISTS));

const tmp = mkdtempSync(join(tmpdir(), 'webota-demo-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

test('the page in the frame is page/index.html, but for where it is and what is loaded first', () => {
  const added = ['<base href="../../page/">', '<script type="module" src="../test/demo/boot.mjs"></script>'];
  const page = read('page', 'index.html').split('\n'), at = page.indexOf('<meta charset="utf-8">') + 1;
  assert.ok(at > 0);
  assert.equal(read('test', 'demo', 'page.html'), page.toSpliced(at, 0, ...added).join('\n'));
});

test('the panel\'s policy is the page\'s, with its frame and its one import map', () => {
  const html = read('test', 'demo', 'index.html'), inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([^]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(inline.length, 1);
  const hash = createHash('sha256').update(inline[0]).digest('base64');
  assert.equal(policy(html), policy(read('page', 'index.html')).replace("script-src 'self'", `script-src 'self' 'sha256-${hash}'`).replace('base-uri', "frame-src 'self'; base-uri"));
  assert.deepEqual(Object.keys(JSON.parse(inline[0]).imports), ['node:crypto']);
});

// The made-up watch is the tests' and changes with them: what it takes from node next has to be made here too
test('all that the demo loads is a file, or node:crypto as far as it is made here', () => {
  const seen = new Set(), todo = ['main.mjs', 'boot.mjs'].map((f) => join(DEMO, f));
  for (const file of todo) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, names, from] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s(?:([^;'"]*?)\sfrom\s)?['"]([^'"]+)['"]/gm)) {
      if (from.startsWith('.')) todo.push(resolve(dirname(file), from));
      else {
        assert.equal(from, 'node:crypto', relative(ROOT, file));
        for (const name of /\{(.*)\}/s.exec(names)?.[1].split(',').map((n) => n.trim().split(' ')[0]).filter(Boolean) ?? []) assert.ok(name in shim, `${name} in ${relative(ROOT, file)}`);
      }
    }
  }
  assert.ok(seen.has(join(ROOT, 'test', 'fakewatch.mjs')) && seen.has(join(ROOT, 'test', 'watch-session.mjs')));
});

test('the panel\'s words: the same in both languages, and one for each entry of the tables', () => {
  const names = Object.keys(WORDS.en).sort(), values = (s) => [...s.matchAll(/\{\w+\}/g)].map(String).sort();
  assert.deepEqual(Object.keys(WORDS.zh).sort(), names);
  for (const n of names) assert.deepEqual(values(WORDS.zh[n]), values(WORDS.en[n]), n);
  const t = words('en');
  const wanted = [...Object.keys(STATES).map((s) => `state.${s}`), ...Object.keys(JUMPS).map((s) => `to.${s}`), ...[...Object.keys(AUTO), 'rest'].map((w) => `way.${w}`),
    ...Object.entries(EVENTS).flatMap(([e, { on }]) => [`event.${e}`, ...(on ? [`event.${e}.on`] : [])]), ...Object.keys(FILES).map((f) => `file.${f}`)];
  assert.deepEqual(wanted.filter((n) => !t.has(n)), []);
});

test('each of the page\'s screens has a way to it', () => {
  assert.deepEqual(Object.keys(JUMPS).sort(), Object.keys(SCREENS).sort());
  for (const [to, { way, state = 'auto', at = {}, press = {}, file }] of Object.entries(JUMPS)) {
    assert.ok(Object.hasOwn(STATES, state), to);
    // On that of RAM alone a file is picked, whichever of the watches it is
    assert.equal(!!file, way === 'ram', to);
    for (const { key: model } of WATCHES) assert.ok(!file || FILES[file(model)], `${to}: ${model}`);
    for (const screen of [...Object.keys(at), ...Object.keys(press)]) assert.ok(screen in SCREENS, `${to}: ${screen}`);
  }
  for (const screen of Object.keys(NEXT)) assert.ok(screen in SCREENS, screen);
  for (const state of Object.values(AUTO)) assert.ok(STATES[state], state);
});

test('a watch for each way that a version can stand to those in the list', () => {
  const versions = RELEASES.map((r) => r.version), has = (state) => STATES[state].janusVersion;
  const than = (state) => Math.sign(compareNumbers(numberOf(has(state)), numberOf(NEWEST.version)));
  assert.deepEqual(['oldest', 'older', 'newest', 'test', 'pre', 'newer'].map(than), [-1, -1, 0, 0, 1, 1]);
  assert.deepEqual(['oldest', 'older', 'newest', 'test', 'pre', 'newer'].map((s) => versions.includes(has(s))), [true, true, true, false, true, false]);
  assert.ok(RELEASES[0].pre && !NEWEST.pre && compareNumbers(numberOf(has('oldest')), numberOf(has('older'))) < 0);
});

test('a watch in each state is the same one after a reload of the demo', () => {
  for (const [state, is] of Object.entries(STATES)) {
    if (!is) continue;
    const make = (more) => new DemoWatch(new DemoClock(0, () => 1), more);
    // As demo.mjs has it: over the options of another state, where the state is auto
    const { w } = make({ ...STATES.older, kept: JSON.parse(JSON.stringify(make(is).keep())) });
    assert.deepEqual(Object.fromEntries(Object.keys(is).map((k) => [k, w[k]])), is, state);
  }
});

// By the number in it, which program it is, and what is there after it: one that ran on a watch with nothing installed too
test('a program in RAM: there over a reload of the demo, gone with a restart, and what is installed is back', async () => {
  for (const [state, after] of [['newest', 'janus'], ['kept', 'jbm'], ['noram', 'janus'], ['broken', 'jbm']]) {
    for (const program of ['JanusOS', null]) {
      const clock = new DemoClock(0, () => 1), inRam = { program, version: program && '0.0.3' };
      const { w: first } = new DemoWatch(clock, STATES[state]), before = new DemoWatch(clock, STATES[state]);
      Object.assign(before.w, { program: program ? 'janus' : 'jbm', inRam });
      const d = new DemoWatch(clock, { ...STATES.older, kept: JSON.parse(JSON.stringify(before.keep())) }), what = `${state}, ${program}`;
      assert.deepEqual([d.w.inRam, d.silent, d.up], [inRam, !program, !!program], what);
      EVENTS.restart.do({ watch: d });
      await clock.pass(5000);
      assert.deepEqual([d.w.program, d.w.inRam, d.silent, d.up, d.w.flash], [after, null, false, true, []], what);
      assert.deepEqual([d.w.janusVersion, d.w.installed], [first.janusVersion, first.installed], what);
    }
  }
  // Nothing in RAM: what runs, runs again
  const clock = new DemoClock(0, () => 1), d = new DemoWatch(clock, STATES.stock);
  EVENTS.restart.do({ watch: d });
  await clock.pass(5000);
  assert.deepEqual([d.w.program, d.up], ['stock', true]);
});

test('the files to pick: for RAM for each watch, one there that is none for it, for RAM for none, and one that is to be installed', async () => {
  const is = {};
  for (const [key, { name, bytes }] of Object.entries(FILES)) {
    const { kind, model, program, version } = packageKind(await readPackage(bytes, inflateRawSync));
    is[key] = [kind, model, program, version];
    assert.ok(name.endsWith('.zip') && bytes.length < 1024 * 1024, name);
  }
  // The one from RAM can be told from any that is installed by a state of the watch
  const { version } = RELEASES.find((r) => r.pre);
  assert.deepEqual(is, { 'ram-hk10promaxplus': ['ram', 'hk10promaxplus', 'janus', `${version}+ram`], 'ram-hk10promax': ['ram', 'hk10promax', 'janus', `${version}+ram`], 'ram-hk10ultra3': ['ram', 'hk10ultra3', 'janus', `${version}+ram`],
    'ram-changes': ['ram', 'hk10promaxplus', 'janus', version], 'ram-none': ['ram', null, null, null], janus: ['janus', 'hk10promaxplus', 'janus', NEWEST.version] });
  assert.notEqual(STATES[AUTO.ram].janusVersion, version);
});

test('the made-up firmware: a list the page takes, and packages it takes, with nothing in them', async () => {
  const every = (all) => all.map((r) => ({ ...r, watches: WATCHES.map((w) => w.key) })), all = { jbm: every(LISTS.jbm), janusos: every(LISTS.janusos) }, files = madeFirmware(all);
  const { app, ...lists } = readIndex(new TextDecoder().decode(files['index.json']));
  assert.equal(app, null);
  for (const [name, releases] of Object.entries(lists)) assert.deepEqual(releases.map(({ models, dir, ...r }) => ({ ...r, watches: Object.keys(models), ...(dir === r.version && { joint: true }) })), all[name]);
  for (const r of [...lists.jbm, ...lists.janusos]) {
    for (const [model, kinds] of Object.entries(r.models)) {
      for (const kind of Object.keys(kinds)) {
        const file = files[pathOf(r, model, kind)], p = await openPackage(r, model, kind, file, { crypto: webcrypto, inflate: inflateRawSync });
        assert.deepEqual([p.kind, p.model, p.version], [kind, model, r.version]);
        // A real one is several times as large: none got in here
        assert.ok(file.length < 1024 * 1024, pathOf(r, model, kind));
      }
    }
  }
});

test('the site is given out without the demo, and nothing in it knows of one', async () => {
  const root = join(tmp, 'root'), to = join(tmp, 'site');
  for (const n of ['index.html', 'LICENSE', 'page', 'lib', 'test/demo']) cpSync(join(ROOT, n), join(root, n), { recursive: true });
  makeRelease(join(tmp, 'releases', '0.0.1'));
  await makeFirmware(join(tmp, 'releases'), join(root, 'firmware'));
  makeSite(to, root);
  assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'firmware', 'index.html', 'lib', 'page']);
  for (const f of readdirSync(to, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !/\.(js|html|css)$/.test(f.name)) continue;
    assert.ok(!readFileSync(join(f.parentPath, f.name), 'utf8').includes('test/demo'), f.name);
  }
});
