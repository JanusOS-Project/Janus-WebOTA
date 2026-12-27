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
 * JBM and JanusOS are one Bluetooth device, the watch's own firmware another.
 */
import { BleLink, CONNECT_MS } from './ble.js';
import { DfuError } from './reasons.js';

const STOCK = /^HK10/;
const which = (stock) => (stock ? 'stock' : 'janus');

export class Connector {
  /**
   * @param o  installer (install.js), whose reconnect is taken over; bluetooth (navigator.bluetooth);
   *           storage (getItem, setItem, removeItem), where the devices' ids stay over a reload;
   *           newAbort() for an AbortController
   */
  constructor(o) {
    Object.assign(this, { installer: o.installer, bluetooth: o.bluetooth, storage: o.storage, newAbort: o.newAbort });
    this.clock = o.installer.clock;
    this.log = o.installer.log;
    this.f = o.installer.f;
    this.installer.reconnect = (link) => this.again(link.device);
    // The last connect _open() began, settled when it ends either way
    this.opening = null;
    /*
     * A connect made by itself, after a reload or a restart that was asked for: { device }, while
     * it tries. The chooser asked for meanwhile gives it up: the user may want another
     * watch, or the one tried may not be up at all.
     */
    this.auto = null;
  }

  _sleep(ms) { return new Promise((r) => this.clock.setTimeout(r, ms)); }

  // Connected to device within ms, or thrown at: no chooser, for one picked before
  async _open(device, ms) {
    let t;
    const o = BleLink.open(device, this.clock);
    const mine = BleLink.opening.get(device);
    this.opening = o.catch(() => {});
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
    // One that came up meanwhile is left: the chooser may pick the same device, and take it over
    if (!a.device.gatt.connected) a.device.gatt.disconnect();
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
    f.conn = 'connecting';
    f.hint = null;
    this.installer.changed();
    try {
      const d = await BleLink.pick(this.bluetooth);
      // BlueZ may still be letting go of a link the page had a moment ago, as after a reload, and
      // fails the first connects to it ("GATT Error Unknown")
      let l;
      for (let i = 0; !l; i++) {
        try {
          l = await this._open(d, 10000);
        } catch (e) {
          if (i === 2) throw e;
          await this._sleep(1500);
        }
      }
      await this._take(l);
      return true;
    } catch (e) {
      f.conn = 'off';
      const nothing = e.name === 'NotFoundError';
      this.log(nothing ? 15 : 20, 'connect-failed', { text: e.message });
      this.installer.changed();
      if (nothing) return false;
      throw e instanceof DfuError ? e : new DfuError('connect-failed', { text: e.message });
    }
  }

  _take(l) {
    this.storage.setItem('janus.device', l.device.id);
    this.storage.setItem(`janus.device.${which(STOCK.test(l.name))}`, l.device.id);
    return this.installer.take(l);
  }

  // Let go by the user, and not connected to again after a reload
  disconnect() {
    this.storage.removeItem('janus.device');
    this.installer.disconnect();
  }

  // The page goes: a reload leaves no link up for the next one to fail on
  leave() {
    if (this.auto) this._stopAuto();
    this.installer.disconnect();
  }

  async _known(id) {
    return (await this.bluetooth.getDevices().catch(() => [])).find((x) => x.id === id) ?? null;
  }

  /*
   * After a restart that was asked for: connected again to what comes up, until it answers or the
   * time is up. The one to try is the same device, or the one of that program connected to last, if
   * the browser still lets the page have it. One the page never had needs the chooser: the user
   * is asked to pick it (f.hint).
   */
  async again(device) {
    const { f, installer } = this;
    const want = installer.expect;
    f.conn = 'connecting';
    f.again = want.what;
    installer.changed();
    const same = (want.program === 'stock') === STOCK.test(device.name ?? '');
    let d = same ? device : null;
    if (!d && this.bluetooth.getDevices) d = await this._known(this.storage.getItem(`janus.device.${which(want.program === 'stock')}`));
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
        this.auto = null;
        installer.expect = null;
        f.again = null;
        await this._take(l);
        return;
      } catch (e) {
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
        this.auto = null;
        f.again = null;
        await this._take(l);
        return;
      } catch {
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
