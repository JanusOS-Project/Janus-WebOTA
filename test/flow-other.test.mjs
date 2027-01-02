// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way of a watch the page has nothing for: JBM on it, a backup, and then its own firmware back or JBM
 * kept, as the user says and never without that, whatever goes wrong; and what it turns out to be instead. The watch
 * here is the ULTRA3, which the page knows: as long as nothing is released for it, all of this stays open to it.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { ERR, IMG, MSG } from '../lib/protocol.js';
import { ANSWER, SCREEN } from '../lib/remote.js';
import { OTHER } from '../lib/watches.js';
import { report } from '../page/report.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { jbmOf, program, zip } from './user.mjs';

const NAME = 'HK10 ULTRA3';
const OWN = { program: 'stock', model: 'unknown', name: NAME, nand: { pagesPerBlock: 4, blocks: 3 } }, HELPER = { ...OWN, program: 'jbm' };
// Released for the other two alone, as it is as the ULTRA3 is made known here
const WITHOUT = firmware([{ watches: ['hk10promax', 'hk10promaxplus'] }]);
const page = (watch, o) => new FlowPage({ watch, model: OTHER.key, files: { ...WITHOUT }, ...o });
const agree = (p) => { p.press('agree', true); p.press('go'); };
const MINUTE = 60000;

// Up to JBM connected, the number compared
async function helper(p) {
  p.press('way', 'other');
  agree(p);
  p.press('choose');
  const there = (s) => ['other-backup', 'other-stuck', 't-model'].includes(s.name);
  assert.ok(await p.until((s) => there(s) || s.name === 'other-connect2'));
  await p.clock.pass(1000);
  if (!there(p.s)) p.press('choose');
  assert.ok(await p.until(there), p.seen.join(' '));
  await p.clock.pass(100);
}

// Nothing but JBM was ever begun on the watch, the one of the Pro Max, and no install asked for
const harmless = (p) => p.w.jbms.every((x) => ['hk10promax', 'hk10promaxplus'].includes(x)) && p.w.begun.every((b) => b.program === 'stock') && !p.w.log.some((x) => /^answer [67] |JanusOS/.test(x));

// The watch asked to put its own firmware back
const asked = (p) => p.w.log.some((x) => /^answer (128|5) /.test(x));

// A backup there is time to do something under
const LONG = { pagesPerBlock: 64, blocks: 32 };

const BACKED = ['start', 'other-before', 'other-connect1', 'helper', 'other-connect2', 'compare', 'other-backup', 'other-run', 'other-choose', 'other-back', 'other-done'];

describe('the way', () => {
  test('sent, connected, backed up and put back, with a press for each of the two', async () => {
    for (const more of [{}, { backupOnly: true }, { charging: false, battery: 4 }]) {
      const p = page({ ...OWN, ...more });
      assert.ok(await use(p, 'other'), p.seen.join(' '));
      assert.deepEqual(p.seen, BACKED);
      assert.deepEqual([p.w.program, p.w.trust.numbers.length, p.backups.length, p.s.kept], ['stock', 1, 1, true]);
      assert.ok(harmless(p));
      // Free, and left alone
      await p.clock.pass(10 * MINUTE);
      assert.equal(p.f.conn, 'off');
      assert.deepEqual(p.seen, BACKED);
    }
  });

  test('a watch the page does not know, whatever is released', async () => {
    for (const name of ['HK12 ULTRA4', 'HK10 ULTRA3+']) {
      const p = page({ ...OWN, name }, { files: undefined });
      assert.ok(await use(p, 'other'), p.seen.join(' '));
      assert.deepEqual(p.seen, BACKED);
      assert.deepEqual([p.w.program, p.w.jbms.length, p.backups.length], ['stock', 1, 1]);
      assert.ok(harmless(p));
    }
  });

  test('only the boot manager of the Pro Max is sent: where there is none, nothing, whatever else is released', async () => {
    for (const watches of [['hk10ultra3'], []]) {
      const p = page({ ...OWN, name: 'HK12 ULTRA4' }, { files: firmware([{ watches }]) });
      assert.equal(await use(p, 'other', { minutes: 5, tries: 3 }), false);
      assert.deepEqual([p.s.name, p.s.why.reason, p.w.begun, p.fetched.filter((x) => x.endsWith('.zip'))], ['t-failed', 'no-package', [], []]);
    }
  });

  test('without a backup', async () => {
    const p = page(OWN);
    assert.ok(await use(p, 'other', { backup: false }));
    assert.deepEqual([p.w.program, p.backups.length, p.s.kept], ['stock', 0, false]);
    assert.ok(!p.w.log.some((x) => x.startsWith('answer 8')));
  });

  test('the backup whole: nothing is put back, and nothing else sent, until they say which of the two stays', async () => {
    for (const more of [{}, { backupOnly: true }]) {
      const p = page({ ...OWN, ...more });
      await helper(p);
      p.press('backup');
      assert.ok(await p.until((x) => x.name === 'other-choose' && x.menu));
      assert.deepEqual([p.s.kept, p.s.menu, p.s.step, p.s.alert, p.backups.length], [true, true, 4, false, 1]);
      const { came } = p.w;
      await p.clock.pass(3 * 60 * MINUTE);
      assert.deepEqual([p.s.name, p.w.came, p.w.program, asked(p)], ['other-choose', came, 'jbm', false]);
      // Nor after the link was lost, or the page loaded again
      p.w.lose();
      assert.ok(await p.until((x, f) => f.conn !== 'on'));
      assert.ok(await p.until('other-choose', MINUTE));
      await p.reload(1000);
      p.press('choose');
      assert.ok(await p.until('other-choose', MINUTE), p.seen.join(' '));
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.kept, asked(p)], [true, false]);
      p.press('putback');
      assert.ok(await p.until((x) => ['other-done', 'other-look'].includes(x.name)));
      assert.equal(p.w.program, 'stock');
    }
  });

  test('the boot manager kept: let go, never connected to again, and there the next time', async () => {
    const p = page({ ...OWN, adverts: true });
    assert.ok(await use(p, 'other', { keep: true }));
    assert.deepEqual([p.s.name, p.s.step, p.s.kept, p.w.program, asked(p)], ['other-stays', 4, true, 'jbm', false]);
    const { connects } = p.w;
    await p.clock.pass(60 * MINUTE);
    assert.deepEqual([p.f.conn, p.w.connects, p.w.program], ['off', connects, 'jbm']);
    await p.reload(1000);
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.w.connects], ['start', connects]);
    // Another day, for its own firmware
    assert.ok(await use(p, 'other', { backup: false }));
    assert.deepEqual([p.s.name, p.w.program], ['other-done', 'stock']);
  });

  test('stopped in the backup: the same choice, and a backup again if they like', async () => {
    const stopped = async () => {
      const p = page({ ...OWN, nand: LONG });
      await helper(p);
      p.press('backup');
      assert.ok(await p.until((x) => x.name === 'other-run' && x.percent > 5));
      // Not over a backup that goes on
      p.press('putback');
      p.press('keep');
      await p.clock.pass(1000);
      assert.equal(p.s.name, 'other-run');
      p.press('stop');
      assert.ok(await p.until('other-choose', 20000));
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.s.kept, p.s.menu, p.w.program, p.backups.length, asked(p)], ['other-choose', false, true, 'jbm', 0, false]);
      return p;
    };
    const p = await stopped();
    p.press('putback');
    assert.ok(await p.until('other-done'));
    assert.deepEqual([p.w.program, p.s.kept], ['stock', false]);
    // What it can do is the boot manager's own word
    const o = page({ ...HELPER, ramLoad: false });
    await helper(o);
    o.press('backup');
    assert.ok(await o.until('other-choose'));
    assert.equal(o.s.ram, false);
    const q = await stopped();
    assert.equal(q.s.ram, true);
    q.press('keep');
    assert.deepEqual([q.s.name, q.s.kept, q.w.program], ['other-stays', false, 'jbm']);
    const r = await stopped();
    r.press('backup');
    assert.ok(await r.until((x) => x.name === 'other-choose' && x.kept));
    assert.equal(r.backups.length, 1);
  });

  test('stopped as it begins: there is no backup under way then that nobody sees', async () => {
    const p = page({ ...OWN, nand: LONG });
    let open;
    p.place = async () => ({ open: () => new Promise((y) => { open = () => y({ keep: (x) => p.backups.push(x) }); }) });
    await helper(p);
    p.press('backup');
    await p.clock.pass(1000);
    p.press('stop');
    open();
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.s.menu, p.backups.length], ['other-choose', true, 0]);
  });

  test('nothing is sent before they have agreed, and a watch not known is not offered an install', async () => {
    const p = page(OWN);
    for (const way of ['first', 'up', 'fix']) {
      p.press('way', way);
      assert.equal(p.s.name, 'start');
    }
    p.press('way', 'other');
    p.press('go');
    assert.equal(p.s.name, 'other-before');
    // Connected before, as after a reload: still nothing
    p.connector.connect().catch(() => {});
    await p.clock.pass(MINUTE);
    assert.equal(p.f.program, 'stock');
    assert.deepEqual(p.w.begun, []);
    assert.equal(p.s.name, 'other-before');
    // Nor one that is known this way
    const q = page(OWN, { model: 'hk10promaxplus' });
    q.press('way', 'other');
    assert.equal(q.s.name, 'start');
  });

  test('a file of their own: the boot manager only, for whichever watch', async () => {
    const p = page(OWN);
    const jbm = zip([{ id: IMG.HCPU, data: program(4096, 'Janus Boot Manager 0.0.9') }], 'hk10promax'), janus = zip([{ id: IMG.HCPU, data: program(4096, 'JanusOS 0.0.9') }]);
    const take = async (bytes) => { let over; p.press('file', bytes).then(() => { over = true; }); assert.ok(await p.clock.until(() => over, 1000)); };
    await take(janus);
    assert.deepEqual([p.s.own.file, p.s.own.why?.reason, p.f.watch], [null, 'package-kind', OTHER.key]);
    await take(jbm);
    assert.deepEqual([p.s.own.file?.kind, p.f.watch], ['stock', OTHER.key]);
    // Nor the boot manager of the ULTRA3, which is for no other; the one before it is gone with that
    const its = zip([{ id: IMG.HCPU, data: jbmOf('hk10ultra3', 4096, '0.0.9') }], 'hk10ultra3');
    await take(its);
    assert.deepEqual([p.s.own.file, p.s.own.why], [null, { reason: 'package-model', model: 'hk10ultra3' }]);
    await take(jbm);
    assert.ok(await use(p, 'other'));
    assert.deepEqual(p.fetched.filter((x) => x.endsWith('.zip')), []);
    // JanusOS as a file, taken for a known watch, is of no use to another
    const q = page(OWN, { model: 'hk10promaxplus' });
    let over;
    q.press('file', janus).then(() => { over = true; });
    await q.clock.until(() => over, 1000);
    assert.ok(q.s.own.file);
    q.press('model', OTHER.key);
    assert.equal(q.s.own.file, null);
    // So is the ULTRA3's, and the Pro Max's stays
    for (const [bytes, stays] of [[its, false], [jbm, true]]) {
      over = false;
      q.press('model', 'hk10promaxplus');
      q.press('file', bytes).then(() => { over = true; });
      await q.clock.until(() => over, 1000);
      assert.equal(q.s.own.file?.kind, 'stock');
      q.press('model', OTHER.key);
      assert.equal(!!q.s.own.file, stays);
    }
  });

  test('back another day, the boot manager still there: the same button, and it goes on from there', async () => {
    const p = page(HELPER);
    assert.ok(await use(p, 'other'));
    assert.deepEqual(p.seen.slice(0, 5), ['start', 'other-before', 'other-connect1', 'compare', 'other-backup']);
    // The browser has never had the watch's own device: they say themselves that it is back
    assert.deepEqual(p.seen.slice(-3), ['other-back', 'other-look', 'other-done']);
    assert.deepEqual([p.w.program, p.backups.length], ['stock', 1]);
  });
});

describe('to the end all the same', () => {
  const plain = page(OWN);
  test('whatever goes wrong', async (t) => {
    assert.ok(await use(plain, 'other'));
    const range = (n) => Array.from({ length: n }, (_, i) => i + 1), cases = [];
    for (const n of range(plain.w.came)) {
      cases.push([`lost at message ${n}`, { dropAtWrite: n }], [`lost at ${n}, away 70 s`, { dropAtWrite: n, awayMs: 70000 }], [`reset at ${n}`, { crashAt: n }],
        [`reload at ${n}`, {}, n]);
    }
    for (const n of range(plain.w.went)) cases.push([`lost at answer ${n}`, { dropAtAnswer: n }], [`answer ${n} never`, { mute: n }]);
    for (const id of ['DEVICE_INFO', 'FILE_INIT', 'INIT_EXT', 'IMAGE_START', 'IMAGE_PACKET', 'IMAGE_END', 'ANSWER', 'BACKUP_INFO', 'BACKUP_READ']) {
      for (const nth of [1, 2, 3]) cases.push([`${id} ${nth} refused`, { refuse: { id: MSG[id], code: ERR.UNEXPECT_STATE, nth } }]);
    }
    const not = [], wrong = [], how = {};
    for (const [backupOnly, all] of [[false, cases], [true, cases]]) {
      for (const [name, faults, reloadAt] of all) {
        let reload = false;
        const f = { ...faults, ...(faults.refuse && { refuse: { ...faults.refuse } }), onWrite: (n) => { if (n === reloadAt) reload = true; } };
        const p = page({ ...OWN, backupOnly, faults: f });
        const ok = await use(p, 'other', { minutes: 120, each: async () => {
          if (!reload) return false;
          reload = false;
          await p.reload();
          return true;
        } });
        if (!ok || p.w.program !== 'stock') not.push(`${name}${backupOnly ? ', only read' : ''}: ${p.seen.slice(-5).join(' ')} ${p.s.why?.reason ?? ''} ${p.w.program}`);
        if (!harmless(p)) wrong.push(name);
        const end = p.s.kept ? 'kept' : 'without';
        how[end] = (how[end] ?? 0) + 1;
      }
    }
    t.diagnostic(`${cases.length * 2} cases, ${JSON.stringify(how)}`);
    assert.deepEqual([not, wrong], [[], []]);
    assert.ok(cases.length > 150, cases.length);
  });
});

describe('its own firmware does not come back', () => {
  test('refused: said with the watch\'s own word, and once more by a press alone', async () => {
    for (const [refuses, reason] of [["The watch's two tables do not agree.", 'tables-bad'], ['The moon is full.', 'watch-said']]) {
      const p = page({ ...HELPER, refuses });
      await helper(p);
      p.press('putback');
      assert.ok(await p.until('other-stuck'), p.seen.join(' '));
      assert.deepEqual([p.s.why.reason, p.s.why.text, p.s.failed, p.s.again, p.s.menu, p.s.step, p.s.alert], [reason, refuses, false, true, true, 4, true]);
      const { came } = p.w;
      await p.clock.pass(60 * MINUTE);
      assert.deepEqual([p.s.name, p.w.came, p.w.program], ['other-stuck', came, 'jbm']);
      // Over a link that goes too
      p.w.lose();
      assert.ok(await p.until((s, f) => f.conn === 'on' && f.view, MINUTE));
      assert.equal(p.s.name, 'other-stuck');
      p.press('tell');
      assert.equal(p.s.name, 'other-tell');
      assert.equal(p.s.told.why.reason, reason);
      p.press('look');
      assert.equal(p.s.name, 'other-stuck');
      p.w.refuses = null;
      p.press('putback');
      assert.ok(await p.until('other-look'));
      assert.equal(p.w.program, 'stock');
    }
  });

  // The watch on its failed restore's screen, which takes the restart alone
  const failed = async (more) => {
    const p = page({ ...HELPER, fails: 'Writing the table failed (-5): it may not start.', ...more });
    await helper(p);
    p.press('backup');
    assert.ok(await p.until('other-choose'));
    p.press('putback');
    assert.ok(await p.until('other-stuck'));
    assert.deepEqual([p.s.why.reason, p.s.failed, p.s.menu, p.s.kept], ['tables-broken', true, true, true]);
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.name, p.f.view.screen], ['other-stuck', SCREEN.RESTORE_FAILED]);
    return p;
  };

  test('failed: restarted by a press; the boot manager there again, it can be put back again', async () => {
    const p = await failed();
    p.press('restart');
    await p.clock.pass(300);
    assert.equal(p.s.name, 'other-look');
    // Connected to as after any restart, with no press
    assert.ok(await p.until('other-choose', MINUTE), p.seen.join(' '));
    assert.deepEqual([p.s.kept, p.s.menu], [true, true]);
    await p.clock.pass(5 * MINUTE);
    assert.equal(p.w.program, 'jbm');
    p.w.fails = null;
    p.press('putback');
    assert.ok(await p.until('other-look'));
    assert.equal(p.w.program, 'stock');
  });

  test('failed: restarted, and its own firmware runs: the last screen, by their word or by connecting to it', async () => {
    const p = await failed({ failedRuns: 'stock' });
    p.press('restart');
    assert.ok(await p.until('other-look'));
    await p.clock.pass(20 * MINUTE);
    assert.deepEqual([p.s.name, p.w.program], ['other-look', 'stock']);
    p.press('back');
    assert.deepEqual([p.s.name, p.s.kept], ['other-done', true]);
    const q = await failed({ failedRuns: 'stock' });
    q.press('restart');
    await q.clock.pass(5 * MINUTE);
    const begun = q.w.begun.length;
    q.press('choose');
    assert.ok(await q.until('other-done', MINUTE), q.seen.join(' '));
    await q.clock.pass(MINUTE);
    assert.equal(q.w.begun.length, begun);
  });

  test('asked for on the screen that says a backup failed: restarted first, then put back', async () => {
    const p = page(HELPER);
    await helper(p);
    p.w.show(SCREEN.ERROR, { why: 'Reading the flash failed (-5)' });
    p.press('backup');
    assert.ok(await p.until('t-failed', 20000));
    assert.equal(p.s.back, true);
    p.press('putback');
    assert.ok(await p.until('other-look', MINUTE), p.seen.join(' '));
    assert.equal(p.w.program, 'stock');
  });

  test('a restart the watch does not take is said', async () => {
    const p = await failed();
    p.w.answer = () => ERR.UNEXPECT_STATE;
    p.press('restart');
    await p.clock.pass(10000);
    assert.deepEqual([p.s.name, p.s.failed, p.f.conn], ['other-stuck', true, 'on']);
    delete p.w.answer;
    p.press('restart');
    assert.ok(await p.until('other-choose', MINUTE), p.seen.join(' '));
  });

  test('done by its next start, which could not: the boot manager is there again, and says why once connected', async () => {
    const p = page({ ...HELPER, backupOnly: true, fails: 'the two tables do not agree' });
    await helper(p);
    p.press('putback');
    assert.ok(await p.until('other-look'));
    // Nobody looks for JBM by itself: it may be on its way back still
    const { connects } = p.w;
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, p.w.connects], ['other-look', connects]);
    p.press('choose');
    assert.ok(await p.until('other-stuck'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.why.text, p.s.kept, p.s.failed], ['tables-bad', 'the two tables do not agree', false, false]);
    // On a flash it writes, too, where an install was cut; without the key, the watch asks before it says why
    const r = page({ ...HELPER, torn: true, forgets: true, fails: 'an install was cut as it wrote the backup table' });
    await helper(r);
    const asked = r.w.trust.numbers.length;
    r.press('putback');
    assert.ok(await r.until('other-look'));
    await r.clock.pass(2000);
    r.press('choose');
    assert.ok(await r.until('other-stuck'), r.seen.join(' '));
    assert.deepEqual([r.s.why, r.w.trust.numbers.length, r.s.failed], [{ reason: 'tables-bad', text: 'an install was cut as it wrote the backup table' }, asked + 1, false]);
    // Its menu's usual word is none on that
    for (const usual of ['JBM installs nothing on this flash.', 'HK12 ULTRA4 (6300) is not a watch JBM knows.', 'HK10 ULTRA3 needs a boot manager of its own.', 'Its partition table is not one JBM knows.']) {
      const q = page({ ...HELPER, backupOnly: true });
      q.w.menuWhy = () => usual;
      await helper(q);
      q.w.restore = () => q.w.restart('jbm');
      q.press('putback');
      assert.ok(await q.until('other-look'));
      await q.clock.pass(2000);
      q.press('choose');
      assert.ok(await q.until('other-stuck'), q.seen.join(' '));
      assert.equal(q.s.why.reason, 'not-back', usual);
    }
  });

  test('the way out of its refusal lost with the link: the page takes the watch off it all the same', async () => {
    const p = page({ ...HELPER, refuses: "The watch's table does not read." });
    await helper(p);
    const { answer } = p.w;
    p.w.answer = (a, screen) => (a === ANSWER.CANCEL || a === ANSWER.TO_MENU ? ERR.UNEXPECT_STATE : answer.call(p.w, a, screen));
    p.press('putback');
    assert.ok(await p.until('other-stuck'));
    assert.deepEqual([p.s.menu, p.f.view.screen, p.s.why.reason], [false, SCREEN.RESTORE_REFUSED, 'tables-bad']);
    delete p.w.answer;
    assert.ok(await p.until((s) => s.menu, 30000));
  });

  test('a flash that does not read: no backup is offered, and no way back by the page', async () => {
    const p = page({ ...HELPER, noBackup: true });
    await helper(p);
    assert.deepEqual([p.s.name, p.s.why.reason, p.s.menu, p.s.again], ['other-stuck', 'flash-unreadable', true, false]);
    p.press('backup');
    await p.clock.pass(MINUTE);
    assert.ok(!p.w.log.some((x) => x.startsWith('answer')));
  });

  test('its own firmware there though nobody here asked for it: JBM is not sent once more', async () => {
    const p = page(OWN);
    await helper(p);
    // Put back at the watch, the page not looking
    p.w.lose(MINUTE);
    p.w.restart('stock');
    await p.clock.pass(6 * MINUTE);
    p.press('choose');
    assert.ok(await p.until('other-done', MINUTE), p.seen.join(' '));
    assert.equal(p.w.begun.length, 1);
  });
});

test('the boot manager never comes up: they are told what happens by itself, and it does', async () => {
  const p = page({ ...OWN, dark: true });
  p.press('way', 'other');
  agree(p);
  p.press('choose');
  assert.ok(await p.until('other-connect2'));
  assert.equal(p.s.gone, false);
  p.press('choose');
  await p.clock.pass(3 * MINUTE);
  assert.deepEqual([p.s.name, p.s.gone, p.s.called], ['other-connect2', true, NAME]);
  await p.clock.pass(32 * MINUTE);
  assert.equal(p.w.program, 'stock');
  p.press('tell');
  assert.equal(p.s.name, 'other-tell');
  assert.match(report(p.s.told, '1').text, /Watch: HK10 ULTRA3\nBoot manager: not seen/);
  p.press('look');
  // The watch's own system there again: from its beginning
  p.w.dark = false;
  assert.ok(await use(p, 'other'));
});

test('the boot manager seen, and then gone for long: to be picked again, and no word of what it does unseen', async () => {
  const p = page(OWN);
  await helper(p);
  p.w.lose(30 * MINUTE);
  assert.ok(await p.until('t-again', 10 * MINUTE), p.seen.join(' '));
  p.press('notfound');
  assert.deepEqual([p.s.name, p.s.sent], ['t-notfound', false]);
  await p.clock.pass(25 * MINUTE);
  // It is still there: once let in, it stays
  assert.equal(p.w.program, 'jbm');
  p.press('look');
  assert.ok(await use(p, 'other'), p.seen.join(' '));
});

describe('the number', () => {
  test('refused: nothing goes on, and another one the next time', async () => {
    const p = page({ ...HELPER, session: { user: () => false } });
    p.press('way', 'other');
    agree(p);
    p.press('choose');
    if (!(await p.until('t-refused', MINUTE))) assert.fail(p.seen.join(' '));
    await p.clock.pass(5 * MINUTE);
    assert.equal(p.w.trust.numbers.length, 1);
    assert.ok(!p.w.log.some((x) => x.startsWith('answer')));
  });
});

describe('what the watch turns out to be', () => {
  test('one that is known, by its name: nothing is sent, said which, and one press to its own way', async () => {
    const p = page({ program: 'stock' });
    p.press('way', 'other');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('t-model'));
    assert.deepEqual([p.s.model, p.s.found], [OTHER.key, 'hk10promaxplus']);
    await p.clock.pass(MINUTE);
    assert.deepEqual(p.w.begun, []);
    p.press('swap');
    // What they agreed to was something else
    assert.deepEqual([p.s.name, p.s.way, p.f.watch, p.s.ticked], ['before', 'first', 'hk10promaxplus', false]);
    await p.clock.pass(MINUTE);
    assert.deepEqual(p.w.begun, []);
    assert.ok(await use(p, 'first'));
    assert.equal(p.w.program, 'janus');
  });

  test('one that is known, by the boot manager on it; also with JanusOS on it, where nothing begins without a press', async () => {
    const p = page({ program: 'jbm' });
    await helper(p);
    assert.deepEqual([p.s.name, p.s.found], ['t-model', 'hk10promaxplus']);
    p.press('swap');
    assert.deepEqual([p.s.name, p.s.way], ['before', 'first']);
    const q = page({ program: 'jbm', takenOver: true, installed: true });
    await helper(q);
    assert.equal(q.s.name, 't-model');
    q.press('swap');
    await q.clock.pass(MINUTE);
    assert.equal(q.s.name, 't-failed');
    assert.deepEqual(q.w.begun, []);
    const r = page({ program: 'janus', takenOver: true, installed: true });
    r.press('way', 'other');
    agree(r);
    r.press('choose');
    assert.ok(await r.until('t-model'));
    r.press('swap');
    assert.ok(await r.until('up-info', 5000));
  });

  test('one that is not, with a known one picked: offered the other way, by its name and by the boot manager', async () => {
    for (const watch of [OWN, HELPER]) {
      const p = page(watch, { model: 'hk10promaxplus' });
      p.press('way', 'first');
      agree(p);
      p.press('choose');
      assert.ok(await p.until('t-model'));
      assert.deepEqual([p.s.found, p.s.unknown], [null, true]);
      await p.clock.pass(MINUTE);
      assert.deepEqual(p.w.begun, []);
      p.press('unknown');
      assert.equal(p.f.watch, OTHER.key);
      // The boot manager is there already: nothing is sent, so there is nothing to agree to
      assert.deepEqual([p.s.name, p.s.way], [watch === OWN ? 'other-before' : 'other-backup', 'other']);
      await p.clock.pass(MINUTE);
      assert.deepEqual(p.w.begun, []);
      assert.ok(await use(p, 'other'), p.seen.join(' '));
      assert.deepEqual([p.w.program, p.backups.length], ['stock', 1]);
      assert.ok(harmless(p));
    }
  });
});

describe('a known watch with a flash chip of another kind', () => {
  const PLUS = { program: 'stock', backupOnly: true, nand: OWN.nand };
  // Up to where the page has nothing to install
  async function chip(more = {}) {
    const p = page({ ...PLUS, ...more }, { model: 'hk10promaxplus' });
    let last;
    p.place = async (m) => { last = m; return { open: async () => ({ keep: (x) => p.backups.push(x) }) }; };
    p.placed = () => last;
    assert.equal(await use(p, 'first', { minutes: 2 }), false);
    assert.deepEqual([p.s.name, p.s.way, p.s.step], ['t-chip', 'first', 3]);
    return p;
  }

  test('one press to back it up, and then the same choice', async () => {
    const p = await chip();
    p.press('chip');
    assert.ok(await p.until('other-choose'));
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.name, asked(p)], ['other-choose', false]);
    assert.ok(await use(p, 'other'));
    assert.deepEqual([p.w.program, p.backups.length, p.s.kept, p.placed(), p.f.watch], ['stock', 1, true, 'hk10promaxplus', 'hk10promaxplus']);
    assert.ok(harmless(p));
    assert.match(report(p.s.told, '1').text, /Watch: HK10 PRO MAX\+/);
  });

  test('or without a backup; or no place picked for one, and nothing begun', async () => {
    const p = await chip();
    p.press('putback');
    assert.ok(await use(p, 'other'));
    assert.deepEqual([p.w.program, p.backups.length], ['stock', 0]);
    const q = await chip();
    q.place = async () => null;
    q.press('chip');
    await q.clock.pass(MINUTE);
    assert.deepEqual([q.s.name, q.w.program], ['other-backup', 'jbm']);
  });

  test('one whose flash does not read', async () => {
    const p = await chip({ noBackup: true });
    p.press('putback');
    await p.clock.pass(1000);
    assert.deepEqual([p.s.name, p.s.why.reason], ['other-stuck', 'flash-unreadable']);
  });

  test('a watch JBM can write is none of these, nor one that is taken over', async () => {
    const p = page({ program: 'jbm' }, { model: 'hk10promaxplus' });
    p.press('way', 'first');
    agree(p);
    p.press('choose');
    assert.ok(await p.until('backup'));
    const q = page({ program: 'jbm', takenOver: true, backupOnly: true, model: 'hk10promaxplus' }, { model: 'hk10promaxplus' });
    q.press('way', 'up');
    q.press('choose');
    await q.clock.pass(MINUTE);
    assert.notEqual(q.s.name, 't-chip');
  });
});

describe('the page loaded again', () => {
  test('with the boot manager there: found without a number, and a backup begun only by a press', async () => {
    const p = page({ ...OWN, nand: LONG });
    p.press('way', 'other');
    assert.equal(await use(p, 'other', { minutes: 10, each: async (x, s) => s.name === 'other-run' && s.percent > 5 && x.reload(1000).then(() => { throw new Error('loaded'); }) }).catch((e) => e.message), 'loaded');
    assert.ok(await p.until('other-backup'));
    assert.equal(p.w.trust.numbers.length, 1);
    const read = p.w.log.filter((x) => x.startsWith('backup read')).length;
    await p.clock.pass(5 * MINUTE);
    assert.equal(p.w.log.filter((x) => x.startsWith('backup read')).length, read);
    assert.ok(await use(p, 'other'));
    // Its name is not asked again
    assert.equal(p.s.told.name, NAME);
  });

  test('as the watch goes back: they are asked whether it is there, and nothing connects', async () => {
    const p = page(HELPER);
    await helper(p);
    p.press('putback');
    assert.ok(await p.until('other-look'));
    await p.reload(1000);
    const { connects } = p.w;
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, p.w.connects], ['other-look', connects]);
    p.press('back');
    assert.equal(p.s.name, 'other-done');
  });
});

test('what we are told is of the kind of watch, and of nothing that is this one\'s', async () => {
  const p = page({ ...OWN, name: 'HK12 ULTRA4_A1B2' });
  assert.ok(await use(p, 'other'));
  const { text, link } = report(p.s.told, '0.0.1');
  assert.equal(text, `Watch: HK12 ULTRA4
Original system: HK12 ULTRA4, type 6300, version 3.03
Flash: ID 3c d1 d1
Flash layout: page 2048 + 64, 4 pages a block, 3 blocks
Boot manager: Janus Boot Manager 0.9.0
Page: 0.0.1
Backup: saved
Partitions: 
  secure_data 0x80000 0x20000
  upay_safety 0xa0000 0x20000
  sys 0xc0000 0x200000
  solution_code_Y 0x660000 0x389000`);
  const u = new URL(link);
  assert.equal(`${u.origin}${u.pathname}`, 'https://github.com/JanusOS-Project/JanusOS/issues/new');
  assert.equal(u.searchParams.get('title'), 'Another watch: HK12 ULTRA4');
  assert.equal(u.searchParams.get('body'), `\`\`\`\n${text}\n\`\`\`\n`);
});
