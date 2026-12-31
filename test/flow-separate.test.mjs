// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM, the page's boot manager, and JanusOS updated apart: what the page says of each beside a JanusOS that tells which
 * JBM there is and beside one that does not, JBM first and never twice by itself, and what is said when its update did
 * not take. Whatever goes wrong at each message is flow-faults.test.mjs's.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG } from '../lib/protocol.js';
import { SCREEN } from '../lib/remote.js';
import { OLD_PLACES } from '../lib/watches.js';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { program, zip } from './user.mjs';

const MINUTE = 60000;
// The boot manager has a pre-release that nobody asked for; the newest JanusOS needs none newer than the first
const OLD = { version: '0.0.1', joint: true }, PRE = { version: '0.0.3', pre: true };
const LISTS = { jbm: [PRE, { version: '0.0.2', changes: { en: ['the boot manager'], zh: ['引导器'] } }, OLD], janusos: [{ version: '0.0.2', needs: { jbm: '0.0.1' } }, OLD] };
const files = firmware(LISTS);
// This JanusOS needs the newest boot manager
const strict = firmware({ ...LISTS, janusos: [{ version: '0.0.2', needs: { jbm: '0.0.2' } }, OLD] });

// info, 7 for a JanusOS that says which boot manager is beside it; has, that one's version, and runs, JanusOS's
const watch = (info, has, runs, more) => ({ program: 'janus', takenOver: true, installed: true, janusInfo: info, newInfo: 7, version: has, janusVersion: runs,
  selfVersion: '0.0.2', newVersion: null, trials: true, ...more });
const all = [];
const page = (w, o) => { const p = new FlowPage({ watch: w, files, ...o }); all.push(p.w); return p; };

const images = (w) => w.flash.map((x) => /^image (\d+)$/.exec(x)?.[1]).filter(Boolean).map(Number);
const helpers = (w) => images(w).filter((i) => i === IMG.JBM).length;
const JANUS = [IMG.HCPU, IMG.SYS_SPARSE], BOTH = [IMG.JBM, ...JANUS];
const screens = (p) => p.seen.filter((x, i) => x !== p.seen[i - 1]);

// Whatever a test is about: nothing began on too little charge, and no JanusOS before the boot manager was good for it
afterEach(() => { for (const w of all.splice(0)) assert.ok(w.begun.every((b) => b.charging && b.battery >= 50), JSON.stringify(w.begun)); });

async function connected(p) {
  p.press('way', 'up');
  p.press('choose');
  assert.ok(await p.until((s, f) => f.conn === 'on' && !s.busy && s.name !== 'compare', MINUTE), p.seen.join(' '));
  await p.clock.pass(100);
  return p.s;
}
const news = ({ name, has, version = null, helper: h }) => [name, has, version, h && [h.is, h.has, h.version]];

describe('what there is to update', () => {
  for (const [name, w, is] of [
    ['both are newer', watch(7, '0.0.1', '0.0.1'), ['up-info', '0.0.1', '0.0.2', ['newer', '0.0.1', '0.0.2']]],
    ['JanusOS alone', watch(7, '0.0.2', '0.0.1'), ['up-info', '0.0.1', '0.0.2', ['newest', '0.0.2', '0.0.2']]],
    ['the boot manager alone', watch(7, '0.0.1', '0.0.2'), ['up-helper', '0.0.2', null, ['newer', '0.0.1', '0.0.2']]],
    ['neither', watch(7, '0.0.2', '0.0.2'), ['up-latest', '0.0.2', '0.0.2', ['newest', '0.0.2', '0.0.2']]],
    ['JanusOS, and one that does not know its boot manager', watch(6, '0.0.1', '0.0.1'), ['up-info', '0.0.1', '0.0.2', ['unknown', null, '0.0.2']]],
    ['nobody knows of the boot manager', watch(6, '0.0.1', '0.0.2'), ['up-latest', '0.0.2', '0.0.2', ['unknown', null, '0.0.2']]],
    ['one that would say it, and does not know', watch(7, '0.0.1', '0.0.2', { tellsJbm: '' }), ['up-latest', '0.0.2', '0.0.2', ['unknown', null, '0.0.2']]],
    // Builds before a release are older than it; a pre-release is not offered, and one that is there is no news
    ['a build before the release', watch(7, '0.0.2-1a2b3c4', '0.0.2'), ['up-helper', '0.0.2', null, ['newer', '0.0.2-1a2b3c4', '0.0.2']]],
    ['a build after the release before', watch(7, '0.0.2-dirty', '0.0.2-dirty'), ['up-info', '0.0.2-dirty', '0.0.2', ['newer', '0.0.2-dirty', '0.0.2']]],
    ['the pre-release is there', watch(7, '0.0.3', '0.0.2'), ['up-latest', '0.0.2', '0.0.2', ['newest', '0.0.3', '0.0.2']]],
    ['a build before the next release', watch(7, '0.0.3-1a2b3c4', '0.0.2'), ['up-latest', '0.0.2', '0.0.2', ['newest', '0.0.3-1a2b3c4', '0.0.2']]],
  ]) {
    test(name, async () => {
      const p = page(w), s = await connected(p);
      assert.deepEqual(news(s), is);
      // And nothing by itself
      await p.clock.pass(5 * MINUTE);
      assert.deepEqual([p.s.name, p.w.flash, p.w.program, p.w.trust.numbers.length], [is[0], [], 'janus', 1]);
    });
  }

  test('each has its own changes', async () => {
    const p = page(watch(7, '0.0.1', '0.0.1')), s = await connected(p);
    assert.deepEqual([s.helper.changes.zh, s.choice.versions[0].changes.zh], [['引导器'], ['一', '二']]);
  });

  test('no boot manager but a pre-release: none is offered, and nothing said of it', async () => {
    const p = page(watch(7, '0.0.1', '0.0.2'), { files: firmware({ ...LISTS, jbm: [PRE] }) }), s = await connected(p);
    assert.deepEqual(news(s), ['up-latest', '0.0.2', '0.0.2', null]);
  });
});

// Nothing in the build stops a JanusOS whose boot manager is not released yet
describe('a newer JanusOS that nothing here can install', () => {
  const NEXT = { version: '0.0.3', needs: { jbm: '0.0.4' } }, held = firmware({ ...LISTS, janusos: [NEXT, ...LISTS.janusos] });

  test('it is said, and the newest that can be is offered, and goes in', async () => {
    const p = page(watch(7, '0.0.1', '0.0.1'), { files: held });
    await p.clock.settle();
    assert.deepEqual([p.s.none, p.s.choice.held, p.s.choice.picked], [false, '0.0.3', '0.0.2']);
    const s = await connected(p);
    // Not as the newest: there is a newer one
    assert.deepEqual([news(s), s.newest, s.choice.held], [['up-info', '0.0.1', '0.0.2', ['newer', '0.0.1', '0.0.2']], false, '0.0.3']);
    p.press('version', '0.0.3');
    assert.equal(p.s.version, '0.0.2');
    p.press('install');
    assert.ok(await p.until('up-done'), p.seen.join(' '));
    assert.deepEqual([images(p.w), p.w.janusVersion], [BOTH, '0.0.2']);
  });

  test('the watch has the newest that can be: not said to be the newest there is', async () => {
    for (const [has, name] of [['0.0.2', 'up-latest'], ['0.0.1', 'up-helper']]) {
      const s = await connected(page(watch(7, has, '0.0.2'), { files: held }));
      assert.deepEqual([s.name, s.has, s.choice.held], [name, '0.0.2', '0.0.3']);
      if (name === 'up-latest') assert.deepEqual([s.same, s.held, s.newer], [false, true, false]);
    }
    // Chosen, it is the one they chose
    const p = page(watch(7, '0.0.2', '0.0.2'), { files: held });
    await p.clock.settle();
    p.press('version', '0.0.2');
    const s = await connected(p);
    assert.deepEqual([s.name, s.same, s.held, s.choice.held], ['up-latest', true, false, '0.0.3']);
  });

  test('the watch has that one, or a newer one: nothing said of it', async () => {
    for (const runs of ['0.0.3', '0.0.4']) {
      const s = await connected(page(watch(7, '0.0.4', runs), { files: held }));
      assert.deepEqual([s.name, s.newer, s.held, s.choice.held], ['up-latest', true, false, null]);
    }
  });

  test('there is no other: nothing to begin with, and why, also for a watch that turns out to be that one', async () => {
    const p = page(watch(7, '0.0.1', '0.0.1'), { files: firmware({ ...LISTS, janusos: [NEXT] }) });
    await p.clock.settle();
    assert.deepEqual([p.s.none, p.s.choice.held, p.s.choice.versions], [true, '0.0.3', []]);
    p.press('way', 'up');
    assert.equal(p.s.name, 'start');
    const other = page(watch(7, '0.0.1', '0.0.1'), { files: firmware({ ...LISTS, janusos: [{ ...NEXT, watches: ['hk10promaxplus'] }, { version: '0.0.2', watches: ['hk10promax'] }] }) });
    await other.clock.settle();
    other.press('model', 'hk10promax');
    const s = await connected(other);
    assert.deepEqual([s.name, s.found, s.held, other.w.flash], ['t-model', null, '0.0.3', []]);
  });
});

describe('to the end', () => {
  for (const info of [6, 7]) {
    test(`both, from a JanusOS of version ${info}: one press, the boot manager first, each once`, async () => {
      const p = page(watch(info, '0.0.1', '0.0.1'));
      assert.ok(await use(p, 'up'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion], [BOTH, '0.0.2', '0.0.2']);
      assert.deepEqual([p.s.name, p.s.version, p.s.renewed, p.s.helper], ['up-done', '0.0.2', true, '0.0.2']);
      assert.deepEqual([p.w.trust.numbers.length, p.w.picked.length], [1, 1]);
      assert.ok(p.seen.includes('helper-up') && !p.seen.includes('t-failed') && !p.seen.includes('t-lost'), p.seen.join(' '));
    });

    test(`JanusOS alone, from version ${info}`, async () => {
      const p = page(watch(info, '0.0.2', '0.0.1'));
      assert.ok(await use(p, 'up'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.s.renewed, screens(p)], [JANUS, false, ['start', 'up-connect', 'compare', 'up-info', 'up-progress', 'up-done']]);
    });

    test(`met on its trial, JanusOS of version ${info}: nothing goes through it, and it is no lost link`, async () => {
      for (const press of ['install', 'renew']) {
        const p = page(watch(info, '0.0.1', press === 'install' ? '0.0.1' : '0.0.2', { adverts: true }));
        await connected(p);
        p.press(press);
        assert.ok(await p.until((s, f) => !!p.w.trial && f.conn === 'on' && f.view), p.seen.join(' '));
        assert.ok(await p.until((s) => ['up-done', 'helper-done'].includes(s.name)), p.seen.join(' '));
        assert.deepEqual([images(p.w), p.w.version, p.s.helper, p.seen.includes('t-lost')], [press === 'install' ? BOTH : [IMG.JBM], '0.0.2', '0.0.2', false], p.seen.join(' '));
      }
    });

    // As an update is, whichever it is they take
    test(`an older JanusOS, from version ${info}: the newest boot manager all the same`, async () => {
      const p = page(watch(info, '0.0.1', '0.0.2'));
      await connected(p);
      p.press('version', '0.0.1');
      assert.deepEqual([p.s.name, p.s.older, p.s.helper.is], ['up-info', true, info === 7 ? 'newer' : 'unknown']);
      p.press('install');
      assert.ok(await p.until('up-done'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion], [BOTH, '0.0.2', '0.0.1']);
    });

    test(`two devices, from version ${info}: JanusOS is where it was`, async () => {
      const p = page(watch(info, '0.0.1', '0.0.1', { moves: true }));
      assert.ok(await use(p, 'up'), p.seen.join(' '));
      // Picked as JanusOS, and as the boot manager; after its update nobody is asked, nor waits for it where it is not
      assert.deepEqual([images(p.w), p.w.picked.length, p.w.trust.numbers.length], [BOTH, 2, 1], p.seen.join(' '));
      assert.ok(p.clock.t < 3 * MINUTE, `${p.clock.t / 1000} s`);
    });
  }

  test('a repair: the newest boot manager first, and JanusOS once that is tried', async () => {
    for (const adverts of [false, true]) {
      const p = page(watch(6, '0.0.1', '0.0.1', { program: 'jbm', broken: true, adverts }));
      assert.ok(await use(p, 'fix'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.s.name, p.s.renewed, p.w.version], [BOTH, 'fix-done', true, '0.0.2']);
    }
  });

  test('a file of their own brings no boot manager along', async () => {
    for (const info of [6, 7]) {
      const p = page(watch(info, '0.0.1', '0.0.1'));
      await p.clock.settle();
      await p.press('file', zip([{ id: IMG.HCPU, data: program(9000, 'JanusOS 0.0.7') }]));
      assert.ok(p.s.own.file, p.s.own.why?.reason);
      assert.deepEqual((await connected(p)).helper, null);
      p.press('install');
      assert.ok(await p.until('up-done'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion], [[IMG.HCPU], '0.0.1', '0.0.7']);
    }
  });

  test('a watch in the middle of its first install, or whose boot manager has not taken it over: no update along', async () => {
    for (const more of [{ takenOver: true }, { takenOver: false }]) {
      const p = page(watch(6, '0.0.1', '0.0.1', { program: 'jbm', installed: false, ...more }));
      assert.ok(await use(p, more.takenOver ? 'fix' : 'first'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version], [JANUS, '0.0.1']);
    }
  });

  test('the same, and JanusOS needs a newer one: taken over it is updated, else nothing goes in and the page says why', async () => {
    const p = page(watch(6, '0.0.1', '0.0.1', { program: 'jbm', installed: false }), { files: strict });
    assert.ok(await use(p, 'fix'), p.seen.join(' '));
    assert.deepEqual(images(p.w), BOTH);
    const q = page(watch(6, '0.0.1', '0.0.1', { program: 'jbm', installed: false, takenOver: false }), { files: strict });
    assert.equal(await use(q, 'first', { minutes: 5, tries: 1 }), false);
    assert.deepEqual([q.s.name, q.s.why, q.w.flash, q.w.begun], ['t-failed', { reason: 'jbm-behind', version: 'Janus Boot Manager 0.0.1', needs: '0.0.2' }, [], []]);
    // The way out of it: the watch's own firmware back, which takes the newest
    q.press('putback');
    assert.ok(await q.until((s) => s.name === 'other-look' || s.name === 'other-done', MINUTE), q.seen.join(' '));
    assert.equal(q.w.program, 'stock');
  });
});

describe('the boot manager alone', () => {
  const look = async (w, o) => {
    const p = page(w, o);
    await connected(p);
    p.press('renew');
    return p;
  };

  for (const info of [6, 7]) {
    test(`a newer one, beside JanusOS of version ${info}: updated, JanusOS as it was and running again`, async () => {
      const p = await look(watch(info, '0.0.1', '0.0.2'));
      assert.ok(await p.until('helper-done'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion, p.w.program], [[IMG.JBM], '0.0.2', '0.0.2', 'janus']);
      assert.deepEqual([p.s.renewed, p.s.helper, p.s.version, p.f.conn], [true, '0.0.2', '0.0.2', 'off']);
      assert.ok(!p.seen.some((x) => ['t-failed', 't-lost', 't-again', 'up-progress'].includes(x)), p.seen.join(' '));
      // Seen in the boot manager itself, where JanusOS cannot say it: gone into once for the update, and once after it
      assert.equal(p.w.log.filter((x) => x === 'reboot 1').length, info === 7 ? 1 : 2);
      assert.deepEqual([p.w.trust.numbers.length, p.w.picked.length], [1, 1]);
    });
  }

  // Seen on the board: the JBM from before answers some milliseconds before it has its menu. What it is then, is updated right after
  for (const [info, tells, looks] of [[7, true, 1], [7, '', 2], [6, true, 2]]) {
    test(`JBM's menu comes a moment after its first answer, JanusOS ${info}${tells ? '' : ' that does not know'}: the new version is said`, async () => {
      const p = await look(watch(info, '0.0.1', '0.0.2', { menuMs: 300 }));
      assert.ok(await p.until('helper-up'), p.seen.join(' '));
      p.w.tellsJbm = tells;
      assert.ok(await p.until('helper-done'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.s.renewed, p.s.helper], [[IMG.JBM], '0.0.2', true, '0.0.2'], p.seen.join(' '));
      assert.equal(p.w.log.filter((x) => x === 'reboot 1').length, looks);
    });
  }

  test('its menu comes a moment after its first answer, and the new one does not get through its trial: that is said', async () => {
    const p = await look(watch(6, '0.0.1', '0.0.2', { menuMs: 300, failTrials: 1 }));
    assert.ok(await p.until((s) => ['t-failed', 'helper-done'].includes(s.name)), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.s.why?.reason, p.w.version], ['t-failed', 'jbm-stayed', '0.0.1'], p.seen.join(' '));
  });

  test('the newest already: looked at, said, and nothing sent', async () => {
    const p = await look(watch(6, '0.0.2', '0.0.2'));
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.deepEqual([p.s.renewed, p.s.helper, p.w.flash, p.w.program, p.w.log.filter((x) => x === 'reboot 1').length], [false, '0.0.2', [], 'janus', 1]);
    assert.deepEqual(screens(p).slice(-3), ['up-latest', 'helper-look', 'helper-done']);
  });

  test('one from before the session: updated, whatever its number', async () => {
    const p = await look(watch(6, '0.0.2', '0.0.2', { before: ['jbm'], places: OLD_PLACES, moves: true }));
    assert.ok(await use(p, 'up'), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.s.renewed, images(p.w), p.w.before], ['helper-done', true, [IMG.JBM], []], p.seen.join(' '));
  });

  test('two devices: the boot manager is picked, once where JanusOS tells which it is', async () => {
    for (const [info, picks] of [[7, 2], [6, 2]]) {
      const p = await look(watch(info, '0.0.1', '0.0.2', { moves: true }));
      assert.ok(await use(p, 'up'), p.seen.join(' '));
      assert.deepEqual([p.s.name, images(p.w), p.w.picked.length, p.w.trust.numbers.length], ['helper-done', [IMG.JBM], picks, 1], p.seen.join(' '));
    }
  });

  test('the package does not come: nothing is written, JanusOS can be started, and it goes on by a press', async () => {
    const less = { ...files }, name = 'jbm-0.0.2/jbm-hk10promaxplus-v0.0.2-update.zip';
    delete less[name];
    const p = await look(watch(6, '0.0.1', '0.0.2'), { files: less });
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.alone, p.s.starts, p.s.step, p.w.flash], ['download-failed', true, true, 2, []]);
    less[name] = files[name];
    p.press('again');
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.equal(p.s.renewed, true);
  });

  test('a version nobody can read: said, nothing sent, and JanusOS is started by a press', async () => {
    const p = await look(watch(6, 'dev', '0.0.2'));
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why, p.w.flash, p.w.program], [{ reason: 'jbm-unknown', version: 'Janus Boot Manager dev' }, [], 'jbm']);
    p.press('later');
    assert.ok(await p.until('start', MINUTE));
    await p.clock.pass(1000);
    assert.deepEqual([p.w.program, p.f.conn], ['janus', 'off']);
  });

  test('JanusOS says one that is older than the boot manager says it is: that is looked at once, and not again and again', async () => {
    const p = await look(watch(7, '0.0.2', '0.0.2', { tellsJbm: '0.0.1' }));
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.deepEqual([p.s.renewed, p.s.helper, p.w.flash, p.w.log.filter((x) => x === 'reboot 1').length], [false, '0.0.2', [], 1]);
  });

  test('too little charge: it waits, and goes on by itself', async () => {
    const p = await look(watch(7, '0.0.1', '0.0.2', { battery: 20 }));
    assert.ok(await p.until('t-battery'), p.seen.join(' '));
    assert.deepEqual([p.s.home, p.w.begun], [true, []]);
    p.w.setBattery(70, true);
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
  });

  test('JanusOS does not start any more by the boot manager\'s word: installed anew by a press', async () => {
    const p = page(watch(6, '0.0.2', '0.0.2'));
    await connected(p);
    p.w.broken = true;
    p.press('renew');
    assert.ok(await p.until('t-failed'), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.s.want, p.s.way], ['failed-trials', 'install', 'fix']);
    p.press('again');
    assert.ok(await p.until('fix-done'), p.seen.join(' '));
    assert.deepEqual(images(p.w), JANUS);
  });
});

describe('the update does not take, and the boot manager from before starts JanusOS again', () => {
  // On the way to a JanusOS, for the boot manager alone; and whether its own JanusOS tells which one it is
  for (const info of [6, 7]) {
    for (const [name, runs, press, done] of [['both', '0.0.1', 'install', 'up-done'], ['alone', '0.0.2', 'renew', 'helper-done']]) {
      test(`${name}, JanusOS of version ${info}: said, and sent once more by a press alone`, async () => {
        const p = page(watch(info, '0.0.1', runs, { failTrials: 1 }));
        await connected(p);
        p.press(press);
        assert.ok(await p.until('t-failed', 10 * MINUTE), p.seen.join(' '));
        assert.deepEqual([p.s.why, p.s.way, p.s.onward, helpers(p.w), p.w.version], [{ reason: 'jbm-stayed', version: 'Janus Boot Manager 0.0.1' }, 'up', press === 'install', 1, '0.0.1']);
        // JanusOS says it, else the boot manager is gone into for it
        assert.equal(p.w.program, info === 7 ? 'janus' : 'jbm');
        assert.deepEqual([p.s.runs, p.s.starts], [info === 7, info === 6]);
        await p.clock.pass(20 * MINUTE);
        assert.deepEqual([p.s.name, helpers(p.w), images(p.w)], ['t-failed', 1, [IMG.JBM]]);
        p.press('again');
        assert.ok(await use(p, 'up'), p.seen.join(' '));
        assert.deepEqual([p.s.name, p.s.renewed, helpers(p.w), p.w.version], [done, true, 2, '0.0.2']);
      });
    }

    test(`the old one does for JanusOS, version ${info}: gone on with by a press, and it is not sent again`, async () => {
      const p = page(watch(info, '0.0.1', '0.0.1', { failTrials: 1 }));
      await connected(p);
      p.press('install');
      assert.ok(await p.until('t-failed', 10 * MINUTE), p.seen.join(' '));
      p.press('onward');
      assert.ok(await p.until('up-done'), p.seen.join(' '));
      assert.deepEqual([images(p.w), p.w.version, p.w.janusVersion, p.s.renewed], [BOTH, '0.0.1', '0.0.2', false]);
    });

    test(`it does not do for JanusOS, version ${info}: no way on with it`, async () => {
      const p = page(watch(info, '0.0.1', '0.0.1', { failTrials: 1 }), { files: strict });
      await connected(p);
      p.press('install');
      assert.ok(await p.until('t-failed', 10 * MINUTE), p.seen.join(' '));
      assert.equal(p.s.onward, false);
      p.press('onward');
      await p.clock.pass(5 * MINUTE);
      assert.deepEqual([p.s.name, images(p.w)], ['t-failed', [IMG.JBM]]);
    });
  }

  test('JanusOS went in, and says that the boot manager is the old one after all: that is no success', async () => {
    const p = page(watch(6, '0.0.1', '0.0.1'));
    await connected(p);
    p.press('install');
    assert.ok(await p.until(() => p.w.log.includes('JanusOS in')), p.seen.join(' '));
    p.w.version = '0.0.1';
    assert.ok(await p.until((s) => ['t-failed', 'up-done'].includes(s.name)), p.seen.join(' '));
    assert.deepEqual([p.s.name, p.s.why?.reason, p.s.alone, p.s.runs, p.w.janusVersion], ['t-failed', 'jbm-stayed', true, true, '0.0.2']);
    p.press('again');
    assert.ok(await p.until('helper-done'), p.seen.join(' '));
    assert.deepEqual([p.w.version, helpers(p.w)], ['0.0.2', 2]);
  });

  test('gone on with the old one, and then a JanusOS that needs a newer one: said again, and nothing goes in', async () => {
    const p = page(watch(6, '0.0.1', '0.0.1', { failTrials: 1 }));
    await connected(p);
    p.press('install');
    assert.ok(await p.until('t-failed', 10 * MINUTE), p.seen.join(' '));
    const { needs } = p.flow.files;
    p.flow.files.needs = () => '0.0.2';
    p.press('onward');
    await p.clock.pass(5 * MINUTE);
    assert.deepEqual([p.s.name, p.s.why.reason, p.s.onward, images(p.w)], ['t-failed', 'jbm-stayed', false, [IMG.JBM]]);
    p.flow.files.needs = needs;
  });

  test('its last answer lost with the link, and the old one there: not sent again by itself', async () => {
    for (const press of ['install', 'renew']) {
      const p = page(watch(6, '0.0.1', press === 'install' ? '0.0.1' : '0.0.2', { failTrials: 1 }));
      await connected(p);
      p.press(press);
      // Every packet is there, and the link goes before the watch can say so
      assert.ok(await p.until(() => { const x = p.installer.progress(); return p.f.task === 'self-update' && x?.total && x.done >= x.total; }), p.seen.join(' '));
      p.w.dev.drop();
      p.w.tryNew();
      assert.ok(await p.until('t-failed', 10 * MINUTE), p.seen.join(' '));
      assert.deepEqual([p.s.why.reason, helpers(p.w)], ['jbm-stayed', 1]);
    }
  });
});

describe('the page loaded again', () => {
  // What the watch does as it goes, on the way of the boot manager alone
  const STEPS = { 'in JBM, before the update': (p) => p.w.program === 'jbm' && p.f.conn === 'on' && !p.w.flash.length, 'in the middle of it': (p) => p.w.v.screen === SCREEN.RECEIVING_SELF,
    'as the watch tries the new one': (p) => !!p.w.trial, 'back in JanusOS after it': (p) => p.w.log.includes('the new JBM confirmed') && p.w.program === 'janus' };
  for (const info of [6, 7]) {
    for (const [name, at] of Object.entries(STEPS)) {
      test(`${name}, JanusOS of version ${info}: nothing by itself, and to the end by a press`, async () => {
        const p = page(watch(info, '0.0.1', '0.0.2'));
        await connected(p);
        p.press('renew');
        const end = p.clock.t + 5 * MINUTE;
        while (!at(p) && p.clock.t < end) await p.clock.pass(20);
        assert.ok(at(p), p.seen.join(' '));
        // Twice, so that it is not known from the page before alone
        await p.reload(1000);
        await p.reload(1000);
        const n = p.w.flash.length;
        await p.clock.pass(5 * MINUTE);
        assert.equal(p.w.flash.length, n);
        // JanusOS is whole all the while: never said not to be installed
        if (p.w.program === 'jbm') assert.deepEqual([p.s.name, p.s.why.reason, p.s.want, p.s.way], ['t-failed', 'stopped', 'renew', 'up'], p.seen.join(' '));
        const over = p.w.version === '0.0.2';
        p.press('again');
        // JanusOS there with both the newest is an end as well
        assert.ok(await use(p, 'up', { minutes: 10, each: (q, s) => { if (s.name === 'up-latest') q.press('renew'); return s.name === 'up-latest'; } }), p.seen.join(' '));
        assert.deepEqual([p.s.name, p.w.version, helpers(p.w) <= (over ? 1 : 2), p.w.janusVersion, p.w.program], ['helper-done', '0.0.2', true, '0.0.2', 'janus'], p.seen.join(' '));
      });
    }
  }
});
