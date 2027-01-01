// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way through the page for an ULTRA3, whose boot manager is another than that of the two Pro Max: installed as
 * those are once there is a release for it; what there is for it before that (flow-other.test.mjs has the rest); and
 * with the Pro Max's on it, its own firmware first. No watch is ever sent the one of the other kind.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { SCREEN } from '../lib/remote.js';
import { OTHER } from '../lib/watches.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { jbmOf, program, ram, zip } from './user.mjs';

const KEY = 'hk10ultra3', PROMAX = ['hk10promax', 'hk10promaxplus'];
const nand = { pagesPerBlock: 4, blocks: 3 };
// On its own firmware; with its own boot manager or with the Pro Max's; and with JanusOS
const STOCK = { program: 'stock', model: KEY, nand }, MISFIT = { program: 'jbm', model: 'unknown', name: 'HK10 ULTRA3', nand }, JANUS = { program: 'janus', model: KEY, installed: true, takenOver: true };
const WITHOUT = firmware([{ watches: PROMAX }]);
const page = (watch, o) => new FlowPage({ watch, model: KEY, ...o });
const agree = (p) => { p.press('agree', true); p.press('go'); };
const MINUTE = 60000;
const packages = (p) => p.fetched.filter((x) => x.endsWith('.zip'));
const answers = (p) => p.w.log.filter((x) => x.startsWith('answer'));

describe('with a release for it', () => {
  test('the first install, an update and a repair: the same screens as on a Pro Max+, and its own packages alone', async () => {
    for (const [way, watch] of [['first', STOCK], ['up', JANUS], ['fix', { ...JANUS, program: 'jbm', broken: true }]]) {
      const p = page(watch), plus = page({ ...watch, model: 'hk10promaxplus' }, { model: 'hk10promaxplus' });
      for (const x of [p, plus]) assert.ok(await use(x, way), x.seen.join(' '));
      assert.deepEqual(p.seen, plus.seen);
      assert.deepEqual([p.w.program, p.w.model, p.w.took.map((x) => x.image)], ['janus', KEY, plus.w.took.map((x) => x.image)]);
      assert.deepEqual([p.w.jbms, plus.w.jbms], way === 'first' ? [[KEY], ['hk10promaxplus']] : [[], []]);
      assert.ok(packages(p).length > 0 && packages(p).every((x) => x.includes(`-${KEY}-`)), packages(p).join(' '));
      assert.ok(packages(plus).every((x) => x.includes('-hk10promaxplus-')), packages(plus).join(' '));
    }
  });

  test('the number: that the screen may stay dark is said where the one of the Pro Max may be there, and not for the one just sent', async () => {
    const said = async (watch, model, way) => {
      const p = page(watch, { model }), dark = [];
      await use(p, way, { minutes: 5, each: (x, s) => { if (s.name === 'compare') dark.push(s.dark && s.helper); return dark.length > 0 && x.s.name !== 'compare'; } });
      return dark[0];
    };
    assert.equal(await said(STOCK, KEY, 'first'), false);
    assert.equal(await said(MISFIT, KEY, 'first'), true);
    assert.equal(await said(JANUS, KEY, 'up'), false);
    assert.equal(await said({ program: 'jbm' }, 'hk10promaxplus', 'first'), false);
  });

  test('another one picked: nothing is sent, it is said which it is, and one press goes on with the right packages', async () => {
    for (const model of [...PROMAX, OTHER.key]) {
      const way = model === OTHER.key ? 'other' : 'first', p = page(STOCK, { model });
      p.press('way', way);
      agree(p);
      p.press('choose');
      assert.ok(await p.until('t-model'), p.seen.join(' '));
      assert.deepEqual([p.s.found, p.s.unknown, p.s.called], [KEY, false, 'HK10 ULTRA3']);
      await p.clock.pass(MINUTE);
      assert.deepEqual([p.w.begun, p.w.flash], [[], []]);
      p.press('swap');
      // From the way of a watch not known they agreed to something else. Between two that are, it is the same
      assert.deepEqual([p.f.watch, p.s.way, p.s.name], [KEY, 'first', way === 'other' ? 'before' : 'helper']);
      assert.ok(await use(p, 'first'), p.seen.join(' '));
      assert.deepEqual([p.w.program, p.w.jbms], ['janus', [KEY]]);
    }
  });

  test('it picked, and another is there: the same the other way round', async () => {
    for (const model of PROMAX) {
      const p = page({ program: 'stock', model });
      p.press('way', 'first');
      agree(p);
      p.press('choose');
      assert.ok(await p.until('t-model'), p.seen.join(' '));
      assert.equal(p.s.found, model);
      await p.clock.pass(MINUTE);
      assert.deepEqual(p.w.begun, []);
      p.press('swap');
      assert.ok(await use(p, 'first'), p.seen.join(' '));
      assert.deepEqual([p.w.program, p.w.jbms.length, p.w.jbms.includes(KEY), p.w.misfit], ['janus', 1, false, false]);
    }
  });

  test('the one just sent does not know it all the same: not taken for the one of other watches', async () => {
    const p = page(STOCK);
    // As where its partition table is none that JBM knows
    p.w.gets = function gets(model) { this.jbms.push(model); this.model = 'unknown'; };
    assert.equal(await use(p, 'first', { minutes: 3 }), false);
    assert.deepEqual([p.s.name, p.w.jbms], ['t-chip', [KEY]]);
    await p.reload(1000);
    assert.ok(await p.until('t-chip', MINUTE), p.seen.join(' '));
    p.press('putback');
    assert.ok(await use(p, 'first'), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.w.program, p.w.jbms], ['other-done', 'stock', [KEY]]);
  });
});

describe('with none yet', () => {
  test('the start says so, and has the way of a watch that is not known; not for a Pro Max without one', async () => {
    const p = page(STOCK, { files: WITHOUT });
    await p.clock.pass(1000);
    assert.deepEqual([p.s.name, p.s.none, p.s.other, p.s.watches], ['start', true, true, PROMAX]);
    p.press('model', OTHER.key);
    assert.deepEqual([p.s.name, p.s.model, p.s.none, p.s.other], ['start', OTHER.key, false, false]);
    assert.ok(await use(p, 'other'), p.seen.join(' '));
    assert.deepEqual([p.w.program, p.backups.length], ['stock', 1]);
    const q = page({ program: 'stock', model: 'hk10promax' }, { model: 'hk10promax', files: firmware([{ watches: [KEY] }]) });
    await q.clock.pass(1000);
    assert.deepEqual([q.s.none, q.s.other], [true, false]);
    // Nor as long as the list is not here, nor once there is one
    assert.deepEqual([page(STOCK, { files: WITHOUT, fetchMs: 5000 }).s, page(STOCK).s].map((s) => [s.none, s.other]), [[false, false], [false, false]]);
  });

  test('a package for it of the user\'s own goes its own way', async () => {
    const file = zip([{ id: IMG.HCPU, data: jbmOf(KEY, 9000, '0.0.9') }], KEY);
    const taken = async () => {
      const q = page(STOCK, { files: WITHOUT });
      let over;
      q.press('file', file).then(() => { over = true; });
      assert.ok(await q.clock.until(() => over, 2000));
      return q;
    };
    const p = await taken(), q = await taken();
    assert.deepEqual([p.s.none, p.s.own.file.kind], [false, 'stock']);
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('connect2'), p.seen.join(' '));
    await p.clock.pass(2000);
    p.press('choose');
    assert.ok(await p.until('backup'), p.seen.join(' '));
    assert.deepEqual([p.w.jbms, p.f.model], [[KEY], KEY]);
    // Not to a watch picked as another one, where it is put away
    q.press('model', OTHER.key);
    assert.equal(q.s.own.file, null);
    assert.ok(await use(q, 'other', { keep: true }), q.seen.join(' '));
    assert.deepEqual([q.w.jbms.length, q.w.jbms.includes(KEY), q.w.misfit], [1, false, true]);
  });

  test('a program goes into its RAM through the boot manager of the Pro Max, by the user\'s word', async () => {
    for (const files of [WITHOUT, undefined]) {
      const p = page(MISFIT, { model: OTHER.key, files });
      assert.ok(await use(p, 'ram', { file: ram('JanusOS 0.9.5', KEY) }), p.seen.join(' '));
      assert.ok(p.seen.includes('ram-fit'));
      assert.deepEqual([p.w.inRam, p.w.flash], [{ program: 'JanusOS', version: '0.9.5' }, []]);
    }
  });

  test('nobody can say yet: nothing is sent before the list is here; and without it the page says so', async () => {
    const own = zip([{ id: IMG.HCPU, data: program(9000, 'Janus Boot Manager 0.0.9') }], 'hk10promax');
    const begin = async (o) => {
      const p = page(STOCK, { model: OTHER.key, ...o });
      p.press('file', own);
      await p.clock.pass(100);
      p.press('way', 'other');
      agree(p);
      p.press('choose');
      return p;
    };
    const late = await begin({ files: WITHOUT, fetchMs: 3 * MINUTE });
    await late.clock.pass(2 * MINUTE);
    assert.deepEqual([late.w.begun, late.f.conn, late.w.connects], [[], 'on', 1]);
    assert.ok(await late.until('other-connect2', 3 * MINUTE), late.seen.join(' '));
    assert.equal(late.w.jbms.length, 1);
    const never = await begin({ files: {} });
    assert.ok(await never.until('t-failed', MINUTE), never.seen.join(' '));
    assert.deepEqual([never.s.why.reason, never.w.begun], ['download-failed', []]);
    // And one that there is a release for, as it comes late
    const has = await begin({ fetchMs: MINUTE });
    assert.ok(await has.until('t-model', 2 * MINUTE), has.seen.join(' '));
    assert.deepEqual([has.s.found, has.w.begun], [KEY, []]);
  });
});

describe('with the boot manager of the Pro Max on it', () => {
  // Up to where the page says so
  async function there(way = 'first', watch = MISFIT, o = {}) {
    const p = page(watch, o);
    await use(p, way, { minutes: 20, each: (x, s) => s.name === 't-foreign' && Promise.reject(new Error('there')) }).catch((e) => assert.equal(e.message, 'there'));
    assert.equal(p.s.name, 't-foreign', p.seen.join(' '));
    return p;
  }
  // Nothing but its own boot manager was sent, and nothing written by the one of the Pro Max but the way back
  const harmless = (p) => p.w.jbms.every((x) => x === KEY) && p.w.begun.every((b) => b.model !== 'unknown' || b.program === 'stock');

  test('said at once, on each way, and nothing is done until they press', async () => {
    for (const way of ['first', 'up', 'fix']) {
      const p = await there(way);
      assert.deepEqual([p.s.way, p.s.step, p.s.alert, p.s.why, p.s.home, p.s.dark], ['first', 1, true, null, true, true]);
      const { came } = p.w;
      await p.clock.pass(60 * MINUTE);
      assert.deepEqual([p.s.name, p.w.came, answers(p), p.w.begun, p.w.flash, p.w.program], ['t-foreign', came, [], [], [], 'jbm']);
      // Nor as the link goes, or the page is loaded again
      p.w.lose();
      assert.ok(await p.until((s, f) => f.conn === 'on' && s.name === 't-foreign', MINUTE), p.seen.join(' '));
      await p.reload(1000);
      assert.ok(await p.until('t-foreign', MINUTE), p.seen.join(' '));
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([answers(p), p.w.begun, p.w.flash], [[], [], []]);
      // Let go as from any other screen
      p.press('other');
      await p.clock.pass(MINUTE);
      assert.deepEqual([p.f.conn, p.w.program, p.w.flash], ['off', 'jbm', []]);
    }
  });

  test('its own firmware by one press, and then the first install from its beginning, agreed to anew', async () => {
    for (const way of ['first', 'up', 'fix']) {
      const p = await there(way);
      p.press('putback');
      assert.ok(await p.until('other-look'), p.seen.join(' '));
      assert.deepEqual([p.w.program, p.s.way, p.s.step, answers(p)], ['stock', 'first', 1, ['answer 128 on 11', 'answer 5 on 15']]);
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.w.begun], ['other-look', []]);
      p.press('back');
      assert.deepEqual([p.s.name, p.s.way, p.s.ticked, p.s.stock], ['before', 'first', false, false]);
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.w.begun, p.f.conn], ['before', [], 'off']);
      assert.ok(await use(p, 'first'), p.seen.join(' '));
      assert.deepEqual([p.s.name, p.w.program, p.w.model, p.w.jbms], ['done', 'janus', KEY, [KEY]]);
      // Another boot manager than the one that let the page in: a number of its own, and no time to wait for that
      assert.deepEqual([p.w.trust.numbers.length, p.seen.includes('t-wait')], [2, false]);
      assert.ok(harmless(p));
    }
  });

  test('left on another of its screens, which nobody sees: the press gets it from there', async () => {
    for (const screen of [SCREEN.RESTORE_ASK, SCREEN.RESTORE_REFUSED, SCREEN.BACKING_UP, SCREEN.ERROR]) {
      const p = await there();
      p.w.show(screen, { why: '' });
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, answers(p), p.w.program], ['t-foreign', [], 'jbm'], screen);
      p.press('putback');
      assert.ok(await p.until((s) => ['other-look', 'before'].includes(s.name), 3 * MINUTE), `${screen}: ${p.seen.join(' ')}`);
      assert.equal(p.w.program, 'stock');
    }
  });

  test('a browser that knows its own firmware\'s device sees it come back: on by itself to the first screen, and no further', async () => {
    const p = page(STOCK, { model: OTHER.key, files: { ...WITHOUT } });
    assert.ok(await use(p, 'other', { keep: true, backup: true }), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.w.misfit, p.w.model], ['other-stays', true, 'unknown']);
    // Another day there is a release for it, and they press the same button
    p.files = firmware();
    await p.reload(1000);
    p.press('way', 'other');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('t-model', MINUTE), p.seen.join(' '));
    assert.equal(p.s.found, KEY);
    const begun = p.w.begun.length;
    p.press('swap');
    await p.clock.pass(1000);
    assert.deepEqual([p.s.name, p.s.way], ['t-foreign', 'first']);
    p.press('putback');
    assert.ok(await p.until('before', 5 * MINUTE), p.seen.join(' '));
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.name, p.s.stock, p.s.ticked, p.w.begun.length, p.w.program], ['before', true, false, begun, 'stock']);
    assert.ok(await use(p, 'first'), p.seen.join(' '));
    assert.deepEqual([p.w.program, p.w.jbms.at(-1), p.w.jbms.length], ['janus', KEY, 2]);
  });

  test('another one picked: which it is first, and then the same', async () => {
    for (const model of PROMAX) {
      const p = page(MISFIT, { model });
      p.press('way', 'first');
      agree(p);
      p.press('choose');
      assert.ok(await p.until('t-model'), p.seen.join(' '));
      assert.deepEqual([p.s.found, p.s.unknown], [KEY, false]);
      p.press('swap');
      await p.clock.pass(1000);
      assert.deepEqual([p.s.name, p.w.flash], ['t-foreign', []]);
    }
  });

  test('it does not go back: the watch\'s own word on it, once more by a press, and the install after that', async () => {
    const p = await there('first', { ...MISFIT, refuses: 'The watch\'s two tables do not agree.' });
    p.press('putback');
    assert.ok(await p.until('other-stuck'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.menu, p.s.again, p.s.way], ['tables-bad', true, true, 'first']);
    await p.clock.pass(30 * MINUTE);
    assert.deepEqual([p.s.name, p.w.program], ['other-stuck', 'jbm']);
    p.w.refuses = null;
    assert.ok(await use(p, 'first'), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.w.program, p.w.jbms], ['done', 'janus', [KEY]]);
    // It may not be able to at all: no press for that, and why
    for (const [more, reason] of [[{ noBackup: true }, 'flash-unreadable'], [{ takenOver: true }, 'taken-over']]) {
      const q = page(MISFIT);
      Object.assign(q.w, more);
      q.press('way', 'first');
      agree(q);
      q.press('choose');
      assert.ok(await q.until('t-foreign', MINUTE), q.seen.join(' '));
      assert.equal(q.s.why.reason, reason);
    }
  });

  test('nothing is released for it: the way of a watch that is not known, as before', async () => {
    const p = page(MISFIT, { files: WITHOUT, fetchMs: 1000 });
    // Before the list is here the button can be pressed
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('t-model', MINUTE), p.seen.join(' '));
    await p.clock.pass(5000);
    assert.deepEqual([p.s.name, p.s.found, p.s.unknown], ['t-model', null, true]);
    p.press('unknown');
    assert.ok(await use(p, 'other'), p.seen.join(' '));
    assert.deepEqual([p.w.program, p.backups.length, p.w.jbms], ['stock', 1, []]);
  });

  test('to the end whatever goes wrong', async (t) => {
    // Up to its own firmware's first messages: what follows is the first install, gone through elsewhere (flow-faults.test.mjs)
    const plain = page(MISFIT), range = (n) => Array.from({ length: n }, (_, i) => i + 1), cases = [];
    let until = null;
    assert.ok(await use(plain, 'first', { each: () => { if (plain.w.program === 'stock') until ??= [plain.w.came + 3, plain.w.went + 3]; } }), plain.seen.join(' '));
    for (const n of range(until[0])) cases.push([`lost at message ${n}`, { dropAtWrite: n }], [`reset at ${n}`, { crashAt: n }], [`reload at ${n}`, {}, n]);
    for (const n of range(until[1])) cases.push([`lost at answer ${n}`, { dropAtAnswer: n }], [`answer ${n} never`, { mute: n }]);
    const not = [], wrong = [];
    for (const [name, faults, reloadAt] of cases) {
      let reload = false, pressed = false;
      const p = page({ ...MISFIT, faults: { ...faults, onWrite: (n) => { if (n === reloadAt) reload = true; } } }), press = p.press.bind(p);
      p.press = (...a) => { if (a[0] === 'putback') pressed = true; return press(...a); };
      const ok = await use(p, 'first', { minutes: 120, each: async () => {
        if (!pressed && p.w.flash.length) wrong.push(`${name}: written before they pressed`);
        if (!reload) return false;
        reload = false;
        await p.reload();
        return true;
      } });
      if (!ok || p.w.program !== 'janus' || p.w.model !== KEY) not.push(`${name}: ${p.seen.slice(-6).join(' ')} ${p.s.why?.reason ?? ''} ${p.w.program}`);
      if (!harmless(p)) wrong.push(name);
    }
    t.diagnostic(`${cases.length} cases`);
    assert.deepEqual([not, wrong], [[], []]);
    assert.ok(cases.length > 40, cases.length);
  });
});
