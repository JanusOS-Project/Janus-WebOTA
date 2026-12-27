// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The installs over the link's session, at a watch that takes nothing without it: install.js does not
 * notice it, the number is asked for once, and what the user or the watch says no to is not
 * tried again by itself.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Worker } from 'node:worker_threads';

import { WAYS } from './cases.mjs';
import { Keeper } from '../lib/keep.js';
import { MSG, fragments, message } from '../lib/protocol.js';
import { Clock } from './clock.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { NewPage } from './new-page.mjs';
import { Storage } from './original-page.mjs';
import { go } from './user.mjs';

const load = (o) => NewPage.load(o, { asks: false, strict: true, secure: true });
const plain = (o) => NewPage.load(o, { asks: false, strict: true });
const guarded = (o, more = {}) => ({ ...o, watch: { ...o.watch, session: {}, ...more } });
const said = (r) => r.said.map((x) => x[1]);

for (const [way, o] of Object.entries(WAYS)) {
  test(`${way}: the same messages, sealed, for one number`, async () => {
    const a = await go(plain, o);
    for (const [more, numbers] of [[{}, 1], [{ moves: true }, 1], [{ forgets: true }, way === 'update' ? 3 : 2]]) {
      const b = await go(load, guarded(o, more));
      assert.ok(b.ok, b.log.join(' | '));
      assert.deepEqual(said(b), said(a), JSON.stringify(more));
      assert.equal(b.numbers.length, numbers, JSON.stringify(more));
      assert.equal(b.log.filter((x) => /without trust/.test(x)).length, 0);
    }
  });
}

const worker = (way, more) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./secure-worker.mjs', import.meta.url), { workerData: { way, more }, execArgv: ['--no-warnings'] });
  w.once('message', resolve);
  w.once('error', reject);
});

describe('whatever goes wrong', { concurrency: 6 }, () => {
  for (const [way, more] of [['stock', {}], ['update', {}], ['repair', {}], ['self-update', {}], ['backup', {}], ['stock', { moves: true }], ['update', { moves: true }]]) {
    test(`${way} ${JSON.stringify(more)}`, async (t) => {
      const r = await worker(way, more);
      t.diagnostic(`${way} ${JSON.stringify(more)}: ${r.cases} cases, ${r.not.length} not to the end, ${r.again.length} asked for a second number`);
      assert.deepEqual(r.wrong, []);
      // JBM's screen, once lost on its way, is not sent again: a page has to ask (flow.js), which nobody
      // does here. Nothing else keeps them from the end
      assert.deepEqual(r.not.filter((n) => !/: (answer \d+ (never|70 s late)|reload at message \d+(, BlueZ holding on)?)$/.test(n)), []);
      assert.ok(r.not.length <= 5, r.not.join('; '));
      // A second number only where the first was not answered, or its answer was lost
      assert.ok(r.again.length <= 8, r.again.join('; '));
      assert.ok(r.cases > 350);
    });
  }
});

// ---- one page at one watch, its user pressing by hand

async function at(watch, o = {}) {
  const clock = new Clock(), storage = o.storage ?? new Storage();
  const w = o.w ?? new Watch({ takenOver: true, installed: true, ...watch, session: { ...watch.session }, clock: clock.realm() });
  const page = await load({ clock, bluetooth: radio(w).bluetooth, storage, model: 'hk10promaxplus' });
  const until = (fn, ms = 120000) => clock.until(() => fn(page.facts()), ms);
  return { clock, w, page, storage, until, f: () => page.facts(), numbers: w.trust.numbers };
}

// The page loaded again, ms later
async function again(p, ms = 0) {
  p.page.leave();
  const r = radio(p.w);
  await p.clock.pass(ms);
  p.page = await load({ clock: p.clock, bluetooth: r.bluetooth, storage: p.storage, model: 'hk10promaxplus' });
  p.f = () => p.page.facts();
  p.until = (fn, t = 120000) => p.clock.until(() => fn(p.page.facts()), t);
  return p;
}

test('the number the page shows is the watch\'s, while it waits for the user', async () => {
  const p = await at({ session: { userMs: 5000 } });
  p.page.connect();
  assert.ok(await p.until((f) => f.number));
  assert.equal(p.f().number.digits, p.numbers[0]);
  assert.equal(p.f().number.until - p.clock.t, 29000);
  assert.equal(p.f().conn, 'connecting');
  assert.ok(await p.until((f) => f.conn === 'on' && f.view));
  assert.deepEqual([p.f().number, p.f().trust], [null, 'sealed']);
});

for (const [user, reason] of [['refuses', 'number-refused'], ['nothing', 'number-nobody']]) {
  test(`${reason}: said, and not asked again by itself`, async () => {
    const p = await at({ session: { user } });
    p.page.connect();
    assert.ok(await p.until((f) => f.hint));
    assert.deepEqual([p.f().hint, p.f().conn, p.f().number], [{ reason }, 'off', null]);
    await p.clock.pass(900000);
    assert.equal(p.numbers.length, 1);
    // Pressed again it is, with another number
    p.w.trust.user = 'allows';
    p.page.connect();
    assert.ok(await p.until((f) => f.conn === 'on'));
    assert.equal(p.numbers.length, 2);
    assert.notEqual(p.numbers[0], p.numbers[1]);
  });
}

test('three times no: the watch asks no more for ten minutes, and the page says so', async () => {
  const p = await at({ session: { user: 'refuses' } });
  for (let i = 0; i < 3; i++) {
    p.page.connect();
    assert.ok(await p.until((f) => f.conn === 'off' && f.hint?.reason === 'number-refused'));
    await p.clock.pass(5000);
  }
  p.page.connect();
  assert.ok(await p.until((f) => f.hint?.reason === 'watch-busy'));
  assert.ok(p.f().hint.seconds > 580 && p.f().hint.seconds <= 600, p.f().hint.seconds);
  assert.equal(p.numbers.length, 3);
});

test('the watch busy, and the page lets it go: free for the next press at once', async () => {
  const p = await at({ program: 'janus' });
  p.w.trust.askFrom = 30000;
  p.page.connect();
  await p.clock.pass(2000);
  assert.equal(p.f().conn, 'connecting');
  p.page.disconnect();
  await p.clock.pass(100);
  assert.equal(p.f().conn, 'off');
  p.w.trust.askFrom = 0;
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on' && f.trust === 'sealed', 10000));
  assert.equal(p.w.trust.numbers.length, 1);
});

test('the watch busy for a moment is waited for', async () => {
  const p = await at({});
  p.w.trust.askFrom = 12000;
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  assert.ok(p.clock.t > 12000 && p.clock.t < 20000, p.clock.t);
  assert.equal(p.numbers.length, 1);
});

test('the page loaded again: known without a number for ten minutes, and then nobody is asked by itself', async () => {
  const p = await at({});
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  await again(p, 580000);
  assert.ok(await p.until((f) => f.conn === 'on'));
  assert.equal(p.numbers.length, 1);
  await again(p, 610000);
  assert.ok(await p.until((f) => f.hint));
  assert.deepEqual([p.f().hint.reason, p.f().conn, p.numbers.length], ['number-needed', 'off', 1]);
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  assert.equal(p.numbers.length, 2);
});

test('a connection of an hour does not use the key up', async () => {
  const p = await at({});
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  await p.clock.pass(3600000);
  await again(p, 60000);
  assert.ok(await p.until((f) => f.conn === 'on'));
  assert.equal(p.numbers.length, 1);
});

test('disconnected by the user: the key is thrown away', async () => {
  const p = await at({});
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  p.page.disconnect();
  await p.clock.pass(1000);
  assert.equal(p.f().conn, 'off');
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on'));
  assert.equal(p.numbers.length, 2);
});

test('cancelled while the number is compared', async () => {
  const p = await at({ session: { user: () => 'by hand' } });
  p.page.connect();
  assert.ok(await p.until((f) => f.number));
  p.page.disconnect();
  await p.clock.pass(100);
  assert.deepEqual([p.f().conn, p.f().number, p.f().hint], ['off', null, { reason: 'stopped' }]);
  await p.clock.pass(300000);
  assert.equal(p.numbers.length, 1);
});

test('a program from before the session: plain, and known to be', async () => {
  const clock = new Clock(), w = new Watch({ takenOver: true, installed: true, clock: clock.realm() });
  const page = await load({ clock, bluetooth: radio(w).bluetooth, storage: new Storage(), model: 'hk10promaxplus' });
  page.connect();
  assert.ok(await clock.until(() => page.facts().view, 60000));
  assert.equal(page.facts().trust, 'plain');
});

test('a gate, and a link without the session: nothing is trusted', async () => {
  const clock = new Clock(), w = new Watch({ takenOver: true, installed: true, session: {}, clock: clock.realm() });
  const page = await plain({ clock, bluetooth: radio(w).bluetooth, storage: new Storage(), model: 'hk10promaxplus' });
  page.connect();
  assert.ok(await clock.until(() => page.facts().program, 60000));
  assert.equal(page.facts().trust, undefined);
});

test('eight sealed messages that do not hold end the connection, and the page comes back by itself', async () => {
  const p = await at({ takenOver: true, installed: true, broken: true });
  p.page.connect();
  assert.ok(await p.until((f) => f.view));
  await p.page.pick('install', (await import('./user.mjs')).PACKAGES.install);
  p.page.run('install');
  assert.ok(await p.until((f) => f.view?.screen === 7));
  const links = p.w.links, { link } = p.w;
  for (let i = 0; i < 8; i++) link.onNotify(Uint8Array.from([2, 0, 28, 0, 255, 255, 0, 0, 0, 0, 0, 0, ...new Array(20).fill(i)]));
  assert.ok(await p.until((f) => f.conn === 'on' && f.view && p.w.links > links));
  assert.equal(p.numbers.length, 1);
  assert.equal(p.f().ended.failed, true);
});

// What somebody else on the air could send the page
const inject = (p, m) => { for (const f of fragments(m, 244)) p.w.link.onNotify(f); };

test('what comes plain is nobody\'s: not a yes, and not the watch\'s screen', async () => {
  const p = await at({ session: { user: () => 'by hand' } });
  p.page.connect();
  assert.ok(await p.until((f) => f.number));
  inject(p, message(MSG.SESSION, Uint8Array.of(0, 0, 0x58, 2)));
  await p.clock.pass(1000);
  assert.equal(p.f().conn, 'connecting');
  p.w.link.session.answered('allows');
  assert.ok(await p.until((f) => f.view));
  const seen = p.f().view;
  inject(p, message(MSG.VIEW, Object.assign(new Uint8Array(80), { 2: 2, 4: 0xff, 8: 14 })));
  await p.clock.pass(1000);
  assert.deepEqual(p.f().view, seen);
});

test('a watch with two addresses: the user is asked to pick it at once, and why', async () => {
  const { PACKAGES } = await import('./user.mjs');
  const p = await at({ program: 'janus', moves: true });
  p.page.connect();
  assert.ok(await p.until((f) => f.conn === 'on' && f.program));
  assert.equal(p.f().moves, true);
  await p.page.pick('update', PACKAGES.update);
  p.page.run('update');
  assert.ok(await p.until((f) => f.hint, 3000));
  assert.deepEqual([p.f().hint, p.f().conn, p.f().task], [{ reason: 'pick-again', program: 'jbm' }, 'off', 'update']);
  // Three minutes later is not too late, and there is no second number
  await p.clock.pass(180000);
  p.page.connect();
  assert.ok(await p.until((f) => f.program === 'janus' && f.conn === 'on' && !f.task, 60000));
  assert.ok(p.w.log.includes('JanusOS in'));
  assert.equal(p.numbers.length, 1);
});

test('the key: as long as the watch keeps it, and no longer than ten minutes', async () => {
  const clock = new Clock(), c = clock.realm(), store = { v: null, get: async () => store.v, set: async (v) => { store.v = v; }, delete: async () => { store.v = null; } };
  const later = () => new Keeper(store, c).load();
  const k = new Keeper(store, c);
  assert.equal(await k.load(), null);
  await k.save('K', 'id', 600);
  await clock.pass(599000);
  assert.deepEqual(await later(), { key: 'K', id: 'id' });
  await clock.pass(2000);
  assert.equal(await later(), null);
  assert.equal(store.v, null);
  // The watch keeps it for less, or says it does for more
  await k.save('K', 'id', 60);
  await clock.pass(61000);
  assert.equal(await later(), null);
  await k.save('K', 'id', 60000);
  await clock.pass(601000);
  assert.equal(await later(), null);
  // It does not grow old while a connection lasts, though nobody wrote down that it ended
  await k.save('K', 'id', 600);
  k.lasts();
  await clock.pass(3600000);
  assert.ok(await later());
  k.ended();
  await clock.pass(601000);
  assert.equal(await later(), null);
  // A clock put back
  await k.save('K', 'id', 600);
  store.v.seen += 5000;
  assert.equal(await later(), null);
});
