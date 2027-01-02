// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The ways through the page, as somebody goes them: the screens in the order they are to come, and
 * what the page does by itself where something is in the way.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { program, zip } from './user.mjs';

const STOCK = { program: 'stock' }, HELPER = { program: 'jbm' }, JANUS = { program: 'janus', installed: true, takenOver: true };
const BROKEN = { program: 'jbm', installed: true, broken: true, takenOver: true };
const page = (watch, o) => new FlowPage({ watch, ...o });

describe('the ways', () => {
  const way = (name, watch, which, screens, o = {}) => test(name, async () => {
    const p = page(watch, o);
    assert.ok(await use(p, which, o), p.seen.join(' '));
    assert.deepEqual(p.seen, screens);
    assert.equal(p.w.program, 'janus');
    assert.equal(p.w.trust.numbers.length, 1, 'one number');
    assert.equal(p.w.log.filter((x) => x === 'JanusOS in').length, 1);
    if (o.backup) assert.equal(p.backups.length, 1);
    // Free for the phone, and nothing goes on
    await p.clock.pass(120000);
    assert.equal(p.f.conn, 'off');
    assert.deepEqual(p.seen, screens);
    return p;
  });
  way('the first install', STOCK, 'first', ['start', 'before', 'connect1', 'helper', 'connect2', 'compare', 'backup', 'install', 'done']);
  way('the first install, with a backup', STOCK, 'first', ['start', 'before', 'connect1', 'helper', 'connect2', 'compare', 'backup', 'backup-run', 'install', 'done'], { backup: true });
  way('an update', JANUS, 'up', ['start', 'up-connect', 'compare', 'up-info', 'up-progress', 'up-done']);
  way('a repair', BROKEN, 'fix', ['start', 'up-connect', 'fix-nostart', 'fix-connect', 'compare', 'fix-install', 'fix-done']);
});

// ---- one page at one watch, the user pressing by hand

const agree = (p) => { p.press('agree', true); p.press('go'); };
// Up to the first screen after the number
async function connected(p, way) {
  p.press('way', way);
  if (way === 'first') agree(p);
  p.press('choose');
  assert.ok(await p.until((s, f) => f.conn === 'on' && !s.busy && s.name !== 'compare', 60000), p.seen.join(' '));
  await p.clock.pass(100);
}
const by = (p) => ({ name: p.s.name, way: p.s.way });
const installs = (p) => p.w.log.filter((x) => x.startsWith('answer 7')).length;

describe('what the watch turns out to be', () => {
  test('nothing is sent before the user has agreed', async () => {
    const p = page(STOCK);
    p.press('way', 'first');
    p.press('go');
    assert.equal(p.s.name, 'before');
    p.press('agree', true);
    assert.equal(p.s.name, 'before');
    p.press('agree', false);
    p.press('go');
    assert.equal(p.s.name, 'before');
    agree(p);
    assert.equal(p.s.name, 'connect1');
  });

  test('the original system, though an update was wanted: what cannot be undone comes first', async () => {
    const p = page(STOCK);
    await connected(p, 'up');
    assert.deepEqual([p.s.name, p.s.way, p.s.stock], ['before', 'first', true]);
    await p.clock.pass(120000);
    assert.deepEqual(p.w.begun, []);
    agree(p);
    // The link is there: nothing is to be picked again
    assert.equal(p.s.name, 'helper');
    assert.ok(await use(p, 'first'));
  });

  test('the original system, its link lost while they read what cannot be undone: picked again', async () => {
    const p = page(STOCK);
    await connected(p, 'up');
    p.w.lose();
    await p.clock.pass(120000);
    assert.deepEqual([p.s.name, p.f.conn], ['before', 'off']);
    agree(p);
    assert.equal(p.s.name, 'connect1');
    assert.ok(await use(p, 'first'));
  });

  test('the boot manager on a watch not taken over, though an update was wanted', async () => {
    const p = page(HELPER);
    await connected(p, 'up');
    assert.deepEqual(by(p), { name: 'before', way: 'first' });
    agree(p);
    assert.equal(p.s.name, 'backup');
    await p.clock.pass(120000);
    assert.deepEqual(p.w.begun, []);
  });

  test('JanusOS, though a first install was wanted: what is new is shown, and nothing begun', async () => {
    const p = page(JANUS);
    await connected(p, 'first');
    assert.deepEqual(by(p), { name: 'up-info', way: 'up' });
    await p.clock.pass(120000);
    assert.equal(p.w.program, 'janus');
  });

  test('the boot manager on a watch taken over, though an update was wanted: repaired at once', async () => {
    const p = page(BROKEN);
    await connected(p, 'up');
    assert.deepEqual(by(p), { name: 'fix-install', way: 'fix' });
    assert.ok(await p.until('fix-done'));
  });

  test('the other model: nothing is sent, and it is picked with a press', async () => {
    const p = page(STOCK, { model: 'hk10promax' });
    await connected(p, 'first');
    assert.deepEqual([p.s.name, p.s.model, p.s.found, p.s.called], ['t-model', 'hk10promax', 'hk10promaxplus', 'HK10 PRO MAX+']);
    await p.clock.pass(60000);
    assert.deepEqual(p.w.begun, []);
    p.press('swap');
    assert.ok(await use(p, 'first'));
    assert.ok(p.fetched.every((f) => f === 'index.json' || f.includes('plus') || f.startsWith('0.0.1/janus-hk10promax-')));
  });

  // A release for the one alone, as the first
  const only = () => firmware([{ watches: ['hk10promaxplus'] }]);

  test('a watch the release is not for: said at the start, and nothing to press', async () => {
    const p = page(STOCK, { model: 'hk10promax', files: only() });
    // Before the list is there nothing is known of it, and the way stops as it comes
    p.press('way', 'first');
    await p.clock.pass(1000);
    assert.deepEqual([p.s.name, p.s.none, p.s.watches], ['start', true, ['hk10promaxplus']]);
    p.press('way', 'first');
    assert.equal(p.s.name, 'start');
    p.press('model', 'hk10promaxplus');
    assert.equal(p.s.none, false);
    assert.ok(await use(p, 'first'));
  });

  test('it turns out to be one the release is not for: not picked for them', async () => {
    const p = page({ ...STOCK, model: 'hk10promax', name: 'HK10 PRO MAX ' }, { files: only() });
    await connected(p, 'first');
    assert.deepEqual([p.s.name, p.s.found, p.s.watches], ['t-model', null, ['hk10promaxplus']]);
    await p.clock.pass(60000);
    assert.deepEqual(p.w.begun, []);
  });

  test('the same, known only once it is connected: the list took its time', async () => {
    const p = page({ ...JANUS, model: 'hk10promax' }, { model: 'hk10promax', files: only(), fetchMs: 20000 });
    await connected(p, 'up').catch(() => {});
    assert.ok(await p.until('t-model'), p.seen.join(' '));
    assert.deepEqual([p.s.found, p.s.called, p.s.watches], [null, null, ['hk10promaxplus']]);
  });

  test('a file of their own for it opens the way', async () => {
    const p = page({ ...JANUS, model: 'hk10promax' }, { model: 'hk10promax', files: only() });
    await p.clock.pass(1000);
    await p.press('file', zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7') }], 'hk10promax'));
    assert.equal(p.s.none, false);
    p.w.newVersion = '0.0.7';
    assert.ok(await use(p, 'up'));
  });

  test('another watch than those two', async () => {
    const p = page({ ...JANUS, model: 'hk10ultra' });
    await connected(p, 'up');
    assert.deepEqual([p.s.name, p.s.found], ['t-model', null]);
    p.press('other');
    await p.clock.pass(5000);
    assert.deepEqual([p.s.name, p.f.conn], ['up-connect', 'off']);
  });
});

describe('what is new', () => {
  const news = (version, expect) => test(`${version} on the watch`, async () => {
    const p = page({ ...JANUS, janusVersion: version });
    await connected(p, 'up');
    const { name, has, version: offered, newer } = p.s;
    assert.deepEqual({ name, has, offered, newer: !!newer }, { has: version, offered: '0.0.1', newer: false, ...expect });
  });
  news('0.0.1', { name: 'up-latest' });
  news('0.0.1-1a2b3c4', { name: 'up-info' });
  news('0.0.0', { name: 'up-info' });
  news('0.0.2', { name: 'up-latest', newer: true });
  news('0.1.0-1a2b3c4-dirty', { name: 'up-latest', newer: true });

  test('a watch with the newest is installed on again only by a press', async () => {
    const p = page({ ...JANUS, janusVersion: '0.0.1' });
    await connected(p, 'up');
    await p.clock.pass(60000);
    assert.equal(p.w.program, 'janus');
    p.press('install');
    assert.ok(await p.until('up-done'));
    assert.ok(p.w.log.includes('JanusOS in'));
  });
});

describe('charge', () => {
  test('waited for at 38%, and gone on by itself at 50', async () => {
    const p = page({ ...BROKEN, battery: 38 });
    await connected(p, 'fix');
    p.press('seen');
    await p.clock.pass(1000);
    assert.deepEqual([p.s.name, p.s.wait.reason, p.s.battery, p.s.least], ['t-battery', 'battery-low', 38, 50]);
    for (const [battery, charging, reason] of [[49, true, 'battery-low'], [90, false, 'charger'], [null, true, 'battery-unknown']]) {
      p.w.setBattery(battery, charging);
      await p.clock.pass(300000);
      assert.deepEqual([p.s.name, p.s.wait.reason], ['t-battery', reason]);
    }
    assert.equal(installs(p), 0);
    p.w.setBattery(50, true);
    assert.ok(await p.until('fix-done'));
    assert.equal(installs(p), 1);
  });

  test('a backup waits for it too', async () => {
    const p = page({ ...HELPER, battery: 20 });
    await connected(p, 'first');
    p.press('backup');
    await p.clock.pass(300000);
    assert.equal(p.s.name, 't-battery');
    assert.deepEqual(p.w.log.filter((x) => x.startsWith('answer')), []);
    p.w.setBattery(70, true);
    assert.ok(await p.until('done'));
    assert.equal(p.backups.length, 1);
  });

  test('too little for the watch\'s own firmware: said, nothing written or tried again by itself, and on by a press', async () => {
    const p = page({ ...STOCK, faults: { abort: 79 } });
    await connected(p, 'first');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why, p.s.step, p.w.flash], [{ reason: 'stock-battery-low', code: 79 }, 1, []]);
    const { length } = p.w.log;
    await p.clock.pass(30 * 60000);
    assert.deepEqual([p.s.name, p.w.log.slice(length), p.w.program], ['t-failed', [], 'stock']);
    p.w.faults.abort = null;
    p.press('again');
    assert.ok(await use(p, 'first'), p.seen.join(' '));
  });

  test('its own firmware gives up with another number, or the link is lost: that is what is said, as before', async () => {
    const p = page({ ...STOCK, faults: { abort: 78 } });
    await connected(p, 'first');
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.s.why.abort], ['bad-answer', 78]);
    const q = page({ ...STOCK, faults: { dropAtWrite: 1 } });
    q.press('way', 'first');
    agree(q);
    q.press('choose');
    assert.ok(await q.until((s) => s.notice === 'lost-helper'), q.seen.join(' '));
    assert.equal(q.s.name, 'connect1');
  });

  test('no time for it: the JanusOS that was there is started again', async () => {
    const p = page({ ...JANUS, battery: 30 });
    await connected(p, 'up');
    p.press('install');
    assert.ok(await p.until('t-battery'));
    assert.equal(p.w.program, 'jbm');
    p.press('later');
    await p.clock.pass(5000);
    assert.deepEqual([p.s.name, p.w.program, p.f.conn], ['start', 'janus', 'off']);
    await p.clock.pass(300000);
    assert.equal(p.f.conn, 'off');
  });
});

describe('the number', () => {
  test('refused: said, nobody asked again by itself, and another one the next time', async () => {
    const p = page({ ...JANUS, session: { user: 'refuses' } });
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('t-refused'));
    await p.clock.pass(900000);
    assert.deepEqual([p.s.name, p.w.trust.numbers.length], ['t-refused', 1]);
    p.w.trust.user = 'allows';
    p.press('choose');
    assert.ok(await p.until('up-info'));
    assert.equal(p.w.trust.numbers.length, 2);
  });

  test('refused as it connected again by itself: not asked again either, if they pick nothing', async () => {
    const p = page(JANUS);
    await connected(p, 'up');
    // The watch does not know the page any more, and says so; nobody allows it now
    p.w.trust.key = null;
    p.w.trust.user = 'refuses';
    p.w.lose();
    assert.ok(await p.until('t-refused'), p.seen.join(' '));
    assert.equal(p.w.trust.numbers.length, 2);
    p.w.reachable = false;
    p.press('choose');
    p.w.reachable = true;
    await p.clock.pass(300000);
    assert.deepEqual([p.s.name, p.f.conn, p.w.trust.numbers.length], ['up-connect', 'off', 2]);
  });

  test('three times refused: how long to wait, counted down, and no press before', async () => {
    const p = page({ ...JANUS, session: { user: 'refuses' } });
    p.press('way', 'up');
    for (let i = 0; i < 3; i++) {
      p.press('choose');
      assert.ok(await p.until((s) => s.name === 't-refused' && !s.busy && p.w.trust.numbers.length === i + 1));
      await p.clock.pass(5000);
    }
    p.press('choose');
    assert.ok(await p.until('t-wait'));
    const { seconds } = p.s;
    assert.ok(seconds > 500 && seconds <= 600, seconds);
    await p.clock.pass(100000);
    assert.equal(p.s.seconds, seconds - 100);
  });

  test('cancelled: nothing is asked again, and the key is gone', async () => {
    const p = page({ ...JANUS, session: { user: () => 'by hand' } });
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('compare'));
    assert.deepEqual([p.s.number.digits, p.s.helper], [p.w.trust.numbers[0], false]);
    p.press('cancel');
    await p.clock.pass(600000);
    assert.deepEqual([p.s.name, p.s.busy, p.f.conn, p.w.trust.numbers.length], ['up-connect', false, 'off', 1]);
  });

  test('somebody in between: the connection ended, said, and nothing tried again by itself', async () => {
    const p = page(JANUS);
    const { random } = p.w.trust;
    // The watch's number of once is another than the one it bound itself to
    let once;
    p.w.trust.random = (n) => (once = random(n));
    p.w.trust.user = () => { once[0] ^= 1; return 'allows'; };
    p.press('way', 'up');
    p.press('choose');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.equal(p.s.why.reason, 'in-between');
    await p.clock.pass(300000);
    assert.equal(p.f.conn, 'off');
    p.w.trust.user = 'allows';
    p.press('again');
    assert.ok(await p.until('up-info'));
  });

  test('a program from before it is talked to all the same, and the page says so', async () => {
    const p = page({ ...JANUS, before: ['janus'] });
    await connected(p, 'up');
    assert.deepEqual([p.s.name, p.s.plain], ['up-info', true]);
    p.press('install');
    assert.ok(await p.until('up-done'));
  });
});

describe('the page loaded again', () => {
  test('at the news: there again, without a number', async () => {
    const p = page(JANUS);
    await connected(p, 'up');
    await p.reload(2000);
    assert.ok(await p.until('up-info'));
    assert.equal(p.w.trust.numbers.length, 1);
  });

  test('in an install: nothing is written until somebody presses', async () => {
    const p = page(BROKEN);
    await connected(p, 'fix');
    assert.ok(await p.until((s) => s.percent > 40));
    await p.reload();
    const n = p.w.begun.length;
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.s.way], ['not-installed', 'fix']);
    await p.clock.pass(300000);
    assert.equal(p.w.begun.length, n);
    p.press('again');
    assert.ok(await p.until('fix-done'));
    assert.equal(p.w.trust.numbers.length, 1);
  });

  test('after the boot manager was sent: agreed to once more, and it is the one to be picked', async () => {
    const p = page(STOCK);
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('connect2'));
    await p.reload(1000);
    assert.equal(p.s.name, 'before');
    agree(p);
    assert.equal(p.s.name, 'connect2');
    assert.ok(await use(p, 'first'));
  });

  test('too late for the key: a new number, by a press', async () => {
    const p = page(JANUS);
    await connected(p, 'up');
    await p.reload(700000);
    assert.ok(await p.until((s) => s.notice === 'number-needed'));
    await p.clock.pass(300000);
    assert.deepEqual([p.s.name, p.w.trust.numbers.length], ['up-connect', 1]);
  });

  test('nothing begun, nothing kept', async () => {
    const p = page(JANUS);
    await p.reload();
    assert.equal(p.s.name, 'start');
    await connected(p, 'up');
    p.press('start');
    await p.reload();
    await p.clock.pass(60000);
    assert.deepEqual([p.s.name, p.f.conn], ['start', 'off']);
  });
});

describe('the watch does something else', () => {
  test('a screen left over from somebody before: back to the menu, and on', async () => {
    const p = page(BROKEN);
    p.w.v.screen = 3;
    await connected(p, 'fix');
    assert.ok(await p.until('fix-done'));
    assert.ok(p.w.log.includes('answer 11 on 3'));
  });

  test('somebody decides on its own system at the watch: not disturbed', async () => {
    const p = page(HELPER);
    await connected(p, 'first');
    p.w.show(15);
    await p.clock.pass(100);
    assert.deepEqual([p.s.name, p.s.menu], ['backup', false]);
    p.press('install');
    await p.clock.pass(120000);
    assert.deepEqual(p.w.log.filter((x) => x.startsWith('answer')), []);
    p.w.toMenu('');
    assert.ok(await p.until('done'));
  });

  test('its own system put back at the watch: the page is at its start again', async () => {
    const p = page(HELPER);
    await connected(p, 'first');
    p.w.show(15);
    p.w.show(16);
    await p.clock.pass(3000);
    p.w.restart('stock');
    await p.clock.pass(10000);
    assert.deepEqual([p.s.name, p.f.conn], ['start', 'off']);
  });

  // JanusOS the first time not what it is to be: does as the watch then does
  const spoilt = (p, does) => {
    const restart = p.w.restart.bind(p.w);
    p.w.restart = (program) => {
      if (program !== 'janus') return restart(program);
      p.w.restart = restart;
      does(restart);
    };
  };

  test('JanusOS does not start: said, and installed again by a press', async () => {
    const p = page(BROKEN);
    spoilt(p, (restart) => { p.w.broken = true; restart('jbm'); });
    await connected(p, 'fix');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.equal(p.s.why.reason, 'failed-trials');
    const n = installs(p);
    await p.clock.pass(300000);
    assert.equal(installs(p), n);
    p.press('again');
    assert.ok(await p.until('fix-done'));
  });

  test('back in the boot manager, which gives no reason: JanusOS did not start', async () => {
    const p = page(BROKEN);
    spoilt(p, (restart) => { p.w.broken = false; restart('jbm'); });
    await connected(p, 'fix');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.equal(p.f.view.why, '');
    assert.equal(p.s.why.reason, 'failed-trials');
  });

  test('JanusOS did not come whole, which the watch finds as it reads it back', async () => {
    const p = page(BROKEN);
    spoilt(p, () => p.w.toMenu('JanusOS did not check out.'));
    await connected(p, 'fix');
    assert.ok(await p.until('t-failed'));
    assert.equal(p.s.why.reason, 'came-broken');
    p.press('again');
    assert.ok(await p.until('fix-done'));
  });

  test('its error screen: restarted by the same press, and on', async () => {
    const p = page({ ...HELPER, failTakeover: true });
    await connected(p, 'first');
    p.press('install');
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.s.why.at], ['watch-failed', 'take-over']);
    p.w.failTakeover = false;
    p.press('again');
    assert.ok(await p.until('done'));
    assert.ok(p.w.log.includes('answer 9 on 14'));
  });

  test('away for good: looked for, then the user is asked', async () => {
    const p = page(BROKEN);
    await connected(p, 'fix');
    assert.ok(await p.until((s) => s.percent > 40));
    p.w.lose(1e9);
    await p.clock.pass(1000);
    assert.equal(p.s.name, 't-lost');
    assert.ok(await p.until('t-again'));
    assert.equal(p.s.program, 'jbm');
    p.w.reachable = true;
    p.press('choose');
    assert.ok(await p.until('fix-done'));
    assert.equal(p.w.trust.numbers.length, 1);
  });

  // An update under way, and the watch reset in the middle of it: JBM comes back with no key, at its own address
  const reset = async (watch) => {
    const p = page({ ...JANUS, ...watch });
    await connected(p, 'up');
    p.press('install');
    if (watch.moves) {
      assert.ok(await p.until('t-again'));
      await p.clock.pass(1500);
      p.press('choose');
    }
    assert.ok(await p.until((s) => s.percent > 40));
    assert.deepEqual([p.w.program, p.w.trust.numbers.length], ['jbm', 1]);
    p.w.crash();
    return Object.assign(p, { before: p.w.picked.length });
  };
  // Nothing pressed any more: a number on both, and then to the end
  const goesOn = async (p, picks) => {
    assert.ok(await p.until('compare', 30000), p.seen.join(' '));
    assert.ok(await p.until('up-done', 60000), p.seen.join(' '));
    assert.deepEqual([p.w.picked.length - p.before, p.w.trust.numbers.length, installs(p), p.w.program], [picks, 2, 2, 'janus']);
    assert.equal(p.w.log.filter((x) => x === 'JanusOS in').length, 1);
  };

  test('reset in the middle of an update, back at another address without a key: picked once, compared once, and on', async () => {
    const p = await reset({ moves: false });
    assert.ok(await p.until('t-lost'));
    await p.clock.pass(3000);
    p.press('choose');
    await goesOn(p, 1);
  });

  test('the same, nothing pressed: the page asks for it to be picked', async () => {
    const p = await reset({ moves: false });
    assert.ok(await p.until('t-again'));
    assert.deepEqual([p.s.program, p.w.trust.numbers.length], ['jbm', 1]);
    p.press('choose');
    await goesOn(p, 1);
  });

  test('the same where JBM was at that address already: found by itself, compared once, and on', async () => {
    await goesOn(await reset({ moves: true }), 0);
  });

  test('the same in a repair: JanusOS is where JBM was before the reset, and not picked', async () => {
    const p = page(BROKEN);
    await connected(p, 'fix');
    assert.ok(await p.until((s) => s.percent > 40));
    p.w.crash();
    assert.ok(await p.until('t-lost'));
    await p.clock.pass(3000);
    p.press('choose');
    assert.ok(await p.until('compare', 30000));
    assert.ok(await p.until('fix-done', 60000), p.seen.join(' '));
    assert.deepEqual([p.w.picked, p.w.trust.numbers.length], [['fake-janus', 'fake-jbm'], 2]);
  });

  test('the link lost with the watch\'s word that all is there, JanusOS at another address: looked for there', async () => {
    const p = page({ ...JANUS, moves: true });
    await connected(p, 'up');
    p.press('install');
    assert.ok(await p.until('t-again'));
    await p.clock.pass(1500);
    p.press('choose');
    assert.ok(await p.until(() => p.w.log.includes('JanusOS in')));
    p.w.dev.drop();
    assert.ok(await p.until('up-done', 60000), p.seen.join(' '));
    assert.deepEqual([p.w.picked.length, p.w.trust.numbers.length, installs(p)], [2, 1, 1]);
  });

  test('where JanusOS was is forgotten once the user lets the watch go: it may be another one', async () => {
    const p = page(JANUS);
    await connected(p, 'up');
    p.press('start');
    p.w.restart('jbm', false, true);
    await p.clock.pass(3000);
    await connected(p, 'fix');
    assert.ok(await p.until('t-again'), p.seen.join(' '));
    assert.equal(p.s.program, 'janus');
  });

  test('a link gone for 60 s: said to be long, until there is one again', async () => {
    for (const [watch, way, idle] of [[BROKEN, 'fix', false], [JANUS, 'up', true]]) {
      const p = page(watch);
      await connected(p, way);
      if (!idle) assert.ok(await p.until((s) => s.percent > 40));
      p.w.lose(90000);
      assert.ok(await p.until('t-lost', 1000));
      const at = p.clock.t, is = () => [p.s.name, p.s.idle, p.s.long];
      await p.clock.pass(at + 59000 - p.clock.t);
      assert.deepEqual(is(), ['t-lost', idle, false]);
      await p.clock.pass(at + 61000 - p.clock.t);
      assert.deepEqual(is(), ['t-lost', idle, true]);
      assert.ok(await p.until((s, f) => f.conn === 'on', 60000));
      assert.notEqual(p.s.long, true);
      // Lost again, it begins anew
      p.w.lose(5000);
      await p.clock.pass(2000);
      assert.deepEqual([p.s.name, p.s.long], ['t-lost', false]);
    }
  });

  test('the original system\'s link lost: said, and sent again from the beginning', async () => {
    const p = page(STOCK);
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until((s) => s.name === 'helper' && s.percent > 30));
    p.w.lose();
    await p.clock.pass(2000);
    assert.deepEqual([p.s.name, p.s.notice], ['connect1', 'lost-helper']);
    assert.ok(await use(p, 'first'));
  });
});

describe('the packages', () => {
  describe('of several releases', () => {
    const files = firmware([{ version: '0.0.1' }, { version: '0.0.2' }, { version: '0.0.3', watches: ['hk10promaxplus'] }, { version: '0.0.4', pre: true }]);

    test('the newest one for the watch that is no pre-release is offered', async () => {
      for (const [model, version] of [['hk10promax', '0.0.2'], ['hk10promaxplus', '0.0.3']]) {
        const p = page({ ...JANUS, model, janusVersion: '0.0.1', newVersion: version }, { model, files });
        await connected(p, 'up');
        assert.deepEqual([p.s.name, p.s.has, p.s.version], ['up-info', '0.0.1', version]);
        p.press('install');
        assert.ok(await p.until('up-done'));
        assert.deepEqual(p.fetched, ['index.json', `${version}/janus-${model}-v${version}.zip`]);
      }
    });

    test('a watch that has one still to be tried is not brought back to an older one', async () => {
      const p = page({ ...JANUS, janusVersion: '0.0.4' }, { files });
      await connected(p, 'up');
      assert.deepEqual([p.s.name, p.s.has, p.s.version, p.s.newer], ['up-latest', '0.0.4', '0.0.3', true]);
    });

    test('an older one chosen: that JanusOS, by the newest boot manager that is no pre-release', async () => {
      for (const version of ['0.0.1', '0.0.4']) {
        const p = page({ ...STOCK, newVersion: version }, { files });
        p.flow.files.version = version;
        assert.ok(await use(p, 'first'));
        assert.deepEqual(p.fetched.filter((f) => f.includes('/jbm-')), ['0.0.3/jbm-hk10promaxplus-v0.0.3-install.zip']);
        assert.ok(p.fetched.includes(`${version}/janus-hk10promaxplus-v${version}.zip`));
        assert.equal(p.w.log.filter((x) => x === 'JanusOS in').length, 1);
      }
    });
  });

  test('not to be had: said, nothing begun, and had by the next press', async () => {
    const p = page(BROKEN), name = '0.0.1/janus-hk10promaxplus-v0.0.1.zip', file = p.files[name];
    delete p.files[name];
    await connected(p, 'fix');
    assert.ok(await p.until('t-failed'));
    assert.equal(p.s.why.reason, 'download-failed');
    assert.equal(installs(p), 0);
    p.files[name] = file;
    p.press('again');
    assert.ok(await p.until('fix-done'));
  });

  test('another than the list says: not sent', async () => {
    const p = page(BROKEN), name = '0.0.1/janus-hk10promaxplus-v0.0.1.zip';
    p.files[name] = p.files[name].slice();
    p.files[name][3000] ^= 1;
    await connected(p, 'fix');
    assert.ok(await p.until('t-failed'));
    assert.equal(p.s.why.reason, 'package-altered');
    assert.equal(installs(p), 0);
  });

  test('no list: an update says so, and has it by the next press', async () => {
    const { 'index.json': list, ...files } = page(JANUS).files;
    const p = page(JANUS, { files });
    await connected(p, 'up');
    assert.ok(await p.until('t-failed'));
    assert.equal(p.s.why.reason, 'download-failed');
    p.files['index.json'] = list;
    p.press('again');
    assert.ok(await p.until('up-info'));
  });

  test('a file of the user\'s own in its place', async () => {
    const p = page(JANUS, { model: 'hk10promax' });
    const own = zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7-abc1234') }]);
    await p.press('file', own);
    // It says which watch it is for
    assert.deepEqual([p.s.own.file.kind, p.s.own.why, p.s.model], ['code', null, 'hk10promaxplus']);
    p.w.newVersion = '0.0.7-abc1234';
    await connected(p, 'up');
    assert.deepEqual([p.s.name, p.s.own, p.s.version], ['up-info', true, '0.0.7-abc1234']);
    p.press('install');
    assert.ok(await p.until('up-done'));
    assert.equal(p.s.version, '0.0.7');
    assert.equal(p.w.log.filter((x) => x === 'screen 22').length, 1, 'its program alone');
  });

  test('a file that is of no use here', async () => {
    const p = page(JANUS);
    for (const [file, reason] of [[new Uint8Array(100), 'not-a-zip'], [zip([{ id: IMG.JBM, data: program(9000, 'Janus Boot Manager 0.0.7') }]), 'package-kind'],
      [zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7') }], ''), 'package-model-missing']]) {
      await p.press('file', file);
      assert.deepEqual([p.s.own.file, p.s.own.why.reason], [null, reason]);
    }
    await p.press('file');
    assert.deepEqual(p.s.own, { file: null, why: null });
    assert.ok(await use(p, 'up'));
  });
});

describe('a backup', () => {
  test('no place picked for it: nothing begun', async () => {
    const p = page(HELPER, { place: async () => { throw new Error('AbortError'); } });
    await connected(p, 'first');
    await p.press('backup');
    await p.clock.pass(10000);
    assert.equal(p.s.name, 'backup');
    assert.deepEqual(p.w.log.filter((x) => x.startsWith('answer')), []);
  });

  test('not wanted any more: stopped on the watch, and the install begun', async () => {
    const p = page({ ...HELPER, nand: { blocks: 128 } });
    await connected(p, 'first');
    p.press('backup');
    assert.ok(await p.until((s) => s.name === 'backup-run' && s.percent > 20));
    p.press('skipbackup');
    assert.ok(await p.until('done'));
    assert.equal(p.backups.length, 0);
    assert.ok(p.w.log.includes('answer 11 on 3'));
  });

  // At the radio's best, and at half of it, as it was with one watch
  for (const ms of [15, 30]) {
    test(`the time left, a page every ${ms} ms: as it was measured, and right`, async () => {
      const p = page({ ...HELPER, nand: { blocks: 128 } });
      await connected(p, 'first');
      p.w.delayMs = ms;
      p.press('backup');
      const said = [];
      assert.ok(await p.until((s) => {
        if (s.name === 'backup-run' && p.installer.progress()?.done) said.push([p.clock.t, s.left]);
        return s.name === 'install';
      }));
      const end = p.clock.t, from = said[0][0], measured = said.filter(([t]) => t > from + 8000);
      assert.ok(measured.length > 50);
      for (const [t, left] of measured) assert.ok(Math.abs((end - t) / 1000 - left) < 3, `${(t - from) / 1000} s: ${left} s left, and it were ${(end - t) / 1000}`);
    });
  }

  test('a whole chip: never less than half an hour before it is measured, twice that where the radio is slow', async () => {
    const p = page({ ...HELPER, nand: { blocks: 2048 } });
    await connected(p, 'first');
    p.w.delayMs = 30;
    p.press('backup');
    assert.ok(await p.until('backup-run'));
    const minutes = () => Math.round(p.s.left / 60);
    assert.equal(minutes(), 34);
    assert.ok(await p.until(() => p.installer.progress()?.done));
    assert.equal(minutes(), 34);
    await p.clock.pass(9000);
    assert.deepEqual([p.s.name, p.s.percent], ['backup-run', 0]);
    assert.ok(Math.abs(minutes() - 66) <= 2, `${minutes()} min`);
    // From the start again after a lost link: nothing of the one before is counted
    p.w.lose();
    assert.ok(await p.until('t-lost'));
    p.w.delayMs = 15;
    assert.ok(await p.until((s) => s.name === 'backup-run' && p.installer.progress()?.done));
    assert.equal(minutes(), 34);
    await p.clock.pass(9000);
    assert.ok(Math.abs(minutes() - 33) <= 1, `${minutes()} min`);
  });

  test('its file does not take it: the choice again, not the install', async () => {
    let n = 0;
    const p = page(HELPER, { place: async () => ({ open: async () => ({ sink: { write: async () => { if (n++ > 2) throw new Error('no room'); }, close: async () => {}, abort: async () => {} } }) }) });
    await connected(p, 'first');
    p.press('backup');
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.backup, p.s.why.reason], [true, 'file-not-written']);
    await p.clock.pass(60000);
    assert.equal(installs(p), 0);
    p.press('skipbackup');
    assert.ok(await p.until('done'));
  });
});

test('back to the start, from the middle of anything: let go, and nothing goes on', async () => {
  for (const screen of ['compare', 'backup', 'connect2', 't-battery']) {
    const p = page(screen === 't-battery' ? { ...HELPER, battery: 10 } : screen === 'connect2' ? STOCK : HELPER);
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until((s) => { if (screen === 't-battery' && s.name === 'backup') p.press('install'); return s.name === screen; }), screen);
    p.press('start');
    const { length } = p.w.log;
    await p.clock.pass(600000);
    assert.deepEqual([p.s.name, p.f.conn, p.flow.busy()], ['start', 'off', false], screen);
    assert.deepEqual(p.w.log.slice(length).filter((x) => /answer|connected/.test(x)), [], screen);
  }
});

test('the percent goes up only, and the page is to stay open from the first byte to the last', async () => {
  for (const [watch, way, screens] of [[STOCK, 'first', ['helper', 'install']], [JANUS, 'up', ['up-progress']], [BROKEN, 'fix', ['fix-install']]]) {
    const p = page({ ...watch, delayMs: 200 }), had = {};
    const look = () => {
      const s = p.s;
      if (!screens.includes(s.name)) return;
      const h = (had[s.name] ??= []);
      if (h.at(-1) !== s.percent) h.push(s.percent);
      assert.ok(s.left >= 0 && s.left < 400, `${s.left} s left`);
      if (p.f.task || p.flow.finished) assert.ok(p.flow.busy());
    };
    const show = p._show.bind(p);
    p._show = () => { look(); show(); };
    assert.equal(p.flow.busy(), false);
    assert.ok(await use(p, way));
    assert.equal(p.flow.busy(), false);
    for (const s of screens) {
      assert.deepEqual(had[s], had[s].slice().sort((a, b) => a - b), s);
      assert.ok(had[s].length > 5 && had[s].at(-1) >= 82 && had[s].at(-1) < 100, `${s}: ${had[s]}`);
    }
  }
});
