// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The link to the watch over Web Bluetooth: SiFli's serial transmission service, one
 * characteristic written without response and notifying back. The watch's own firmware has it, and
 * JBM and JanusOS have the same. navigator.bluetooth and the clock are given from outside.
 */
import { DfuError } from './reasons.js';

export const UUID = {
  SERVICE: '00000000-0000-0000-6473-5f696c666973',
  DATA: '00000000-0000-0200-6473-5f696c666973',
};

/*
 * The watches the chooser lists: those advertising the service, and, as Chrome on Linux
 * matches no device on a service it advertises (BlueZ has it, the chooser stays empty), those
 * whose name is JBM's, JanusOS's or the watch's own firmware's
 */
export const FILTERS = [
  { services: [UUID.SERVICE] }, { namePrefix: 'Janus Boot Manager' }, { namePrefix: 'JanusOS' }, { namePrefix: 'HK10' },
];

// For a watch the page does not know, its make's other watches too
export const OTHER_FILTERS = [...FILTERS, { namePrefix: 'HK' }];

/*
 * How long the page tries to connect to a watch that restarts, before it begins again: longer than
 * BlueZ takes to give up by itself, 40 s, as it may begin only after 20. Cut short, the connection
 * comes up later all the same, and nobody's: the watch, which takes one, cannot be found then.
 */
export const CONNECT_MS = 45000;

export class BleLink {
  // The link each device is on now
  static current = new WeakMap();

  constructor(device, characteristic, clock) {
    this.device = device;
    this.clock = clock;
    this.char = characteristic;
    // The device's link now: the characteristic may be the one of a link before, its
    // listeners still there, which are this link's alone from now on
    BleLink.current.set(device, this);
    // Chrome does not tell the MTU: taken as 247, which leaves 244 a write
    this.mtu = 244;
    this.onNotify = null;
    this.onDisconnect = null;
    characteristic.addEventListener('characteristicvaluechanged', (e) => {
      const v = e.target.value;
      if (this.onNotify && this.live) this.onNotify(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    });
    device.addEventListener('gattserverdisconnected', () => this.live && this.onDisconnect?.());
  }

  get name() { return this.device.name ?? ''; }

  get live() { return BleLink.current.get(this.device) === this; }

  // The watch the user picks in the browser's chooser, not yet connected to; other, one not known here
  static pick(bluetooth, other = false) {
    return bluetooth.requestDevice({ filters: other ? OTHER_FILTERS : FILTERS, optionalServices: [UUID.SERVICE] });
  }

  /*
   * Connected and its notifications on, or let go again. Connected again to the same device,
   * its notifications may be taken for on still, by Chrome or BlueZ, and not asked for again:
   * the watch, which forgets them with the link, or has restarted into another program, then
   * sends none (seen with JBM starting JanusOS). They are turned off first, so that
   * they are asked for anew.
   */
  static async open(device, clock) {
    // A connect begun after this one, to the same device, is not undone by this one failing
    const mine = {};
    BleLink.opening.set(device, mine);
    try {
      const server = await device.gatt.connect();
      const svc = await server.getPrimaryService(UUID.SERVICE);
      const ch = await svc.getCharacteristic(UUID.DATA);
      await ch.stopNotifications().catch(() => {});
      await ch.startNotifications();
      if (BleLink.opening.get(device) !== mine) throw new DfuError('connect-taken');
      return new BleLink(device, ch, clock);
    } catch (e) {
      if (BleLink.opening.get(device) === mine) device.gatt.disconnect();
      throw e;
    }
  }

  // The latest connect begun to each device (open())
  static opening = new WeakMap();

  get connected() { return this.device.gatt.connected; }

  async write(bytes) {
    if (this.char.writeValueWithoutResponse) await this.char.writeValueWithoutResponse(bytes);
    else await this.char.writeValue(bytes);
  }

  disconnect() {
    if (this.device.gatt.connected) this.device.gatt.disconnect();
  }
}
