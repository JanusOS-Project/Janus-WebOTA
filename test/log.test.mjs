// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The watch's log and crash record against the stand-in watch, and the log as the page keeps
 * it: lines put together across messages, the bytes lost and a log started over noted.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { LogBook, LogFollower, NEW, crashText } from '../lib/log.js';
import { CRASH, LOG, ModelLink, logBytes } from './model.mjs';

const dec = (b) => new TextDecoder().decode(b);

test('subscribed from the start: all the log RAM holds, in order', async () => {
  const l = new ModelLink(244);
  const book = new LogBook();
  const f = new LogFollower(l, (seq, b) => book.push(seq, b));
  book.expect(LOG.oldest);
  const s = await f.start(0);
  assert.deepEqual(s, { session: LOG.session, oldest: LOG.oldest, end: LOG.end });
  assert.equal(book.text(), dec(logBytes(LOG.oldest, LOG.end)));
  assert.equal(book.lines()[0].text, 'line 0010');
  assert.equal(book.lines().at(-1).text, 'line 0129');
});

test('from a byte held, mid-line; nothing for what comes next only', async () => {
  const l = new ModelLink(100);
  const seen = [];
  const f = new LogFollower(l, (seq, b) => seen.push([seq, b.length]));
  await f.start(1005);
  assert.equal(seen[0][0], 1005);
  // At an mtu of 100, 84 bytes a message
  assert.ok(seen.every(([, n], i) => n === (i < seen.length - 1 ? 84 : (1300 - 1005) % 84)));
  seen.length = 0;
  await f.start(NEW);
  assert.equal(seen.length, 0);
});

test('the crash record, and its text', async () => {
  const c = await new LogFollower(new ModelLink(244), () => {}).crash();
  assert.equal(c.session, CRASH.session);
  assert.equal(c.kindName, 'fault');
  assert.equal(c.program, 'JanusOS 0.1');
  assert.equal(c.thread, 'gui');
  assert.equal(c.regs.pc, 0x1006);
  assert.equal(c.fsr.cfsr, 0x100);
  assert.equal(c.stack.length, 16);
  assert.ok(c.said);
  const t = crashText(c);
  assert.match(t, /^session 2 \(JanusOS 0\.1\): fault in gui, reason 4\n/);
  assert.match(t, /pc 0x00001006/);
  assert.match(t, / {2}0x20001000: 0x0a070401 0x1613100d 0x221f1c19 0x2e2b2825\n$/);
  assert.equal(await new LogFollower(new ModelLink(244, { crash: 'none' }), () => {}).crash(), null);
});

test('a program with no log RAM says so', async () => {
  const f = new LogFollower(new ModelLink(244, { log: 'none' }), () => {});
  await assert.rejects(f.start(0), { reason: 'log-refused', code: 4 });
  await assert.rejects(f.crash(), { reason: 'crash-refused', code: 4 });
});

test('the book: lines across messages, bytes lost, a log started over', () => {
  const book = new LogBook();
  const enc = (s) => new TextEncoder().encode(s);
  book.expect(0);
  book.push(0, enc('one\ntw'));
  book.push(6, enc('o\nthr'));
  assert.deepEqual(book.lines().map((l) => l.text), ['one', 'two', 'thr']);
  book.push(20, enc('x\nfour\n'));
  book.push(3, enc('again\n'));
  assert.deepEqual(book.lines().map((l) => [l.text, !!l.note]), [
    ['one', false], ['two', false], ['thr', false], ['… 9 bytes lost', true], ['x', false],
    ['four', false], ['… the watch\'s log started over', true], ['again', false]]);
  assert.deepEqual(book.find('FOUR').map((l) => l.text),
    ['… 9 bytes lost', 'four', '… the watch\'s log started over']);
  const small = new LogBook({ maxLines: 2 });
  small.push(0, enc('a\nb\nc\n'));
  assert.deepEqual(small.lines().map((l) => l.text), ['b', 'c']);
});

test('the link going fails what was asked', async () => {
  const l = new ModelLink(244, { answers: { [0x93]: () => [] } });
  const f = new LogFollower(l, () => {});
  const p = f.crash();
  f.gone();
  await assert.rejects(p, { reason: 'link-gone' });
});
