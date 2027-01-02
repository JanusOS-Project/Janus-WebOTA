#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   page.mjs [OUT] [CASE...]
 *
 * The page itself, the site as it is given out, in a headless Chrome at the made-up watch: every way
 * from its beginning to its end by pressing what is on the screen, and every trouble. Each screen is
 * looked at in both languages, on a desk and on a phone of 390 pixels, light and dark: nothing may
 * stick out, and a picture of each is left in OUT (<screen>-<language>-<desk|phone>-<light|dark>.png)
 * to be looked at by a person. The page may not say a word on its console, ask another host for
 * anything, or go against its own Content-Security-Policy.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { IMG } from '../../lib/protocol.js';
import { OLD_PLACES, TAKEN_OVER, WATCHES } from '../../lib/watches.js';
import { makeFirmware } from '../../tools/firmware.mjs';
import { ROOT } from '../../tools/release.mjs';
import { serve } from '../../tools/serve.mjs';
import { makeSite } from '../../tools/site.mjs';
import { Watch } from '../fakewatch.mjs';
import { makeRelease } from '../made-release.mjs';
import { jbmOf, ram, zip } from '../user.mjs';
import { parts } from '../part.mjs';
import { HELPER, LISTS, NEWEST, RELEASES } from '../releases.mjs';
import { bridge } from './bluetooth.mjs';
import { Page, sleep, startChrome } from './chrome.mjs';

const OUT = resolve(process.argv[2] ?? join(ROOT, 'out', 'page')), ONLY = process.argv.slice(3);
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'webota-page-'));

// ---- the site

// As the tools make it to be given out, of releases that are made up, those of both programs in one among them
async function site(name, lists, o) {
  const root = join(tmp, name, 'root'), releases = join(tmp, name, 'releases'), to = join(tmp, name, 'site');
  for (const [of, all] of Object.entries(lists)) {
    for (const { joint, ...r } of all) makeRelease(join(releases, `${joint ? 'both' : of}-${r.version}`), { program: 240 * 1024, sys: 512 * 1024, ...r, ...o, of: joint ? null : of });
  }
  for (const n of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(ROOT, n), join(root, n), { recursive: true });
  await makeFirmware(releases, join(root, 'firmware'));
  makeSite(to, root);
  return serve(to);
}
// With releases for one watch; and for every watch
const { server, url: its } = await site('its', LISTS, { watches: ['hk10promaxplus'] });
const { server: server2, url: every } = await site('every', LISTS, { watches: WATCHES.map((w) => w.key) });
// The newest JanusOS needs a boot manager that is not released, and there is no other for one of the watches
const NEXT = '0.0.4', { server: server3, url: held } = await site('held', { ...LISTS, janusos: [{ version: NEXT, date: '2026-12-30', needs: { jbm: '0.0.6' } }, ...RELEASES.filter((r) => !r.pre)] });

// ---- the watch, whose time can be stopped to look at the page

class Held {
  constructor() { Object.assign(this, { held: false, waits: [] }); }
  now() { return Date.now(); }
  setTimeout(fn, ms, ...args) {
    const t = { off: false };
    t.id = setTimeout(() => { if (this.held) this.waits.push(() => t.off || fn(...args)); else fn(...args); }, ms);
    return t;
  }
  clearTimeout(t) { if (t) { t.off = true; clearTimeout(t.id); } }
  hold() { this.held = true; }
  go() {
    this.held = false;
    for (const fn of this.waits.splice(0)) fn();
  }
}

const VERSION = NEWEST.version;
// The file of it, as somebody has it on their own device
const PACKAGE = join(tmp, 'its', 'site', 'firmware', `janusos-${VERSION}`, `janus-hk10promaxplus-v${VERSION}.zip`);
// What the page says of a JanusOS for the RAM that is made to be installed
const CHANGES = 'This JanusOS is made to be installed';
const STOCK = { program: 'stock' }, JANUS = { program: 'janus', installed: true, takenOver: true, janusVersion: `${VERSION}-1a2b3c4` };
// One the page has nothing for, and JBM does not know
const OTHER = { program: 'stock', model: 'unknown', name: 'HK10 ULTRA3', nand: { blocks: 128 } };
// The one with a boot manager of its own, and with that of the other two on it
const ULTRA3 = { ...STOCK, model: 'hk10ultra3' }, FOREIGN = { ...OTHER, program: 'jbm' };
const BROKEN = { program: 'jbm', installed: true, broken: true, takenOver: true };
// Both of its programs from before the session, JBM's slots where one from before 0.0.1 put them
const BEFORE = { ...JANUS, places: OLD_PLACES, before: ['jbm', 'janus'], moves: true, janusVersion: '0.0.1-1a2b3c4', version: '0.0.1-5d6e7f8', selfVersion: HELPER.version };
// A boot manager that there is a newer one of, beside a JanusOS that says which it is
const OLDER = { ...JANUS, janusVersion: '0.0.1', newVersion: null, janusInfo: 7, version: '0.0.1', selfVersion: HELPER.version, trials: true };
// A slot at each of the places: no table JBM ever writes
const MIXED = [TAKEN_OVER[0], OLD_PLACES[1]];

// ---- Chrome

const chrome = await startChrome(join(tmp, 'profile'));
let failed = 0, pictures = 0;

class Case {
  constructor(name) { this.name = name; }

  async open(watch, { model = 'hk10promaxplus', bluetooth = true, url = its, ...o } = {}) {
    const p = this.p = await Page.open(chrome.port);
    this.said = [];
    p.on((method, m) => {
      if (method === 'Runtime.exceptionThrown') this.said.push(m.exceptionDetails.exception?.description ?? m.exceptionDetails.text);
      if (method === 'Log.entryAdded') this.said.push(`${m.entry.level}: ${m.entry.text} ${m.entry.url ?? ''}`);
      if (method === 'Runtime.consoleAPICalled' && m.type !== 'debug') this.said.push(`${m.type}: ${m.args.map((a) => a.value ?? a.description).join(' ')}`);
      if (method === 'Network.requestWillBeSent' && !/^(data:|blob:)/.test(m.request.url) && !m.request.url.startsWith(url)) this.said.push(`asked for ${m.request.url}`);
      if (method === 'Page.javascriptDialogOpening') p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    });
    for (const d of ['Page', 'Runtime', 'Log', 'Network']) await p.send(`${d}.enable`);
    // Another watch, another person: nothing kept from the case before
    await p.send('Storage.clearDataForOrigin', { origin: url.replace(/\/$/, ''), storageTypes: 'all' });
    this.clock = new Held();
    this.w = new Watch({ delayMs: 1, session: { user: () => 'by hand' }, model, ...watch, clock: this.clock });
    this.b = await bridge(p, () => this.w);
    if (!bluetooth) await this.b.none();
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `${o.picked ? `if (!sessionStorage.length && !localStorage.length) localStorage.setItem('janus.model', ${JSON.stringify(o.picked)}); ` : ''}delete window.showSaveFilePicker;` });
    await this.look('desk', 'light');
    await p.send('Page.navigate', { url });
    await p.until('document.documentElement.dataset.screen', 10000, 'the page');
  }

  // A phone is one by its touch screen; small, the least of each there is to be seen on
  look(where, theme, small = false) {
    const [width, height] = where === 'desk' ? [small ? 1024 : 1280, small ? 600 : 900] : [390, small ? 640 : 844];
    return Promise.all([this.p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: where === 'phone' }),
      this.p.send('Emulation.setTouchEmulationEnabled', { enabled: where === 'phone' }),
      this.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })]);
  }

  // On a slow machine the watch may be gone before the page has the last answer: then the page waits 65 s for it, and only
  // then goes on
  is(screen, ms = 90000) { return this.p.until(`document.documentElement.dataset.screen === ${JSON.stringify(screen)}`, ms, `${this.name}: ${screen}`).catch(async (e) => { throw new Error(`${e.message}, but ${await this.p.js('document.documentElement.dataset.screen + ": " + document.querySelector("#content").innerText')}`); }); }

  press(what, value) { return this.p.tap(`[data-press="${what}"]${value ? `[data-value="${value}"]` : ''}`); }

  // The chooser, again if the watch was not to be found yet, as after a restart
  async choose() {
    const now = () => this.p.js('document.documentElement.dataset.screen + document.querySelector("[data-press=choose]")?.disabled');
    for (let i = 0; i < 10; i++) {
      const before = await now();
      await this.press('choose');
      await sleep(900);
      if (await now() !== before) return;
    }
  }

  // The screen in all its looks; hold: the watch's time stopped meanwhile
  async shots(name) {
    const { p } = this;
    this.clock.hold();
    for (const lang of ['zh', 'en']) {
      await p.js(`document.querySelector('[data-press=lang][data-value=${lang}]').click()`);
      await p.until(`document.documentElement.lang.startsWith('${lang}')`, 3000);
      for (const where of ['desk', 'phone']) {
        for (const theme of ['light', 'dark']) {
          await this.look(where, theme);
          await p.js('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 40)))');
          const out = await p.js(`(() => {
            const w = innerWidth, on = [...document.querySelectorAll('#head *, #main *, #foot *')].filter((e) => e.checkVisibility() && !e.closest('svg, .upload input'));
            const over = on.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 0.5 || r.left < -0.5); }).map((e) => e.outerHTML.slice(0, 80));
            for (const e of document.querySelectorAll('.scr .hd > div, .scr .jb')) if (e.scrollWidth > e.clientWidth + 1) over.push('cut on the drawn watch: ' + e.textContent);
            if (document.documentElement.scrollWidth > w) over.push('the page is ' + document.documentElement.scrollWidth + ' wide');
            for (const e of document.querySelectorAll('button, a, summary, label')) if (e.checkVisibility() && innerWidth < 500 && e.getBoundingClientRect().height < 20) over.push('too low to be pressed: ' + e.outerHTML.slice(0, 80));
            return { over, height: document.documentElement.scrollHeight };
          })()`);
          if (out.over.length) this.said.push(`${name} ${lang} ${where}: sticks out: ${out.over.slice(0, 3).join(' ; ')}`);
          const [width, height] = where === 'desk' ? [1280, 900] : [390, 844];
          const { data } = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.max(height, out.height), scale: 1 } });
          writeFileSync(join(OUT, `${name}-${lang}-${where}-${theme}.png`), Buffer.from(data, 'base64'));
          pictures++;
        }
      }
    }
    await this.look('desk', 'light');
    this.clock.go();
  }

  // What the notice above the bar says, seen without scrolling: null where it is not
  notice() {
    return this.p.js(`(() => { const e = document.querySelector('.notice'); if (!e) return null; const r = e.getBoundingClientRect();
      return scrollY === 0 && r.top >= 0 && r.bottom <= innerHeight ? e.innerText : 'not in sight: ' + r.top + ' to ' + r.bottom + ' of ' + innerHeight; })()`);
  }

  // The browser's own back, by n entries; how many there are, and where the page is in them
  async entries() {
    const { currentIndex, entries } = await this.p.send('Page.getNavigationHistory');
    return { at: currentIndex, all: entries };
  }

  async back(n = 1) {
    const { at, all } = await this.entries();
    await this.p.send('Page.navigateToHistoryEntry', { entryId: all[at - n].id });
    await sleep(400);
  }

  async shown(name, screen = name) {
    await this.is(screen);
    await this.shots(name);
  }

  // The bar at percent or past it, the watch's time stopped there
  async at(percent) {
    await this.p.until(`Number(document.querySelector('[role=progressbar]')?.ariaValueNow) >= ${percent}`, 120000, `${percent} percent`);
    this.clock.hold();
    await sleep(100);
  }

  // The button to be had, as at JBM's menu alone
  ready(what) { return this.p.until(`document.querySelector('[data-press="${what}"]')?.disabled === false`, 10000, `${what} to be pressed`); }

  // The boot manager connected, on a watch the page has nothing for and that has it already
  async helper(watch) {
    await this.open({ ...OTHER, program: 'jbm', ...watch }, { picked: 'other' });
    await this.press('way', 'other');
    await this.press('agree');
    await this.press('go');
    await this.choose();
    await this.is('compare');
    this.answers('allows');
    await this.is('other-backup');
    await this.ready('backup');
  }

  // A watch with JanusOS, as far as what there is to update on it
  async news(watch, o) {
    await this.open(watch, o);
    await this.press('way', 'up');
    await this.choose();
    await this.is('compare');
    this.answers('allows');
    await this.p.until('/^up-(info|helper|latest)$/.test(document.documentElement.dataset.screen)', 20000, 'the news');
  }

  // A file of the user's, put where they pick one for press
  async file(press, file) {
    const { root: { nodeId } } = await this.p.send('DOM.getDocument');
    const input = await this.p.send('DOM.querySelector', { nodeId, selector: `input[data-press=${press}]` });
    await this.p.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [file] });
  }

  // On the way of a program for the RAM, its file taken: made for model, null where it does not say
  async program(model, name = 'JanusOS 0.9.5+ram') {
    const file = join(tmp, 'my-program.zip');
    writeFileSync(file, ram(name, model));
    await this.p.tap('.file summary');
    await this.p.tap('[data-press=way][data-value=ram]');
    await this.is('ram-file');
    await this.file('program', file);
    await this.ready('run');
  }

  // What the user does at the watch
  answers(what) { this.w.link.session.answered(what); }

  has(text) { return this.p.js(`document.body.innerText.includes(${JSON.stringify(text)})`); }

  async close() {
    this.b?.r?.dispose();
    await this.p?.send('Page.close').catch(() => {});
    this.p?.close();
  }
}

const check = (ok, what) => { if (!ok) throw new Error(what); };

// ---- the cases: the ways, then what can be in their way

const CASES = {
  async unsupported(c) {
    await c.open(STOCK, { bluetooth: false });
    await c.shown('unsupported');
  },

  async first(c) {
    await c.open(STOCK);
    // The release is not for it: said, and no way to begin
    await c.press('model', 'hk10promax');
    await c.p.until('document.querySelector(".wrong")', 3000, 'that there is none for this watch');
    check(await c.p.js('[...document.querySelectorAll(".ways button")].every((b) => b.disabled)'), 'a way for a watch the release is not for');
    await c.shots('start-none');
    await c.press('model', 'hk10promaxplus');
    await c.shown('start');
    await c.press('way', 'first');
    await c.shown('before');
    check(await c.p.js('document.querySelector("[data-press=go]").disabled'), 'nothing goes on before the user agrees');
    await c.press('agree');
    await c.press('go');
    await c.shown('connect1');
    await c.choose();
    await c.is('helper');
    await c.at(45);
    await c.shots('helper');
    check(!(await c.p.js('performance.getEntriesByType("navigation").length > 1')), 'the page was loaded again');
    await c.shown('connect2');
    await c.p.js('document.querySelector("details").open = true');
    await c.shots('connect2-open');
    await c.choose();
    await c.is('compare');
    check((await c.p.js('document.querySelector(".num").innerText.replace(/\\D/g, "")')) === c.w.trust.numbers[0], 'the number is not the watch\'s');
    await c.shots('compare');
    c.answers('allows');
    await c.shown('backup');
    await c.press('install');
    await c.is('install');
    await c.at(46);
    await c.shots('install');
    await c.shown('done');
    check(c.w.program === 'janus' && c.w.trust.numbers.length === 1, 'JanusOS runs, for one number');
  },

  async backup(c) {
    await c.open({ ...STOCK, nand: { blocks: 128 } });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('connect2');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('backup');
    await c.press('backup');
    await c.is('backup-run');
    await c.at(31);
    await c.shots('backup-run');
    await c.press('skipbackup');
    await c.is('install');
    await c.is('done', 120000);
  },

  async up(c) {
    await c.open(JANUS);
    await c.press('way', 'up');
    await c.shown('up-connect');
    await c.choose();
    await c.is('compare');
    await c.shots('up-compare');
    c.answers('allows');
    await c.shown('up-info');
    await c.press('install');
    await c.is('up-progress');
    await c.at(58);
    await c.shots('up-progress');
    await c.shown('up-done');
    check(await c.has(VERSION), 'the version');
  },

  /*
   * Out of a way by the link, the name of the page and the browser's own back; and while something is on its way by
   * none of them, on a phone and on a small desk with the reason in sight
   */
  async home(c) {
    await c.open(JANUS);
    await c.press('model', 'hk10promaxplus');
    const { at, all } = await c.entries(), where = async () => { const e = await c.entries(); return [e.at - at, e.all.length - all.length]; };
    const same = async (want, what) => { const is = JSON.stringify(await where()); check(is === JSON.stringify(want), `${what}: ${is}`); };
    for (const out of [() => c.p.tap('.home'), () => c.p.tap('button.brand'), () => c.back()]) {
      await c.press('way', 'up');
      await c.is('up-connect');
      await same([1, 1], 'a way has an entry');
      await out();
      await c.is('start');
      await sleep(300);
      await same([0, 1], 'and is left with it');
    }
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-info');
    // Another language, and the page loaded again: the same entry
    await c.press('lang', 'en');
    await c.p.send('Page.reload');
    c.b.reload();
    await sleep(300);
    await c.is('up-info');
    await same([1, 1], 'loaded again');
    await c.back();
    await c.is('start');
    await sleep(500);
    await same([0, 1], 'back after that');
    check(c.w.dev.gatt.connected === false, 'the watch is still connected');
    // Now to the end
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-info');
    await c.press('install');
    await c.is('up-progress');
    await c.at(30);
    for (const [look, small, says] of [['phone', false, 'Keep the screen on'], ['phone', true, 'Keep the screen on'], ['desk', true, 'Do not close this page'], ['desk', false, 'Do not close this page']]) {
      await c.look(look, 'light', small);
      await sleep(150);
      const notice = await c.notice();
      check(notice?.startsWith(says) && notice.includes('charger'), `${look}${small ? ', small' : ''}: ${notice}`);
    }
    // A narrow window on a computer is no phone, and a page can be told what it is to be
    await c.p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    check((await c.notice()).startsWith('Do not close this page'), 'a narrow window');
    await c.p.js('document.documentElement.dataset.device = "phone"');
    check((await c.notice()).startsWith('Keep the screen on'), 'told to be a phone');
    await c.p.js('delete document.documentElement.dataset.device');
    await c.look('desk', 'light');
    check(await c.p.js('document.querySelector(".home").disabled && document.querySelector("button.brand").disabled'), 'the way out is not off');
    c.clock.go();
    for (let i = 0; i < 3; i++) {
      await c.back();
      await c.is('up-progress');
      await same([1, 1], 'back in an update');
    }
    await c.is('up-done', 120000);
    check(c.w.log.filter((x) => x === 'JanusOS in').length === 1, 'not all of it in one go');
    await c.back();
    await c.is('start');
    await same([0, 1], 'and at its end');
  },

  async latest(c) {
    await c.open({ ...JANUS, janusVersion: VERSION });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('up-latest');
    // Loaded again: known without a number, and nothing begun
    await c.p.send('Page.reload');
    c.b.reload();
    await sleep(300);
    await c.is('up-latest');
    check(c.w.trust.numbers.length === 1, 'a second number after a reload');
  },

  /*
   * Another version: kept over a reload, and anew for another model; where there is nothing to do, and an older and a
   * newer one at a watch that is in between; put on in the end
   */
  async version(c) {
    const pick = (v) => c.p.js(`(() => { const e = document.querySelector('[data-press=version]'); e.value = '${v}'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const picked = (v) => c.p.until(`document.querySelector('[data-press=version]')?.value === '${v}'`, 5000, `${v} picked`);
    const [older, oldest] = RELEASES.slice(RELEASES.indexOf(NEWEST) + 1).map((r) => r.version), pre = RELEASES[0].version;
    await c.open({ ...JANUS, janusVersion: older }, { url: every });
    await picked(VERSION);
    // The buttons stay where they are as the list comes: a slow one, held back until they were measured
    await c.p.send('Fetch.enable', { patterns: [{ urlPattern: '*index.json' }] });
    const list = new Promise((yes) => c.p.on((method, m) => method === 'Fetch.requestPaused' && yes(m.requestId)));
    await c.p.send('Page.reload');
    c.b.reload();
    const at = () => c.p.js('document.fonts.ready.then(() => document.querySelector(".ways").getBoundingClientRect().top)'), requestId = await list;
    await c.p.until('document.querySelector("[data-press=version]")?.disabled', 5000, 'the page without its list');
    const before = await at();
    await c.p.send('Fetch.continueRequest', { requestId });
    await c.p.send('Fetch.disable');
    await picked(VERSION);
    check(await at() === before, `the buttons went from ${before} to ${await at()}`);
    // As the browser itself has it changed, by the keyboard
    await c.p.js('document.querySelector("[data-press=version]").focus()');
    for (const type of ['keyDown', 'keyUp']) await c.p.send('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await picked(older);
    await c.p.send('Page.reload');
    c.b.reload();
    await picked(older);
    await c.p.tap('.version summary');
    await c.shots('start-version');
    await c.press('model', 'hk10promax');
    await picked(VERSION);
    await c.press('model', 'hk10promaxplus');
    await picked(VERSION);
    await pick(older);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-latest');
    await picked(older);
    await c.shots('up-latest-same');
    await pick(oldest);
    await c.is('up-info');
    await c.shots('up-info-older');
    // Folded over the one that is older, and not over the news
    const open = () => c.p.js('document.querySelector(".version details").open');
    check(!await open(), 'the news of an older one unfolded');
    await pick(VERSION);
    await c.p.until('document.querySelector(".version details").open', 3000, 'the news');
    await c.shots('up-info-newer');
    await pick(pre);
    await c.shots('up-info-pre');
    await c.press('install');
    await c.is('up-done', 120000);
    check(c.w.janusVersion === pre && await c.has(pre), `the watch has ${c.w.janusVersion}`);
    // Back at the start it is still chosen; at the watch now, not to be brought back unless they say so
    await c.press('start');
    await picked(pre);
    await pick(VERSION);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-info');
    check(!await open(), 'an older one offered as news');
  },

  // A watch ahead of the list: its own version is what is picked, as long as nobody picks another
  async ahead(c) {
    await c.open({ ...JANUS, janusVersion: '0.1.0' });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-latest');
    check(await c.p.js('document.querySelector("[data-press=version]").value') === '0.1.0', 'another version than the watch\'s picked');
    await c.shots('up-latest-newer');
  },

  async fix(c) {
    await c.open(BROKEN);
    await c.press('way', 'up');
    await c.press('nostart');
    await c.shown('fix-nostart');
    await c.press('seen');
    await c.shown('fix-connect');
    await c.choose();
    await c.is('compare');
    await c.shots('fix-compare');
    c.answers('allows');
    await c.is('fix-install');
    await c.at(34);
    await c.shots('fix-install');
    await c.shown('fix-done');
  },

  async refused(c) {
    await c.open(JANUS);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('refuses');
    await c.shown('t-refused');
    for (let i = 0; i < 2; i++) {
      await sleep(3500);
      await c.choose();
      await c.is('compare');
      c.answers('refuses');
      await c.is('t-refused');
    }
    await sleep(500);
    await c.choose();
    await c.shown('t-wait');
  },

  async 'refused-first'(c) {
    await c.open({ program: 'jbm' });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('refuses');
    await c.shown('t-refused-first', 't-refused');
  },

  // The number beside the drawing on every desk, between those two that shots() looks at: in the boot manager's words
  // and in JanusOS's. The columns are laid out anew at 1120, and it may not be seen to jump there
  async widths(c) {
    const wrong = [];
    for (const [name, watch, way] of [['helper', { program: 'jbm' }, 'first'], ['janus', JANUS, 'up']]) {
      if (c.p) await c.close();
      await c.open(watch);
      await c.press('way', way);
      if (way === 'first') {
        await c.press('agree');
        await c.press('go');
      }
      await c.choose();
      await c.is('compare');
      c.clock.hold();
      for (const lang of ['zh', 'en']) {
        await c.p.js(`document.querySelector('[data-press=lang][data-value=${lang}]').click()`);
        await c.p.until(`document.documentElement.lang.startsWith('${lang}')`, 3000);
        let last = 0;
        for (const width of [861, 900, 932, 960, 1000, 1035, 1080, 1120, 1121, 1165, 1200, 1280, 1440]) {
          await c.p.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
          await c.p.js('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 40)))');
          const at = await c.p.js(`(() => {
            const ends = (e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.max(...[...r.getClientRects()].map((q) => q.right)); };
            const $ = (q) => document.querySelector(q), num = $('.num');
            return { number: ends(num), title: ends($('h1')), column: $('#content').getBoundingClientRect().right, drawing: $('#stage').getBoundingClientRect().left, size: parseFloat(getComputedStyle(num).fontSize) };
          })()`);
          const says = `${name} ${lang} ${width}: ${JSON.stringify(at)}`;
          if (Math.max(at.number, at.title) > Math.min(at.column + 0.5, at.drawing)) wrong.push(`sticks out: ${says}`);
          if (width >= 1280 ? at.size !== 112 : at.size < last || (width === 1121 && at.size > last + 1)) wrong.push(`of another size: ${says}`);
          last = at.size;
          if (name === 'helper' && [861, 932].includes(width)) {
            const { data } = await c.p.send('Page.captureScreenshot', { format: 'png' });
            writeFileSync(join(OUT, `compare-${lang}-${width}.png`), Buffer.from(data, 'base64'));
            pictures++;
          }
        }
      }
      c.clock.go();
    }
    check(!wrong.length, wrong.join('\n    '));
  },

  async again(c) {
    await c.open({ ...JANUS, moves: true });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-info');
    await c.press('install');
    await c.shown('t-again');
    await sleep(600);
    await c.choose();
    await c.is('up-progress');
    // JanusOS is the device the user picked at the beginning: found again by itself
    await c.is('up-done', 120000);
    check(c.w.trust.numbers.length === 1, 'a second number');
  },

  async 'again-first'(c) {
    await c.open({ program: 'jbm', moves: true });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('backup');
    await c.press('install');
    await c.is('t-again', 120000);
    await c.shots('t-again-janus');
    await c.choose();
    await c.is('done');
    check(c.w.trust.numbers.length === 1, 'a second number');
  },

  async lost(c) {
    await c.open(BROKEN);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('fix-install');
    await c.at(20);
    c.clock.go();
    c.w.lose(8000);
    await c.shown('t-lost');
    // Found again by itself, and gone on with from its start, to its end
    await c.is('fix-install');
    await c.is('fix-done', 120000);
    check(c.w.trust.numbers.length === 1, 'a second number');
  },

  // Gone for more than a minute: the fold opens and the button is the main one, and nothing else moves
  async 'lost-long'(c) {
    await c.open(BROKEN);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('fix-install');
    await c.at(20);
    c.clock.go();
    c.w.lose(1e9);
    await c.is('t-lost');
    const looks = () => c.p.js(`(() => ({ open: document.querySelector('details').open, ghost: document.querySelector('[data-press=choose]').classList.contains('ghost'),
      focus: document.activeElement.localName,
      at: [...document.querySelectorAll('#head, #head *, #main *')].filter((e) => !e.closest('details, svg')).map((e) => { const r = e.getBoundingClientRect(); return [e.localName + '.' + (e.dataset.press ?? ''), r.x, r.y, r.width, e.childElementCount ? 0 : r.height]; }) }))()`);
    const seen = {};
    for (const where of ['phone', 'desk']) {
      await c.look(where, 'light');
      await sleep(200);
      seen[where] = await looks();
    }
    await c.p.js('document.querySelector("summary").focus()');
    check(!seen.desk.open && seen.desk.ghost, 'open or filled at once');
    await c.p.until('document.querySelector("details").open', 65000, 'the fold to open');
    for (const where of ['desk', 'phone']) {
      await c.look(where, 'light');
      await sleep(200);
      const now = await looks(), moved = seen[where].at.filter((x, i) => JSON.stringify(x) !== JSON.stringify(now.at[i]));
      check(now.open && !now.ghost && now.focus === 'summary', 'not open, not filled, or the focus gone');
      check(!moved.length, `moved, ${where}: ${JSON.stringify(moved.slice(0, 6))}`);
    }
    await c.look('desk', 'light');
    // Closed by the user, it stays so
    await c.p.js('document.querySelector("details").open = false');
    await sleep(1500);
    check(!(await looks()).open, 'opened again');
    await c.p.js('document.querySelector("details").open = true');
    await c.shots('t-lost-long');
    c.w.reachable = true;
    await c.choose();
    await c.is('fix-done', 120000);
  },

  async 'lost-stock'(c) {
    // Stopped at a message, not by a look at the bar as in at(): on a fast machine all of it is in by then
    await c.open({ ...STOCK, faults: { onWrite: (n) => { if (n === 20) c.clock.hold(); } } });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('helper');
    await c.p.until('Number(document.querySelector("[role=progressbar]")?.ariaValueNow) > 0', 10000, 'the bar to move');
    check(!c.w.log.includes('JBM in'), 'all of it is in');
    c.clock.go();
    c.w.lose(500);
    await c.shown('connect1-lost', 'connect1');
    await c.choose();
    await c.is('helper');
    await c.is('connect2', 120000);
  },

  async battery(c) {
    await c.open({ ...BROKEN, battery: 38 });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-battery');
    c.w.setBattery(38, false);
    await sleep(700);
    await c.shots('t-battery-charger');
    c.w.setBattery(null, true);
    await sleep(700);
    await c.shots('t-battery-unknown');
    check(!c.w.log.some((x) => /^answer 7/.test(x)), 'an install begun on a watch with 38%');
    c.w.setBattery(50, true);
    await c.is('fix-install');
    await c.is('fix-done', 120000);
  },

  async 'battery-first'(c) {
    await c.open({ program: 'jbm', battery: 38 });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('backup');
    await c.press('install');
    await c.shown('t-battery-first', 't-battery');
  },

  async model(c) {
    await c.open(STOCK, { picked: 'hk10promax', url: every });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.shown('t-model');
    check(!c.w.begun.length, 'something sent to the other model');
    await c.press('swap');
    await c.is('connect2', 120000);
    check(c.w.begun.length === 1 && c.w.program === 'jbm', 'the boot manager sent once');
  },

  async 'model-none'(c) {
    await c.open({ ...JANUS, model: 'hk10ultra' });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-model-none', 't-model');
  },

  // One of the two, but the release is not for it
  async 'model-later'(c) {
    await c.open({ ...JANUS, model: 'hk10promax' });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('t-model');
    check(await c.p.js('!document.querySelector("[data-press=swap]")'), 'switched to a watch the release is not for');
  },

  async notfound(c) {
    await c.open(STOCK);
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    c.b.cancel = true;
    await c.press('choose');
    await sleep(500);
    await c.press('notfound');
    await c.shown('t-notfound');
    await c.press('look');
    await c.is('connect1');
  },

  async failed(c) {
    await c.open({ ...BROKEN, takenOver: false, installed: false, broken: false, failTakeover: true });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('backup');
    await c.press('install');
    await c.shown('t-failed');
    check(await c.has('watch-failed'), 'the reason is not on the page');
    c.w.failTakeover = false;
    await c.press('again');
    await c.is('done', 120000);
  },

  async plain(c) {
    await c.open({ ...JANUS, before: ['janus'] });
    await c.press('way', 'up');
    await c.choose();
    await c.shown('up-info-plain', 'up-info');
  },

  async reload(c) {
    await c.open(BROKEN);
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('fix-install');
    await c.at(20);
    c.clock.go();
    await c.p.send('Page.reload');
    c.b.reload();
    // Nothing is written that nobody pressed for since
    const begun = c.w.begun.length;
    await c.shown('t-unfinished', 't-failed');
    check(!(await c.p.js('/Put it on its charger|放到充电器上/.test(document.querySelector("#content").innerText)')), 'to be put on the charger it says it is on');
    c.w.setBattery(80, false);
    await c.p.until('/Put it on its charger|放到充电器上/.test(document.querySelector("#content").innerText)', 3000, 'that it is off its charger');
    await c.shots('t-unfinished-charger');
    c.w.setBattery(80, true);
    // The line goes, and the button moves up: not pressed where it was
    await c.p.until('!/Put it on its charger|放到充电器上/.test(document.querySelector("#content").innerText)', 3000, 'that it is on its charger');
    check(c.w.begun.length === begun, 'an install begun by a page loaded again');
    await c.press('again');
    await c.is('fix-done', 120000);
    check(c.w.trust.numbers.length === 1, 'a second number after a reload');
  },

  async file(c) {
    await c.open(JANUS);
    await c.p.tap('.file summary');
    await c.shots('start-file');
    const pick = (file) => c.file('file', file);
    writeFileSync(join(tmp, 'other.zip'), 'no package');
    await pick(join(tmp, 'other.zip'));
    await c.p.until('document.querySelector(".wrong")', 3000, 'a file that is no package');
    await c.shots('start-file-wrong');
    await pick(PACKAGE);
    await c.p.until('document.querySelector(".file [data-press=file].link")', 3000, 'the package taken');
    await c.shots('start-file-taken');
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('up-info-file', 'up-info');
    await c.press('install');
    await c.is('up-done', 120000);
  },

  // Packages of the boot manager that somebody has: a newer one goes in; of the others the page says why not
  async 'file-helper'(c) {
    const put = (name, id, version) => writeFileSync(join(tmp, name), zip([{ id, data: jbmOf('hk10promaxplus', 240 * 1024, version) }]));
    put('update.zip', IMG.JBM, '0.0.9');
    put('old.zip', IMG.JBM, '0.0.1');
    put('install.zip', IMG.HCPU, '0.0.9');
    const from = async (watch, file, way = 'up') => {
      await c.open(watch);
      await c.p.tap('.file summary');
      await c.file('file', join(tmp, file));
      await c.p.until('document.querySelector(".file [data-press=file].link")', 3000, 'the package taken');
      await c.press('way', way);
      if (way === 'first') {
        await c.press('agree');
        await c.press('go');
      }
      await c.choose();
      if (watch.program === 'stock') return;
      await c.is('compare');
      c.answers('allows');
    };
    for (const [watch, file, way, name] of [[OLDER, 'install.zip', 'up', 'stock'], [STOCK, 'update.zip', 'first', 'jbm'], [OLDER, 'old.zip', 'up', 'newest'], [{}, 'update.zip', 'first', 'early']]) {
      await from(watch, file, way);
      await c.shown(`t-failed-file-${name}`, 't-failed');
      check(!c.w.flash.length, `${file}: something was written`);
      await c.close();
    }
    await from({ ...OLDER, janusVersion: VERSION, selfVersion: '0.0.9' }, 'update.zip');
    await c.shown('up-helper-file', 'up-helper');
    await c.press('renew');
    await c.is('helper-done', 120000);
    check(c.w.version === '0.0.9', 'the boot manager of the file');
  },

  // The watch's own firmware refuses for its battery
  async 'battery-stock'(c) {
    await c.open({ ...STOCK, faults: { abort: 79 } });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.shown('t-failed-battery', 't-failed');
  },

  // A program for the RAM: from the start's fold to its end, and what runs looked at from the page
  async ram(c) {
    await c.open(JANUS);
    writeFileSync(join(tmp, 'ram.zip'), ram('JanusOS 0.9.5+ram'));
    await c.p.tap('.file summary');
    await c.shots('start-dev');
    // Picked for the other of the two
    await c.file('file', join(tmp, 'ram.zip'));
    await c.p.until('document.querySelector("[data-press=toram]")', 3000, 'the offer of the other way');
    await c.shots('start-ram');
    await c.press('toram');
    await c.is('ram-file');
    await c.shots('ram-file-taken');
    check(await c.has('JanusOS 0.9.5+ram') && await c.has('is not changed') && !await c.has(CHANGES), 'its version, or a warning');
    await c.file('program', PACKAGE);
    await c.p.until('document.querySelector("[data-press=instead]")', 3000, 'one to be installed');
    await c.shots('ram-file-wrong');
    await c.press('instead');
    await c.is('start');
    await c.p.until('document.querySelector(".version [data-press=file]")', 3000, 'the package taken');
    await c.p.tap('[data-press=way][data-value=ram]');
    await c.shown('ram-file');
    await c.file('program', join(tmp, 'ram.zip'));
    await c.ready('run');
    await c.press('run');
    await c.shown('ram-connect');
    await c.p.js('document.querySelector("details").open = true');
    await c.shots('ram-connect-open');
    await c.choose();
    await c.is('compare');
    await c.shots('ram-compare');
    c.answers('allows');
    await c.is('ram-load');
    await c.at(40);
    await c.shots('ram-load');
    check(await c.p.js('document.querySelector(".home").disabled && !document.querySelector(".notice").innerText.includes("charger")'), 'the way out, or a charger');
    await c.shown('ram-done');
    check(c.w.flash.length === 0 && c.w.inRam.version === '0.9.5+ram', 'not from RAM');
    await c.press('check');
    await c.p.until('!document.querySelector("[data-press=check]")', 20000, 'the watch\'s word');
    await c.shots('ram-done-checked');
    check(await c.has('The watch answers: JanusOS 0.9.5+ram') && c.w.trust.numbers.length === 1, 'what runs');
    // The next one, as somebody has it who tries again and again
    await c.press('start');
    await c.is('start');
  },

  // A JanusOS for the RAM that is made to be installed: warned of with the file, and gone on with as with any other
  async 'ram-changes'(c) {
    await c.open(JANUS);
    writeFileSync(join(tmp, 'plain.zip'), ram('JanusOS 0.9.5', 'hk10promaxplus'));
    await c.p.tap('.file summary');
    await c.file('file', join(tmp, 'plain.zip'));
    await c.p.until('document.querySelector("[data-press=toram]")', 3000, 'the offer of the other way');
    const says = async (warns) => check(await c.has(CHANGES) === warns && !await c.p.js('/is not changed|nothing that is installed|installed is back/i.test(document.body.innerText)'), `${await c.p.js('document.documentElement.dataset.screen')}: what it may change`);
    await says(true);
    await c.shots('start-ram-changes');
    await c.press('toram');
    await c.ready('run');
    await says(true);
    await c.shots('ram-file-changes');
    await c.press('run');
    await c.is('ram-connect');
    await says(false);
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('ram-load');
    await c.at(40);
    await c.p.js('document.querySelector("details").open = true');
    await says(false);
    await c.shots('ram-load-changes');
    await c.is('ram-done');
    await says(false);
    await c.shots('ram-done-changes');
    check(c.w.inRam.version === '0.9.5' && c.w.trust.numbers.length === 1, 'not from RAM');
  },

  async 'ram-other'(c) {
    await c.open({ ...OTHER, program: 'jbm', backupOnly: true });
    await c.program(null, 'Blinky 1');
    await c.shots('ram-file-unnamed');
    await c.press('run');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('ram-fit');
    check(!c.w.begun.length && await c.p.js('document.querySelector("[data-press=go]").disabled'), 'goes without the tick');
    await c.press('agree');
    await c.press('go');
    await c.is('ram-done');
    await c.shots('ram-done-unnamed');
    check(c.w.flash.length === 0 && !(await c.p.js('!!document.querySelector("[data-press=check]")')), 'asked what cannot be');
  },

  async 'ram-refused'(c) {
    await c.open({ ...JANUS, model: 'hk10promax' });
    await c.program('hk10promaxplus');
    await c.press('run');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('ram-model');
    check(!c.w.begun.length, 'sent to another watch');
  },

  async 'ram-old'(c) {
    await c.open({ ...JANUS, ramLoad: false });
    await c.program('hk10promaxplus');
    await c.press('run');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('ram-cannot');
    await c.press('later');
    await c.is('start');
    check(!c.w.begun.length, 'sent to a boot manager that cannot');
  },

  async 'ram-stock'(c) {
    await c.open(OTHER);
    await c.program(null);
    await c.press('run');
    await c.choose();
    await c.shown('ram-stock', 'ram-cannot');
    check(!c.w.came, 'something sent to its own system');
  },

  async 'ram-failed'(c) {
    await c.open({ program: 'jbm', takenOver: true, installed: true, ram: 'fails' });
    await c.program('hk10promaxplus');
    await c.press('run');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('ram-failed', 't-failed');
  },

  async other(c) {
    await c.open(OTHER);
    await c.press('model', 'other');
    await c.p.until('document.querySelector("[data-press=way][data-value=other]")', 3000, 'its own way');
    check(await c.p.js('document.querySelectorAll(".ways [data-press=way]").length === 1'), 'another way beside it');
    await c.shots('start-other');
    await c.p.tap('.file summary');
    await c.shots('start-other-file');
    await c.press('way', 'other');
    await c.shown('other-before');
    check(await c.p.js('document.querySelector("[data-press=go]").disabled'), 'nothing goes on before the user agrees');
    await c.press('agree');
    await c.press('go');
    await c.shown('other-connect1');
    await c.choose();
    await c.is('helper');
    await c.at(45);
    await c.shots('other-helper');
    await c.is('other-connect2');
    await c.p.js('document.querySelector("details").open = true');
    await c.shots('other-connect2');
    await c.press('notfound');
    await c.is('t-notfound');
    await c.p.js('for (const d of document.querySelectorAll("details")) d.open = true');
    await c.shots('other-notfound');
    await c.press('tell');
    await c.shown('other-tell-gone', 'other-tell');
    await c.press('look');
    await c.is('other-connect2');
    await c.choose();
    await c.is('compare');
    await c.shots('other-compare');
    c.answers('allows');
    await c.shown('other-backup');
    await c.press('backup');
    await c.is('other-run');
    await c.at(31);
    await c.shots('other-run');
    // Nothing goes back before they say so
    await c.is('other-choose', 120000);
    await c.ready('putback');
    await c.shots('other-choose');
    await sleep(3000);
    check(!c.w.log.some((x) => /^answer (128|5) /.test(x)), 'its own system put back without a press');
    await c.press('putback');
    await c.shown('other-back');
    await c.shown('other-done');
    check(c.w.program === 'stock' && c.w.trust.numbers.length === 1 && !c.w.log.some((x) => /JanusOS/.test(x)), 'its own system runs, for one number, and nothing was installed');
    const link = await c.p.js('document.querySelector("#content a.btn").href');
    check(link.startsWith('https://github.com/JanusOS-Project/JanusOS/issues/new?title=Another%20watch%3A%20HK10%20ULTRA3&body='), link);
  },

  // The ULTRA3 as long as there is no release for it: the way there was for it before the page knew it
  async 'ultra3-none'(c) {
    await c.open(ULTRA3, { picked: 'hk10ultra3' });
    await c.p.until('document.querySelector("button.link[data-press=model]")', 3000, 'the way that there is');
    check(await c.p.js('[...document.querySelectorAll(".ways button")].every((b) => b.disabled)'), 'a way for a watch the release is not for');
    await c.shots('start-none-ultra3');
    await c.p.tap('button.link[data-press=model]');
    await c.press('way', 'other');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('other-connect2');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('other-backup');
    await c.ready('putback');
    await c.press('putback');
    await c.is('other-done');
    check(c.w.program === 'stock' && c.w.misfit && !c.w.log.some((x) => /JanusOS/.test(x)), 'its own system runs, and nothing was installed');
  },

  // And with one: the same as the others, of its own packages
  async ultra3(c) {
    await c.open(ULTRA3, { picked: 'hk10ultra3', url: every });
    await c.shown('start-ultra3', 'start');
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('connect2');
    await c.choose();
    await c.is('compare');
    await c.shots('compare-ultra3');
    c.answers('allows');
    await c.is('backup');
    await c.press('install');
    await c.is('done');
    check(c.w.program === 'janus' && !c.w.misfit, 'JanusOS runs, by way of its own boot manager');
  },

  // The boot manager of the other two on it: said, and nothing done without a press; then the first install
  async foreign(c) {
    await c.open(FOREIGN, { picked: 'hk10ultra3', url: every });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    await c.shots('compare-dark');
    c.answers('allows');
    await c.shown('t-foreign');
    await sleep(3000);
    check(c.w.program === 'jbm' && !c.w.begun.length && !c.w.log.some((x) => /^answer (128|5) /.test(x)), 'something done without a press');
    await c.press('putback');
    await c.shown('foreign-back', 'other-back');
    await c.is('other-look');
    await c.shots('foreign-look');
    await c.press('back');
    await c.is('before');
    check(c.w.program === 'stock' && !c.w.begun.length, 'its own system does not run');
  },

  // One that cannot be put back from there
  async 'foreign-never'(c) {
    await c.open({ ...FOREIGN, takenOver: true }, { picked: 'hk10ultra3', url: every });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('t-foreign');
    await c.shots('t-foreign-never');
  },

  // Back another day, and the browser has never had the watch's own device: they look
  async 'other-look'(c) {
    await c.helper();
    await c.press('putback');
    await c.shown('other-look');
    await c.press('back');
    await c.shown('other-done-none', 'other-done');
  },

  async 'other-stuck'(c) {
    await c.helper({ refuses: "The watch's two tables do not agree." });
    await c.press('putback');
    await c.is('other-stuck', 120000);
    await c.ready('putback');
    await c.shots('other-stuck');
    await c.press('tell');
    await c.shown('other-tell');
    await c.press('look');
    await c.is('other-stuck');
    c.w.refuses = null;
    await c.press('putback');
    await c.is('other-look', 20000);
  },

  // Failed half way: restarted by a press, and connected to again by itself
  async 'other-failed'(c) {
    await c.helper({ fails: 'Writing the table failed (-5): it may not start.' });
    await c.press('putback');
    await c.is('other-stuck', 20000);
    await c.ready('restart');
    await c.shots('other-stuck-failed');
    await c.press('restart');
    await c.is('other-look');
    await c.is('other-backup', 30000);
  },

  // Stopped, and the boot manager kept; and with the backup whole, the page loaded again
  async 'other-keep'(c) {
    await c.helper();
    await c.press('backup');
    await c.is('other-run');
    await c.at(10);
    c.clock.go();
    await c.press('stop');
    await c.is('other-choose', 20000);
    await c.ready('keep');
    await c.shots('other-choose-stopped');
    await c.press('backup');
    await c.is('other-run');
    await c.is('other-choose', 120000);
    await c.p.send('Page.reload');
    c.b.reload();
    await c.is('other-choose', 20000);
    await c.ready('keep');
    await c.press('keep');
    await c.shown('other-stays');
    const { connects } = c.w;
    await sleep(3000);
    check(c.w.program === 'jbm' && c.w.connects === connects, 'let go, and the boot manager there');
  },

  async 'other-lost'(c) {
    await c.helper();
    await c.press('backup');
    await c.is('other-run');
    await c.at(10);
    c.clock.go();
    c.w.lose(6000);
    await c.shown('other-lost', 't-lost');
    await c.is('other-run');
    await c.is('other-choose', 120000);
  },

  // The other one than was picked, both ways round
  async 'other-model'(c) {
    await c.open({ ...STOCK, model: 'hk10promaxplus' }, { picked: 'other' });
    await c.press('way', 'other');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.shown('t-model-known', 't-model');
    check(!c.w.begun.length, 'something sent to a watch that is known');
    await c.press('swap');
    await c.is('before');
    check((await c.p.js('localStorage.getItem("janus.model")')) === 'hk10promaxplus', 'the model is not kept');
  },

  async 'model-unknown'(c) {
    await c.open(OTHER);
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.shown('t-model-unknown', 't-model');
    await c.press('unknown');
    await c.is('other-before');
    check(!c.w.begun.length, 'something sent before they agreed');
  },

  // Both programs from before the session, JBM's slots at the old places: the boot manager first, then JanusOS
  async 'up-before'(c) {
    await c.open(BEFORE);
    await c.press('way', 'up');
    await c.choose();
    await c.is('up-info');
    await c.press('install');
    await c.is('helper-up');
    await c.at(20);
    await c.shots('helper-up');
    await c.p.until('Number(document.querySelector("[role=progressbar]")?.ariaValueNow) >= 85', 120000, 'the restart into the new one');
    await c.shots('helper-up-restarts');
    // The new one is another device
    await c.is('t-again', 60000);
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('up-done', 120000);
    check(c.w.trust.numbers.length === 1 && !c.w.before.length, 'not one number, or an old program left');
    check(c.w.log.indexOf('JBM in') < c.w.log.indexOf('JanusOS in'), c.w.log.join(' | '));
  },

  // Its trial fails, and the one from before is there again: said, and nothing sent until the user has it tried again
  async 'up-stayed'(c) {
    await c.open({ ...BEFORE, program: 'jbm', broken: true, moves: false, failTrials: 1 });
    await c.press('way', 'up');
    await c.choose();
    await c.is('helper-up');
    await c.shown('t-stayed', 't-failed');
    check(await c.has('jbm-stayed'), 'the code is not on the page');
    const sent = c.w.begun.length;
    await sleep(3000);
    check(c.w.begun.length === sent, 'sent once more by itself');
    await c.press('again');
    await c.is('compare', 120000);
    c.answers('allows');
    await c.is('fix-done', 120000);
  },

  // JanusOS and the boot manager both have a newer one: one press, the boot manager first
  async both(c) {
    await c.news(OLDER);
    await c.shown('up-both', 'up-info');
    await c.press('install');
    await c.is('helper-up');
    await c.at(20);
    await c.shots('helper-up-newer');
    await c.shown('up-both-done', 'up-done');
    check(c.w.version === HELPER.version && c.w.janusVersion === VERSION && c.w.trust.numbers.length === 1, 'not both of them, or more than one number');
    check(c.w.log.indexOf('JBM in') < c.w.log.indexOf('JanusOS in'), c.w.log.join(' | '));
  },

  // The boot manager alone has one
  async helper(c) {
    await c.news({ ...OLDER, janusVersion: VERSION });
    await c.shown('up-helper');
    await c.press('renew');
    await c.is('helper-up');
    await c.at(20);
    await c.shots('helper-up-alone');
    await c.shown('helper-done');
    check(c.w.version === HELPER.version && !c.w.log.includes('JanusOS in') && c.w.program === 'janus', c.w.log.join(' | '));
  },

  // JanusOS does not say which boot manager there is: with news of its own, and as the newest, where it can be looked at
  async unseen(c) {
    await c.news({ ...OLDER, janusInfo: 6 });
    await c.shown('up-info-unseen', 'up-info');
    await c.close();
    await c.news({ ...OLDER, janusVersion: VERSION, janusInfo: 6, version: HELPER.version });
    await c.shown('up-latest-unseen', 'up-latest');
    await c.press('renew');
    await c.shown('helper-look');
    await c.shown('helper-done-newest', 'helper-done');
    check(!c.w.flash.length && c.w.program === 'janus', 'something written, or JanusOS does not run');
  },

  // The new boot manager does not start, and the one from before starts JanusOS again: on with that one, by a press; and for it alone
  async 'helper-stayed'(c) {
    await c.news({ ...OLDER, failTrials: 1 });
    await c.press('install');
    // The watch crashed: no key is left
    await c.is('helper-up');
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-helper-stayed', 't-failed');
    check(await c.has('jbm-stayed'), 'the code is not on the page');
    await c.press('onward');
    await c.is('up-done');
    check(c.w.version === '0.0.1' && c.w.janusVersion === VERSION, 'not with the old one');
    await c.close();
    await c.news({ ...OLDER, janusVersion: VERSION, janusInfo: 6, failTrials: 1 });
    await c.press('renew');
    await c.is('helper-up');
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-helper-alone', 't-failed');
    await c.press('later');
    await c.is('start');
    await sleep(1500);
    check(c.w.program === 'janus', 'JanusOS was not started');
  },

  // A boot manager too old for the JanusOS there is, on a watch it has not taken over: its own system back, as a way out
  async behind(c) {
    await c.open({ program: 'jbm', version: '0.0.0' });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.is('backup');
    await c.ready('install');
    await c.press('install');
    await c.shown('t-behind', 't-failed');
    check(!c.w.flash.length && !c.w.begun.length, 'something written');
    await c.press('putback');
    // The page has never seen that one, and asks
    await c.is('other-look');
    check(c.w.program === 'stock', 'its own system is not back');
  },

  // A newer JanusOS that nothing here can install: said on every screen with a choice, and the newest that can be is offered
  async held(c) {
    await c.open(STOCK, { picked: 'hk10promax', url: held });
    await c.p.until(`document.querySelector(".wrong")?.innerText.includes("${NEXT}")`, 5000, 'why there is none for this watch');
    await c.shots('start-none-held');
    await c.press('model', 'hk10promaxplus');
    await c.shown('start-held', 'start');
    await c.close();
    await c.news(OLDER, { url: held });
    check(await c.has(`JanusOS ${NEXT}`), 'the newer one is not named');
    await c.shown('up-info-held', 'up-info');
    await c.close();
    await c.news({ ...OLDER, janusVersion: VERSION, version: HELPER.version }, { url: held });
    await c.shown('up-latest-held', 'up-latest');
    await c.close();
    await c.open({ ...OLDER, model: 'hk10promax' }, { url: held });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-model-held', 't-model');
    check(!c.w.flash.length, 'something written');
  },

  // A partition table there cannot be, with JanusOS and at JBM's menu: nothing but a backup
  async 'table-janus'(c) {
    await c.open({ ...JANUS, places: MIXED });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-table-janus', 't-failed');
    check(await c.has('table-unknown, version JanusOS'), 'the code is not on the page');
  },

  async table(c) {
    await c.open({ ...BROKEN, places: MIXED, nand: { blocks: 128 } });
    await c.press('way', 'up');
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-table', 't-failed');
    await c.press('chip');
    await c.shown('t-table-run', 'other-run');
    await c.p.until('document.documentElement.dataset.screen === "t-failed"', 120000, 'the end of the backup');
    await c.shots('t-table-kept');
    check(!await c.p.js('!!document.querySelector("[data-press=chip], [data-press=again], [data-press=putback]")'), 'more to press');
    check(!c.w.flash.length && !c.w.begun.length, 'something written');
  },

  async chip(c) {
    await c.open({ ...STOCK, model: 'hk10promaxplus', backupOnly: true, nand: { blocks: 128 } });
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose();
    await c.is('connect2', 30000);
    await c.choose();
    await c.is('compare');
    c.answers('allows');
    await c.shown('t-chip');
    await c.press('chip');
    await c.is('other-run');
    await c.is('other-choose', 120000);
    await c.ready('putback');
    await c.press('putback');
    await c.is('other-done', 20000);
    check(c.w.program === 'stock', 'its own system is not back');
  },
};

const t0 = Date.now(), mine = parts();
for (const [name, run] of Object.entries(CASES)) {
  if ((ONLY.length && !ONLY.includes(name)) || !mine()) continue;
  const c = new Case(name), t = Date.now();
  let why = null;
  try {
    await run(c);
    if (c.said.length) why = `the page said: ${[...new Set(c.said)].slice(0, 5).join('\n    ')}`;
  } catch (e) {
    why = `${e.stack}\n    ${[...new Set(c.said ?? [])].slice(0, 5).join('\n    ')}\n    ${c.w?.log.slice(-12).join(' | ')}`;
  }
  await c.close();
  if (why) failed++;
  console.log(`${why ? 'FAILED' : 'ok'} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)${why ? `\n    ${why}` : ''}`);
}
await chrome.stop();
server.close();
server2.close();
server3.close();
rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log(`${failed ? `${failed} failed` : 'all passed'}, ${pictures} pictures in ${OUT}, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
