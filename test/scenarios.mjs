// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The recordings in rec/ made again, by running the library's own sender, backup receiver and the
 * rest against model.mjs, which answers as the watch should. JanusOS plays them to the program on
 * the watch (its tests/dfu), so they are what both sides agree on. The packages are taken out of
 * the recordings themselves: nothing here needs a key.
 */
import { readFileSync } from 'node:fs';

import { BackupReceiver } from '../lib/backup.js';
import { LogFollower, NEW } from '../lib/log.js';
import { Endpoint, ERR, MSG, PACKET_DATA, PACKET_HEAD, Reassembler, message, parseMessage, put16, put32, u16, u32 } from '../lib/protocol.js';
import { ANSWER, Remote, SCREEN } from '../lib/remote.js';
import { DfuSender } from '../lib/sender.js';
import { askDevice } from '../lib/watches.js';
import { ModelLink, deviceInfoMessage } from './model.mjs';

export const recording = (name) => new Uint8Array(readFileSync(new URL(`rec/${name}.rec`, import.meta.url)));

/*
 * The package a recording is the sending of: its control packet and its images, put together from
 * the packets, numbered in 2 bytes (v2: 4). Of one sent twice, the second
 */
export function packageOf(name, v2 = false) {
  const b = recording(name), rx = new Reassembler(), step = PACKET_DATA + PACKET_HEAD;
  let pkg = null;
  for (let o = 8; o < b.length;) {
    const type = b[o], len = u16(b, o + 2);
    const m = type === 1 ? rx.push(b.subarray(o + 4, o + 4 + len)) : null;
    o += 4 + len;
    if (!m) continue;
    const { id, body } = parseMessage(m);
    if (id === MSG.INIT_EXT) pkg = { ctrl: body.slice(), images: [] };
    else if (id === MSG.IMAGE_START) pkg.images.push({ id: body[9], body: new Uint8Array(u32(body, 0)) });
    else if (id === MSG.IMAGE_PACKET) {
      const index = v2 ? u32(body, 0) : u16(body, 2);
      pkg.images.at(-1).body.set(body.subarray(v2 ? 8 : 6), (index - 1) * step);
    }
  }
  return pkg;
}

// Run fn, which is expected to fail as the watch's answers say; anything else is a mistake here
async function failing(fn, what) {
  try {
    await fn();
  } catch (e) {
    return;
  }
  throw new Error(`${what}: the sender did not fail`);
}

// Have send() change or lose the n-th message of id once: fn(body) gives the body, or null
function tamper(sender, id, n, fn) {
  let seen = 0;
  sender.send = async (mid, body) => {
    if (mid === id && ++seen === n) {
      body = fn(body.slice());
      if (!body) return;
    }
    await Endpoint.prototype.send.call(sender, mid, body);
  };
}

export async function scenarios() {
  const pkg = packageOf('good');
  const out = {};
  const run = async (name, mtu, opts, fn) => {
    const link = new ModelLink(mtu, opts);
    await fn(link);
    out[name] = link.recording();
  };

  // As webota sends: an answer only after each image's last packet
  await run('good', 244, {}, (l) => new DfuSender(l).install(pkg));
  // The smallest link, both ways in fragments, and every packet answered
  await run('good-mtu20', 20, {}, (l) => new DfuSender(l, { rspFreq: 1 }).install(pkg));
  // JanusOS without its /sys, as JBM that starts it from RAM takes it
  const codeOnly = packageOf('code-only');
  await run('code-only', 244, {}, (l) => new DfuSender(l).install(codeOnly));
  // JanusOS and the test /sys in pages (tests/scripts/sys_sparse.py)
  const sys = packageOf('sys-sparse');
  await run('sys-sparse', 244, {}, (l) => new DfuSender(l).install(sys));
  // JBM's own update, the main program's pattern under its own id
  const jbm = packageOf('jbm');
  await run('jbm', 244, {}, (l) => new DfuSender(l).install(jbm));
  // A program to load into RAM, the same under its own id
  const ram = packageOf('ram');
  await run('ram', 244, {}, (l) => new DfuSender(l).install(ram));
  // A sender of protocol version 102, which numbers packets in 4 bytes
  await run('good-v2', 244, { version: 102 }, (l) =>
    new DfuSender(l, { version: 102, rspFreq: 2 }).install(pkg));

  // The link goes after the first packet; the sender starts over and gets it all across
  await run('restart', 244, {}, async (l) => {
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 2, () => { throw new Error('cut'); });
    await failing(() => s.install(pkg), 'restart');
    l.disconnect();
    await new DfuSender(l).install(pkg);
  });

  // The link goes after the second packet, half of the package in, and does not come back:
  // JBM's install ends there, back at its menu; then the same of its own update
  await run('lost', 244, {}, async (l) => {
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 3, () => { throw new Error('cut'); });
    await failing(() => s.install(pkg), 'lost');
    l.disconnect();
  });
  await run('jbm-lost', 244, {}, async (l) => {
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 3, () => { throw new Error('cut'); });
    await failing(() => s.install(jbm), 'jbm-lost');
    l.disconnect();
  });
  // The same half of the package, the link kept up: the web page gone quiet
  // (dfu_replay_held(), and JBM's Stop that gives up once nothing more comes)
  await run('stall', 244, {}, async (l) => {
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 3, () => { throw new Error('cut'); });
    await failing(() => s.install(pkg), 'stall');
  });

  // The control packet damaged in its encrypted part: refused, SiFli's code 9
  await run('bad-ctrl', 244, { answers: { [MSG.INIT_EXT]: ERR.CONTROL_INVALID } }, async (l) => {
    const s = new DfuSender(l);
    tamper(s, MSG.INIT_EXT, 1, (b) => { b[40] ^= 0x10; return b; });
    await failing(() => s.install(pkg), 'bad-ctrl');
  });

  // The control packet whole, but its signature is of something else: refused as well
  const badSig = packageOf('bad-sig');
  await run('bad-sig', 244, { answers: { [MSG.INIT_EXT]: ERR.CONTROL_INVALID } }, async (l) => {
    await failing(() => new DfuSender(l).install(badSig), 'bad-sig');
  });

  // The main program arrives whole, but is not the one its signature is of: code 8 at its end
  // It ends there: the second image is the good one's, never sent
  const wrong = packageOf('wrong-image');
  wrong.images.push(pkg.images[1]);
  await run('wrong-image', 244, { answers: { [MSG.IMAGE_END]: ERR.FW_INVALID } }, async (l) => {
    await failing(() => new DfuSender(l).install(wrong), 'wrong-image');
  });

  // A byte of the second packet changed on the way: the watch asks again from there
  const loseCheck = (received) => () => {
    const b = new Uint8Array(8);
    put32(b, 4, received);
    return [{ exact: true, msg: message(MSG.LINK_LOSE_CHECK, b) }];
  };
  await run('bad-packet', 244, {}, async (l) => {
    l.opts.answers = { [MSG.IMAGE_PACKET]: onIndex(l, 2, loseCheck(1)) };
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 2, (b) => { b[6 + PACKET_HEAD + 100] ^= 1; return b; });
    await s.install(pkg);
  });

  // The second packet lost: the third comes out of order, and the watch asks again
  await run('lost-packet', 244, {}, async (l) => {
    l.opts.answers = { [MSG.IMAGE_PACKET]: onIndex(l, 3, loseCheck(1)) };
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 2, () => null);
    await s.install(pkg);
  });

  // The second of 5 packets lost; the watch's ask to go back reaches the sender only after it
  // has sent the fourth and the last: those dropped, the last asked again, and all of it then
  // taken (tests/dfu)
  const five = packageOf('lost-in-flight');
  await run('lost-in-flight', 244, { late: { id: MSG.LINK_LOSE_CHECK, messages: 2 } }, async (l) => {
    const firsts = new Set();
    l.opts.answers = {
      [MSG.IMAGE_PACKET]: (m, ml) => {
        const index = u16(m.body, 2);
        if ((index === 3 || index === 5) && !firsts.has(index)) {
          firsts.add(index);
          return loseCheck(1)();
        }
        const saved = ml.opts.answers;
        ml.opts.answers = {};
        const a = ml._answer(m);
        ml.opts.answers = saved;
        return a;
      },
    };
    const s = new DfuSender(l);
    tamper(s, MSG.IMAGE_PACKET, 2, () => null);
    await s.install(five);
  });

  // The main program reads back wrong (the test's sink spoils a byte): code 8 at its end
  await run('readback', 244, { answers: { [MSG.IMAGE_END]: ERR.FW_INVALID } }, async (l) => {
    await failing(() => new DfuSender(l).install(pkg), 'readback');
  });

  // JBM will not take the package (the test's sink says no room): code 3
  await run('refused', 244, { answers: { [MSG.INIT_EXT]: ERR.SPACE_NOT_ENOUGH } }, async (l) => {
    await failing(() => new DfuSender(l).install(pkg), 'refused');
  });

  // JBM, sent back to its menu by the page, stops at the second packet, a safe point:
  // refused out of turn, and nothing more is sent
  await run('stopped', 244, {}, async (l) => {
    l.opts.answers = { [MSG.IMAGE_PACKET]: onIndex(l, 2, () => {
      const body = new Uint8Array(2);
      put16(body, 0, ERR.USER_REJECT);
      return [{ id: MSG.IMAGE_PACKET_RSP, size: 2, code: ERR.USER_REJECT, body }];
    }) };
    await failing(() => new DfuSender(l).install(pkg), 'stopped');
  });

  // The sender gives up after the first packet
  await run('abort', 244, {}, async (l) => {
    const s = new DfuSender(l);
    // The second packet does not go out: the abort goes instead
    tamper(s, MSG.IMAGE_PACKET, 2, () => { s.abort(); return null; });
    await failing(() => s.install(pkg), 'abort');
  });

  // The page's Stop of a JBM (app.js's send()): after the first packet, the menu asked
  // for on the receiving screen and its answer waited for, then the abort, which goes in place
  // of the second packet
  await run('stop-abort', 244, {}, async (l) => {
    const s = new DfuSender(l);
    const r = new Remote(l, () => {});
    l.listeners = { ...l.listeners, [MSG.ANSWER_RSP]: (m) => r.pending.shift()?.take(u16(m.body, 0)) };
    let seen = 0;
    s.send = async (id, body) => {
      if (id === MSG.IMAGE_PACKET && ++seen === 2) {
        await r.answer(ANSWER.TO_MENU, SCREEN.RECEIVING);
        s.abort();
        return;
      }
      await Endpoint.prototype.send.call(s, id, body);
    };
    await failing(() => s.install(pkg), 'stop-abort');
  });

  // The whole of the made-up NAND, a block at a time, then the end
  await run('backup', 244, {}, async (l) => {
    const b = new BackupReceiver(l);
    await b.run();
    await b.end(true);
  });
  // The user said no
  await run('backup-declined', 244, { backup: 'declined' }, async (l) => {
    await failing(() => new BackupReceiver(l).info(), 'backup-declined');
  });

  // The page asks what the watch is, for another model than the Pro Max (an older page's Pro
  // Max+); then of a JBM that has not said yet, once
  await run('device-info', 244, {}, (l) => askDevice(l, 'hk10promaxplus'));
  await run('device-info-none', 244, { device: 'none' }, (l) =>
    askDevice(l, '', { tries: 1 }));

  // The page picked for a model, then the package: taken by a JBM that takes the watch
  // for the Pro Max, refused (SiFli's code 5) for the Pro Max+, which JBM does not
  // know. The device info is checked by its id alone, so that a JBM with a watch of its
  // own can play these too
  const anyInfo = { [MSG.DEVICE_INFO]: () => [{ id: MSG.DEVICE_INFO_RSP, size: 0, code: 0,
    body: deviceInfoMessage().subarray(4) }] };
  await run('pick-promax-good', 244, { answers: anyInfo }, async (l) => {
    await askDevice(l, 'hk10promax');
    await new DfuSender(l).install(pkg);
  });
  await run('pick-promaxplus-refused', 244,
    { answers: { ...anyInfo, [MSG.INIT_EXT]: ERR.HW_VERSION } }, async (l) => {
      await askDevice(l, 'hk10promaxplus');
      await failing(() => new DfuSender(l).install(pkg), 'pick-promaxplus-refused');
    });

  // The page as the watch's screen: the view asked for, the menu's backup pressed, then an
  // answer JBM has not got
  await run('remote', 244, {}, async (l) => {
    const views = [];
    const r = new Remote(l, (v) => views.push(v));
    await r.start();
    if (views.length !== 1 || views[0].screen !== 11) throw new Error('remote: no menu');
    await r.answer(ANSWER.BACKUP);
    await failing(() => r.answer(99), 'remote');
  });

  // The log window: subscribed from the start, the log RAM's oldest byte on; the crash record;
  // what comes next only; from a byte held; then stopped
  await run('log', 244, {}, async (l) => {
    let got = 0;
    const f = new LogFollower(l, (seq, b) => { got += b.length; });
    const s = await f.start(0);
    if (s.oldest !== 100 || got !== 1200) throw new Error('log: not all of it');
    if ((await f.crash()).thread !== 'gui') throw new Error('log: no crash');
    await f.start(NEW);
    await f.start(1000);
    if (got !== 1500) throw new Error('log: not from 1000');
    await f.stop();
  });
  // A program with no log RAM
  await run('log-none', 244, { log: 'none' }, async (l) => {
    const f = new LogFollower(l, () => {});
    await failing(() => f.start(0), 'log-none');
    await failing(() => f.crash(), 'log-none');
  });
  return out;
}

// fn for the packet of that index (the first time), the model's plain answer for the others
function onIndex(link, index, fn) {
  let used = false;
  return (m, l) => {
    const saved = link.opts.answers;
    if (!used && u16(m.body, 2) === index) { used = true; return fn(m, l); }
    link.opts.answers = {};
    const a = l._answer(m);
    link.opts.answers = saved;
    return a;
  };
}
