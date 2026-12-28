// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Getting the link for install.js in a browser: the chooser, as the user presses; the watch
 * connected to again after a restart that was asked for; and after the page is loaded again. An app
 * with a radio of its own has its own in this place.
 *
 * One link, one connect at a time: Chrome's browser process dies with several of its choosers
 * and connects open at once. The link is let go when the page goes, as a reload left BlueZ's
 * link up and the next connect failed ("GATT Error Unknown"); the watch picked last is connected
 * to again after the reload, without the chooser.
 *
 * JBM and JanusOS are one Bluetooth device, the watch's own firmware another. A watch may also have
 * another address in each of them, and says so (facts' moves): then each is one of its own.
 *
 * Each connection to JBM or JanusOS begins with the session (session.js), before install.js has it.
 */
import { BleLink, CONNECT_MS } from './ble.js';
import { DfuError, plain } from './reasons.js';
import { PASSING, Session, WHO } from './session.js';
import { OTHER, ownFirmware } from './watches.js';

const which = (stock) => (stock ? 'stock' : 'janus');

export class Connector {
  /**
   * @param o  installer (install.js), whose reconnect is taken over; bluetooth (navigator.bluetooth);
   *           storage (getItem, setItem, removeItem), where the devices' ids stay over a reload;
   *           newAbort() for an AbortController; crypto and keys for the session (session.js), without
   *           which every link is plain, for the tests
   */
  constructor(o) {
    Object.assign(this, { installer: o.installer, bluetooth: o.bluetooth, storage: o.storage, newAbort: o.newAbort,
      crypto: o.crypto, keys: o.keys });
    // The session beginning now; the error of one that is not to be begun again by itself
    this.session = null;
    this.final = null;
    this.clock = o.installer.clock;
    this.log = o.installer.log;
    this.f = o.installer.f;
    this.installer.reconnect = (link) => this.again(link.device);
    // The last connect _open() began, settled when it ends either way
    this.opening = null;
    // The device of the last link that was up, and the one JanusOS is, as far as it was met since the
    // user let a watch go
    this.last = null;
    this.janus = null;
    /*
     * A connect made by itself, after a reload or a restart that was asked for: { device }, while
     * it tries. The chooser asked for meanwhile gives it up: the user may want another
     * watch, or the one tried may not be up at all.
     */
    this.auto = null;
    // The connect asked for by the chooser, until it is over or let go; and the one under way, { device }
    this.by = null;
    this.trying = null;
  }

  _sleep(ms) { return new Promise((r) => this.clock.setTimeout(r, ms)); }

  // Connected to device within ms, or thrown at: no chooser, for one picked before
  async _open(device, ms) {
    let t;
    const o = BleLink.open(device, this.clock);
    const mine = BleLink.opening.get(device);
    this.opening = o.catch(() => {});
    const me = this.trying = { device };
    try {
      return await Promise.race([o,
        new Promise((_, no) => { t = this.clock.setTimeout(() => no(new DfuError('no-answer')), ms); })]);
    } catch (e) {
      // Undone before the next connect begins: Chrome's browser process dies of two at once. Not
      // if another has begun to the same device meanwhile, which it would cut
      if (BleLink.opening.get(device) === mine) device.gatt.disconnect();
      await Promise.race([this.opening, this._sleep(3000)]);
      throw e;
    } finally {
      if (this.trying === me) this.trying = null;
      this.clock.clearTimeout(t);
    }
  }

  async _stopAuto() {
    const a = this.auto;
    this.auto = null;
    this.installer.expect = null;
    this.f.again = null;
    // Aborts a connect under way: it fails, and its loop sees it is given up. Its end is waited
    // for: Chrome's browser process dies of a connect begun while another is still being undone.
    // One that came up meanwhile is left: the chooser may pick the same device, and take it over.
    // Not with a session begun on it, whose place on the watch would be taken
    if (!a.device.gatt.connected || this.session) a.device.gatt.disconnect();
    await Promise.race([this.opening, this._sleep(3000)]);
  }

  /*
   * The browser's chooser, and the watch picked in it connected to: true once it is. False if
   * nothing was picked, or it is connected already. To be called within the few seconds of a
   * press, which the chooser needs. Throws if the one picked cannot be connected to
   */
  async connect() {
    const { f } = this;
    if (f.conn === 'on') return false;
    if (this.auto) await this._stopAuto();
    else if (f.conn !== 'off') return false;
    const { hint } = f, me = this.by = {};
    const go = () => { if (this.by !== me) throw new DfuError('stopped'); };
    f.conn = 'connecting';
    f.hint = null;
    this.installer.changed();
    try {
      const d = await BleLink.pick(this.bluetooth, f.watch === OTHER.key);
      // BlueZ may still be letting go of a link the page had a moment ago, as after a reload, and
      // fails the first connects to it ("GATT Error Unknown")
      let l;
      for (let i = 0; !l; i++) {
        go();
        try {
          l = await this._open(d, 10000);
        } catch (e) {
          go();
          if (i === 2) throw e;
          await this._sleep(1500);
        }
      }
      await this._take(await this._secured(l));
      return true;
    } catch (e) {
      f.conn = 'off';
      const nothing = e.name === 'NotFoundError';
      // What they were asked to pick it for still holds, unless this is not to be tried again as it is
      f.hint = this.final === e ? plain(e) : hint;
      this.log(nothing ? 15 : 20, 'connect-failed', { text: e.message });
      this.installer.changed();
      if (nothing) return false;
      throw e instanceof DfuError ? e : new DfuError('connect-failed', { text: e.message });
    }
  }

  /*
   * The link to go on with, once the session has begun on l: the watch's user asked, if they have to
   * be. f.number is there while they compare. Throws the session's reason, the link ended. With a program in RAM
   * (install.js asksOnly) nobody is asked, and a watch that does not know the key is another one: it stays, and
   * nothing of that one is remembered
   */
  async _secured(l, ask = true) {
    const { f, installer } = this, proves = installer.asksOnly;
    if (!proves) {
      this.storage.setItem('janus.device', l.device.id);
      this.storage.setItem(`janus.device.${which(ownFirmware(l.name))}`, l.device.id);
    }
    if (!this.crypto || ownFirmware(l.name)) {
      if (!proves) return l;
      l.disconnect();
      this.final = new DfuError('another-watch');
      throw this.final;
    }
    const mine = this.session = new Session(l, { crypto: this.crypto, who: WHO.PAGE, keys: this.keys, log: this.log,
      onNumber: (digits, seconds) => {
        // name: which of its programs asks, as each says it in its own way
        f.number = { digits, until: this.clock.now() + seconds * 1000, name: l.name };
        if (installer.expect) installer.expect.asked = true;
        installer.changed();
      },
      onBusy: (seconds) => this.log(5, 'watch-busy', { seconds }) });
    try {
      const s = await mine.open({ ask, proves });
      if (!s.connected) throw new DfuError('link-gone');
      return s;
    } catch (e) {
      if (mine.shown || !PASSING.includes(e.reason)) this.final = e;
      throw e;
    } finally {
      this.session = null;
      f.number = null;
    }
  }

  async _take(l) {
    const { asksOnly } = this.installer;
    if (!asksOnly) this.last = l.device;
    await this.installer.take(l);
    if (asksOnly) return;
    // Which of its two devices this is, where it has two
    const { moves, program } = this.f;
    if (moves) this.storage.setItem(`janus.device.own.${program}`, l.device.id);
    // JanusOS is always the same one; JBM is that one too, unless it says otherwise. It may do so after
    // a crash alone, and then JanusOS is still where it was
    if (program === 'janus' || moves === false) this.janus = l.device;
  }

  // Not to be tried again by itself: for the user to see why, and to press
  _ended(e) {
    const { f, installer } = this;
    this.auto = null;
    installer.expect = null;
    f.again = null;
    f.conn = 'off';
    f.hint = plain(e);
    this.log(15, 'connect-failed', plain(e));
    installer.changed();
  }

  /*
   * Let go by the user, and not connected to again after a reload; the watch asks again the next time. A
   * connect that is under way is undone: nobody is there any more to compare a number
   */
  disconnect() {
    const { auto, f, installer, session } = this;
    this.storage.removeItem('janus.device');
    this.janus = null;
    this.by = null;
    session?.cancel();
    installer.disconnect();
    this.keys?.drop();
    this.trying?.device.gatt.disconnect();
    // A session that is given up ends the attempt by itself (_ended())
    if (!auto || session) return;
    this._stopAuto().then(() => {
      if (f.conn === 'connecting') f.conn = 'off';
      installer.changed();
    });
  }

  // The page goes: a reload leaves no link up for the next one to fail on
  leave() {
    if (this.auto) this._stopAuto();
    this.session?.cancel();
    this.installer.disconnect();
    this.keys?.ended();
  }

  async _known(id) {
    return (await this.bluetooth.getDevices().catch(() => [])).find((x) => x.id === id) ?? null;
  }

  /*
   * After a restart that was asked for: connected again to what comes up, until it says what it is
   * (install.js take(); a link that goes before that comes here again) or the time is up. A number is
   * shown once in that time at most. The one to try is the same device, or the one of that program
   * connected to last, if the browser still lets the page have it. One the page never had needs the
   * chooser: the user is asked to pick it (f.hint).
   */
  async again(device) {
    const { f, installer } = this;
    const want = installer.expect;
    f.conn = 'connecting';
    f.again = want.what;
    installer.changed();
    // Its two programs are two devices, and it went from one into the other
    const moved = f.moves && want.program !== 'stock' && want.program !== f.program;
    const same = !moved && (want.program === 'stock') === ownFirmware(device.name);
    let d = same ? device : moved && want.program === 'janus' ? this.janus : null;
    if (!d && this.bluetooth.getDevices) {
      const own = this.storage.getItem(`janus.device.own.${want.program}`);
      d = await this._known(own ?? (moved ? null : this.storage.getItem(`janus.device.${which(want.program === 'stock')}`)));
    }
    if (!d) {
      installer.expect = null;
      f.again = null;
      f.conn = 'off';
      f.hint = { reason: 'pick-again', program: want.program };
      this.log(15, 'pick-again', { program: want.program });
      installer.changed();
      return;
    }
    const me = this.auto = { device: d };
    let why = '';
    while (installer.expect === want && this.auto === me && this.clock.now() < want.until) {
      try {
        const l = await this._open(d, CONNECT_MS);
        // Given up for the chooser, which may be connecting to this very device: left to it
        if (this.auto !== me) return;
        if (installer.expect !== want) {
          l.disconnect();
          break;
        }
        const s = await this._secured(l, !want.asked);
        if (this.auto !== me) return;
        this.auto = null;
        f.again = null;
        await this._take(s);
        return;
      } catch (e) {
        if (this.auto === me && this.final === e) return this._ended(e);
        if (e.message !== why) this.log(5, 'not-up-yet', { text: (why = e.message) });
        await this._advertised(d, 5000);
      }
    }
    if (this.auto !== me) return;
    this.auto = null;
    f.again = null;
    f.conn = 'off';
    if (installer.expect === want) {
      installer.expect = null;
      f.hint = { reason: 'not-back', program: want.program };
      this.log(15, 'not-back', { what: want.what });
    }
    installer.changed();
  }

  /*
   * Connected again, for ms at most, to the watch the last link was to, which has gone with nobody
   * having asked for it: false if there is none, or one is up or being made
   */
  async retry(ms = 60000) {
    const { f, installer } = this;
    if (!this.last || f.conn !== 'off' || this.auto) return false;
    f.hint = null;
    installer.expect = { program: f.program, what: 'lost', until: this.clock.now() + ms };
    await this.again(this.last);
    return true;
  }

  /*
   * Up to ms for device to be heard advertising. Chrome connects only to a device it takes to be
   * in range ("no longer in range"), and one that went quiet for a while (a JanusOS that failed
   * its trials, restarted three times) it takes to be gone until it is heard again: without a
   * scan of the page's own, as watchAdvertisements() makes, it is never heard. Where the browser
   * has none, just ms gone by.
   */
  async _advertised(device, ms) {
    if (!device.watchAdvertisements) return this._sleep(ms);
    const ac = this.newAbort();
    let heard;
    const got = new Promise((y) => { heard = y; });
    device.addEventListener('advertisementreceived', heard);
    try {
      await device.watchAdvertisements({ signal: ac.signal });
      await Promise.race([got, this._sleep(ms)]);
    } catch {
      await this._sleep(ms);
    } finally {
      ac.abort();
      device.removeEventListener('advertisementreceived', heard);
    }
  }

  // The watch picked last connected to again after a reload, if the browser lets the page have it
  async afterReload() {
    const { f, installer } = this;
    const id = this.storage.getItem('janus.device');
    if (!id || !this.bluetooth?.getDevices || !f.watch) return;
    // The chooser asked for while the browser is asked gives it up: no device to abort yet
    const me = this.auto = { device: { gatt: { disconnect() {} } } };
    const d = await this._known(id);
    if (this.auto !== me) return;
    if (!d) {
      this.auto = null;
      return;
    }
    me.device = d;
    f.conn = 'connecting';
    f.again = 'reload';
    installer.changed();
    // BlueZ may still hold the link the page before had: given a moment to drop it
    for (let i = 0; i < 3 && this.auto === me; i++) {
      try {
        const l = await this._open(d, CONNECT_MS);
        if (this.auto !== me) return;
        // The user may not look now: no question, only a watch that still knows this page
        const s = await this._secured(l, false);
        if (this.auto !== me) return;
        this.auto = null;
        f.again = null;
        await this._take(s);
        return;
      } catch (e) {
        if (this.auto === me && this.final === e) return this._ended(e);
        await this._sleep(1500);
      }
    }
    if (this.auto !== me) return;
    this.auto = null;
    f.again = null;
    f.conn = 'off';
    installer.changed();
  }
}
