// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch for the page in a browser, for cdp/pagetest.mjs: navigator.bluetooth with one device,
 * whose link is ModelLink's (model.mjs) and whose JBM has its screens, as jbm/session/
 * goes between them: the menu; the install asked for, begun only on the charger with 50%, the
 * watch taken over the first time, then waited for; the place made for each image, block by
 * block; JanusOS coming in, read back and started; JBM's own update coming in and
 * started; the backup asked for, read and ended. The page's Back to the menu stops what is under
 * way: a package at its next packet, refused, at the page's abort after it, or once nothing has
 * come for 2 s; a lost link or a package given up ends it, back at the menu saying why; the
 * backup's percent counted over the range the page asked for. Each answer and change is slowed down
 * as the watch's link is, so that a test stops it midway. JanusOS answers the command line only
 * where the test gives it a power diary. window.fakeWatch drives it: drop() the
 * link, as Bluetooth lost; battery(); and what the page did, in log.
 */
import { MSG, ERR, crc32, message, parseMessage, put16, put32, u16, u32 } from '../src/protocol.js';
import { TAKEN_OVER } from '../src/watches.js';
import { ModelLink, PRO_MAX_LAYOUT, UsageModel, deviceInfoMessage, shellResult, usageDays, viewMessage } from './model.mjs';

const S = { BACKING_UP: 3, PREPARING: 5, WAITING: 6, RECEIVING: 7, VERIFYING: 9, TRYING: 10, MENU: 11,
  ERROR: 14, RESTORING: 16, TRYING_SELF: 19, RECEIVING_SELF: 21, ERASING: 22 };
const A = { BOOT: 6, INSTALL: 7, BACKUP: 8, REBOOT: 9, TO_MENU: 11 };
const F = { CHARGING: 1, CAN_BOOT: 2, CAN_INSTALL: 4, INSTALLED: 8, TAKEN_OVER: 0x40 };
const IMG_JBM = 9;
// The blocks each image's place takes to erase, and how long a block takes
const ERASE_BLOCKS = 10;
const ERASE_MS = 60;
// What the watch waits, sent back to its menu while a package comes, for the next packet
const STOP_MS = 2000;
const SERVICE = '00000000-0000-0000-6473-5f696c666973';
const NAND = { pageSize: 2048, spareSize: 64, pagesPerBlock: 64, blocks: 32, id: [0x3c, 0xd1, 0xd1] };
// What JBM read of the watch's own firmware: its name, number, version and partition table,
// the table only before the takeover (jbm/watch/model.c)
const VENDOR = {
  name: 'HK10 PRO MAX ', typeId: 6248, version: '3.03',
  parts: [{ name: 'secure_data', base: 0x80000, size: 0x20000 }, { name: 'upay_safety', base: 0xa0000, size: 0x20000 },
    { name: 'sys', base: 0xc0000, size: 0x200000 }, { name: 'solution_code_Y', base: 0x660000, size: 0x389000 }],
};

// The ftab at the NAND's 0x0: the watch's own firmware's, or JBM's once taken over
function ftab(takenOver) {
  const b = new Uint8Array(4 + 16 * 16);
  put32(b, 0, 0x53454346);
  for (const p of PRO_MAX_LAYOUT.filter((x) => x.ftab)) {
    const t = takenOver && TAKEN_OVER.find((x) => x.ftab === p.ftab);
    put32(b, 4 + 16 * p.ftab, 0x62000000 + (t ? t.base : p.base));
    put32(b, 8 + 16 * p.ftab, p.size);
  }
  return b;
}

class Watch {
  /**
   * @param o  program, takenOver, installed, battery (null: does not read), charging, delayMs (each answer's),
   *           selfVersion (the new JBM's), failTakeover (the takeover fails, its error
   *           screen shown), ramLoad (JBM says it loads a program into RAM), usage (JanusOS keeps a
   *           power diary: usageDays()'s options), or shell (it has a command line without one)
   */
  constructor(o) {
    this.program = o.program ?? 'jbm';
    this.takenOver = o.takenOver ?? false;
    this.installed = o.installed ?? false;
    this.battery = o.battery === undefined ? 80 : o.battery;
    this.charging = o.charging ?? true;
    this.delayMs = o.delayMs ?? 4;
    this.failTakeover = o.failTakeover ?? false;
    this.ramLoad = o.ramLoad ?? true;
    this.usage = o.usage ? new UsageModel(usageDays(o.usage)) : null;
    this.shell = o.shell ?? false;
    this.version = '0.9.0';
    this.selfVersion = o.selfVersion ?? '0.9.2';
    this.log = [];
    this.v = { seq: 1, screen: S.MENU, percent: 0, done: 0, total: 0, why: '' };
    this.dev = null;
    this.link = null;
  }

  flags() {
    return (this.charging ? F.CHARGING : 0) | (this.installed ? F.CAN_BOOT | F.INSTALLED : 0) | F.CAN_INSTALL |
      (this.takenOver ? F.TAKEN_OVER : 0);
  }

  view() {
    const v = this.v;
    return { seq: v.seq, screen: v.screen, battery: this.battery, flags: this.flags(), percent: v.percent,
      done: v.done, total: v.total, why: v.why };
  }

  show(screen, o = {}) {
    Object.assign(this.v, { screen, percent: 0, done: 0, total: 0, why: '' }, o, { seq: this.v.seq + 1 });
    this.log.push(`screen ${screen}${this.v.why ? ` ${this.v.why}` : ''}`);
    this.push();
  }

  push() {
    if (this.link?.up && this.program === 'jbm') this.link.out([{ exact: true, msg: viewMessage(this.view()) }]);
  }

  // Why a write may not begin now, as the menu says it; '' if it may
  powerWhy() {
    if (!this.charging) return 'Put the watch on its charger first.';
    if (this.battery < 50) return `The battery is at ${this.battery}%: let it charge to 50% first.`;
    return '';
  }

  // Back at the menu, why if it did not go to its end; a package under way given up
  toMenu(why = '') {
    this.stop = false;
    clearTimeout(this.stopTimer);
    this.taking = false;
    this.show(S.MENU, { why });
  }

  // The install asked for: the charger first, the takeover the first time, then the wait
  install() {
    this.show(S.PREPARING);
    const why = this.powerWhy();
    if (why) return setTimeout(() => this.toMenu(why), 30);
    if (this.started) {
      this.log.push('going on with slot A');
      return setTimeout(() => this.waitPackage(), 50);
    }
    this.started = true;
    setTimeout(() => {
      if (this.failTakeover) return this.show(S.ERROR, { why: 'Taking the watch over failed (-5)' });
      this.takenOver = true;
      this.waitPackage();
    }, 300);
  }

  waitPackage() {
    this.taking = true;
    this.show(S.WAITING);
  }

  answer(a, screen) {
    // Back to the menu and the restart, on any screen but the restore's under way
    const control = a === A.TO_MENU || a === A.REBOOT;
    const ok = control ? this.v.screen !== S.RESTORING : screen === this.v.screen;
    this.log.push(`answer ${a} on ${screen}${ok ? '' : ': not shown'}`);
    if (!ok) return ERR.UNEXPECT_STATE;
    const at = this.v.screen;
    if (a === A.REBOOT) setTimeout(() => this.restart('jbm'), 50);
    else if (a === A.TO_MENU && [S.RECEIVING, S.RECEIVING_SELF, S.ERASING].includes(at)) this.stopping();
    else if (a === A.TO_MENU && at === S.ERROR) setTimeout(() => this.restart('jbm'), 50);
    else if (a === A.TO_MENU && at !== S.MENU) setTimeout(() => this.toMenu(), 50);
    else if (a === A.INSTALL && at === S.MENU) setTimeout(() => this.install(), 50);
    else if (a === A.BACKUP && at === S.MENU) {
      const why = this.powerWhy();
      setTimeout(() => (why ? this.toMenu(why) : this.show(S.BACKING_UP)), 50);
    } else if (a === A.BOOT && this.installed) setTimeout(() => this.restart('janus'), 50);
    else return ERR.UNEXPECT_STATE;
    return ERR.NONE;
  }

  // Sent back to the menu while a package comes: at its next packet, or once nothing comes
  stopping() {
    this.stop = true;
    this.log.push('stopping the package');
    clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (!this.stop) return;
      this.log.push('nothing more came: stopped');
      this.toMenu();
    }, STOP_MS);
  }

  setBattery(pct, charging) {
    this.battery = pct;
    this.charging = charging;
    this.push();
  }

  // The link gone, as Bluetooth lost: what was under way for the page ends, back at the menu
  lost() {
    const at = this.v.screen;
    if ([S.RECEIVING, S.ERASING].includes(at) && !this.self) this.toMenu('The web page went: JanusOS did not all come in.');
    else if ([S.RECEIVING_SELF, S.ERASING].includes(at)) this.toMenu('The web page went: JBM did not all come in.');
    else if (at === S.WAITING) this.toMenu('The web page went before JanusOS came.');
    else if (at === S.BACKING_UP) this.toMenu('The backup failed: the web page went (-104).');
  }

  restart(program) {
    this.dev?.drop();
    this.program = program;
    this.v = { seq: this.v.seq + 1, screen: S.MENU, percent: 0, done: 0, total: 0, why: '' };
    this.started = false;
    this.taking = false;
    this.stop = false;
    setTimeout(() => this.dev?.comeBack(), 500);
  }
}

// ModelLink with JBM's screens around its answers
class Link extends ModelLink {
  constructor(w) {
    super(244, { backup: 'ready', nand: { ...NAND, id: Uint8Array.from(NAND.id), badBlock: -1, correctedPage: -1, eccFailPage: -1, readErrPage: -1 } });
    this.w = w;
    this.up = true;
    this.q = Promise.resolve();
  }

  // Answers in order, each after the link's delay
  out(list) {
    for (const a of list) {
      this.q = this.q.then(() => new Promise((r) => setTimeout(r, this.w.delayMs))).then(() => {
        if (this.up) this._notify(a);
      });
    }
  }

  async write(bytes) {
    if (!this.up) throw new Error('GATT Server is disconnected');
    const m = this.rx.push(bytes);
    if (!m) return;
    this.out(this.answerOf(m));
  }

  code(id, len, c) {
    const r = new Uint8Array(len);
    put16(r, 0, c);
    return [{ exact: true, msg: message(id, r) }];
  }

  answerOf(raw) {
    const w = this.w;
    const { id, body } = parseMessage(raw);
    switch (id) {
    case MSG.DEVICE_INFO: return [{ exact: true, msg: this.info() }];
    case MSG.VIEW_GET:
      if (w.program !== 'jbm') return [];
      return [{ exact: true, msg: viewMessage(w.view()) }];
    case MSG.ANSWER: return this.code(MSG.ANSWER_RSP, 2, w.answer(body[0], body[1]));
    case MSG.INIT_EXT:
      // From the menu, JBM's own update: only on the charger with 50%
      if (w.program === 'jbm' && !w.taking && w.v.screen === S.MENU && w.powerWhy()) {
        w.log.push('the new JBM refused: power');
        return this.code(MSG.INIT_EXT_RSP, 12, ERR.USER_REJECT);
      }
      break;
    case MSG.ABORT:
      w.log.push('abort');
      // Sent back to the menu first, the Stop: stopped, no failure
      if (w.stop && [S.RECEIVING, S.RECEIVING_SELF].includes(w.v.screen)) w.toMenu();
      else if (w.v.screen === S.RECEIVING) w.toMenu('JanusOS did not all come in.');
      else if (w.v.screen === S.RECEIVING_SELF) w.toMenu('The new JBM did not all come in.');
      return [];
    case MSG.BACKUP_INFO: {
      // The pages the page reads, as dfu/backup.c takes them: the whole chip without
      const chip = NAND.pagesPerBlock * NAND.blocks;
      const size = body.length >= 8 ? u32(body, 4) : 0;
      const from = size ? Math.min(Math.floor(u32(body, 0) / NAND.pageSize), chip) : 0;
      const end = size ? Math.min(Math.ceil((u32(body, 0) + size) / NAND.pageSize), chip) : chip;
      w.range = { from, count: end - from };
      if (size) w.log.push(`backup range ${from} +${end - from}`);
      break;
    }
    case MSG.BACKUP_READ:
      if (w.v.screen !== S.BACKING_UP) return this.notReady(u32(body, 0));
      w.log.push(`backup read from ${u32(body, 0)}`);
      w.v.percent = w.range?.count ? Math.min(100, Math.floor((Math.max(0, u32(body, 0) - w.range.from) * 100) / w.range.count)) : 0;
      w.v.seq++;
      w.push();
      return this.read(u32(body, 0), u32(body, 4));
    case MSG.BACKUP_END:
      w.log.push(`backup end ${body[0]}`);
      if (w.v.screen === S.BACKING_UP) setTimeout(() => w.toMenu(body[0] ? `The backup failed (${body[0]}).` : ''), 50);
      return [{ exact: true, msg: message(MSG.BACKUP_END_RSP, new Uint8Array(2)) }];
    case MSG.IMAGE_START: {
      w.self = body[9] === IMG_JBM;
      const r = super._answer({ id, body });
      // Its place erased first, a block at a time, then the answer
      w.show(S.ERASING, { total: ERASE_BLOCKS });
      const step = (n) => {
        if (!this.up) return;
        if (w.stop) {
          this.out(this.code(MSG.IMAGE_START_RSP, 4, ERR.USER_REJECT));
          return w.toMenu();
        }
        if (n < ERASE_BLOCKS) {
          w.v.done = n + 1;
          w.v.seq++;
          w.push();
          return setTimeout(() => step(n + 1), ERASE_MS);
        }
        w.show(w.self ? S.RECEIVING_SELF : S.RECEIVING);
        this.out(r);
      };
      setTimeout(() => step(0), ERASE_MS);
      return [];
    }
    case MSG.IMAGE_PACKET: {
      // At a safe point: the package stopped, as the page sent the watch back to its menu
      if (w.stop) {
        w.log.push('stopped at a packet');
        w.toMenu();
        return this.code(MSG.IMAGE_PACKET_RSP, 2, ERR.USER_REJECT);
      }
      const r = super._answer({ id, body });
      const c = this.cur;
      // The page's packets as SiFli's first version numbers them (src/sender.js)
      const pct = Math.floor((u16(body, 2) * 100) / c.packets);
      if (pct !== w.v.percent) {
        w.v.percent = pct;
        w.v.seq++;
        w.push();
      }
      return r;
    }
    case MSG.TRANSMISSION_END: {
      const r = super._answer({ id, body });
      w.taking = false;
      if (w.self) {
        w.log.push('JBM in');
        w.show(S.TRYING_SELF);
        setTimeout(() => {
          w.version = w.selfVersion;
          w.restart('jbm');
        }, 300);
        return r;
      }
      w.log.push('JanusOS in');
      w.show(S.VERIFYING);
      setTimeout(() => w.show(S.TRYING), 200);
      setTimeout(() => {
        w.installed = true;
        w.restart('janus');
      }, 400);
      return r;
    }
    case MSG.REBOOT:
      // JanusOS's: into JBM's menu, or itself again
      if (w.program === 'janus' && body[0] <= 1) {
        w.log.push(`reboot ${body[0]}`);
        setTimeout(() => w.restart(body[0] === 1 ? 'jbm' : 'janus'), 50);
        return this.code(MSG.REBOOT_RSP, 2, ERR.NONE);
      }
      return this.code(MSG.REBOOT_RSP, 2, ERR.NOT_READY);
    case MSG.SHELL_RUN:
      if (w.program !== 'janus' || !(w.usage || w.shell)) return [];
      return [{ exact: true, msg: w.usage ? w.usage.result(body) : shellResult('', body) }];
    default: break;
    }
    return super._answer({ id, body });
  }

  notReady(first) {
    const d = new Uint8Array(8);
    put16(d, 0, ERR.NOT_READY);
    put32(d, 4, first);
    return [{ exact: true, msg: message(MSG.BACKUP_READ_DONE, d) }];
  }

  // Pages as model.mjs makes them, page 0 the ftab
  read(first, count) {
    const nand = this.opts.nand;
    count = Math.min(count, nand.pagesPerBlock, nand.pagesPerBlock * nand.blocks - first);
    const out = [];
    for (let i = first; i < first + count; i++) {
      const data = new Uint8Array(nand.pageSize).fill(0xff);
      if (i === 0) data.set(ftab(this.w.takenOver));
      else for (let k = 0; k < data.length; k += 64) data[k] = i & 0xff;
      const spare = new Uint8Array(nand.spareSize).fill(0xff);
      const b = new Uint8Array(16 + data.length + spare.length);
      put32(b, 0, i);
      put16(b, 6, data.length); put16(b, 8, spare.length);
      b.set(data, 16); b.set(spare, 16 + data.length);
      put32(b, 12, crc32(b.subarray(16)));
      out.push({ exact: true, msg: message(MSG.BACKUP_PAGE, b) });
    }
    const d = new Uint8Array(8);
    put32(d, 4, first + count);
    out.push({ exact: true, msg: message(MSG.BACKUP_READ_DONE, d) });
    return out;
  }

  info() {
    const w = this.w;
    const b = deviceInfoMessage(true, w.program === 'janus', w.program === 'janus' ? null :
      { ...VENDOR, parts: w.takenOver ? [] : VENDOR.parts }).slice(4);
    const str = (o, n, t) => { b.fill(0, o, o + n); for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    const version = w.program === 'janus' ? 'JanusOS 0.9.0' : `Janus Boot Manager ${w.version}`;
    str(28, 32, version.slice(0, 31));
    str(349, 48, version);
    b[60] = 3; b.set(NAND.id, 61);
    const t = ftab(w.takenOver);
    b.fill(0, 72, 332);
    put16(b, 70, t.length); b.set(t, 72);
    b.fill(0, 332, 349);
    if (w.program !== 'janus') {
      [NAND.pageSize, NAND.spareSize, NAND.pagesPerBlock, NAND.blocks].forEach((v, i) => put32(b, 332 + 4 * i, v));
      b[348] = w.ramLoad ? 1 : 0;
    }
    return message(MSG.DEVICE_INFO_RSP, b);
  }

}

// The Web Bluetooth device and its one characteristic
class Device extends EventTarget {
  constructor(w) {
    super();
    this.w = w;
    w.dev = this;
    this.id = 'fake-watch';
    this.reachable = true;
    const dev = this;
    this.ch = new (class extends EventTarget {
      async startNotifications() {}
      async stopNotifications() {}
      async writeValueWithoutResponse(b) { await dev.link.write(new Uint8Array(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength)); }
    })();
    this.gatt = {
      connected: false,
      connect: async () => {
        await new Promise((r) => setTimeout(r, 100));
        if (!this.reachable) throw new Error('Connection failed for unknown reason.');
        this.open();
        return { getPrimaryService: async () => ({ getCharacteristic: async () => this.ch }) };
      },
      disconnect: () => this.drop(),
    };
  }

  get name() { return this.w.program === 'janus' ? 'JanusOS' : 'Janus Boot Manager'; }

  open() {
    this.link = new Link(this.w);
    this.w.link = this.link;
    this.link.onNotify = (f) => {
      const ev = new Event('characteristicvaluechanged');
      this.ch.value = new DataView(f.buffer, f.byteOffset, f.byteLength);
      Object.defineProperty(ev, 'target', { value: this.ch });
      this.ch.dispatchEvent(ev);
    };
    this.gatt.connected = true;
    this.w.log.push('connected');
  }

  drop() {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.link.up = false;
    this.w.log.push('link lost');
    this.w.lost();
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }

  comeBack() { this.reachable = true; }
}

export function install(o = {}) {
  const w = new Watch(o);
  const dev = new Device(w);
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      requestDevice: async () => dev,
      getDevices: async () => [dev],
    },
  });
  window.fakeWatch = {
    w, dev,
    drop: (awayMs = 1500) => { dev.reachable = false; dev.drop(); setTimeout(() => { dev.reachable = true; }, awayMs); },
    battery: (pct, charging) => w.setBattery(pct, charging),
    view: () => w.view(),
    log: w.log,
  };
  return window.fakeWatch;
}

export { SERVICE };
