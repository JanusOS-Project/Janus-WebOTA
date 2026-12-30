// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * All that can go wrong on the way from any watch to a JanusOS that runs, one case each: what
 * user.mjs's go() is given. The cases of a way are counted off a run of it with nothing wrong, so
 * that every message of it is hit, in both directions.
 */
import { ERR, MSG } from '../lib/protocol.js';
import { ram } from './user.mjs';

// Of few pages, so that each message of a backup can be gone through too
const nand = { pagesPerBlock: 4, blocks: 3 };

export const WAYS = {
  'stock': { watch: { program: 'stock' } },
  // Not the first time: the browser has both of the watch's devices from some other day
  'stock-again': { watch: { program: 'stock', granted: ['fake-stock', 'fake-janus'] },
    stored: { 'janus.device.stock': 'fake-stock', 'janus.device.janus': 'fake-janus' } },
  'takeover': { watch: {} },
  'backup': { watch: { nand }, goal: { backup: true } },
  'update': { watch: { program: 'janus', takenOver: true, installed: true } },
  'repair': { watch: { takenOver: true, installed: true, broken: true } },
  'repair-empty': { watch: { takenOver: true } },
  'self-update': { watch: { takenOver: true, installed: true }, goal: { self: true } },
};

// A way of its own: a program that somebody has run from the watch's RAM, which leaves nothing there and has none of
// the others' ends
export const RAM = {
  'load-ram': { watch: { takenOver: true, installed: true }, goal: { ram: ram('JanusOS 0.9.5') } },
  'load-ram, a JBM': { watch: {}, goal: { ram: ram('Janus Boot Manager 0.9.7') } },
};

// Nor has the original page this one: JBM alone, looked at from the newest JanusOS there is, and updated
export const HELPER = {
  'helper': { watch: { ...WAYS.update.watch, janusVersion: '0.0.1' } },
};

const ofWay = (way) => WAYS[way] ?? RAM[way] ?? HELPER[way];
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

// The cases of a way with something wrong at each message: plain is the run with nothing wrong
export function* faults(way, plain) {
  const o = ofWay(way);
  const w = (name, watch, more) => [`${way}: ${name}`, { ...o, ...more, watch: { ...o.watch, ...watch } }];
  yield w('nothing wrong', {});
  yield w('nothing wrong, adverts heard', { adverts: true });
  yield w('nothing wrong, no getDevices()', { noDevices: true });
  for (const n of [1, 2, 3]) {
    for (const ms of [8000, 12000, 50000]) yield w(`connect ${n} takes ${ms} ms`, { faults: { slow: { at: n, ms } } });
  }
  for (const n of range(plain.came)) {
    yield w(`one percent more after message ${n}`, { faults: { batteryAt: n } });
    for (const k of [1, 2, 3]) yield w(`link lost at message ${n} and ${n + k}`, { faults: { dropAtWrite: [n, n + k] } });
    yield w(`link lost at message ${n}`, { faults: { dropAtWrite: n } });
    yield w(`link lost at message ${n}, away 70 s`, { faults: { dropAtWrite: n, awayMs: 70000 }, adverts: true });
    yield w(`link lost at message ${n}, no getDevices()`, { faults: { dropAtWrite: n }, noDevices: true });
    yield w(`stop at message ${n}`, {}, { stopAt: n });
    yield w(`reload at message ${n}`, {}, { reloadAt: n });
    yield w(`reload at message ${n}, BlueZ holding on`, { faults: { staleMs: 4000 } }, { reloadAt: n });
  }
  for (const n of range(plain.went)) {
    yield w(`link lost at answer ${n}`, { faults: { dropAtAnswer: n } });
    yield w(`answer ${n} 2 s late`, { faults: { late: { at: n, ms: 2000 } } });
    yield w(`answer ${n} 70 s late`, { faults: { late: { at: n, ms: 70000 } } });
    yield w(`answer ${n} twice`, { faults: { twice: n } });
    yield w(`answer ${n} never`, { faults: { mute: n } });
  }
}

// The link lost after a message's answer, with the write it came by not over yet: not one for the original page, which
// goes on over the next link then as over the last, or breaks
export function* unfinished(way, plain) {
  const o = ofWay(way);
  for (const n of range(plain.came)) yield [`${way}: link lost at the end of message ${n}`, { ...o, watch: { ...o.watch, faults: { dropInWrite: n } } }];
}

const ANSWERED = ['DEVICE_INFO', 'FILE_INIT', 'INIT_EXT', 'IMAGE_START', 'IMAGE_PACKET', 'IMAGE_END', 'TRANSMISSION_END',
  'ANSWER', 'REBOOT', 'BACKUP_INFO', 'BACKUP_READ', 'BACKUP_END'];

// The watch refuses: each message that has an answer, the first few times it comes, with each code
export function* refusals(way) {
  const o = ofWay(way);
  for (const m of ANSWERED) {
    for (const [name, code] of Object.entries(ERR)) {
      if (!code) continue;
      for (const nth of [1, 2, 3]) yield [`${way}: ${m} ${nth} refused, ${name}`, { ...o, watch: { ...o.watch, faults: { refuse: { id: MSG[m], code, nth } } } }];
    }
  }
}

// The watch is not as it has to be: its battery and charger, its model, a takeover that fails
export function* states(way) {
  const o = ofWay(way);
  const w = (name, watch, more) => [`${way}: ${name}`, { ...o, minutes: 10, ...more, watch: { ...o.watch, ...watch } }];
  for (const battery of [null, 0, 1, 49, 50, 51, 100]) {
    for (const charging of [true, false]) {
      yield w(`battery ${battery}, ${charging ? 'on' : 'off'} the charger`, { battery, charging });
      yield w(`battery ${battery}, ${charging ? 'on' : 'off'} the charger, both right after 100 s`, { battery, charging },
        { at: [[100000, (x) => x.setBattery(60, true)]], tries: 40 });
    }
  }
  // Off the charger in the middle of it, and on again
  for (const s of [1, 3, 5, 6, 7, 8, 9, 10, 12]) {
    yield w(`off the charger after ${s} s`, {}, { at: [[s * 1000, (x) => x.setBattery(70, false)], [s * 1000 + 90000, (x) => x.setBattery(70, true)]], tries: 40 });
  }
  for (const model of ['hk10promax', 'unknown', 'hk10ultra3', '']) yield w(`the watch says it is "${model}"`, { model });
  yield w('the other model picked', {}, { model: 'hk10promax' });
  yield w('the takeover fails', { failTakeover: true });
  // The package minutes on its way
  for (const delayMs of [100, 1000, 4000]) yield w(`each answer after ${delayMs} ms`, { delayMs }, { minutes: 60 });
}

// The watch reset at each message (fakewatch.mjs crash())
export function* resets(way, plain) {
  for (const n of range(plain.came)) yield [`${way}: reset at message ${n}`, { ...ofWay(way), watch: { ...ofWay(way).watch, faults: { crashAt: n } } }];
}

// JBM gives a package up at its n-th packet, and the next is sent at once, by somebody who does not wait: with
// its answers to the packets that were on their way still to come
export function* hurried(way) {
  const o = ofWay(way);
  for (const nth of range(6)) {
    for (const delayMs of [4, 20, 100]) {
      yield [`${way}: packet ${nth} damaged, again at once, each answer after ${delayMs} ms`,
        { ...o, pause: 0, watch: { ...o.watch, delayMs, faults: { refuse: { id: MSG.IMAGE_PACKET, code: ERR.MISS_PACKET, nth } } } }];
    }
  }
}

export function* all(way, plain) {
  yield* faults(way, plain);
  yield* refusals(way);
  yield* hurried(way);
  yield* states(way);
}

// Two or three things wrong at once, picked by a number: the same for the same number
export function mixed(seed) {
  let x = (seed * 2654435761) >>> 0;
  const r = (n) => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x % n;
  };
  const way = Object.keys(WAYS)[r(Object.keys(WAYS).length)], o = { ...WAYS[way], minutes: 30, tries: 12 };
  const f = {}, picks = 2 + r(2);
  for (let i = 0; i < picks; i++) {
    switch (r(11)) {
    case 0: f.dropAtWrite = 1 + r(60); break;
    case 1: f.dropAtAnswer = 1 + r(90); break;
    case 2: f.awayMs = 200 + r(90000); break;
    case 3: f.late = { at: 1 + r(90), ms: 500 + r(80000) }; break;
    case 4: f.twice = 1 + r(90); break;
    case 5: f.mute = 1 + r(90); break;
    case 6: f.refuse = { id: MSG[ANSWERED[r(ANSWERED.length)]], code: 1 + r(16), nth: 1 + r(3) }; break;
    case 7: o.stopAt = 1 + r(60); break;
    case 8: f.slow = { at: 1 + r(5), ms: 500 + r(60000) }; break;
    case 9: f.batteryAt = 1 + r(60); break;
    default: o.reloadAt = 1 + r(60); f.staleMs = r(2) * 5000;
    }
  }
  // One of the messages of the way, or two
  if (f.dropAtWrite && r(2)) f.dropAtWrite = [f.dropAtWrite, f.dropAtWrite + 1 + r(20)];
  o.watch = { ...o.watch, faults: f, adverts: r(2) === 1, noDevices: r(4) === 0 };
  return [`${way}: mixed ${seed}`, o];
}
