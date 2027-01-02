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
import { report } from '../page/report.js';
import { firstLanguage, texts } from '../page/texts.js';
import en from '../page/texts/en.js';
import zh from '../page/texts/zh.js';
import { TROUBLES, detailOf, troubleOf } from '../page/troubles.js';
import { SCREENS, view } from '../page/view.js';
import { WORDS } from './demo/texts.mjs';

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
  // The names of the boot manager's own buttons stay English
  for (const k of Object.keys(en)) assert.equal(/[\u3000-\u9fff\uff00-\uffef]/.test(en[k]), false, `${k}: ${en[k]}`);
  const same = Object.keys(en).filter((k) => en[k] === zh[k]);
  assert.deepEqual(same, []);
});

// JBM is the boot manager to everybody who reads, as on the watch and in the phone app. It had another name here once,
// and nobody could tell that the two are one
test('the boot manager is called that: its name from before is in no text of the page, its report and the demo\'s panel', () => {
  for (const [where, all] of Object.entries({ en, zh, 'the panel, en': WORDS.en, 'the panel, zh': WORDS.zh, 'the report': [report({ helper: 'x' }, '1').text, report({}, '1').text] })) {
    for (const [k, s] of Object.entries(all)) assert.doesNotMatch(s, /helper|助手/i, `${where}: ${k}`);
  }
});

test('the boot manager is called that in the READMEs and the documents too', () => {
  const files = ['README.md', 'README.zh-CN.md', 'AGENTS.md', ...readdirSync(new URL('../docs/', PAGE)).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)];
  assert.ok(files.length > 5);
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../${f}`, PAGE), 'utf8'), /setup[\s-]helper|助手|启动管理器/i, f);
});

test('what the boot manager is: the same sentence wherever it is explained, as in the phone app, with its whole name', () => {
  for (const [all, small, is, whole] of [[en, /small program/, 'small program on the watch. It starts JanusOS, and also installs, updates and repairs it.', 'Janus Boot Manager'],
    [zh, /小程序/, '手表上的一个小程序：每次开机由它启动 JanusOS，安装、更新和修复也靠它。', '引导器（Janus Boot Manager）']]) {
    // It does something else on a watch that there is no JanusOS for
    const explains = Object.keys(all).filter((k) => small.test(all[k]) && !['helper.what.other', 'other-before.stays.more'].includes(k));
    assert.deepEqual(explains, ['helper.what.more', 'helper-up.what', 'up-info.first.what', 'up-helper.lead', 'up-latest.look.more']);
    for (const k of explains) assert.ok(all[k].includes(is), `${k}: ${all[k]}`);
    // The whole name stands where it is explained, and the short one everywhere else. The first two answer helper.what
    assert.deepEqual(Object.keys(all).filter((k) => all[k].includes('Janus Boot Manager')), ['helper.what', 'up-info.first.what', 'up-helper.lead', 'up-latest.look.more', 'other-before.stays.more']);
    for (const k of Object.keys(all).filter((n) => all[n].includes('Janus Boot Manager'))) assert.ok(all[k].includes(whole), `${k}: ${all[k]}`);
  }
});

// Each screen with all that it can differ by, seen by a t that notes what it is asked for
const v = { screen: SCREEN.MENU, battery: 60, charging: true, why: '', canBoot: false, installed: false, takenOver: false };
const NEWS = { en: ['a'], zh: ['b'] }, OWN = { kind: 'janus', program: 'janus', version: '1', model: 'hk10promax' };
const VERSIONS = [{ version: '0.0.3', is: 'pre' }, { version: '0.0.2', is: 'newest' }, { version: '0.0.1', is: null }].map((r) => ({ ...r, date: '2026-12-14', changes: NEWS }));
const choice = { own: null, versions: VERSIONS, picked: '0.0.2' }, NO_LIST = { ...choice, versions: null, picked: undefined };
// With a newer JanusOS that nothing here can install
const HELD = { ...choice, held: '0.0.4', versions: VERSIONS.map((r) => (r.is === 'newest' ? { ...r, is: 'now' } : r)) };
// The boot manager there is beside JanusOS, and the newest
const BESIDE = { newer: { has: '0.0.1-1a2b3c4' }, newest: { has: '0.0.2' }, unknown: { has: null } };
for (const [is, x] of Object.entries(BESIDE)) Object.assign(x, { is, version: '0.0.2', changes: NEWS });
const PROGRAM = { kind: 'ram', program: 'janus', version: '1', model: 'hk10promax' };
const LOOKS = {
  unsupported: [{}, { copied: true }],
  start: [{ own: {}, choice }, { own: {}, choice: NO_LIST }, ...[['hk10promaxplus'], []].map((watches) => ({ own: {}, none: true, watches, choice: { ...NO_LIST, versions: [] } })), { model: 'hk10ultra3', own: {}, none: true, other: true, watches: ['hk10promax', 'hk10promaxplus'], choice: { ...NO_LIST, versions: [] } }, { own: {}, choice: HELD }, { own: {}, none: true, watches: [], choice: { ...NO_LIST, versions: [], held: '0.0.4' } }, { own: { file: OWN }, choice: { ...choice, own: OWN } }, { own: { file: { kind: 'stock', program: 'jbm', version: null, model: 'hk10promax' } }, choice }, ...[{ reason: 'not-a-zip' }, { reason: 'zip-broken' }, { reason: 'package-model', model: 'hk11' }, { reason: 'link-failed' }].map((why) => ({ own: { why }, choice })), { own: { why: { reason: 'package-kind', kind: 'ram' }, bytes: new Uint8Array(1) }, choice },
    { model: 'other', own: {} }, { model: 'other', own: { why: { reason: 'package-kind', kind: 'jbm' } } }, { model: 'other', own: { file: { kind: 'stock', program: 'jbm', version: '1', model: 'hk10promax' } } }, { changes: true, own: { why: { reason: 'package-kind', kind: 'ram', leavesFlash: false }, bytes: new Uint8Array(1) }, choice }],
  before: [{ ticked: false }, { ticked: true, stock: true }],
  connect1: [{ notice: 'connect-failed' }, { notice: 'lost-helper', busy: true }],
  helper: [{ percent: 3, left: 20 }, { percent: 90, left: 0, restarts: true }, { way: 'other', percent: 3, left: 20 }],
  connect2: [{ notice: 'number-needed' }],
  compare: [{ number: { digits: '012345' }, helper: true, seconds: 29 }, { number: { digits: '012345' }, helper: false, seconds: 3 }, { way: 'other', number: { digits: '012345' }, helper: true, seconds: 29 }, { way: 'ram', number: { digits: '012345' }, helper: true, seconds: 29 }, { model: 'hk10ultra3', dark: true, number: { digits: '012345' }, helper: true, seconds: 29 }],
  backup: [{ menu: true, can: true, view: v, plain: true }, { menu: false, can: false, view: { ...v, noBackup: true } }],
  'backup-run': [{ percent: 10, left: 1000 }, { percent: 99, left: 5 }],
  install: [0, 1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 185 - 50 * part, version: '0.0.1' })),
  'helper-up': [{ percent: 3, left: 60 }, { percent: 40, left: 20, view: { ...v, screen: SCREEN.RECEIVING_SELF, percent: 40 } }, { way: 'fix', percent: 90, left: 0, restarts: true }, { percent: 3, left: 60, due: true }, { percent: 3, left: 60, alone: true }],
  'helper-look': [{ alone: true }], 'helper-done': [{ version: '0.0.1', helper: '0.0.2', renewed: true, alone: true }, { version: '0.0.1', helper: '0.0.2-1a2b3c4', renewed: false, alone: true }],
  'up-progress': [0, 1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 60, version: '0.0.1' })),
  'fix-install': [1, 2, 3].map((part) => ({ part, percent: 25 * part, left: 60, version: '0.0.1' })),
  done: [{ version: '0.0.1' }], 'up-done': [{ version: '0.0.1' }, { version: '0.0.1', renewed: true, helper: '0.0.2' }], 'fix-done': [{ version: '0.0.1' }],
  'up-connect': [{}],
  'up-info': [{ has: '0.0.2-1a2b3c4', version: '0.0.2', newest: true, plain: true, choice }, { has: '0.0.3', version: '0.0.1', older: true, choice }, { has: null, version: '1', own: true, choice: { ...choice, own: OWN } }, { has: '0.0.1', own: true, version: null, choice: { ...choice, own: { ...OWN, version: null } } },
    ...Object.values(BESIDE).flatMap((helper) => [{ has: '0.0.1', version: '0.0.2', newest: true, helper, choice }, { has: '0.0.2', version: '0.0.1', older: true, helper, choice }])],
  'up-helper': [...[choice, HELD].map((x) => ({ has: '0.0.2', helper: BESIDE.newer, alone: true, choice: x })), { has: '0.0.2', helper: { is: 'newer', has: '0.0.2', version: '0.0.3', own: true }, alone: true, choice }],
  'up-latest': [{ has: '0.0.2', version: '0.0.2', choice }, ...['newest', 'unknown'].map((is) => ({ has: '0.0.2', version: '0.0.2', helper: BESIDE[is], choice })), ...[null, 'newest', 'unknown'].map((is) => ({ has: '0.0.2', version: '0.0.2', helper: BESIDE[is], held: true, choice: HELD })), { has: '0.0.1', version: '0.0.1', same: true, choice }, { has: '0.0.4', newer: true, version: '0.0.2', choice: { ...choice, versions: [{ version: '0.0.4', is: 'here' }, ...VERSIONS], picked: '0.0.4' } }],
  'fix-nostart': [{}], 'fix-connect': [{}],
  't-refused': [{ way: 'ram' }, { way: 'first' }, { way: 'up' }, { way: 'fix', over: true }],
  't-wait': [{ seconds: 500 }, { seconds: 5 }, { seconds: 0 }],
  't-again': [{ program: 'jbm' }, { program: 'janus', started: true }],
  't-lost': [{ idle: true, then: 'idle', way: 'up' }, { idle: true, then: 'idle', way: 'up', long: true }, { idle: false, then: 'send' }, { idle: false, then: 'ram', way: 'ram' }, { idle: false, then: 'backup', long: true }],
  't-battery': ['battery-low', 'charger', 'battery-unknown'].map((reason) => ({ wait: { reason }, battery: reason === 'battery-unknown' ? null : 38, least: 50 })),
  't-model': [{ found: 'hk10promaxplus', called: 'HK10 PRO MAX+' }, { found: 'hk10promaxplus', view: v }, { found: null, called: 'HK10 ULTRA', watches: ['hk10promax', 'hk10promaxplus', 'hk10ultra3'] }, { found: null, watches: ['hk10promaxplus'] }, { found: null, watches: [] }, { found: null, watches: ['hk10promax'], held: '0.0.4' },
    { found: null, unknown: true, called: 'HK10 ULTRA3', watches: ['hk10promaxplus'] }, { model: 'other', found: 'hk10promaxplus', called: 'HK10 PRO MAX+' }],
  't-chip': [{ view: { ...v, backupOnly: true } }],
  't-foreign': [{ view: v, dark: true }, { view: { ...v, noBackup: true }, dark: true, why: { reason: 'flash-unreadable' } }],
  't-notfound': [{}, { way: 'other', sent: true }],
  't-failed': REASONS.flatMap((reason) => [{ why: { reason }, want: 'install', over: true }, { why: { reason }, want: 'install', over: true, view: v }, { why: { reason }, backup: true, want: 'backup' }, { way: 'other', why: { reason }, backup: true, back: true, want: 'backup' }, { way: 'ram', why: { reason }, want: 'ram' }])
    .concat(['install', 'renew'].flatMap((want) => ['jbm-stayed', 'jbm-unknown', 'not-back'].flatMap((reason) => [{ runs: true }, { starts: true, view: v }].map((x) => ({ way: 'up', why: { reason }, want, over: true, onward: want === 'install', alone: want === 'renew', ...x })))))
    .concat(['stock', 'jbm'].map((kind) => ({ way: 'up', why: { reason: 'package-kind', kind } })))
    .concat([{ way: 'first', why: { reason: 'jbm-behind' }, want: 'install', view: v }])
    .concat([{ view: v }, { view: { ...v, screen: SCREEN.ERROR } }, { view: v, kept: true }, { off: true }].map((x) => ({ way: 'fix', why: { reason: 'table-unknown', version: 'JanusOS 0.0.0' }, ...x }))),
  'other-before': [{ ticked: false }, { ticked: true }],
  'other-connect1': [{}], 'other-connect2': [{ called: 'HK10 ULTRA3' }, { called: null, gone: true }],
  'other-backup': [{ menu: true, view: v, plain: true }, { menu: false, view: v }],
  'other-choose': [{ menu: true, kept: true, ram: true, told: {}, view: v }, { menu: false, kept: false, told: {}, view: v }],
  'other-run': [{ percent: 10, left: 1000 }, { percent: 10, left: 1000, over: true }],
  'other-back': [{}], 'other-look': [{ notice: 'connect-failed' }],
  'other-stuck': REASONS.flatMap((reason) => [{ why: { reason }, menu: true, again: true }, { why: { reason, text: 'x' }, menu: false, kept: true, failed: true }]),
  'other-tell': [{ told: {} }, { told: { why: { reason: 'tables-bad' } } }],
  'other-stays': [{ kept: true, told: {} }, { kept: false, told: {} }],
  'other-done': [{ kept: true, told: {} }, { kept: false, told: {} }],
  'ram-file': [{ file: null, filename: null }, { file: PROGRAM }, { file: { ...PROGRAM, program: null, model: null }, filename: 'mine.zip' }, { file: { ...PROGRAM, program: null }, filename: null },
    ...['janus', 'code', 'stock', 'jbm', null].map((kind) => ({ why: { reason: 'package-kind', kind }, installs: ['janus', 'code', 'stock'].includes(kind) })), { why: { reason: 'not-a-zip' } }],
  'ram-connect': [{}],
  'ram-cannot': [{ known: true }, { known: false }, { version: '0.1', view: v, starts: true }, { view: v }],
  'ram-model': [{ file: PROGRAM, is: 'hk10promaxplus', view: v, starts: true }, { file: PROGRAM, is: 'hk10promaxplus', janus: true }],
  'ram-fit': [{ file: PROGRAM, is: null, called: 'HK10 ULTRA3', ticked: false }, { file: { ...PROGRAM, model: null }, is: null, called: null, ticked: true, view: v }],
  'ram-load': [{ percent: 0, left: null, restarts: true }, { percent: 1, left: null, stops: true }, { percent: 40, left: 90, stops: true, view: v }, { percent: 99, left: null, starts: true }].map((x) => ({ file: PROGRAM, ...x })),
  'ram-done': [{ check: null, asks: true }, { check: null, asks: true, busy: true }, { check: { another: true }, asks: true }, { check: { failed: true }, asks: true }, { check: { version: 'JanusOS 1', ended: false } }, { check: { version: 'JanusOS 0.9', ended: true } }]
    .flatMap((x) => [PROGRAM, { ...PROGRAM, program: 'jbm' }, { ...PROGRAM, program: null }].map((file) => ({ file, filename: 'mine.zip', ...x }))),
};
const WAY = { start: null, unsupported: null, connect1: 'first', helper: 'first', connect2: 'first', before: 'first', backup: 'first', 'backup-run': 'first', install: 'first', done: 'first' };
// Every screen there can be of a program for the RAM, once with one that writes to the flash
for (const [name, looks] of Object.entries(LOOKS)) LOOKS[name] = looks.flatMap((x) => (name.startsWith('ram') || x.way === 'ram' ? [x, { ...x, changes: true }] : [x]));
const wayOf = (name, look) => look.way ?? (name in WAY ? WAY[name] : name.startsWith('fix') ? 'fix' : name.startsWith('other') ? 'other' : name.startsWith('ram') ? 'ram' : 'up');

test('every text is used, and each that is used is there', () => {
  const used = new Set();
  const spy = (lang) => {
    const t = texts(lang), f = (n, x) => { used.add(n); return t(n, x); };
    return Object.assign(f, { plain: (n, x) => { used.add(n); return t.plain(n, x); }, has: t.has, lang });
  };
  assert.deepEqual(Object.keys(LOOKS).sort(), Object.keys(SCREENS).sort());
  for (const [name, looks] of Object.entries(LOOKS)) {
    for (const look of looks) {
      const way = wayOf(name, look);
      for (const lang of ['en', 'zh']) view({ name, way, step: way === 'first' ? 5 : 1, model: 'hk10promax', alert: name.startsWith('t-'), view: null, ...look }, spy(lang));
    }
  }
  for (const way of ['first', 'up', 'fix', 'other', 'ram']) view({ name: 't-notfound', way, step: 0, model: 'hk10promax' }, spy('en'));
  assert.deepEqual(Object.keys(en).filter((k) => !used.has(k)), []);
});

// What a screen says, as somebody reads it
const words = (x) => (x == null || typeof x === 'boolean' ? '' : Array.isArray(x) ? x.map(words).join(' ') : typeof x === 'object' ? words(x.children) : String(x));
const said = (lang, s) => words(view({ step: 1, model: 'hk10promaxplus', view: null, ...s }, texts(lang)).content);

// What says that all stays as it is, or lets one think so
const STAYS = { en: /not changed|is changed|has changed|nothing (happens|is lost|was written)|still there|is back|no harm/i, zh: /系统不变|没有变|没有任何变化|都不动|不会有事|还在|回到手表上/ };
const WARNS = { en: 'This JanusOS is made to be installed, not to run from RAM. It can change the settings and the system on the watch.', zh: '这个 JanusOS 是安装用的版本，不是 RAM 版。它运行时可能改动手表上的设置和系统。' };

test('a JanusOS from RAM that is none for it: what it may do is said with the file, and on none of its screens that all stays as it is', () => {
  const stays = new Set();
  for (const [name, looks] of Object.entries(LOOKS)) {
    for (const look of looks.filter((x) => 'changes' in x)) {
      for (const lang of ['en', 'zh']) {
        const s = { name, way: wayOf(name, look), ...look }, w = said(lang, s), plain = said(lang, { ...s, changes: false });
        assert.doesNotMatch(w, STAYS[lang], name);
        assert.equal(w.includes(WARNS[lang]), ['start', 'ram-file'].includes(name), name);
        // Of any other program what has always been said
        assert.ok(!plain.includes(WARNS[lang]), name);
        if (STAYS[lang].test(plain)) stays.add(`${name} ${lang}`);
      }
    }
  }
  // The words that are looked for are those there are
  assert.deepEqual([...stays].sort(), ['ram-cannot', 'ram-done', 'ram-file', 'ram-load', 'ram-model', 'start', 't-failed', 't-refused'].flatMap((n) => [`${n} en`, `${n} zh`]));
});

test('a backup: as large as the file there is of the chip, or the next round number, and no time promised that the radio may not keep', () => {
  // The chip of the watch there is a release for
  const g = { pageSize: 2048, spareSize: 128, pagesPerBlock: 64, blocks: 2048 }, b = new BackupReceiver({}, {});
  b.geometry = { ...g, id: new Uint8Array(3) };
  const size = b.head().length + b.total * (PAGE_HEAD + g.pageSize + g.spareSize);
  for (const [lang, x] of [['en', en], ['zh', zh]]) {
    const sizes = Object.entries(x).flatMap(([k, v]) => [...String(v).matchAll(/(\d+) MB/g)].map((m) => [k, Number(m[1])]));
    assert.deepEqual(sizes.map(([k]) => k), ['start.other.room', 'backup.how.more', 'trouble.backup.lead'], lang);
    for (const [k, mb] of sizes) assert.ok(mb * 1e6 >= size && mb * 1e6 < size * 1.05, `${lang} ${k}: ${mb} MB of ${size}`);
  }
  for (const k of ['backup.go', 'rail.other.3.note']) {
    assert.match(en[k], /over 30 min/);
    assert.match(zh[k], /半小时以上/);
  }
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
    assert.match(said(lang, s), lang === 'en' ? /waits in its boot manager for the rest/ : /等着接着装/);
  }
});

test('a link gone for long: the fold opened and the button filled, and nothing else is another', () => {
  for (const lang of ['en', 'zh']) {
    for (const idle of [false, true]) {
      const look = (long) => {
        const all = [];
        const walk = (x) => { if (Array.isArray(x)) return x.forEach(walk); if (x?.children) { all.push(x); walk(x.children); } };
        const { content } = view({ name: 't-lost', way: 'up', step: 2, model: 'hk10promaxplus', view: null, idle, then: idle ? 'idle' : 'send', long }, texts(lang));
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
  assert.equal(troubleOf({ reason: 'pages-missing' }, 'backup'), 'backup');
  assert.equal(troubleOf({ reason: 'link-gone' }, 'backup'), 'link');
  // Of a program for the RAM: none that speaks of an install
  assert.deepEqual([...new Set(all.map((reason) => troubleOf({ reason }, 'ram')))].sort(), ['between', 'link', 'ram', 'said', 'stopped']);
  assert.equal(troubleOf({ reason: 'watch-failed' }, 'ram'), 'ram');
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

const text = (lang, s) => words(view({ way: 'other', step: 1, model: 'other', view: null, ...s }, texts(lang)).content);

test('a watch the page does not know: the risk is said before anything goes, and nothing is promised', () => {
  const before = { name: 'other-before', ticked: false };
  for (const x of [/Nobody has tried this/, /cannot go back/, /does not start at all/, /SF32LB52\b/, /SF32LB56/]) assert.match(text('en', before), x);
  for (const x of [/还没有人/, /回不到原来的系统/, /开不了机/, /SF32LB52 /, /SF32LB56/]) assert.match(text('zh', before), x);
  // By itself it comes back often, not always
  for (const [lang, all] of [['en', en], ['zh', zh]]) {
    for (const [k, s] of Object.entries(all)) assert.doesNotMatch(s, /\balways\b|100 ?%|guarantee|一定(会|能)|肯定/, `${lang} ${k}`);
  }
  assert.match(en['gone.more'], /should be back by itself in about half an hour/);
  assert.match(zh['gone.more'], /大约半小时后，它应该会/);
  // Which holds only where no page was let in: said where the boot manager never showed up, and nowhere else
  for (const [all, by] of [[en, /half an hour/], [zh, /半小时后/]]) assert.deepEqual(Object.keys(all).filter((k) => by.test(all[k])), ['gone.more']);
  for (const [name, looks] of Object.entries(LOOKS).filter(([n]) => /^(other|t)-/.test(n))) {
    for (const look of looks) {
      const has = /half an hour/.test(text('en', { name, ...look }));
      if (has) assert.ok(name === 'other-connect2' || (name === 't-notfound' && look.sent), name);
    }
  }
});

test('how the backup is handed over is said in one place, and that it is not to be put in public', () => {
  for (const [all, public_, how] of [[en, /in public/, /hand it over/], [zh, /公开/, /交给我们/]]) {
    assert.deepEqual(Object.keys(all).filter((k) => public_.test(all[k])), ['other-done.private']);
    assert.deepEqual(Object.keys(all).filter((k) => how.test(all[k])), ['other-done.private.more']);
  }
  for (const lang of ['en', 'zh']) assert.match(text(lang, { name: 'other-done', kept: true, told: {} }), lang === 'en' ? /Do not put the backup file itself in public/ : /别把备份文件本身公开发出去/);
});

// Every part of a screen, itself and what is in it, in the order it is read
const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x?.children ? [x, ...flat(x.children)] : []);

test('the way back to the start is on each screen of a way, first in it and in the header, and off as the flow says', () => {
  for (const [name, looks] of Object.entries(LOOKS)) {
    for (const home of [true, false]) {
      const way = wayOf(name, looks[0]), v = view({ name, way, home, step: 1, model: 'hk10promax', view: null, ...looks[0] }, texts('en'));
      const starts = [v.content, v.head].map((x) => flat(x).filter((e) => e.attrs['data-press'] === 'start'));
      if (!way) {
        assert.deepEqual(starts, [[], []], name);
        continue;
      }
      assert.deepEqual([starts[0][0], starts[1][0]].map((e) => [e.name, e.attrs.disabled]), Array(2).fill(['button', !home]), name);
      assert.equal(flat(v.content)[1], starts[0][0], name);
      assert.equal(words(starts[0][0]).trim(), en['common.home']);
    }
  }
  // Said once more only in the screens' own words, or where there is nothing else to press
  const more = Object.keys(LOOKS).filter((name) => flat(view({ name, way: wayOf(name, LOOKS[name][0]), step: 1, model: 'hk10promax', view: null, ...LOOKS[name][0] }, texts('en')).content).filter((e) => e.attrs['data-press'] === 'start').length > 1);
  assert.deepEqual(more.sort(), ['before', 'helper-done', 'other-before', 'other-done', 'other-stays', 'ram-cannot', 'ram-done', 'up-helper', 'up-info', 'up-latest']);
});

test('what must not happen meanwhile stands above every bar, for a computer and for a phone, and nowhere else', () => {
  for (const [name, looks] of Object.entries(LOOKS)) {
    for (const [lang, all] of [['en', en], ['zh', zh]]) {
      const parts = flat(view({ name, way: wayOf(name, looks[0]), step: 1, model: 'hk10promax', view: null, ...looks[0] }, texts(lang)).content);
      const at = parts.findIndex((e) => /\bnotice\b/.test(e.attrs.class)), bar = parts.findIndex((e) => e.attrs.role === 'progressbar');
      assert.equal(at >= 0, bar >= 0, name);
      if (bar < 0) continue;
      const one = parts[at], under = (c) => words(flat(one).filter((e) => e.attrs.class === c)).trim();
      assert.ok(at < bar && flat(one).some((e) => e.name === 'svg'), name);
      assert.deepEqual([under('desk'), under('phone')], [all['keep.desk'], all['keep.phone']]);
      // A program for the RAM takes no charger
      assert.equal(words(one).includes(all['keep.watch']), name !== 'ram-load');
    }
  }
  for (const [all, page_, sleep, screen, watch] of [[en, /not close this page/, /computer sleep/, /screen on, do not switch apps/, /charger/], [zh, /不要关闭这个页面/, /电脑不要睡眠/, /屏幕亮着，不要切到后台/, /充电器/]]) {
    assert.match(all['keep.desk'], page_);
    assert.match(all['keep.phone'], page_);
    assert.match(all['keep.desk'], sleep);
    assert.match(all['keep.phone'], screen);
    assert.match(all['keep.watch'], watch);
  }
});

// The buttons of a screen but that: [what each presses, its attributes]
function buttons(s) {
  const all = [];
  const walk = (x) => { if (Array.isArray(x)) return x.forEach(walk); if (x?.children) { if (x.attrs['data-press']) all.push([x.attrs['data-press'], x.attrs]); walk(x.children); } };
  walk(view({ way: 'other', step: 4, model: 'other', view: null, ...s }, texts('en')).content);
  return all.filter(([p]) => p !== 'start');
}

test('what stays on the watch is asked before, and neither of the two is put forward', () => {
  assert.match(text('en', { name: 'other-before', ticked: false }), /you decide: put the original system back, or keep the boot manager/);
  assert.match(text('zh', { name: 'other-before', ticked: false }), /由你决定：放回原来的系统，或者留着引导器/);
  for (const kept of [true, false]) {
    const two = buttons({ name: 'other-choose', menu: true, kept, told: {} }).filter(([p]) => ['putback', 'keep'].includes(p));
    assert.deepEqual(two.map(([p]) => p), ['putback', 'keep']);
    assert.equal(two[0][1].class, two[1][1].class);
    // What the boot manager on this watch can do, by its own word
    for (const ram of [true, false]) {
      assert.equal(/load programs into the watch’s memory/.test(text('en', { name: 'other-choose', menu: true, kept, ram, told: {} })), ram);
      assert.equal(/把程序载入手表的内存/.test(text('zh', { name: 'other-choose', menu: true, kept, ram, told: {} })), ram);
    }
  }
});

test('its own firmware not put back: once more where that can help, and a restart only where it failed half way', () => {
  const at = (s) => buttons({ name: 'other-stuck', menu: true, why: { reason: 'tables-bad' }, ...s }).map(([p]) => p);
  assert.deepEqual(at({ again: true }), ['putback', 'tell']);
  assert.deepEqual(at({ again: false }), ['tell']);
  assert.deepEqual(at({ again: true, failed: true }), ['restart', 'tell']);
  // Never to be switched off while it writes
  assert.match(text('en', { name: 'other-back' }), /do not switch it off/);
  assert.match(text('zh', { name: 'other-back' }), /别关机/);
});

test('the version: one choice, the same wherever it stands, with what is new in the one picked; or the file in its place', () => {
  const part = (lang, s) => flat(view({ way: s.name === 'start' ? null : 'up', step: 1, model: 'hk10promaxplus', view: null, own: {}, ...s }, texts(lang)).content).find((e) => e.attrs.class === 'version');
  const options = (x) => flat(x).filter((e) => e.name === 'option').map(words), is = (x) => flat(x).find((e) => e.name === 'select')?.attrs;
  for (const [lang, all, list] of [['en', en, ['0.0.3 · test version', '0.0.2 · newest', '0.0.1 · 2026-12-14']], ['zh', zh, ['0.0.3 · 测试版', '0.0.2 · 最新', '0.0.1 · 2026-12-14']]]) {
    for (const name of ['start', 'up-info', 'up-latest']) {
      const x = part(lang, { name, has: '0.0.2', version: '0.0.2', choice });
      assert.deepEqual([words(x.children[0]), options(x), is(x).value, is(x)['data-press']], [all['version.title'], list, '0.0.2', 'version'], name);
      assert.deepEqual(flat(x).filter((e) => e.name === 'li').map(words), NEWS[lang]);
      // Unfolded where it is what they came for
      const open = (o) => !!flat(part(lang, { name, has: '0.0.2', version: '0.0.2', choice, ...o })).find((e) => e.name === 'details').attrs['data-open'];
      assert.deepEqual([open(), open({ older: true })], [name === 'up-info', false]);
      // Which is always news
      if (name === 'up-latest') continue;
      const own = part(lang, { name, own: name === 'start' ? { file: OWN } : name === 'up-info', version: '1', choice: { ...choice, own: OWN } });
      assert.deepEqual([is(own), flat(own).filter((e) => e.attrs['data-press']).map((e) => e.attrs['data-press'])], [undefined, ['file']]);
      assert.match(words(own), /JanusOS 1/);
    }
    // The list is not here yet: its place, and nothing to be pressed; and none for the watch
    const none = part(lang, { name: 'start', choice: NO_LIST });
    assert.deepEqual([options(none), is(none).disabled], [[all['version.none']], true]);
    assert.equal(part(lang, { name: 'start', none: true, watches: ['hk10promaxplus'], choice: { ...NO_LIST, versions: [] } }), undefined);
  }
});

test('a newer JanusOS that nothing here can install: said by its number, and no other called the newest there is', () => {
  for (const [lang, newest] of [['en', /newest(?! for now)/i], ['zh', /(?<!现在能装的)最新/]]) {
    for (const s of [{ name: 'start', own: {} }, { name: 'up-info', has: '0.0.1' }, { name: 'up-helper', has: '0.0.2', helper: BESIDE.newer }, { name: 'up-latest', has: '0.0.2', held: true }]) {
      const at = said(lang, { way: 'up', version: '0.0.2', choice: HELD, ...s });
      assert.match(at, /JanusOS 0\.0\.4/, s.name);
      // What is said of the boot manager is its own
      if (s.name !== 'up-helper') assert.doesNotMatch(at, newest, s.name);
    }
    // There is no other: that there is one, not that there is none
    for (const s of [{ name: 'start', own: {}, none: true, watches: ['hk10promax'], choice: { ...NO_LIST, versions: [], held: '0.0.4' } }, { name: 't-model', found: null, watches: ['hk10promax'], held: '0.0.4' }]) {
      assert.match(said(lang, { way: 'up', ...s }), /JanusOS 0\.0\.4/, s.name);
      assert.doesNotMatch(said(lang, { way: 'up', ...s }), /no JanusOS|does not run|还没有 JanusOS|没有能装|装不了 JanusOS$/, s.name);
    }
  }
});

test('the two programs apart: each by its name, and nobody told that all is the newest while one of them is not known', () => {
  const at = (lang, s) => said(lang, { way: 'up', choice, has: '0.0.2', version: '0.0.2', ...s });
  for (const [lang, helper, all, look] of [['en', /boot manager/i, /nothing to update/i, /cannot see yet which/], ['zh', /引导器/, /都不用更新/, /现在还看不到/]]) {
    for (const [name, is] of [['up-info', 'newer'], ['up-info', 'newest'], ['up-info', 'unknown'], ['up-latest', 'newest'], ['up-latest', 'unknown'], ['up-helper', 'newer']]) assert.match(at(lang, { name, helper: BESIDE[is] }), helper, `${name} ${is}`);
    const says = (is) => at(lang, { name: 'up-latest', helper: BESIDE[is] ?? null });
    assert.match(says('newest'), all);
    assert.match(says('unknown'), look);
    for (const is of ['unknown', null]) assert.doesNotMatch(says(is), all, is);
    for (const is of ['newest', 'unknown', null]) assert.match(says(is), /JanusOS/);
    // What each of them has now, what it will have, and what is new in it
    const both = at(lang, { name: 'up-info', has: '0.0.1', helper: BESIDE.newer });
    assert.ok(both.indexOf(texts(lang).plain('up-info.first')) < both.indexOf(texts(lang).plain('up-info.then')) && both.includes(texts(lang).plain('up-info.test', { version: '0.0.1' })), both);
  }
  // The one button there is looks at it; where it is known there is none
  const press = (s) => buttons({ way: 'up', step: 1, choice, has: '0.0.2', version: '0.0.2', ...s }).map(([p]) => p).filter((p) => ['install', 'renew'].includes(p));
  assert.deepEqual(['newest', 'unknown'].map((is) => press({ name: 'up-latest', helper: BESIDE[is] })), [['install'], ['install', 'renew']]);
  assert.deepEqual(press({ name: 'up-helper', helper: BESIDE.newer }), ['renew']);
  assert.deepEqual(press({ name: 'up-info', helper: BESIDE.newer }), ['install']);
});

test('the boot manager\'s update did not take: on with the old one only where that does, and JanusOS started where it does not run', () => {
  const at = (s) => buttons({ name: 't-failed', way: 'up', step: 2, over: true, why: { reason: 'jbm-stayed' }, want: 'install', ...s }).map(([p]) => p);
  assert.deepEqual(at({ runs: true }), ['again']);
  assert.deepEqual(at({ onward: true, runs: true }), ['again', 'onward']);
  assert.deepEqual(at({ onward: true, starts: true, view: v }), ['again', 'onward', 'later']);
  assert.deepEqual(at({ want: 'renew', alone: true, starts: true, view: v }), ['again', 'later']);
  // Too old for this JanusOS: the same again would say the same
  assert.deepEqual(at({ why: { reason: 'jbm-behind' }, starts: true, view: v }), ['later']);
  assert.deepEqual(at({ why: { reason: 'jbm-behind' }, way: 'first', over: false, view: v }), ['putback']);
  for (const [lang, waits] of [['en', /waits in its boot manager/], ['zh', /停在引导器里/]]) {
    const says = (s) => said(lang, { name: 't-failed', way: 'up', over: true, why: { reason: 'jbm-stayed' }, want: 'install', ...s });
    assert.match(says({ view: v }), waits);
    assert.doesNotMatch(says({ runs: true }), waits);
  }
});

test('older than what is on the watch: that settings may be lost is said, and that they stay is not', () => {
  for (const [lang, older, stay] of [['en', /older than the one on the watch\. You may have to make some of your settings again/, /settings stay/], ['zh', /比手表上的旧。装好以后，有些设置可能要重做/, /设置会保留/]]) {
    for (const own of [undefined, true]) {
      const says = (s) => said(lang, { name: 'up-info', way: 'up', has: '0.0.3', version: '0.0.1', own, choice: own ? { ...choice, own: OWN } : choice, ...s });
      assert.match(says({ older: true }), older);
      assert.doesNotMatch(says({ older: true }), stay);
      assert.doesNotMatch(says({ older: false }), older);
      assert.match(says({ older: false }), stay);
    }
  }
});

test('a program for the RAM: what is installed stays, a restart brings it back, and that it runs is not promised', () => {
  const at = (lang, s) => said(lang, { way: 'ram', file: PROGRAM, ...s });
  for (const [lang, stays, back, runs] of [['en', /installed on the watch is not changed/, /runs until the watch restarts, and then what is installed is back/, /is running/], ['zh', /手表上装好的系统不变/, /运行到手表重启，重启后回到手表上装好的系统/, /正在运行/]]) {
    assert.match(at(lang, { name: 'ram-file' }), stays);
    assert.match(said(lang, { name: 'start', way: null, own: {}, choice }), stays);
    assert.match(at(lang, { name: 'ram-done', check: null, asks: true }), back);
    // Only the watch's own word is one
    for (const [check, says] of [[null, false], [{ another: true }, false], [{ failed: true }, false], [{ version: 'JanusOS 1', ended: true }, false], [{ version: 'JanusOS 1', ended: false }, true]]) {
      assert.equal(runs.test(at(lang, { name: 'ram-done', check, asks: false })), says, JSON.stringify(check));
    }
  }
});

test('a program for the RAM: the offer to look at the end is one, and there as long as the watch can be asked', () => {
  const at = (s) => buttons({ way: 'ram', step: 3, name: 'ram-done', file: PROGRAM, check: null, ...s }).map(([p, x]) => [p, x.class, !!x.disabled]);
  assert.deepEqual(at({ asks: true }), [['check', 'btn ghost', false]]);
  assert.deepEqual(at({ asks: true, busy: true }), [['check', 'btn ghost', true]]);
  assert.deepEqual(at({ asks: false }), []);
});

test('a file that goes the other way: offered there, from the start and from the RAM\'s own', () => {
  const at = (s) => buttons({ way: 'ram', step: 0, name: 'ram-file', ...s }).map(([p]) => p);
  assert.deepEqual(at({}), ['program']);
  assert.deepEqual(at({ file: PROGRAM }), ['run', 'program']);
  assert.deepEqual(at({ why: { reason: 'package-kind', kind: 'janus' }, installs: true }), ['program', 'instead']);
  assert.deepEqual(at({ why: { reason: 'package-kind', kind: 'jbm' }, installs: false }), ['program']);
  const start = (own) => buttons({ way: null, name: 'start', own, choice }).filter(([p, x]) => ['toram', 'file'].includes(p) || x['data-value'] === 'ram').map(([p]) => p);
  assert.deepEqual(start({}), ['file', 'way']);
  assert.deepEqual(start({ why: { reason: 'package-kind', kind: 'ram' }, bytes: new Uint8Array(1) }), ['toram', 'file', 'way']);
});

test('the models: each that is known and another one to pick, the same in both languages; and several of them in one sentence', () => {
  const ALL = ['hk10promax', 'hk10promaxplus', 'hk10ultra3'], none = (model, watches, more) => ({ name: 'start', way: null, model, own: {}, none: true, watches, choice: { ...NO_LIST, versions: [] }, ...more });
  for (const [lang, other] of [['en', 'Another model'], ['zh', '其他型号']]) {
    const { content } = view({ name: 'start', way: null, model: 'hk10ultra3', view: null, own: {}, choice }, texts(lang)), all = flat(content).filter((e) => e.attrs.role === 'radio');
    assert.deepEqual(all.map((e) => [words(e).trim(), e.attrs['data-value'], e.attrs['aria-checked']]), [['HK10 Pro Max', ALL[0], 'false'], ['HK10 Pro Max+', ALL[1], 'false'], ['HK10 ULTRA3', ALL[2], 'true'], [other, 'other', 'false']]);
    // The one there is nothing for yet can be taken for another; the press is that model's own
    const at = (s) => flat(view({ view: null, ...s }, texts(lang)).content).filter((e) => e.attrs['data-key'] === 'model').map((e) => [e.attrs['data-press'], e.attrs['data-value'], words(e).includes(other)]);
    assert.deepEqual([at(none(ALL[2], ALL.slice(0, 2), { other: true })), at(none(ALL[0], ALL.slice(1)))], [[['model', 'other', true]], []]);
  }
  const both = none(ALL[2], ALL.slice(0, 2)), three = { name: 't-model', way: 'first', found: null, watches: ALL };
  assert.match(said('en', both), /There is no JanusOS for the HK10 ULTRA3 yet, only for the HK10 Pro Max and the HK10 Pro Max\+\./);
  assert.match(said('zh', both), /HK10 ULTRA3 还没有 JanusOS，现在只有 HK10 Pro Max 和 HK10 Pro Max\+ 能装。/);
  assert.match(said('en', three), /It is for the HK10 Pro Max, the HK10 Pro Max\+ and the HK10 ULTRA3 only\./);
  assert.match(said('zh', three), /现在只支持 HK10 Pro Max、HK10 Pro Max\+ 和 HK10 ULTRA3。/);
});
