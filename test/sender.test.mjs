// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The sender against the model of the watch: the answer to an image's last packet waited for
 * as long as the watch takes to write the image, not just the timeout; JBM stopping
 * the package at a safe point; the page giving up with a word to the watch, or without; a package
 * begun while JBM still answers packets of one it gave up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ERR, MSG, PACKET_DATA, PACKET_HEAD, message, put16 } from '../lib/protocol.js';
import { ACK_RATE, DfuSender } from '../lib/sender.js';
import { WAYS } from './cases.mjs';
import { Clock } from './clock.mjs';
import { ModelLink } from './model.mjs';
import { NewPage } from './new-page.mjs';
import { go } from './user.mjs';

const PACKET = PACKET_DATA + PACKET_HEAD;

// A package whose content no one checks: the model answers whatever comes
const pkg = (packets) => ({
  ctrl: new Uint8Array(16),
  images: [{ id: 0, body: new Uint8Array(packets * PACKET) }],
});

// The model, its answer to an image's last packet late by ms, as a watch still writing
function slowLink(ms) {
  const l = new ModelLink(244, {
    answers: {
      [MSG.IMAGE_PACKET]: (m, link) => {
        link.opts.answers = {};
        const a = link._answer(m);
        link.opts.answers = { [MSG.IMAGE_PACKET]: slow };
        if (a.length) setTimeout(() => { for (const x of a) link._notify(x); }, ms).unref();
        return [];
      },
    },
  });
  const slow = l.opts.answers[MSG.IMAGE_PACKET];
  return l;
}

test('the last packet answered late, for a large image: still sent', async () => {
  // 40 packets, some 84 KB: ACK_RATE waits well past 200 ms for them
  const packets = 40;
  assert.ok((packets * PACKET) / ACK_RATE > 400);
  const s = new DfuSender(slowLink(200), { timeoutMs: 50 });
  await s.install(pkg(packets));
});

test('what is waited for where the progress stops: the last packet\'s answer, the end', async () => {
  const waits = [];
  const s = new DfuSender(new ModelLink(244), { rspFreq: 4, onWait: (t) => waits.push(t) });
  await s.install(pkg(10));
  assert.deepEqual(waits, ['last-packet', 'package-check']);
});

test('a packet in the middle answered late: given up at the timeout', async () => {
  // Every 4th packet answered, the first answer late past the timeout but well within the wait
  // the last packet would get
  const s = new DfuSender(slowLink(200), { timeoutMs: 50, rspFreq: 4 });
  await assert.rejects(s.install(pkg(40)), { reason: 'no-answer' });
});

test('the last packet not answered: given up', async () => {
  const s = new DfuSender(slowLink(1000), { timeoutMs: 50 });
  await assert.rejects(s.install(pkg(1)), { reason: 'no-answer' });
});

test('an answer that comes twice: the second dropped, the package sent', async () => {
  const l = new ModelLink(244, {
    answers: {
      [MSG.FILE_INIT]: (m, link) => {
        link.opts.answers = {};
        const a = link._answer(m);
        return [...a, ...a];
      },
    },
  });
  const s = new DfuSender(l, { timeoutMs: 200 });
  await s.install(pkg(2));
});

/*
 * A watch's own firmware that refused for its battery, as the page logged it: "id 37, to 21, expect 22, abort 79, body
 * 4f00". The fragment around that is the protocol's: category 1, whole, 6 bytes; message 37 of 2 bytes
 */
const REFUSED = Uint8Array.from([0x01, 0x00, 0x06, 0x00, 0x25, 0x00, 0x02, 0x00, 0x4f, 0x00]);

test('refused by the watch\'s own firmware for its battery: a reason of its own, and no other ABORT has it', async () => {
  const comes = async (bytes) => {
    const went = [], link = { mtu: 244, write: async (b) => { went.push(b); queueMicrotask(() => link.onNotify(bytes)); } };
    link.clock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (t) => clearTimeout(t) };
    const e = await new DfuSender(link, { timeoutMs: 50 }).install(pkg(1)).then(() => null, (x) => x);
    assert.equal(went.length, 1);
    return { ...e };
  };
  assert.deepEqual(await comes(REFUSED), { reason: 'stock-battery-low', code: 79 });
  const other = { reason: 'bad-answer', id: MSG.ABORT, to: MSG.FILE_INIT, expect: MSG.FILE_INIT_RSP };
  for (let code = 0; code < 256; code++) {
    if (code === 79) continue;
    const bytes = REFUSED.slice();
    bytes[8] = code;
    assert.deepEqual(await comes(bytes), { ...other, abort: code, body: `${code.toString(16).padStart(2, '0')}00` });
  }
  // 79 in the low byte alone is another number, and an ABORT without one is none
  assert.deepEqual(await comes(Uint8Array.from([1, 0, 6, 0, 0x25, 0, 2, 0, 0x4f, 1])), { ...other, abort: 335, body: '4f01' });
  assert.deepEqual(await comes(Uint8Array.from([1, 0, 4, 0, 0x25, 0, 0, 0])), { ...other, abort: 'none', body: '' });
});

// The packets the model was sent, and whether it was told to give up
const sent = (l) => l.records.filter(([t, w]) => t === 1 && w[4] === MSG.IMAGE_PACKET).length;
const aborts = (l) => l.records.filter(([t, w]) => t === 1 && w[4] === MSG.ABORT).length;

test('JBM, sent back to its menu, stops at the next packet: nothing more sent', async () => {
  const l = new ModelLink(244, {
    answers: {
      [MSG.IMAGE_PACKET]: () => {
        const body = new Uint8Array(2);
        put16(body, 0, ERR.USER_REJECT);
        return [{ id: MSG.IMAGE_PACKET_RSP, size: 2, code: ERR.USER_REJECT, body }];
      },
    },
  });
  const e = await new DfuSender(l).install(pkg(10)).then(() => null, (x) => x);
  assert.equal(e.code, ERR.USER_REJECT);
  assert.equal(e.reason, 'watch-stopped');
  // Refused out of turn: seen before the second packet goes
  assert.equal(sent(l), 1);
  assert.equal(aborts(l), 0);
});

test('given up by the page: ABORT before the next packet', async () => {
  const l = new ModelLink(244);
  const s = new DfuSender(l);
  const write = l.write.bind(l);
  l.write = async (b) => {
    if (b[4] === MSG.IMAGE_PACKET && sent(l) === 2) s.abort();
    await write(b);
  };
  await assert.rejects(s.install(pkg(10)), { reason: 'aborted' });
  assert.equal(sent(l), 3);
  assert.equal(aborts(l), 1);
});

test('given up with something to go first: no packet after it, then ABORT', async () => {
  const l = new ModelLink(244);
  const s = new DfuSender(l);
  const write = l.write.bind(l);
  const order = [];
  l.write = async (b) => {
    order.push(b[4]);
    if (b[4] === MSG.IMAGE_PACKET && sent(l) === 2) s.abort(async () => { order.push('before'); });
    await write(b);
  };
  await assert.rejects(s.install(pkg(10)), { reason: 'aborted' });
  const at = order.indexOf('before');
  assert.ok(at > 0);
  assert.deepEqual(order.slice(at + 1), [MSG.ABORT]);
  assert.equal(aborts(l), 1);
});

test('given up while an answer is waited for: ABORT at once', async () => {
  const l = new ModelLink(244);
  const s = new DfuSender(l);
  const write = l.write.bind(l);
  // The last packet's answer waited for, which does not come before the abort
  l.write = async (b) => {
    await write(b);
    if (b[4] === MSG.IMAGE_PACKET && sent(l) === 10) setTimeout(() => s.abort(), 0);
  };
  l.opts.answers = { [MSG.IMAGE_PACKET]: () => [] };
  await assert.rejects(s.install(pkg(10)), { reason: 'aborted' });
  assert.equal(sent(l), 10);
  assert.equal(aborts(l), 1);
});

// ---- a package begun while JBM still answers packets of one it gave up

const answer = (id, code, len = 2) => { const b = new Uint8Array(len); put16(b, 0, code); return { exact: true, msg: message(id, b) }; };
const STALE = answer(MSG.IMAGE_PACKET_RSP, ERR.UNEXPECT_STATE), TAIL = Array(6).fill(STALE);

// The model, its answers to FILE_INIT among others: made(its own answers)
const among = (made, o) => new ModelLink(244, { ...o, answers: {
  [MSG.FILE_INIT]: (m, link) => {
    const { answers } = link.opts;
    link.opts.answers = {};
    const a = link._answer(m);
    link.opts.answers = answers;
    return made(a);
  } } });

test('those answers before, around and after the one to FILE_INIT: left aside, the package sent', async () => {
  for (const [name, made] of [['before', (a) => [...TAIL, ...a]], ['around', (a) => [STALE, STALE, STALE, ...a, STALE, STALE]], ['after', (a) => [...a, ...TAIL]]]) {
    const l = among(made), waits = [];
    await assert.doesNotReject(new DfuSender(l, { timeoutMs: 200, onWait: (x) => waits.push(x) }).install(pkg(10)), name);
    assert.equal(sent(l), 10, name);
    assert.equal(waits.at(-1), 'package-check', name);
  }
});

test('anything else in its place still fails', async () => {
  for (const [name, code] of Object.entries(ERR)) {
    if (name === 'UNEXPECT_STATE') continue;
    const l = among((a) => [answer(MSG.IMAGE_PACKET_RSP, code), ...a]);
    await assert.rejects(new DfuSender(l, { timeoutMs: 200 }).install(pkg(2)), { reason: 'bad-answer', id: MSG.IMAGE_PACKET_RSP }, name);
    assert.equal(sent(l), 0);
  }
  for (const id of [MSG.IMAGE_START_RSP, MSG.IMAGE_END_RSP, MSG.INIT_EXT_RSP]) {
    await assert.rejects(new DfuSender(among((a) => [answer(id, ERR.UNEXPECT_STATE), ...a]), { timeoutMs: 200 }).install(pkg(2)), { reason: 'bad-answer', id });
  }
  // Of another length than JBM's
  await assert.rejects(new DfuSender(among((a) => [answer(MSG.IMAGE_PACKET_RSP, ERR.UNEXPECT_STATE, 4), ...a]), { timeoutMs: 200 }).install(pkg(2)), { reason: 'bad-answer' });
});

test('to one of its own packets the same answer ends the package', async () => {
  const l = new ModelLink(244, { answers: { [MSG.IMAGE_PACKET]: () => [STALE] } });
  await assert.rejects(new DfuSender(l, { timeoutMs: 200 }).install(pkg(10)), { reason: 'packet-refused', code: ERR.UNEXPECT_STATE });
  assert.equal(sent(l), 1);
});

test('without an end they do not hold it: given up at its time limit', async () => {
  // In place of the answer to FILE_INIT, and after it in place of INIT_EXT's; one at a time, many at once,
  // and one alone, with nothing after it
  for (const first of [false, true]) {
    for (const [every, count, times] of [[20, 1, Infinity], [7, 50, Infinity], [4000, 1, 1]]) {
      const clock = new Clock(), realm = clock.realm();
      const l = among((a) => (first ? a : []), { clock: realm });
      const own = l._answer.bind(l);
      l._answer = (m) => (m.id === MSG.INIT_EXT ? [] : own(m));
      let n = 0;
      const more = () => { for (let i = 0; i < count; i++) l._notify(STALE); if (++n < times) realm.setTimeout(more, every); };
      realm.setTimeout(more, every);
      let end = null;
      new DfuSender(l, { timeoutMs: 5000 }).install(pkg(2)).then(() => { end = 'sent'; }, (e) => { end = [e.reason, clock.t]; });
      assert.ok(await clock.until(() => end, 60000), 'held for ever');
      assert.deepEqual(end, ['no-answer', 5000]);
    }
  }
});

test('JBM gives a package up, and the next is pressed at once: sent, the first time', async () => {
  // Plain, and with the session
  for (const session of [undefined, {}]) {
    const o = WAYS['self-update'], refuse = { id: MSG.IMAGE_PACKET, code: ERR.MISS_PACKET, nth: 1 };
    const r = await go((x) => NewPage.load(x, { asks: false, secure: !!session }), { ...o, pause: 0, watch: { ...o.watch, session, faults: { refuse } } });
    assert.ok(r.ok, r.log.join(' | '));
    assert.equal(r.met.length, 3, 'its answers to the three packets that were on their way');
    assert.equal(r.presses.filter((x) => x[1] === 'self-update').length, 2);
    assert.equal(r.log.filter((x) => /^refused/.test(x)).length, 1);
  }
});
