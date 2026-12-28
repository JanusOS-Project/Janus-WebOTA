// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JanusOS's own page, original/app.js, untouched, run in node: elements that only keep what is set
 * on them, localStorage, navigator.bluetooth of the made-up watch and the tests' clock in place of
 * the browser. Its buttons are pressed as a user would, never one that is disabled. What it sends
 * the watch is what install.js is compared with.
 */
import { TAKEN_OVER } from './original/watches.js';

// The way of a user (user.mjs go()) as that page knows its watch: JBM's slots where it looks for them, and the link that
// goes right after an answer not noticed there, for that page then breaks
export const asThen = (o) => ({ ...o, watch: { ...o.watch, places: TAKEN_OVER, deaf: true } });

const real = { setTimeout, clearTimeout, performance, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), now: Date.now };

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.files = [];
    this.scrollTop = this.scrollHeight = this.clientHeight = 0;
    this.className = '';
    const set = new Set();
    this.classList = {
      add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c),
      toggle: (c, on = !set.has(c)) => (on ? set.add(c) : set.delete(c)),
    };
  }

  get innerHTML() { return this.html ?? ''; }

  set innerHTML(v) {
    this.html = v;
    this.children = [];
  }

  appendChild(c) {
    this.children.push(c);
    return c;
  }

  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  querySelectorAll() { return []; }
  get firstElementChild() { return (this.first ??= new Element()); }
  get lastChild() { return (this.last ??= new Element()); }
  click() { this.onclick?.(); }
}

// What a browser keeps for a page between two loads of it
export class Storage {
  constructor(o = {}) { this.map = new Map(Object.entries(o)); }
  getItem(k) { return this.map.get(k) ?? null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

let loads = 0;

export class OriginalPage {
  /**
   * @param o  clock (a Clock), bluetooth, storage (a Storage), model (watches.js's key)
   */
  static async load(o) {
    const page = new OriginalPage();
    Object.assign(page, o);
    page.realm = o.clock.realm();
    page.elements = {};
    page.listeners = {};
    const element = (id) => (page.elements[id] ??= new Element());
    // As index.html has them at first
    for (const id of ['ask', 'sure', 'pick', 'task', 'installBanner']) element(id).hidden = true;
    const g = globalThis;
    Object.defineProperty(g, 'navigator', { configurable: true, value: { bluetooth: o.bluetooth } });
    g.setTimeout = page.realm.setTimeout;
    g.clearTimeout = page.realm.clearTimeout;
    Object.defineProperty(g, 'performance', { configurable: true, value: { now: page.realm.now } });
    Date.now = page.realm.now;
    g.localStorage = o.storage;
    g.location = { hash: `#${o.model}` };
    g.document = { getElementById: element, querySelector: element, querySelectorAll: () => [], createElement: () => new Element() };
    g.window = { isSecureContext: true, addEventListener: (type, fn) => { (page.listeners[type] ??= []).push(fn); } };
    try {
      await o.clock.hold(import(`./original/app.js?load=${++loads}`));
    } catch (e) {
      OriginalPage.restore();
      throw e;
    }
    page.janusPage = g.window.janusPage;
    return page;
  }

  static restore() {
    globalThis.setTimeout = real.setTimeout;
    globalThis.clearTimeout = real.clearTimeout;
    Date.now = real.now;
    Object.defineProperty(globalThis, 'performance', { configurable: true, writable: true, value: real.performance });
    Object.defineProperty(globalThis, 'navigator', real.navigator);
    for (const k of ['localStorage', 'location', 'document', 'window']) delete globalThis[k];
  }

  $(id) { return this.elements[id] ?? (this.elements[id] = new Element()); }
  facts() { return this.janusPage.facts(); }

  // A button pressed; false if the page does not let it
  press(id) {
    if (this.$(id).disabled) return false;
    this.$(id).onclick();
    return true;
  }

  // ---- what a user does

  connect() { return this.press('connect'); }

  // The package for an action picked, a zip's bytes; settled once the page has read it
  async pick(action, zip) {
    const slot = { 'send-jbm': 'stock', install: 'janus', update: 'update', 'self-update': 'self', 'load-ram': 'ram' }[action];
    this.$(`${slot}File`).onchange({ target: { files: [{ name: `${slot}.zip`, arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length) }] } });
    await this.clock.until(() => this.facts().files[slot], 1000);
  }

  run(action) {
    switch (action) {
    case 'send-jbm': return this.press('stockSend');
    case 'install':
      if (!this.press('janusSend')) return false;
      // A first install asks about the backup: no
      if (!this.$('ask').hidden) this.$('askNo').onclick();
      return true;
    case 'update': return this.press('updateSend');
    case 'self-update': return this.press('selfSend');
    case 'load-ram': return !this.$('ramCard').hidden && this.press('ramSend');
    case 'backup': return this.press('backupWhole');
    case 'start': return this.press('start');
    case 'reboot': return this.press('reboot');
    case 'to-menu': return !this.$('screenToMenu').hidden && this.press('screenToMenu');
    case 'restore':
      if (!this.press('restore')) return false;
      this.$('sureYes').onclick();
      return true;
    default: throw new Error(`no button for ${action}`);
    }
  }

  // Stop, and yes to its question; false where there is none now
  stop() {
    if (this.$('task').hidden || this.$('taskStop').hidden || this.$('taskStop').disabled) return false;
    this.$('taskStop').onclick();
    if (this.$('sure').hidden) return false;
    this.$('sureYes').onclick();
    return true;
  }

  // The page gone, as a reload has it
  leave() {
    for (const fn of this.listeners.pagehide ?? []) fn();
    this.realm.kill();
  }
}
