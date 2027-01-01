// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The demo without its panel: the page in a frame of its own, the watch it is shown at, and the browser it
 * finds around itself. Before the page's first module boot.mjs has furnish() put in place what a page on
 * plain http has not: Bluetooth, whose watch is made up; the ciphers; the picker for a backup. And what is to be the
 * demo's own: the time, the firmware, the files there are to pick, the places where things are kept. The page's code is
 * not touched.
 */
import { OTHER } from '../../lib/watches.js';
import { textStore } from '../../page/store.js';
import { NEWEST } from '../releases.mjs';
import { DemoClock } from './clock.mjs';
import { subtle } from './crypto/web.mjs';
import { madeFiles, madeFirmware } from './packages.mjs';
import { past } from './past.mjs';
import { AUTO, JUMPS, NEXT, STATES } from './states.mjs';
import { BLOCKS, DemoWatch } from './watch.mjs';

// How many times as fast the time goes on the screens on which somebody would only wait: a backup of 34 minutes
// takes 15 s, an install of 3 minutes 20 s. On all others it is the real one
const QUICK = { helper: 4, 'helper-up': 4, 'helper-look': 4, 'backup-run': 136, 'other-run': 136, install: 10, 'up-progress': 10, 'fix-install': 10, 'ram-load': 10 };
// On the way to a screen that was asked for, on those with a bar at least and on the others; given up after LONG_MS
const HURRY = { bar: 150, other: 40 }, LONG_MS = 30000;
// The longest bar there is, a backup's
const BAR_MS = 3600000;
// What the page waits for before something changes, in ms: its own limits, the charger, and each bar to its end
export const WAITS = { 't-lost': 60000, 't-wait': 600000, 't-battery': 15000, 'other-connect2': 150000, 'other-back': 120000,
  ...Object.fromEntries(Object.keys(QUICK).map((s) => [s, BAR_MS])) };
// Shorter than a picture is up: the page's own redrawing, which is not to go faster than the browser's
const PICTURE_MS = 50;

const KEPT = 'demo.kept';
// What can be wrong with the browser: no download comes through; it has no Bluetooth; it knows no watch but by its
// chooser, as one without getDevices()
const BROWSER = { fails: false, none: false, forgets: false };
// What the page keeps of the user's choices, not of the watch
const CHOICES = ['janus.lang', 'janus.model'];

const store = textStore('sessionStorage');

// localStorage or sessionStorage for the page: in this tab alone, and apart from the real page's
class Shelf {
  constructor(name) { Object.assign(this, { at: `demo.${name}`, all: JSON.parse(store.getItem(`demo.${name}`) ?? '{}') }); }
  _keep() { store.setItem(this.at, JSON.stringify(this.all)); }
  getItem(k) { return this.all[k] ?? null; }
  setItem(k, v) { this.all[k] = String(v); this._keep(); }
  removeItem(k) { delete this.all[k]; this._keep(); }
  clear(but = []) {
    this.all = Object.fromEntries(Object.entries(this.all).filter(([k]) => but.includes(k)));
    this._keep();
  }
}

const cancelled = (what, name) => Object.assign(new Error(`User cancelled the ${what}.`), { name });

export class Demo {
  /**
   * @param o  releases, those of each program (../releases.mjs LISTS); place, the element the page's frame goes into; dialogs
   *           (dialogs.mjs); onNote(name), something to be told that the page does not say
   */
  constructor({ releases, place, dialogs, onNote }) {
    const kept = JSON.parse(store.getItem(KEPT) ?? 'null');
    Object.assign(this, { releases, place, dialogs, onNote, firmware: madeFirmware(releases), shelves: { localStorage: new Shelf('local'), sessionStorage: new Shelf('session') } });
    this.files = madeFiles(this.firmware);
    // After a reload the page's own time has not gone back
    this.clock = new DemoClock(Math.max(Date.now(), kept?.t ?? 0), () => this.speed());
    this.pace = kept?.pace ?? 'quick';
    this.state = Object.hasOwn(STATES, kept?.state ?? '') ? kept.state : 'auto';
    this.browser = { ...BROWSER, ...kept?.browser };
    // What the page is told it is shown on, 'phone' or 'desk'; null where it sees for itself
    this.device = null;
    // The other site a link of the page leads to, pressed last: { address, title, text }
    this.opens = null;
    // The screen on the way to which the page is, or null
    this.hurry = null;
    this.frame = null;
    this.realm = null;
    this.watch = this._made(this.state, kept?.watch);
    // The page's own entry in it (past.mjs), come to or left. The browser's windows go with that, as they do in one
    window.addEventListener('popstate', () => {
      this.dialogs.close();
      this.frame.contentWindow?.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    });
    this.load();
    this.clock.run();
  }

  // For the same demo after a reload of it. The watch loses its link, as when the real page is loaded again
  keep() {
    store.setItem(KEPT, JSON.stringify({ t: this.clock.t, pace: this.pace, state: this.state, browser: this.browser, watch: this.watch.keep() }));
  }

  speed() {
    const { hurry, screen } = this;
    // Nor past a screen on which something is done, however late jump() sees it and the page what comes of it
    if (hurry) return hurry.there || screen === hurry.to || hurry.at[screen] ? 1 : QUICK[screen] ? Math.max(HURRY.bar, 10 * QUICK[screen]) : HURRY.other;
    return this.pace === 'quick' ? QUICK[screen] ?? 1 : 1;
  }

  setPace(pace) {
    this.pace = pace;
    this.watch.chip(BLOCKS[pace]);
  }

  setDevice(device) {
    this.device = device;
    this._shownOn(this.frame?.contentDocument);
  }

  _shownOn(doc) {
    const { device } = this, root = doc?.documentElement;
    if (!root || (root.dataset.device ?? null) === device) return;
    if (device) root.dataset.device = device;
    else delete root.dataset.device;
  }

  // On to what the page waits for, and no further than its next screen
  skip() {
    const { screen } = this;
    this.clock.skip(WAITS[screen] ?? 0, () => this.screen !== screen);
  }

  // The page's screen, by its name in view.js; null while there is none
  get screen() { return this.frame?.contentDocument?.documentElement?.dataset.screen ?? null; }
  get lang() { return this.frame?.contentDocument?.documentElement?.dataset.screen ? this.frame.contentDocument.documentElement.lang : null; }

  // ---- the watch

  // The one picked on the page, if there is a JanusOS for it
  _model() {
    const watches = new Set(this.releases.janusos.flatMap((r) => r.watches)), picked = this.shelves.localStorage.getItem('janus.model');
    return watches.has(picked) ? picked : NEWEST.watches[0];
  }

  // In a state; auto before a button is pressed is the first of its ways
  _made(state, kept = null) {
    const watch = new DemoWatch(this.clock, { model: this._model(), nand: { blocks: BLOCKS[this.pace] }, ...STATES[state === 'auto' ? AUTO.first : state], kept });
    // The number is there for 6 s, and the page needs a moment to show it
    watch.onAsk = () => { if (this.hurry?.to === 'compare') this.hurry.there = true; };
    return watch;
  }

  // Everything from the start, with the watch in a state; the browser's faults, none if none are named
  begin(state = this.state, browser = {}) {
    this.hurry = null;
    this.state = state;
    this.browser = { ...BROWSER, ...browser };
    for (const s of Object.values(this.shelves)) s.clear(CHOICES);
    this.watch.over();
    this.watch = this._made(state);
    this.load();
  }

  // A button of the page that begins a way: the watch that goes with it, where that was left to the demo
  _follows(way) {
    if (this.state !== 'auto') return;
    const last = this.watch;
    // Its link goes for the page too, not only for the demo
    last.w.dev?.drop();
    last.over();
    this.watch = this._made(AUTO[way]);
    this.watch.like(last);
    this.watch.listen();
  }

  // ---- the page

  // In a new frame, not loaded again in the old one: the page would ask whether to leave it
  load() {
    this.dialogs.close();
    this.opens = null;
    this.realm?.kill();
    this.frame?.remove();
    this.frame = Object.assign(document.createElement('iframe'), { src: 'page.html', title: 'Janus Setup' });
    this.place.prepend(this.frame);
  }

  // Called by boot.mjs in each page as it is loaded, before the page's own modules
  furnish(win) {
    this.realm?.kill();
    const realm = this.realm = this.clock.realm(), { shelves, browser } = this;
    this.watch.listen();
    const put = (o, name, value) => Object.defineProperty(o, name, { configurable: true, writable: true, value });
    this._shownOn(win.document);

    put(win.navigator, 'bluetooth', browser.none ? undefined : { requestDevice: () => this._choose(), ...(!browser.forgets && { getDevices: () => this.watch.radio.bluetooth.getDevices() }) });
    put(win.navigator, 'clipboard', { writeText: async () => this.onNote('copied') });
    put(win.crypto, 'subtle', subtle);
    put(win, 'showSaveFilePicker', ({ suggestedName }) => this._saves(suggestedName));
    for (const [name, shelf] of Object.entries(shelves)) put(win, name, shelf);
    put(win, 'history', past);
    const { indexedDB: db, fetch, setTimeout, clearTimeout } = win;
    put(win, 'indexedDB', { open: (name, version) => db.open(`demo.${name}`, version) });
    put(win, 'fetch', (url, o) => this._fetched(/^\.\.\/firmware\/(.+)$/.exec(url)?.[1]) ?? fetch(url, o));

    win.Date.now = () => Math.floor(this.clock.t);
    put(win, 'setTimeout', (fn, ms = 0, ...args) => (ms < PICTURE_MS ? setTimeout(fn, ms, ...args) : realm.setTimeout(fn, ms, ...args)));
    put(win, 'clearTimeout', (t) => (typeof t === 'object' ? realm.clearTimeout(t) : clearTimeout(t)));

    // Before the page has it: the watch is the one the button is for by then
    win.document.addEventListener('click', (e) => this._pressed(e.target), true);
    // The middle button too, which opens a link beside the page
    for (const type of ['click', 'auxclick']) win.document.addEventListener(type, (e) => this._leads(e), true);
    win.document.addEventListener('click', (e) => this._picks(e), true);
  }

  // Another site is not opened, least of all with what is said there of a watch that is made up: the panel says
  // what the page would have opened, as a new issue with its title and text
  _leads(e) {
    const link = e.target.closest('a[href]'), to = link && new URL(link.href);
    if (!to || to.origin === location.origin) return;
    e.preventDefault();
    this.opens = { address: `${to.origin}${to.pathname}`, title: to.searchParams.get('title'), text: to.searchParams.get('body') };
  }

  _pressed(on) {
    const { press, value } = on.closest('[data-press]')?.dataset ?? {};
    if (press === 'way') this._follows(value);
    if (press === 'nostart') this._follows('fix');
    if (press === 'toram') this._follows('ram');
    if (press === 'again') this.browser.fails = false;
    // The watch that the page draws has the buttons too, and somebody will press them
    if (on.closest('.scr .pill, .scr .ques .jb')) this.watch.answer(!!on.closest('.go, .blue'));
  }

  // A file to be picked: one of the made-up ones, given to the page as the browser gives one
  async _picks(e) {
    const { target: input } = e, { hurry, files } = this;
    if (input.type !== 'file') return;
    e.preventDefault();
    const key = hurry ? hurry.file : await this.dialogs.ask('pick', () => Object.entries(files).map(([k, { name }]) => [k, name]));
    if (!key || !input.isConnected) return;
    const { DataTransfer, Event, File } = this.frame.contentWindow, held = new DataTransfer(), { name, bytes } = files[key];
    held.items.add(new File([bytes], name, { type: 'application/zip' }));
    input.files = held.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // The firmware's file of a name; a list there always is, so that the page has something to begin with
  _fetched(name) {
    const { firmware, browser } = this;
    if (!name) return null;
    if (browser.fails && name !== 'index.json') return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve(new Response(firmware[name] ?? null, { status: firmware[name] ? 200 : 404 }));
  }

  // The browser's chooser: the watch, as long as it is there
  async _choose() {
    const heard = () => (this.watch.w.reachable && this.watch.w.dev ? [this.watch.w.dev.name] : []), { hurry } = this;
    if (hurry) while (this.hurry === hurry && !heard().length) await new Promise((r) => setTimeout(r, PICTURE_MS));
    else if (!await this.dialogs.ask('chooser', heard)) throw cancelled('requestDevice() chooser', 'NotFoundError');
    return this.watch.picked();
  }

  // Where a backup goes: nowhere
  async _saves(name) {
    if (!this.hurry && !await this.dialogs.ask('save', () => [name])) throw cancelled('picker', 'AbortError');
    const nothing = async () => {};
    return { createWritable: async () => ({ write: nothing, close: nothing, abort: nothing }) };
  }

  // ---- to a screen

  press(what) {
    const [press, value] = what.split('=');
    this.frame.contentDocument.querySelector(`[data-press="${press}"]${value ? `[data-value="${value}"]` : ''}:not(:disabled, :checked)`)?.click();
  }

  // The page brought to its screen of a name, by going there: pressing what somebody would, only faster. True if it
  // got there
  async jump(to) {
    const { way, state = 'auto', browser, at = {}, press = {}, model, file } = JUMPS[to], end = performance.now() + LONG_MS;
    // On the start screen the way's button is there for such a watch alone; and not every watch has each of the releases
    this.shelves.localStorage.setItem('janus.model', model ?? (way === 'other' ? OTHER.key : NEWEST.watches[0]));
    this.begin(state, browser);
    // On auto the watch is another once the way's button is pressed, but of the same model
    const mine = this.hurry = { to, at, file: file?.(this.watch.w.model) };
    for (let last = null; this.hurry === mine && performance.now() < end;) {
      const { screen } = this;
      if (screen === to) break;
      if (screen && screen !== last) at[screen]?.(this);
      last = screen;
      for (const p of press[screen] ?? NEXT[screen]?.(way) ?? []) this.press(p);
      await new Promise((r) => setTimeout(r, PICTURE_MS));
    }
    if (this.hurry === mine) this.hurry = null;
    return this.screen === to;
  }
}
