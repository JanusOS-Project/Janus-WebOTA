// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The link's connect against a stand-in Web Bluetooth: the chooser's filters, and a watch
 * connected to again, its notifications asked for anew.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BleLink, FILTERS, OTHER_FILTERS, UUID } from '../lib/ble.js';
import { realClock } from './clock.mjs';

/*
 * A device whose gatt.connect() fails while gone is set, and never answers while hangs is. Its
 * characteristic is the same object over links and keeps its notifications on, asking the watch for
 * them only when they were off, as was seen on Chrome with BlueZ; the watch, ccc, forgets them with
 * the link.
 */
function device(name) {
  const ch = {
    notifying: false,
    listeners: [],
    addEventListener(type, fn) { if (type === 'characteristicvaluechanged') ch.listeners.push(fn); },
    async startNotifications() { if (!ch.notifying) { ch.notifying = true; d.ccc = true; } },
    async stopNotifications() { if (ch.notifying) { ch.notifying = false; d.ccc = false; } },
  };
  const d = {
    name, gone: false, hangs: false, connects: 0, disconnects: 0, ccc: false,
    // The watch notifies bytes
    notify(bytes) {
      const value = new DataView(new Uint8Array(bytes).buffer);
      for (const fn of ch.listeners) fn({ target: { value } });
    },
    addEventListener() {},
    gatt: {
      connected: false,
      disconnect() { d.disconnects++; d.gatt.connected = false; },
      async connect() {
        d.connects++;
        if (d.hangs) return new Promise(() => {});
        if (d.gone) throw new Error('Bluetooth Device is no longer in range.');
        d.gatt.connected = true;
        d.ccc = false;
        return {
          async getPrimaryService(uuid) {
            assert.equal(uuid, UUID.SERVICE);
            return {
              async getCharacteristic(c) {
                assert.equal(c, UUID.DATA);
                return ch;
              },
            };
          },
        };
      },
    },
  };
  return d;
}

function bluetooth(picks) {
  const b = {
    asked: [],
    async requestDevice(opts) { b.asked.push(opts); return picks.shift(); },
  };
  return b;
}

test('the chooser lists the watch by its service or its name', async () => {
  const bt = bluetooth([device('Janus Boot Manager')]);
  const l = await BleLink.open(await BleLink.pick(bt), realClock);
  assert.equal(l.device.name, 'Janus Boot Manager');
  assert.equal(bt.asked.length, 1);
  assert.deepEqual(bt.asked[0].filters, FILTERS);
  assert.ok(bt.asked[0].filters.some((f) => f.namePrefix === 'Janus Boot Manager'));
  assert.ok(bt.asked[0].filters.some((f) => f.services?.includes(UUID.SERVICE)));
  assert.deepEqual(bt.asked[0].optionalServices, [UUID.SERVICE]);
  // A watch not known here may be called otherwise, on a browser that finds none by its service
  await BleLink.pick(bt, true);
  assert.deepEqual(bt.asked[1], { filters: OTHER_FILTERS, optionalServices: [UUID.SERVICE] });
  assert.deepEqual(OTHER_FILTERS.slice(0, FILTERS.length), FILTERS);
  assert.ok(['HK9', 'HK11 PRO', 'HK12 ULTRA4'].every((n) => OTHER_FILTERS.some((f) => f.namePrefix && n.startsWith(f.namePrefix)) && !FILTERS.some((f) => f.namePrefix && n.startsWith(f.namePrefix))));
});

test('a connect that fails is undone, but not one begun after it', async () => {
  const d = device('Janus Boot Manager');
  d.gone = true;
  await assert.rejects(BleLink.open(d, realClock), /no longer in range/);
  assert.equal(d.disconnects, 1);
  // The one that fails is no longer the last: it leaves the other alone
  const late = BleLink.open(d, realClock);
  d.gone = false;
  const l = BleLink.open(d, realClock);
  await assert.rejects(late);
  assert.equal((await l).device, d);
  assert.equal(d.disconnects, 1);
});

test('notifications asked for anew when connected to again', async () => {
  const d = device('Janus Boot Manager');
  await BleLink.open(d, realClock);
  assert.equal(d.ccc, true);
  d.gatt.disconnect();
  await BleLink.open(d, realClock);
  assert.equal(d.ccc, true);
});

test('what the watch sends goes to the link it is on, not to one before', async () => {
  const d = device('Janus Boot Manager');
  const old = await BleLink.open(d, realClock);
  const got = { old: 0, now: 0 };
  old.onNotify = () => got.old++;
  d.gatt.disconnect();
  const now = await BleLink.open(d, realClock);
  now.onNotify = () => got.now++;
  d.notify([1, 2, 3]);
  assert.deepEqual(got, { old: 0, now: 1 });
});
