// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's texts: the same in both languages, each of them used, each there that is asked for, and
 * something to say to every reason the library can give.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { BackupReceiver, PAGE_HEAD } from '../lib/backup.js';
import { SCREEN } from '../lib/remote.js';
import { REASONS } from '../lib/reasons.js';
import { firstLanguage, texts } from '../page/texts.js';
import en from '../page/texts/en.js';
import zh from '../page/texts/zh.js';
import { TROUBLES, detailOf, troubleOf } from '../page/troubles.js';
import { SCREENS, view } from '../page/view.js';

const PAGE = new URL('../page/', import.meta.url);
const values = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('both languages have the same texts, with the same values', () => {
  assert.deepEqual(Object.keys(en), Object.keys(zh));
  for (const k of Object.keys(en)) {
    assert.deepEqual(values(en[k]), values(zh[k]), k);
    for (const s of [en[k], zh[k]]) {
      assert.ok(s, `${k} is empty`);
      assert.equal(s.trim(), k.startsWith('compare.') ? s.trim() : s, k);
      assert.equal((s.match(/\*\*/g) ?? []).length % 2, 0, k);
    }
  }
});

test('each is in its own language', () => {
  // The names of the setup helper's own buttons stay English
  for (const k of Object.keys(en)) assert.equal(/[\u3000-\u9fff\uff00-\uffef]/.test(en[k]), false, `${k}: ${en[k]}`);
  const same = Object.keys(en).filter((k) => en[k] === zh[k]);
  assert.deepEqual(same, []);
});

// Each screen with all that it can differ by, seen by a t that notes what it is asked for
const v = { screen: SCREEN.MENU, battery: 60, charging: true, why: '', canBoot: false, installed: false, takenOver: false };
const LOOKS = {
  unsupported: [{}, { copied: true }],
  start: [{ own: {} }, { own: {}, none: true, watches: ['hk10promaxplus'] }, { own: { file: { kind: 'janus', program: 'janus', version: '1', model: 'hk10promax' } } }, { own: { file: { kind: 'stock', program: 'jbm', version: null, model: 'hk10promax' } } }, { own: { why: { reason: 'not-a-zip' } } }],
  before: [{ ticked: false }, { ticked: true, stock: true }],
  connect1: [{ notice: 'connect-failed' }, { notice: 'lost-helper', busy: true }],
  helper: [{ percent: 3, left: 20 }, { percent: 90, left: 0, restarts: true }],
  connect2: [{ notice: 'number-needed' }],
  compare: [{ number: { digits: '012345' }, helper: true, seconds: 29 }, { number: { digits: '012345' }, helper: false, seconds: 3 }],
  backup: [{ menu: true, can: true, view: v, plain: true }, { menu: false, can: false, view: { ...v, noBackup: true } }],
  'backup-run': [{ percent: 10, left: 1000 }, { percent: 99, left: 5 }],
  install: [0, 1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 185 - 50 * part, version: '0.0.1' })),
  'up-progress': [0, 1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 60, version: '0.0.1' })),
  'fix-install': [1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 60, version: '0.0.1' })),
  done: [{ version: '0.0.1' }], 'up-done': [{ version: '0.0.1' }], 'fix-done': [{ version: '0.0.1' }],
  'up-connect': [{}],
  'up-info': [{ has: '0.0.1-1a2b3c4', version: '0.0.1', changes: { en: ['a'], zh: ['b'] }, plain: true }, { has: null, version: '0.0.1', own: true }, { has: '0.0.1', own: true, version: null }],
  'up-latest': [{ has: '0.0.1', version: '0.0.1' }, { has: '0.0.2', newer: true, version: '0.0.1' }],
  'fix-nostart': [{}], 'fix-connect': [{}],
  't-refused': [{ way: 'first' }, { way: 'up' }, { way: 'fix', over: true }],
  't-wait': [{ seconds: 500 }, { seconds: 5 }, { seconds: 0 }],
  't-again': [{ program: 'jbm' }, { program: 'janus', started: true }],
  't-lost': [{ idle: true, way: 'up' }, { idle: true, way: 'up', long: true }, { idle: false }, { idle: false, long: true }],
  't-battery': ['battery-low', 'charger', 'battery-unknown'].map((reason) => ({ wait: { reason }, battery: reason === 'battery-unknown' ? null : 38, least: 50 })),
  't-model': [{ found: 'hk10promaxplus', called: 'HK10 PRO MAX+' }, { found: 'hk10promaxplus', view: v }, { found: null, called: 'HK10 ULTRA', watches: ['hk10promax', 'hk10promaxplus'] }, { found: null, watches: ['hk10promaxplus'] }],
  't-notfound': [{}],
  't-failed': REASONS.flatMap((reason) => [{ why: { reason }, want: 'install', over: true }, { why: { reason }, want: 'install', over: true, view: v }, { why: { reason }, backup: true, want: 'backup' }]),
};
const WAY = { start: null, unsupported: null, connect1: 'first', helper: 'first', connect2: 'first', before: 'first', backup: 'first', 'backup-run': 'first', install: 'first', done: 'first' };

test('every text is used, and each that is used is there', () => {
  const used = new Set();
  const spy = (lang) => {
    const t = texts(lang), f = (n, x) => { used.add(n); return t(n, x); };
    return Object.assign(f, { plain: (n, x) => { used.add(n); return t.plain(n, x); }, lang });
  };
  assert.deepEqual(Object.keys(LOOKS).sort(), Object.keys(SCREENS).sort());
  for (const [name, looks] of Object.entries(LOOKS)) {
    for (const look of looks) {
      const way = look.way ?? (name in WAY ? WAY[name] : name.startsWith('fix') ? 'fix' : 'up');
      for (const lang of ['en', 'zh']) view({ name, way, step: way === 'first' ? 5 : 1, model: 'hk10promax', alert: name.startsWith('t-'), view: null, ...look }, spy(lang));
    }
  }
  for (const way of ['first', 'up', 'fix']) view({ name: 't-notfound', way, step: 0, model: 'hk10promax' }, spy('en'));
  assert.deepEqual(Object.keys(en).filter((k) => !used.has(k)), []);
});

// What a screen says, as somebody reads it
const words = (x) => (x == null || typeof x === 'boolean' ? '' : Array.isArray(x) ? x.map(words).join(' ') : typeof x === 'object' ? words(x.children) : String(x));
const said = (lang, s) => words(view({ step: 1, model: 'hk10promaxplus', view: null, ...s }, texts(lang)).content);

test('a backup: as large as the file there is of the chip, and no time promised that the radio may not keep', () => {
  // The chip of the watch there is a release for
  const g = { pageSize: 2048, spareSize: 128, pagesPerBlock: 64, blocks: 2048 }, b = new BackupReceiver({}, {});
  b.geometry = { ...g, id: new Uint8Array(3) };
  const size = b.head().length + b.total * (PAGE_HEAD + g.pageSize + g.spareSize);
  for (const [lang, x] of [['en', en], ['zh', zh]]) {
    const sizes = Object.entries(x).flatMap(([k, v]) => [...String(v).matchAll(/(\d+) MB/g)].map((m) => [k, Number(m[1])]));
    assert.deepEqual(sizes.map(([k]) => k), ['backup.how.more', 'trouble.backup.lead'], lang);
    for (const [k, mb] of sizes) assert.ok(mb * 1e6 >= size && mb * 1e6 < size * 1.05, `${lang} ${k}: ${mb} MB of ${size}`);
  }
  assert.match(en['backup.go'], /over 30 min/);
  assert.match(zh['backup.go'], /半小时以上/);
});

test('how long it still takes, for each second: one minute is not "1 minutes"', () => {
  for (let s = 0; s <= 1500; s++) {
    const looks = [[{ name: 'install', way: 'first', percent: 40, part: 1, version: '0.0.1', left: s }, /about (\d+) minutes? left/, /大约还要 (\d+) 分钟/],
      [{ name: 'backup-run', way: 'first', percent: 40, left: s }, /about (\d+) minutes? left/, /大约还要 (\d+) 分钟/],
      [{ name: 't-wait', way: 'up', seconds: s }, /(\d+) minutes? to wait/, /还要等 (\d+) 分钟/]];
    for (const [look, ...reads] of looks) {
      ['en', 'zh'].forEach((lang, i) => {
        const w = said(lang, look), m = reads[i].exec(w);
        assert.doesNotMatch(w, /\b1 (minutes|seconds)\b|\b0 (minutes|分钟)|undefined|NaN/, `${look.name}, ${s} s`);
        // The minutes said are the ones there are, to the next half, or the full ones to be waited
        if (m) assert.ok(look.name === 't-wait' ? Number(m[1]) === Math.ceil(s / 60) : Math.abs(m[1] - s / 60) <= 0.5, `${s} s: ${m[0]}`);
        else assert.ok(s <= (look.name === 't-wait' ? 90 : 45), `${look.name}, ${s} s: ${w}`);
      });
    }
  }
});

test('put on its charger only where the watch does not say it is', () => {
  const s = { name: 't-failed', way: 'fix', why: { reason: 'not-installed' }, want: 'install', over: true };
  for (const [lang, charger] of [['en', /Put it on its charger/], ['zh', /放到充电器上/]]) {
    assert.doesNotMatch(said(lang, { ...s, view: { ...v, charging: true } }), charger);
    for (const view of [{ ...v, charging: false }, null]) assert.match(said(lang, { ...s, view }), charger);
    assert.match(said(lang, s), lang === 'en' ? /waits in its setup helper for the rest/ : /等着接着装/);
  }
});

test('a link gone for long: the fold opened and the button filled, and nothing else is another', () => {
  for (const lang of ['en', 'zh']) {
    for (const idle of [false, true]) {
      const look = (long) => {
        const all = [];
        const walk = (x) => { if (Array.isArray(x)) return x.forEach(walk); if (x?.children) { all.push(x); walk(x.children); } };
        const { content } = view({ name: 't-lost', way: 'up', step: 2, model: 'hk10promaxplus', view: null, idle, long }, texts(lang));
        walk(content);
        return { content, choose: all.find((x) => x.attrs['data-press'] === 'choose'), fold: all.find((x) => x.name === 'details') };
      };
      const a = look(false), b = look(true);
      assert.deepEqual([a.choose.attrs.class, b.choose.attrs.class], ['btn ghost', 'btn']);
      assert.equal(!!a.fold, !idle);
      if (!idle) {
        assert.deepEqual([!!a.fold.attrs['data-open'], b.fold.attrs['data-open']], [false, true]);
        b.fold.attrs['data-open'] = a.fold.attrs['data-open'];
      }
      b.choose.attrs.class = a.choose.attrs.class;
      assert.deepEqual(b.content, a.content);
    }
  }
});

test('picked once more: whether there is a number to compare is not promised, as the page cannot know', () => {
  for (const s of LOOKS['t-again']) {
    assert.match(said('en', { name: 't-again', way: 'up', ...s }), /restarted, and this page could not find it by itself\./);
    for (const lang of ['en', 'zh']) assert.doesNotMatch(said(lang, { name: 't-again', way: 'up', ...s }), /number|数字/);
  }
});

test('every reason has a trouble to be shown as', () => {
  const all = Object.values(TROUBLES).flat();
  // What came of a download is the page's to say, as the rest is
  assert.deepEqual(all.slice().sort(), [...REASONS].sort());
  assert.equal(troubleOf({ reason: 'pages-missing' }, true), 'backup');
  assert.equal(troubleOf({ reason: 'link-gone' }, true), 'link');
  assert.equal(detailOf({ reason: 'packet-refused', code: 5, packet: 7, text: 'x' }), 'packet-refused, code 5, packet 7');
});

test('no text stands in the code', () => {
  for (const f of readdirSync(PAGE).filter((n) => n.endsWith('.js'))) {
    const s = readFileSync(new URL(f, PAGE), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const han = (s.match(/[\u3000-\u9fff]+/g) ?? []).filter((x) => !['语言', '中文'].includes(x));
    assert.deepEqual(han, [], f);
  }
});

test('the language to begin with', () => {
  assert.equal(firstLanguage('en', ['zh-CN']), 'en');
  assert.equal(firstLanguage(null, ['fr', 'zh-Hant-TW', 'en']), 'zh');
  assert.equal(firstLanguage('xx', ['de']), 'en');
  assert.equal(firstLanguage(undefined, undefined), 'en');
});

test('what a value brings is no markup of a text\'s, and one left out is an error', () => {
  const t = texts('en');
  assert.throws(() => t('no.such'), /no text/);
  assert.throws(() => t('left.minutes'), /needs n/);
  assert.deepEqual(t('common.pick', { name: 'A' }), ['Choose ', { b: ['A'] }]);
  assert.deepEqual(texts('zh')('compare.title', { allow: 'X' }), ['看一眼手表：', { br: true }, { nb: ['数字一样就点X'] }]);
});
