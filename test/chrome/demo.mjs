#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   demo.mjs [OUT] [CASE...]
 *
 * The demo (../demo/) in a headless Chrome, as its user has it: files alone from a server that knows nothing, at
 * an address that is no secure context, so without the browser's Bluetooth and ciphers. Every way is gone from its
 * beginning to its end by pressing what is on the screen, with everything that the panel can have happen on it, in both
 * languages. Neither the page nor the panel may say a word on the console or ask another host for anything. Pictures
 * are left in OUT.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

import { SCREENS } from '../../page/view.js';
import { ROOT } from '../../tools/release.mjs';
import { STATES } from '../demo/states.mjs';
import { words } from '../demo/texts.mjs';
import { parts } from '../part.mjs';
import { HELPER, NEWEST } from '../releases.mjs';
import { Page, sleep, startChrome } from './chrome.mjs';

const OUT = resolve(process.argv[2] ?? join(ROOT, 'out', 'demo')), ONLY = process.argv.slice(3);
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'webota-demo-'));

// ---- the files, as python3 -m http.server gives them out

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const { pathname } = new URL(q.url, 'http://localhost'), file = normalize(join(ROOT, pathname.endsWith('/') ? `${pathname}index.html` : pathname));
  const data = await readFile(file).catch(() => null);
  if (data) r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
  else r.writeHead(404).end();
});
await new Promise((yes) => server.listen(0, '127.0.0.1', yes));
// This machine by an address that Chrome does not take for it: no secure context, as at any other on plain http
const ORIGIN = `http://0.0.0.0:${server.address().port}`, DEMO = `${ORIGIN}/test/demo/`;

// ---- the demo's user

const check = (ok, what) => { if (!ok) throw new Error(what); };
const ENDS = 60000;

class Case {
  constructor(name, lang) { Object.assign(this, { name, lang, said: [] }); }

  async open({ phone = false } = {}) {
    const p = this.p = await Page.open(chrome.port);
    p.on((method, m) => {
      if (method === 'Runtime.exceptionThrown') this.said.push(m.exceptionDetails.exception?.description ?? m.exceptionDetails.text);
      if (method === 'Log.entryAdded') this.said.push(`${m.entry.level}: ${m.entry.text} ${m.entry.url ?? ''}`);
      if (method === 'Runtime.consoleAPICalled' && m.type !== 'debug') this.said.push(`${m.type}: ${m.args.map((a) => a.value ?? a.description).join(' ')}`);
      if (method === 'Network.requestWillBeSent' && !/^(data|blob):/.test(m.request.url) && !m.request.url.startsWith(ORIGIN)) this.said.push(`asked for ${m.request.url}`);
      if (method === 'Page.javascriptDialogOpening') p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    });
    for (const d of ['Page', 'Runtime', 'Log', 'Network']) await p.send(`${d}.enable`);
    await p.send('Emulation.setUserAgentOverride', { userAgent: 'Chrome', acceptLanguage: this.lang === 'zh' ? 'zh-CN' : 'en-US' });
    await this.look(phone);
    await p.send('Page.navigate', { url: DEMO });
    await this.is('start');
    check(await p.js('!isSecureContext && !crypto.subtle && !navigator.bluetooth'), 'the browser has what the demo is to do without');
    await p.until(`document.querySelector('iframe').contentDocument.documentElement.lang.startsWith('${this.lang}') && document.documentElement.lang.startsWith('${this.lang}')`, 3000, 'the language');
  }

  look(phone) {
    const [width, height] = phone ? [390, 844] : [1440, 900];
    return this.p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone });
  }

  async picture(name) {
    await this.p.js('Promise.all([document, frames[0].document].map((d) => d.fonts.ready)).then(() => new Promise((r) => setTimeout(r, 200)))');
    const { data } = await this.p.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `${name}-${this.lang}.png`), Buffer.from(data, 'base64'));
  }

  now() { return this.p.js('demo.screen'); }

  is(screen, ms = ENDS) {
    return this.p.until(`demo.screen === ${JSON.stringify(screen)}`, ms, `${this.name}: ${screen}`).catch(async (e) => {
      throw new Error(`${e.message}, but ${await this.p.js('demo.screen + ": " + frames[0].document.querySelector("#content")?.innerText')}`);
    });
  }

  // As fast as it goes, where only a bar moves; the numbers, chooser and pauses stay as they are
  hurry() { return this.p.js('(() => { const { speed } = demo; demo.speed = function () { return speed.call(this) > 1 ? 100 : 1; }; })()'); }

  // A press where a finger would: inside the page's frame, or in the panel and the windows over the page. The panel
  // is drawn anew every 150 ms, and what is above may come or go then: pressed once it stays where it is
  async tap(selector, inside) {
    const find = `() => {
      const f = document.querySelector('iframe'), d = ${inside ? 'f.contentDocument' : 'document'}, e = d.querySelector(${JSON.stringify(selector)});
      if (!e || e.disabled) return null;
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect(), o = f.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return ${inside ? '{ e, x, y, dx: o.x, dy: o.y }' : '{ e, x, y }'};
    }`, what = `${this.name}: ${selector}`, seen = inside ? `() => {
      const found = (${find})();
      return found && document.elementFromPoint(found.x + found.dx, found.y + found.dy) === document.querySelector('iframe') ? found : null;
    }` : find;
    if (!inside) {
      const at = () => this.p.until(`(() => { const found = (${find})(); return found && { y: found.y }; })()`, 10000, `${what} to be pressed`);
      for (let last = null, now = await at(); now.y !== last?.y;) {
        last = now;
        await sleep(200);
        now = await at();
      }
    }
    await this.p.strike(seen, what);
  }

  press(what, value) { return this.tap(`[data-press="${what}"]${value ? `[data-value="${value}"]` : ''}`, true); }
  panel(what, value = '') { return this.tap(`#bench [data-do="${what}"]${value ? `[data-value="${value}"]` : ''}`, false); }
  window(answer) { return this.tap(`#windows [data-answer="${answer}"]`, false); }

  // The chooser, with the watch in it by the name it has now
  async choose(name) {
    await this.press('choose');
    await this.p.until(`document.querySelector('#windows .row')?.innerText.trim() === ${JSON.stringify(name)}`, 15000, `${this.name}: ${name} in the chooser`);
    await this.window('yes');
  }

  // One of the demo's files, in the window it has in place of the browser's own
  async file(what, which) {
    await this.tap(`label:has([data-press="${what}"])`, true);
    await this.window(which);
  }

  // The panel's, opened for it where it is folded, and folded again
  async bench(what, value) {
    const folded = await this.p.js('!document.body.classList.contains("open")');
    if (folded) await this.panel('open', 'yes');
    await this.panel(what, value);
    if (folded) await this.panel('open', 'no');
  }

  // The number on the page is the watch's
  async compare() {
    await this.is('compare');
    check(await this.p.js('frames[0].document.querySelector(".num").innerText.replace(/\\D/g, "") === demo.watch.asks.digits'), 'the number is not the watch\'s');
  }

  async allow() {
    await this.compare();
    await this.panel('answer', 'yes');
  }

  // Each way to where it has its watch connected and can begin
  async first(name) {
    await this.press('way', 'first');
    await this.sends(name);
  }

  // The first install from its first screen to where the boot manager is connected; met, which the browser has met before
  async sends(name = 'HK10 PRO MAX+', met = false) {
    await this.is('before');
    await this.press('agree');
    await this.press('go');
    await this.is('connect1');
    await this.choose(name);
    await this.is('helper');
    if (met) return;
    await this.is('connect2');
    await this.choose('Janus Boot Manager');
  }

  async up() {
    await this.press('way', 'up');
    await this.is('up-connect');
    await this.choose('JanusOS');
    await this.allow();
  }

  async fix() {
    await this.press('way', 'up');
    await this.press('nostart');
    await this.is('fix-nostart');
    await this.press('seen');
    await this.is('fix-connect');
    await this.choose('Janus Boot Manager');
  }

  // A watch the page does not know, to where its backup can begin
  async other({ name = 'HK10 LITE', sent = true } = {}) {
    await this.press('model', 'other');
    await this.press('way', 'other');
    await this.is('other-before');
    await this.press('agree');
    await this.press('go');
    await this.is('other-connect1');
    await this.choose(name);
    if (sent) {
      await this.is('helper');
      await this.is('other-connect2');
      await this.choose('Janus Boot Manager');
      await this.allow();
    }
    await this.is('other-backup');
  }

  // Its backup, the hour of it not sat through; ms, how long that may take
  async kept(ms) {
    await this.window('yes');
    await this.is('other-run');
    await this.panel('skip');
    await this.is('other-choose', ms);
    check(await this.p.js('!!frames[0].document.querySelector(".report")'), 'the backup is not there');
  }

  async its(name = 'HK10 LITE') { check(await this.p.js(`demo.watch.w.program === 'stock' && demo.watch.w.stockName === '${name}'`), 'the watch does not run its own system'); }

  // A program for the watch's RAM, from the start to where the watch is picked. The fold stays open once it was
  async ram(which) {
    if (!await this.p.js('frames[0].document.querySelector(".file").open')) await this.tap('.file summary', true);
    await this.press('way', 'ram');
    await this.is('ram-file');
    await this.file('program', which);
    await this.press('run');
    await this.is('ram-connect');
  }

  // How far it is loaded at least
  loads(percent) { return this.p.until(`demo.screen === 'ram-load' && Number(frames[0].document.querySelector('[role=progressbar]').ariaValueNow) >= ${percent}`, 30000, `${this.name}: ${percent}% loaded`); }

  // What runs is from RAM, by the panel too once it is up, and nothing else has changed on the watch
  async fromRam(version) {
    await this.is('ram-done');
    const [inRam, flash] = await this.p.js('[demo.watch.w.inRam, demo.watch.w.flash]');
    check(inRam?.version === version && !flash.length, `not from RAM alone: ${JSON.stringify(inRam)}, ${flash}`);
    const says = words(this.lang)(version ? 'program.ram' : 'program.ram.own', { version });
    await this.p.until(`document.querySelector('#bench').innerText.includes(${JSON.stringify(says)})`, 10000, `${this.name}: "${says}" in the panel`);
  }

  // By its key: what is installed is back
  async restarted(program) {
    await this.bench('event', 'restart');
    await this.p.until(`demo.watch.up && !demo.watch.w.inRam && demo.watch.w.program === '${program}'`, 15000, `${this.name}: ${program} after the restart`);
  }

  // The page and all of the demo loaded again: what is asked next is asked of the new one
  async reload() {
    await this.p.js('window.before = true');
    await this.p.send('Page.reload');
    await this.p.until('!window.before && window.demo?.screen', 10000, 'the demo loaded again');
  }

  // The browser's own back; and how many entries the demo has added to its history, and which of them it is at
  async entries() {
    const { currentIndex, entries } = await this.p.send('Page.getNavigationHistory');
    this.before ??= { at: currentIndex, all: entries.length };
    return { is: [currentIndex - this.before.at, entries.length - this.before.all], to: entries[currentIndex - 1]?.id };
  }

  async added(want, what) {
    const { is } = await this.entries();
    check(String(is) === String(want), `${what}: ${is} in the history, not ${want}`);
  }

  async back() { await this.p.send('Page.navigateToHistoryEntry', { entryId: (await this.entries()).to }); }

  async runs(version = NEWEST.version) { check(await this.p.js(`demo.watch.w.program === 'janus' && demo.watch.w.janusVersion === '${version}'`), `the watch does not run JanusOS ${version}`); }

  // How long fn takes, in seconds
  async takes(fn, least, most, what) {
    const t = Date.now();
    await fn();
    const s = (Date.now() - t) / 1000;
    check(s >= least && s <= most, `${what} took ${s.toFixed(1)} s, not ${least} to ${most}`);
    console.log(`    ${what}: ${s.toFixed(1)} s`);
  }

  async close() {
    await this.p?.send('Page.close').catch(() => {});
    this.p?.close();
  }
}

// ---- a program from RAM, on a desk and on a phone

// From JanusOS, by both of the places for a file; cut short in each way there is; looked at at its end, and gone
async function loads(c, phone = false) {
  const at = phone ? 'phone-ram' : 'ram', its = 'ram-hk10promaxplus';
  await c.open({ phone });
  await c.tap('.file summary', true);
  await c.press('way', 'ram');
  await c.is('ram-file');
  await c.tap('label:has([data-press=program])', true);
  await c.p.until('document.querySelectorAll("#windows .row").length === 6', 3000, 'the files');
  check(await c.p.js('(() => { const r = document.querySelector("#windows .window").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()'), 'the files do not fit');
  await c.picture(`${at}-files`);
  await c.window('no');
  // One that is to be installed goes there, and one for RAM comes back from there
  await c.file('program', 'janus');
  await c.p.until('frames[0].document.querySelector("[data-press=instead]")', 3000, 'one to be installed');
  await c.picture(`${at}-file-wrong`);
  await c.press('instead');
  await c.is('start');
  await c.p.until(`frames[0].document.querySelector(".version")?.innerText.includes(${JSON.stringify(NEWEST.version)})`, 3000, 'the package taken');
  await c.tap('.version button[data-press=file]', true);
  await c.p.until('!frames[0].document.querySelector("button[data-press=file]")', 3000, 'the package put away');
  await c.file('file', its);
  await c.press('toram');
  await c.is('ram-file');
  await c.p.until('frames[0].document.querySelector("[data-press=run]")', 3000, 'the program taken');
  await c.picture(`${at}-file`);
  await c.press('run');
  await c.is('ram-connect');
  await c.picture(`${at}-connect`);
  await c.choose('JanusOS');
  await c.allow();
  await c.loads(30);
  await c.picture(`${at}-load`);
  check(await c.p.js('frames[0].document.querySelector(".home").disabled'), 'left while it is loaded');
  // Lost, it is loaded again by itself; stopped, the file is still there, and so is the link
  await c.bench('event', 'lose');
  await c.is('t-lost');
  await c.loads(10);
  await c.press('halt');
  await c.is('ram-file');
  await sleep(1500);
  check(await c.p.js('demo.screen === "ram-file" && demo.watch.linked && demo.watch.w.program === "jbm" && !demo.watch.w.inRam'), 'not stopped');
  await c.press('run');
  await c.fromRam('0.0.3+ram');
  await c.picture(`${at}-done`);
  // Asked: the watch by its key, without a number. After a restart it is what is installed that answers
  const asks = async () => {
    await c.press('check');
    await c.p.until('document.querySelector("#windows .row")?.innerText.trim() === "JanusOS"', 15000, 'JanusOS in the chooser');
    await c.window('yes');
  };
  await asks();
  await c.p.until('frames[0].document.querySelector("#content .checks.ok")?.innerText.includes("0.0.3+ram")', 15000, 'the watch\'s word');
  await c.picture(`${at}-done-checked`);
  await c.restarted('janus');
  await c.runs();
  await c.press('start');
  await c.is('start');
  await c.ram(its);
  await c.choose('JanusOS');
  await c.allow();
  await c.fromRam('0.0.3+ram');
  await c.restarted('janus');
  await asks();
  await c.p.until(`frames[0].document.querySelector("#content .keep")?.innerText.includes(${JSON.stringify(NEWEST.version)})`, 15000, 'that it runs no more');
  check(await c.p.js('demo.watch.w.trust.numbers.length') === 1, 'a second number');
}

// Each watch it can be: the boot manager alone, one that is not known, and those that take none; and the way out of
// each screen that has one
async function watches(c, phone = false) {
  const at = phone ? 'phone-ram' : 'ram', JBM = 'Janus Boot Manager';
  const begins = async (state, which, name) => {
    await c.bench('state', state);
    await c.is('start');
    await c.ram(which);
    await c.choose(name);
    if (name === JBM || name === 'JanusOS') await c.allow();
  };
  await c.open({ phone });
  await begins('half', 'ram-hk10promaxplus', JBM);
  await c.fromRam('0.0.3+ram');
  await c.restarted('jbm');
  await begins('kept', 'ram-none', JBM);
  await c.is('ram-fit');
  await c.picture(`${at}-fit`);
  check(await c.p.js('frames[0].document.querySelector("[data-press=go]").disabled && !demo.watch.w.begun.length'), 'goes without the tick');
  await c.press('agree');
  await c.press('go');
  await c.is('ram-load');
  await c.fromRam(null);
  await c.picture(`${at}-done-own`);
  check(await c.p.js('!frames[0].document.querySelector("[data-press=check]") && !demo.watch.w.dev?.gatt.connected'), 'asked what has no Bluetooth');
  await c.restarted('jbm');
  await begins('stock', 'ram-hk10promaxplus', 'HK10 PRO MAX+');
  await c.is('ram-cannot');
  await c.picture(`${at}-cannot-stock`);
  await begins('unknown', 'ram-none', 'HK10 LITE');
  await c.is('ram-cannot');
  check(await c.p.js('!demo.watch.w.came'), 'something sent to its own system');
  await begins('noram', 'ram-hk10promaxplus', JBM);
  await c.is('ram-cannot');
  check(await c.p.js('frames[0].document.querySelector("#content").innerText.includes("0.0.0")'), 'not the version of the boot manager');
  await c.picture(`${at}-cannot`);
  await c.press('later');
  await c.is('start');
  await c.p.until('demo.watch.up && demo.watch.w.program === "janus"', 15000, 'JanusOS started');
  await begins('newest', 'ram-hk10promax', 'JanusOS');
  await c.is('ram-model');
  await c.picture(`${at}-model`);
  check(await c.p.js('!demo.watch.w.begun.length'), 'something sent to the other model');
  await c.press('refile');
  await c.is('ram-file');
  await c.press('start');
  await c.is('start');
  await c.bench('state', 'auto');
  for (const s of ['ram-file', 'ram-connect', 'ram-cannot', 'ram-model', 'ram-fit', 'ram-load', 'ram-done']) {
    if (!await c.p.js('document.body.classList.contains("open")')) await c.panel('open', 'yes');
    if (!await c.p.js('document.querySelector("#more details").open')) await c.tap('#bench summary', false);
    await c.panel('jump', s);
    await c.p.until(`!demo.hurry && demo.screen === '${s}'`, 30000, `the way to ${s}`);
    if (s === 'ram-load') await c.press('halt');
    await c.press('start');
    await c.is('start');
    check(!await c.p.js('demo.watch.linked'), `still connected after ${s}`);
  }
}

// ---- the cases

const CASES = {
  // At the speed the demo has: what somebody sits through. Nobody answers the watch: it goes on by itself
  async first(c) {
    await c.open();
    await c.picture('start');
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.press('choose');
    await c.p.until('document.querySelector("#windows .row")', 3000, 'the chooser');
    await c.picture('chooser');
    await c.window('yes');
    await c.is('helper');
    await c.picture('helper');
    await c.is('connect2');
    await c.choose('Janus Boot Manager');
    await c.compare();
    await c.picture('compare');
    await c.takes(() => c.is('backup'), 3, 8, 'the watch\'s own answer');
    await c.press('install');
    const parts = new Set();
    await c.takes(async () => {
      await c.is('install');
      while (await c.now() === 'install') {
        parts.add(await c.p.js('[...frames[0].document.querySelectorAll(".jobs li")].findIndex((e) => e.className === "now")'));
        await sleep(50);
      }
    }, 14, 30, 'an install');
    check([0, 1, 2, 3].every((i) => parts.has(i)), `the parts seen are ${[...parts]}`);
    await c.is('done');
    await c.runs();
    await c.picture('done');
    await c.panel('begin');
    await c.is('start');
    check(await c.p.js('demo.watch.w.program') === 'stock', 'the watch is not a new one');
  },

  async backup(c) {
    await c.open();
    await c.first();
    await c.allow();
    await c.is('backup');
    // The picker, closed without a file: still there to be asked again
    await c.press('backup');
    await c.p.until('document.querySelector("#windows .file")', 3000, 'the picker');
    await c.picture('save');
    await c.window('no');
    await sleep(300);
    await c.is('backup');
    await c.press('backup');
    await c.window('yes');
    await c.takes(async () => {
      await c.is('backup-run');
      await sleep(4000);
      await c.picture('backup-run');
      await c.is('install');
    }, 9, 25, 'a backup');
    await c.hurry();
    await c.is('done');
    await c.runs();
    // The backup given up in its middle, at the real pace of its chip too
    for (const pace of ['quick', 'real']) {
      await c.panel('begin');
      await c.is('start');
      await c.panel('pace', pace);
      await c.first();
      await c.allow();
      await c.is('backup');
      await c.press('backup');
      await c.window('yes');
      await c.is('backup-run');
      await sleep(1500);
      await c.press('skipbackup');
      await c.is('install', 10000);
    }
    await c.panel('pace', 'quick');
    await c.is('done');
  },

  async up(c) {
    await c.open();
    await c.hurry();
    await c.up();
    await c.is('up-info');
    await c.press('install');
    await c.is('up-done');
    await c.runs();
    // As it is, it is up to date now; a test build of the same number is not, and a newer one is left alone
    await c.panel('state', 'newest');
    await c.is('start');
    await c.up();
    await c.is('up-latest');
    await c.press('start');
    await c.is('start');
    await c.panel('state', 'test');
    await c.up();
    await c.is('up-info');
  },

  // The boot manager and JanusOS apart: what there is a newer one of, and what comes of it
  async apart(c) {
    const has = (helper, janus) => c.p.js(`demo.watch.w.program === 'janus' && demo.watch.w.version === '${helper}' && demo.watch.w.janusVersion === '${janus}'`);
    const at = async (state, screen) => {
      await c.panel('state', state);
      await c.is('start');
      await c.up();
      await c.is(screen);
      await c.picture(`apart-${state}`);
    };
    await c.open();
    await c.hurry();
    await at('janus', 'up-info');
    await c.press('install');
    await c.is('up-done');
    check(await has(HELPER.version, NEWEST.version), 'not JanusOS alone');
    await at('helper', 'up-helper');
    await c.press('renew');
    await c.is('helper-done');
    check(await has(HELPER.version, NEWEST.version), 'not the boot manager');
    await at('both', 'up-info');
    await c.press('install');
    await c.is('helper-up');
    await c.is('up-done');
    check(await has(HELPER.version, NEWEST.version), 'not both of them');
    await at('unseen', 'up-latest');
    await c.press('renew');
    await c.is('helper-done');
    check(await has(HELPER.version, NEWEST.version), 'not the boot manager that was not seen');
    // The first time it does not start: said, and by a press it does
    await at('stayed', 'up-info');
    await c.press('install');
    await c.is('t-failed');
    await c.picture('apart-stayed-said');
    check(!await has(HELPER.version, NEWEST.version), 'the update took');
    await c.press('again');
    await c.is('up-done');
    check(await has(HELPER.version, NEWEST.version), 'not both of them in the end');
  },

  // Every way a version can be chosen, at a watch of each kind
  async version(c) {
    const pick = (v) => c.p.js(`(() => { const e = frames[0].document.querySelector('[data-press=version]'); e.value = '${v}'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const picked = (v) => c.p.until(`frames[0].document.querySelector('[data-press=version]')?.value === '${v}'`, 5000, `${v} picked`);
    await c.open();
    await c.hurry();
    await picked('0.0.2');
    // Over a reload of the page and of the demo; begun again, it is another visit
    await pick('0.0.0');
    for (const load of [() => c.panel('event', 'reload'), () => c.reload()]) {
      await load();
      await c.is('start');
      await picked('0.0.0');
    }
    await c.picture('version-start');
    await c.panel('begin');
    await picked('0.0.2');
    await c.press('model', 'hk10promax');
    await picked('0.0.3');
    await c.press('model', 'hk10promaxplus');
    await picked('0.0.2');
    // From 0.0.1: the newest, the one still to be tried, the same, and an older one, which is put on
    await c.hurry();
    await c.up();
    await c.is('up-info');
    await c.picture('version-newer');
    await pick('0.0.3');
    await sleep(100);
    await c.is('up-info');
    await pick('0.0.1');
    await c.is('up-latest');
    await c.picture('version-same');
    await pick('0.0.0');
    await c.is('up-info');
    await c.picture('version-older');
    await c.press('install');
    await c.is('up-done');
    await c.runs('0.0.0');
    for (const [state, has] of [['pre', '0.0.3'], ['newer', '0.0.4']]) {
      await c.panel('state', state);
      await c.up();
      await c.is('up-latest');
      await picked(has);
      await pick('0.0.2');
      await c.is('up-info');
    }
    // The first install of one that is chosen
    await c.panel('state', 'stock');
    await picked('0.0.2');
    await pick('0.0.3');
    await c.first();
    await c.allow();
    await c.is('backup');
    await c.press('install');
    await c.is('done');
    await c.runs('0.0.3');
  },

  async fix(c) {
    await c.open();
    await c.hurry();
    await c.fix();
    await c.allow();
    await c.is('fix-install');
    await c.is('fix-done');
    await c.runs();
    // Half an install, begun as an update: the page sees for itself that it is to be repaired
    await c.panel('state', 'half');
    await c.press('way', 'up');
    await c.choose('Janus Boot Manager');
    await c.allow();
    await c.is('fix-done');
  },

  async refused(c) {
    await c.open();
    await c.hurry();
    await c.panel('event', 'refuse');
    await c.press('way', 'up');
    await c.choose('JanusOS');
    // By itself, as armed; then by the button in the panel, then by the one on the watch that the page draws
    await c.is('t-refused');
    await c.choose('JanusOS');
    await c.compare();
    await c.panel('answer', 'no');
    await c.is('t-refused');
    await c.choose('JanusOS');
    await c.compare();
    await c.tap('.scr .pill.no', true);
    await c.is('t-refused');
    // Three are enough for the watch: ten minutes, not sat through
    await c.choose('JanusOS');
    await c.is('t-wait');
    await c.panel('skip');
    await c.p.until('!frames[0].document.querySelector("[data-press=choose]").disabled', 5000, 'the wait to be over');
    await c.choose('JanusOS');
    await c.compare();
    await c.tap('.scr .pill.go', true);
    await c.is('up-info');
  },

  async lost(c) {
    await c.open();
    await c.fix();
    await c.allow();
    await c.is('fix-install');
    await c.panel('event', 'lose');
    await c.is('t-lost');
    await c.is('fix-install');
    // For good: the page's help after a minute, not sat through, then found again
    await c.panel('event', 'gone');
    await c.is('t-lost');
    await c.picture('t-lost');
    await c.panel('skip');
    await c.p.until('frames[0].document.querySelector("details").open', 5000, 'the help');
    await c.press('choose');
    await c.p.until('document.querySelector("#windows .none")', 3000, 'an empty chooser');
    await c.window('no');
    await c.panel('event', 'gone');
    await c.hurry();
    await c.is('fix-done');
    // While the boot manager is sent, at the demo's own speed again: back to the choice of the watch
    await c.p.js('delete demo.speed');
    await c.panel('begin');
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose('HK10 PRO MAX+');
    await c.is('helper');
    await c.panel('event', 'lose');
    await c.is('connect1');
    await sleep(4500);
    await c.choose('HK10 PRO MAX+');
    await c.is('connect2');
  },

  async power(c) {
    await c.open();
    await c.panel('event', 'low');
    await c.fix();
    await c.allow();
    await c.is('t-battery');
    await c.picture('t-battery');
    // It charges, and the page goes on by itself
    await c.is('fix-install');
    await c.hurry();
    await c.is('fix-done');
    await c.panel('begin');
    await c.panel('event', 'charger');
    await c.fix();
    await c.allow();
    await c.is('t-battery');
    await c.panel('event', 'charger');
    await c.is('fix-done');
  },

  async crash(c) {
    await c.open();
    await c.up();
    await c.is('up-info');
    await c.press('install');
    await c.is('up-progress');
    await c.p.until('demo.watch.w.v.percent > 20', 30000, 'the install to be under way');
    await c.panel('event', 'crash');
    await c.is('t-lost');
    // It has forgotten the page, and is another device now
    await c.choose('Janus Boot Manager');
    await c.allow();
    await c.hurry();
    await c.is('up-done');
    await c.runs();
  },

  async download(c) {
    await c.open();
    await c.hurry();
    await c.panel('event', 'download');
    await c.is('start');
    await c.up();
    await c.is('up-info');
    await c.press('install');
    await c.is('t-failed');
    check(await c.p.js('frames[0].document.body.innerText.includes("download-failed")'), 'another reason than the download');
    await c.press('again');
    await c.is('up-done');
    await c.panel('event', 'none');
    await c.is('unsupported');
    await c.press('copy');
    await c.panel('event', 'none');
    await c.is('start');
  },

  async model(c) {
    await c.open();
    await c.panel('state', 'promax');
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose('HK10 PRO MAX');
    await c.is('t-model');
    check(await c.p.js('!demo.watch.w.begun.length'), 'something sent to the other model');
  },

  // The watch with a boot manager of its own: installed as the others are; and with that of the others on it
  async ultra3(c) {
    await c.open();
    await c.panel('state', 'ultra3');
    await c.is('start');
    await c.press('model', 'hk10ultra3');
    await c.picture('ultra3-start');
    const installs = async () => {
      await c.is('backup');
      await c.press('install');
      await c.is('done', 180000);
      await c.runs('0.0.3');
      check(await c.p.js('String(demo.watch.w.jbms)') === 'hk10ultra3', 'another boot manager than its own');
    };
    await c.first('HK10 ULTRA3');
    await c.allow();
    await installs();
    await c.panel('state', 'foreign');
    await c.is('start');
    await c.press('way', 'first');
    await c.press('agree');
    await c.press('go');
    await c.choose('Janus Boot Manager');
    await c.allow();
    await c.is('t-foreign');
    await sleep(2000);
    await c.picture('ultra3-foreign');
    check(await c.p.js('!demo.watch.w.begun.length && !demo.watch.w.flash.length && demo.watch.w.program === "jbm"'), 'something done without a press');
    await c.press('putback');
    // The browser has not met its own system yet
    await c.is('other-look');
    await c.press('back');
    await c.is('before');
    await c.its('HK10 ULTRA3');
    await c.sends('HK10 ULTRA3', true);
    await c.allow();
    await installs();
  },

  async other(c) {
    await c.open();
    await c.other();
    await c.picture('other-backup');
    await c.press('backup');
    await c.window('yes');
    await c.is('other-run');
    await sleep(3000);
    await c.picture('other-run');
    await c.takes(async () => {
      await c.panel('skip');
      await c.is('other-choose');
    }, 0, 6, 'the backup skipped');
    await c.picture('other-choose');
    await c.press('putback');
    await c.is('other-back');
    await c.is('other-done');
    await c.its();
    await c.press('report');
    await c.picture('other-done');
    // What it would open is said, and nothing opened
    const pages = async () => (await (await fetch(`http://127.0.0.1:${chrome.port}/json`)).json()).filter((x) => x.type === 'page').length, open = await pages();
    await c.tap('a[href*="/issues/new"]', true);
    check(await c.p.until('(() => { const e = document.querySelector("#bar .opens"); return e?.innerText; })()', 3000, 'what would be opened').then((says) => says.includes('/issues/new') && says.includes('Watch: HK10 LITE') && says.includes('Backup: saved')), 'the panel says something else');
    await c.picture('other-issue');
    await c.panel('opened');
    await c.p.until('!document.querySelector("#bar .opens")', 3000, 'the panel to be as before');
    await c.tap('#foot a[href*="github"]', true);
    await c.p.until('document.querySelector("#bar .opens")', 3000, 'the other link');
    check(!await c.p.js('document.querySelector("#bar .opens pre")') && await pages() === open, 'another site was opened');
    // Not put back at the first try, and nothing kept: what to tell, and then it works
    await c.panel('begin');
    await c.is('start');
    await c.other();
    await c.panel('event', 'stays');
    await c.press('putback');
    await c.is('other-stuck');
    await c.press('tell');
    await c.is('other-tell');
    await c.press('look');
    await c.is('other-stuck');
    await c.press('putback');
    await c.is('other-done');
    await c.its();
    // A browser that sees the watch by its chooser alone: the user says whether it is back
    await c.panel('event', 'forgets');
    await c.is('start');
    await c.other();
    await c.press('putback');
    await c.is('other-look');
    await c.press('back');
    await c.is('other-done');
    await c.panel('event', 'forgets');
  },

  // The boot manager kept on it, at the real pace of its chip; then met there again
  async helper(c) {
    await c.open();
    await c.panel('state', 'unknown');
    await c.is('start');
    await c.panel('pace', 'real');
    await c.other();
    await c.press('backup');
    // Read to its end all the same, by the made-up chip: a minute on a loaded machine
    await c.takes(() => c.kept(240000), 0, 240, 'a real backup skipped');
    await c.press('keep');
    await c.is('other-stays');
    check(await c.p.js("demo.watch.w.program") === 'jbm', 'the boot manager is gone');
    await c.press('start');
    await c.panel('pace', 'quick');
    await c.other({ name: 'Janus Boot Manager', sent: false });
    await c.press('backup');
    await c.window('yes');
    await c.is('other-run');
    await sleep(1500);
    await c.press('stop');
    await c.is('other-choose');
    await c.press('putback');
    await c.is('other-done');
    await c.its();
  },

  // A watch the page knows, but for the chip in it
  async chip(c) {
    await c.open();
    await c.panel('state', 'chip');
    await c.is('start');
    await c.first();
    await c.allow();
    await c.is('t-chip');
    await c.picture('t-chip');
    await c.press('chip');
    await c.kept();
    await c.press('putback');
    await c.is('other-done');
    await c.its('HK10 PRO MAX+');
  },

  // The browser's own back is the page's as long as there is a way, and the demo stays; no entry is left behind
  async back(c) {
    await c.open();
    await c.added([0, 0], 'at the start');
    for (let i = 0; i < 2; i++) {
      await c.press('way', 'up');
      await c.is('up-connect');
      await c.added([1, 1], 'on a way');
      await c.press('choose');
      await c.p.until('document.querySelector("#windows .row")', 3000, 'the chooser');
      await c.back();
      await c.is('start');
      await c.added([0, 1], 'after back');
      check(await c.p.js('document.querySelector("#windows").hidden'), 'the chooser is still there');
    }
    // Over a reload of all, and with the demo begun again on a way
    await c.up();
    await c.is('up-info');
    await c.reload();
    await c.is('up-info');
    await c.added([1, 1], 'loaded again');
    await c.back();
    await c.is('start');
    await c.up();
    await c.panel('begin');
    await c.is('start');
    await sleep(300);
    await c.added([0, 1], 'begun again');
    await c.press('way', 'up');
    await c.is('up-connect');
    await c.added([1, 1], 'on a way after that');
  },

  // Installed from a file, which is one of the demo's own: the browser's window for one never comes up
  async file(c) {
    await c.open();
    await c.hurry();
    await c.tap('.file summary', true);
    await c.file('file', 'no');
    await sleep(300);
    check(!await c.p.js('frames[0].document.querySelector(".file [data-press=file].link")'), 'a package without one picked');
    await c.file('file', 'janus');
    await c.p.until('frames[0].document.querySelector(".file [data-press=file].link")', 5000, 'the package taken');
    await c.up();
    await c.is('up-info');
    await c.press('install');
    await c.is('up-done');
  },

  ram: (c) => loads(c),
  'ram-phone': (c) => loads(c, true),
  'ram-watches': (c) => watches(c),
  'ram-watches-phone': (c) => watches(c, true),

  // The page alone, then all of the demo: known again by the watch, on the way it was on
  async reload(c) {
    await c.open();
    await c.fix();
    await c.allow();
    await c.is('fix-install');
    for (const load of [() => c.panel('event', 'reload'), () => c.reload()]) {
      await c.p.until('demo.watch.w.v.percent > 5', 30000, 'the install to be under way');
      const at = await c.p.js('demo.watch.w.trust.key.join()');
      await load();
      await c.is('t-failed');
      check(await c.p.js('demo.watch.w.trust.key.join()') === at, 'allowed anew');
      await c.press('again');
      await c.is('fix-install');
    }
    await c.hurry();
    await c.is('fix-done');
  },

  async pace(c) {
    await c.open();
    await c.panel('pace', 'real');
    await c.fix();
    await c.allow();
    await c.is('fix-install');
    await sleep(12000);
    const at = await c.p.js('Number(frames[0].document.querySelector("[role=progressbar]").ariaValueNow)');
    check(at > 2 && at < 12, `${at}% after 12 s of 3 minutes`);
  },

  // Every state and every screen of the page, by the panel's lists
  async jumps(c) {
    await c.open();
    for (const s of Object.keys(STATES)) {
      await c.panel('state', s);
      await c.is('start');
    }
    await c.panel('state', 'auto');
    await c.tap('#bench summary', false);
    // The page may have another model picked than the way is for
    await c.press('model', 'other');
    for (const s of Object.keys(SCREENS)) {
      await c.panel('jump', s);
      await c.p.until(`!demo.hurry && demo.screen === '${s}'`, 30000, `the way to ${s}`);
      // It stands: what is there is not gone the moment it came
      if (s !== 'helper') await sleep(300);
      check(await c.now() === s, `${s} was gone at once`);
    }
  },

  // On a phone: the panel a line at the bottom, which has the watch's buttons while it asks
  async phone(c) {
    await c.open({ phone: true });
    await c.hurry();
    await c.picture('phone-start');
    const device = () => c.p.js('frames[0].document.documentElement.dataset.device ?? null');
    check(await device() === null, 'the page on a phone does not see for itself what it is on');
    check(await c.p.js('!document.querySelector("#more").childElementCount && document.querySelector("iframe").clientHeight > 700'), 'the panel is in the way');
    await c.press('way', 'up');
    await c.press('choose');
    check(await c.p.until('(() => { const r = document.querySelector("#windows .window")?.getBoundingClientRect(); return r?.width && [r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight]; })()', 3000, 'the chooser').then(([fits]) => fits), 'the chooser is wider than the phone');
    await c.picture('phone-chooser');
    await c.window('yes');
    await c.allow();
    await c.is('up-info');
    await c.picture('phone-up-info');
    await c.press('install');
    await c.is('up-done');
    await c.picture('phone-done');
    // Again, by the button that the folded panel has now
    await c.tap('#bar [data-do=begin]', false);
    await c.is('start');
    check(await c.p.js('demo.watch.w.program') === 'stock', 'the watch is not a new one');
    await c.panel('open', 'yes');
    await c.picture('phone-panel');
    for (const s of ['compare', 't-lost']) {
      if (!await c.p.js('document.body.classList.contains("open")')) await c.panel('open', 'yes');
      if (!await c.p.js('document.querySelector("#more details").open')) await c.tap('#bench summary', false);
      await c.panel('jump', s);
      await c.is(s);
      await c.p.until('!demo.hurry', 3000);
      await c.picture(`phone-${s}`);
      check(await c.p.js('document.documentElement.scrollWidth <= innerWidth'), 'wider than the phone');
    }
    await c.look(false);
    await c.panel('open', 'yes').catch(() => {});
    await c.panel('width', 'phone');
    check(await c.p.js('document.querySelector("iframe").clientWidth') === 390, 'not as wide as a phone');
    // It says what a phone's page does then, loaded again too
    check(await device() === 'phone', 'the page is not told that it is on a phone');
    await c.tap('#bench summary', false);
    await c.panel('jump', 'up-progress');
    await c.is('up-progress');
    check((await c.p.js('frames[0].document.querySelector(".notice").innerText')).startsWith(c.lang === 'zh' ? '请保持屏幕亮着' : 'Keep the screen on'), 'the notice is not a phone\'s');
    await c.picture('narrow');
    await c.panel('width', 'full');
    await sleep(300);
    check(await device() === 'desk', 'the page is not told that it is on a desk');
  },
};

const chrome = await startChrome(join(tmp, 'profile'));
const t0 = Date.now(), mine = parts();
let failed = 0;
for (const lang of ['zh', 'en']) {
  for (const [name, run] of Object.entries(CASES)) {
    if ((ONLY.length && !ONLY.includes(name) && !ONLY.includes(`${name}-${lang}`)) || !mine()) continue;
    const c = new Case(name, lang), t = Date.now();
    let why = null;
    try {
      await run(c);
      if (c.said.length) why = 'something was said on the console';
    } catch (e) {
      why = e.stack;
      await c.picture(`failed-${name}`).catch(() => {});
    }
    if (why) {
      failed++;
      why = [why, ...[...new Set(c.said)].slice(0, 5), await c.p.js('demo.watch.w.log.slice(-12).join(" | ")').catch(() => '')].join('\n    ');
    }
    await c.close();
    console.log(`${why ? 'FAILED' : 'ok'} ${name}, ${lang} (${((Date.now() - t) / 1000).toFixed(1)} s)${why ? `\n    ${why}` : ''}`);
  }
}
await chrome.stop();
server.close();
// Chrome's other processes write to its profile for a moment after it has gone
for (let i = 0; i < 20; i++) {
  try {
    rmSync(tmp, { recursive: true, force: true });
    break;
  } catch {
    await sleep(200);
  }
}
console.log(`${failed ? `${failed} failed` : 'all passed'}, pictures in ${OUT}, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
