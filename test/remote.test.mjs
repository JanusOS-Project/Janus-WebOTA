// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM's screen over the link: the view as it comes, its buttons pressed, and views pushed while a
 * backup has the link.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BackupReceiver } from '../lib/backup.js';
import { MSG, fragments } from '../lib/protocol.js';
import { ANSWER, Remote, SCREEN, parseView } from '../lib/remote.js';
import { ModelLink, NAND, VIEW, viewMessage } from './model.mjs';

test('the view, and none yet', () => {
  const v = parseView(viewMessage().subarray(4));
  const other = viewMessage().subarray(4).slice();
  other[2] = 3;
  assert.equal(parseView(other), null);
  assert.deepEqual(v, { seq: 7, screen: SCREEN.MENU, battery: 80, charging: false, canBoot: true,
    canInstall: true, installed: true, checking: false, backupWait: false, backupOnly: false, noBackup: false, takenOver: false, percent: 0,
    done: 0, total: 0, why: 'asked' });
  // Erasing: the blocks erased of all
  const e = parseView(viewMessage({ ...VIEW, screen: SCREEN.ERASING, done: 37, total: 1210 }).subarray(4));
  assert.deepEqual([e.done, e.total], [37, 1210]);
  assert.equal(e.checking, false);
  // The menu, JanusOS still read back: 0 of 1
  const c = parseView(viewMessage({ ...VIEW, done: 0, total: 1 }).subarray(4));
  assert.deepEqual([c.screen, c.checking], [SCREEN.MENU, true]);
  // Version 1: the seconds of a wait in their place, not taken for blocks
  assert.deepEqual(parseView(viewMessage({ ...VIEW, leftS: 300 }, 1).subarray(4)), v);
  assert.equal(parseView(viewMessage(null).subarray(4)), null);
  assert.equal(parseView(viewMessage({ ...VIEW, battery: 0xff }).subarray(4)).battery, null);
  assert.equal(parseView(viewMessage({ ...VIEW, flags: 0x10 }).subarray(4)).backupOnly, true);
  assert.equal(parseView(viewMessage({ ...VIEW, flags: 0x30 }).subarray(4)).noBackup, true);
  assert.equal(parseView(viewMessage({ ...VIEW, flags: 0x4e }).subarray(4)).takenOver, true);
});

test('answers taken and refused', async () => {
  const l = new ModelLink(244);
  const views = [];
  const r = new Remote(l, (v) => views.push(v));
  await r.start();
  assert.equal(views.length, 1);
  await r.answer(ANSWER.BACKUP);
  await assert.rejects(() => r.answer(99), { reason: 'button-refused', code: 2 });
  // For a screen the watch has left; the menu, though, on any, as JBM takes it
  await assert.rejects(() => r.answer(ANSWER.INSTALL, SCREEN.WAITING), { reason: 'button-refused', code: 12 });
  await r.answer(ANSWER.TO_MENU, SCREEN.WAITING);
});

test('an answer the link cannot send, and answers the watch never gets to', async () => {
  const l = new ModelLink(244);
  const r = new Remote(l, () => {}, { timeoutMs: 50 });
  await r.start();
  const write = l.write.bind(l);
  l.write = async () => { throw new Error('link down'); };
  await assert.rejects(() => r.answer(ANSWER.BACKUP), /link down/);
  assert.equal(r.pending.length, 0);
  // Sent, and the link goes before the answer comes
  l.write = async () => {};
  const p = r.answer(ANSWER.BACKUP);
  await new Promise((res) => setTimeout(res, 5));
  r.gone();
  await assert.rejects(() => p, { reason: 'link-gone' });
  l.write = write;
  await r.answer(ANSWER.BACKUP);
});

test('a view pushed in the middle of a backup goes to the screen, not the backup', async () => {
  const l = new ModelLink(244);
  const views = [];
  const r = new Remote(l, (v) => views.push(v));
  await r.start();
  const b = new BackupReceiver(l);
  // JBM's screen changes as the backup starts: pushed before the first page
  const read = l._read.bind(l);
  l._read = (first, count) => [{ exact: true, msg: viewMessage({ ...VIEW, seq: 8, screen: SCREEN.BACKING_UP }) },
    ...read(first, count)];
  await b.run();
  assert.equal(b.next_, NAND.pagesPerBlock * NAND.blocks);
  assert.ok(views.length >= 2);
  assert.equal(views.at(-1).screen, SCREEN.BACKING_UP);
  r.stop();
  assert.equal(l.listeners[MSG.VIEW], undefined);
});

test('messages of two senders on one link do not mix', async () => {
  const writes = [];
  const link = { mtu: 20, write: async (f) => { await new Promise((res) => setTimeout(res, 1)); writes.push(f); } };
  const { sendMessage } = await import('../lib/protocol.js');
  await Promise.all([sendMessage(link, 1, new Uint8Array(60)), sendMessage(link, 2, new Uint8Array(1))]);
  const first = fragments(new Uint8Array(64), 20).length;
  // The long message's fragments all come before the short one
  assert.equal(writes.length, first + 1);
  assert.equal(writes.at(-1)[1], 0);
  assert.ok(writes.slice(0, first).every((f) => f[1] !== 0));
});
