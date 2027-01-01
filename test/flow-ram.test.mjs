// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way of a program for the watch's RAM: from the boot manager and from JanusOS, on a watch the page knows and
 * on one it does not, whichever was picked; what is refused, and why; what runs, looked at at the end. And
 * whatever happens on it, nothing is ever written to the flash.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { IMG, MSG, u16 } from '../lib/protocol.js';
import { OTHER } from '../lib/watches.js';
import { texts } from '../page/texts.js';
import { view } from '../page/view.js';
import { RAM } from './cases.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { FlowPage, firmware, use } from './flow-page.mjs';
import { placeOf } from './new-page.mjs';
import { PACKAGES, ram, zip } from './user.mjs';

const MINUTE = 60000;
const FILE = RAM['load-ram'].goal.ram, HELPER_FILE = RAM['load-ram, a JBM'].goal.ram;
const JBM = { program: 'jbm', takenOver: true, installed: true }, JANUS = { ...JBM, program: 'janus' };
// One that somebody brings JBM to: it does not know the watch, and only reads its flash
const NEW = { program: 'jbm', model: 'unknown', backupOnly: true };

// Every watch of every test, and at its end what was written to them
const all = [];
const page = (watch, o) => { const p = new FlowPage({ watch, ...o }); all.push(p.w); return p; };
afterEach(() => { for (const w of all.splice(0)) assert.deepEqual([w.flash, w.log.filter((x) => / in$|^answer (5|7|128) /.test(x))], [[], []], w.log.join(' | ')); });

const picks = async (p, file = FILE, name = 'mine.zip') => { p.press('way', 'ram'); await p.press('program', file, name); };

// With the file as far as the watch, connected, and the number compared
async function connected(p, file) {
  await picks(p, file);
  p.press('run');
  p.press('choose');
  assert.ok(await p.until((s) => ['ram-load', 'ram-cannot', 'ram-model', 'ram-fit'].includes(s.name)), p.seen.join(' '));
}

describe('the way', () => {
  const SEEN = ['start', 'ram-file', 'ram-connect', 'compare', 'ram-load', 'ram-done'];

  test('from the boot manager and from JanusOS: a file, one number, and it runs', async () => {
    for (const [name, watch, more = []] of [['boot manager', JBM], ['JanusOS', JANUS], ['off its charger and nearly empty', { ...JANUS, charging: false, battery: 3 }],
      ['JanusOS as another device', { ...JANUS, moves: true }, ['t-again', 'ram-load']], ['a JanusOS in RAM', { ...JANUS, inRam: { program: 'JanusOS', version: '0.9.4' } }, ['t-again', 'ram-load']]]) {
      const p = page(watch);
      assert.ok(await use(p, 'ram', { file: FILE }), `${name}: ${p.seen.join(' ')}`);
      assert.deepEqual(p.seen, SEEN.toSpliced(5, 0, ...more), name);
      assert.deepEqual([p.w.inRam, p.w.trust.numbers.length, p.f.conn, p.flow.busy()], [{ program: 'JanusOS', version: '0.9.5' }, 1, 'off', false], name);
      assert.deepEqual([p.s.step, p.s.file.version, p.s.check, p.s.asks, p.s.home], [3, '0.9.5', null, true, true]);
      // Left alone: free for whoever wants it
      const { connects } = p.w;
      await p.clock.pass(20 * MINUTE);
      assert.deepEqual([p.s.name, p.w.connects, p.w.program], ['ram-done', connects, 'janus'], name);
    }
  });

  test('no package of a release is fetched for it, and a watch there is none for has it all the same', async () => {
    const all = firmware(), none = firmware([{ watches: ['hk11'] }]);
    for (const files of [all, none]) {
      const p = page(JBM, { files });
      await p.clock.settle();
      assert.equal(p.s.none, files === none);
      assert.ok(await use(p, 'ram', { file: FILE }), p.seen.join(' '));
      assert.deepEqual([...new Set(p.fetched)], ['index.json']);
    }
  });

  test('a program without a name of ours goes by its file, and is not asked what it is', async () => {
    const p = page(JBM);
    assert.ok(await use(p, 'ram', { file: ram('Blinky') }));
    assert.deepEqual([p.s.name, p.s.filename, p.s.file.program, p.s.asks], ['ram-done', 'mine.zip', null, false]);
    const { came } = p.w;
    p.press('check');
    await p.clock.pass(MINUTE);
    assert.equal(p.w.came, came);
  });

  test('the boot manager itself from RAM', async () => {
    const p = page(JANUS);
    assert.ok(await use(p, 'ram', { file: HELPER_FILE }));
    assert.deepEqual(p.w.inRam, { program: 'Janus Boot Manager', version: '0.9.7' });
  });

  test('its bar goes forwards only, and there is no way out but Stop until JBM has all of it', async () => {
    const plain = page(JANUS);
    await use(plain, 'ram', { file: FILE });
    for (const [leaves, faults, back] of [[false, {}], [true, {}], [false, {}, true], [false, { dropAtWrite: plain.w.came - 3 }]]) {
      const p = page({ ...JANUS, faults }), seen = [], show = p._show.bind(p);
      let pressing = false, goes = back;
      await picks(p);
      p.press('run');
      p.press('choose');
      p._show = () => {
        show();
        const { s } = p;
        // Begun again after a link that was lost, it is said to be
        if (s.name === 't-lost') seen.length = 0;
        if (s.name !== 'ram-load') return;
        seen.push(s);
        // The watch may ask for what it had already once more
        if (goes && s.percent > 50) {
          goes = false;
          p.installer._progress(1, p.installer.progress().total);
        }
        if (pressing || (s.home && !leaves)) return;
        pressing = true;
        p.press('start');
        pressing = false;
      };
      assert.ok(await p.until(leaves ? 'start' : 'ram-done'), p.seen.join(' '));
      const at = seen.map((s) => s.percent);
      assert.ok(!goes);
      assert.ok(at.every((x, i) => !i || x >= at[i - 1]) && at[0] === 0 && at.at(-1) === 99, at.join(' '));
      assert.ok((faults.dropAtWrite || seen.some((s) => s.restarts)) && seen.every((s) => !s.home || s.starts));
      // It runs all the same, and is left alone
      await p.clock.pass(10 * MINUTE);
      assert.deepEqual([p.s.name, p.f.conn, p.w.inRam?.version], [leaves ? 'start' : 'ram-done', 'off', '0.9.5']);
    }
  });
});

describe('a JanusOS that is made to be installed', () => {
  const words = (x) => (x == null || typeof x === 'boolean' ? '' : Array.isArray(x) ? x.map(words).join('') : typeof x === 'object' ? words(x.children) : String(x));
  const WARNS = { en: 'made to be installed, not to run from RAM', zh: '是安装用的版本，不是 RAM 版' }, STAYS = { en: /not changed|is changed|is back/, zh: /系统不变|都不动|回到手表上/ };
  // The way with a file, picked at the start for the other one: each screen in its order, whether it warns, and whether it says that all stays
  async function reads(name, watch = JANUS) {
    const p = page(watch), out = [], show = p._show.bind(p);
    p._show = () => {
      show();
      const { s } = p;
      // The last word of each: the file is read while its screen is there already
      if (out.at(-1)?.name === s.name) out.pop();
      const says = ['en', 'zh'].map((l) => { const w = words(view(s, texts(l)).content); return [w.includes(WARNS[l]), STAYS[l].test(w)]; });
      assert.deepEqual(says[0], says[1], s.name);
      out.push({ name: s.name, warns: says[0][0], stays: says[0][1] });
    };
    await p.press('file', ram(name), 'mine.zip');
    out.length = 0;
    p._show();
    await p.press('toram');
    p.press('run');
    p.press('choose');
    assert.ok(await p.until('ram-done'), p.seen.join(' '));
    assert.deepEqual([...new Set(out.map((x) => x.name))], ['start', 'ram-file', 'ram-connect', 'compare', 'ram-load', 'ram-done']);
    return { p, warns: out.filter((x) => x.warns).map((x) => x.name), stays: out.filter((x) => x.stays).map((x) => x.name) };
  }

  test('it is warned of with the file, in both languages, and nowhere to its end is all said to stay; it is loaded with no step more', async () => {
    const { p, warns, stays } = await reads('JanusOS 0.9.5');
    assert.deepEqual([warns, stays, p.w.inRam.version], [['start', 'ram-file'], [], '0.9.5']);
    // The next file is another one
    p.press('start');
    p.press('way', 'ram');
    assert.equal(p.s.changes, false);
  });

  test('a JanusOS for RAM, a boot manager and a program nobody knows: as ever', async () => {
    for (const name of ['JanusOS 0.9.5+ram', 'JanusOS 0.9.5-1a2b3c4+ramtrace', 'JanusOS 0.9.5+record', 'Janus Boot Manager 0.9.7', 'Blinky 1.0']) {
      const { warns, stays } = await reads(name);
      assert.deepEqual([warns, stays], [[], ['start', 'ram-file', 'ram-load', 'ram-done']], name);
    }
  });
});

describe('the file', () => {
  test('of any other kind is refused with what it is, and one to be installed goes there', async () => {
    const both = zip([{ id: IMG.RAM, data: new Uint8Array(4096) }, { id: IMG.HCPU, data: new Uint8Array(4096) }]);
    for (const [file, why, installs] of [[PACKAGES.install, { reason: 'package-kind', kind: 'janus' }, true], [PACKAGES['send-jbm'], { reason: 'package-kind', kind: 'stock' }, true],
      [PACKAGES['self-update'], { reason: 'package-kind', kind: 'jbm' }, false], [both, { reason: 'package-kind', kind: null }, false], [new Uint8Array(9), { reason: 'not-a-zip' }, false]]) {
      for (const model of ['hk10promaxplus', OTHER.key]) {
        const p = page(JBM, { model });
        await picks(p, file);
        assert.deepEqual([p.s.name, p.s.file, p.s.why, p.s.installs], ['ram-file', null, why, installs]);
        p.press('run');
        assert.equal(p.s.name, 'ram-file');
        await p.press('instead');
        // Another model is only backed up: JanusOS is for the one it names
        assert.equal(p.s.name, installs ? 'start' : 'ram-file');
        if (!installs) continue;
        assert.equal(p.s.own.file.kind, why.kind);
        assert.equal(p.s.model, why.kind === 'janus' ? 'hk10promaxplus' : model);
      }
    }
  });

  test('picked to be installed, it is offered this way; and it never stands in a release\'s place', async () => {
    for (const model of ['hk10promaxplus', OTHER.key]) {
      const p = page(JBM, { model });
      await p.press('file', FILE, 'mine.zip');
      assert.deepEqual([p.s.own.why, p.s.own.file, p.flow.files.own], [{ reason: 'package-kind', kind: 'ram', leavesFlash: false }, null, null]);
      await p.press('toram');
      assert.deepEqual([p.s.name, p.s.file.version, p.flow.files.own], ['ram-file', '0.9.5', null]);
      p.press('start');
      assert.deepEqual([p.s.name, p.s.own], ['start', { file: null, why: null }]);
      assert.equal(p.flow.load.file, null);
    }
  });

  test('another one in its place, before the watch is there and at its menu', async () => {
    const p = page(NEW);
    await picks(p, PACKAGES.install);
    await p.press('program', ram('JanusOS 0.9.6'));
    assert.deepEqual([p.s.file.version, p.s.why], ['0.9.6', null]);
    p.press('run');
    p.press('choose');
    assert.ok(await p.until('ram-fit'));
    p.press('agree', true);
    p.press('refile');
    assert.deepEqual([p.s.name, p.s.file.version], ['ram-file', '0.9.6']);
    // Said of the one before
    await p.press('program', FILE);
    p.press('run');
    assert.deepEqual([p.s.name, p.s.ticked, p.w.inRam], ['ram-fit', false, null]);
  });
});

describe('made for this watch', () => {
  const file = (model) => ram('JanusOS 0.9.5', model), said = (watch, model) => ({ ...watch, model });

  test('by the package\'s word and the watch\'s own, whichever was picked: known and another, refused; both the same, no question; else a tick', async () => {
    const KNOWN = ['hk10promax', 'hk10promaxplus'];
    for (const base of [JBM, JANUS]) {
      for (const is of [...KNOWN, 'unknown', 'hk11']) {
        for (const made of [...KNOWN, 'hk11', null]) {
          for (const model of [...KNOWN, OTHER.key]) {
            const p = page(said(base, is), { model }), what = `${base.program} on ${is}, made for ${made}, ${model} picked`;
            await connected(p, file(made));
            const want = made === is && KNOWN.includes(is) ? 'ram-load' : KNOWN.includes(made) && KNOWN.includes(is) ? 'ram-model' : 'ram-fit';
            assert.equal(p.s.name, want, what);
            const sent = () => p.w.said.some((x) => ![MSG.DEVICE_INFO, MSG.VIEW_GET].includes(u16(Buffer.from(x[1], 'hex'), 0)));
            if (want !== 'ram-load') {
              await p.clock.pass(MINUTE);
              assert.deepEqual([p.s.name, p.w.program, sent(), p.flow.busy()], [want, base.program, false, false], what);
              assert.equal(p.s.is, KNOWN.includes(is) ? is : null);
              // Nothing without the tick
              p.press('go');
              await p.clock.pass(MINUTE);
              assert.deepEqual([p.s.name, sent()], [want, false], what);
            }
            if (want === 'ram-fit') {
              p.press('agree', true);
              p.press('go');
              assert.equal(p.s.name, 'ram-load', what);
            }
            if (want === 'ram-model') {
              // Nor is it theirs to say here
              p.press('agree', true);
              p.press('go');
              await p.clock.pass(MINUTE);
              assert.deepEqual([p.s.name, sent()], [want, false], what);
              continue;
            }
            assert.ok(await p.until('ram-done'), `${what}: ${p.seen.join(' ')}`);
          }
        }
      }
    }
  });

  test('the tick is for the watch that is there: another one picked, it is asked anew; the same one again, it is not', async () => {
    const p = page(NEW);
    await connected(p, FILE);
    p.press('agree', true);
    p.w.lose();
    assert.ok(await p.until((s) => s.name === 't-lost' && s.idle));
    assert.ok(await p.until('ram-fit', MINUTE), p.seen.join(' '));
    assert.equal(p.s.ticked, true);
    p.press('another');
    assert.ok(await p.until('ram-connect'));
    await p.clock.pass(3000);
    assert.equal(p.f.conn, 'off');
    p.press('choose');
    assert.ok(await p.until('ram-fit'), p.seen.join(' '));
    assert.equal(p.s.ticked, false);
    p.press('go');
    assert.equal(p.s.name, 'ram-fit');
  });

  test('refused on one watch, it is loaded into the next, with nothing left of the refusal', async () => {
    const p = page(said(JBM, 'hk10promax'));
    await connected(p, file('hk10promaxplus'));
    assert.equal(p.s.name, 'ram-model');
    p.press('another');
    assert.ok(await p.until('ram-connect'));
    p.w.model = 'hk10promaxplus';
    const { length } = p.seen;
    p.press('choose');
    assert.ok(await p.until('ram-done'), p.seen.join(' '));
    assert.deepEqual(p.seen.slice(length), ['compare', 'ram-load', 'ram-done']);
  });

  test('at the file the link is left alone, however it goes', async () => {
    const p = page(NEW);
    await connected(p, FILE);
    p.press('refile');
    const { connects } = p.w;
    p.w.lose();
    await p.clock.pass(10 * MINUTE);
    assert.deepEqual([p.s.name, p.f.conn, p.w.connects], ['ram-file', 'off', connects]);
    p.press('run');
    assert.equal(p.s.name, 'ram-connect');
  });

  test('a watch that does not say which it is: tried again by itself, and then said', async () => {
    const p = page({ ...JBM, model: '' });
    await picks(p);
    p.press('run');
    p.press('choose');
    assert.ok(await p.until('t-failed', 5 * MINUTE), p.seen.join(' '));
    assert.deepEqual([p.s.why.reason, p.w.begun.length], ['no-answer', 0]);
  });

  test('a link lost under it keeps the tick, connected to again by itself; picked by hand, it may be another watch', async () => {
    const plain = page(NEW);
    await use(plain, 'ram', { file: FILE });
    for (const away of [1500, 20 * MINUTE]) {
      const p = page({ ...NEW, faults: { dropAtWrite: plain.w.came - 3, awayMs: away } });
      await connected(p, FILE);
      p.press('agree', true);
      p.press('go');
      assert.ok(await p.until('t-lost'));
      assert.deepEqual([p.s.then, p.s.idle], ['ram', false]);
      if (away > MINUTE) {
        assert.ok(await p.until('t-again', 20 * MINUTE), p.seen.join(' '));
        p.w.reachable = true;
        p.press('choose');
        assert.ok(await p.until('ram-fit'), p.seen.join(' '));
        assert.equal(p.s.ticked, false);
      } else {
        assert.ok(await p.until('ram-done'), p.seen.join(' '));
      }
    }
  });
});

describe('a watch that cannot', () => {
  test('with its own firmware: said, and which of the ways brings the boot manager; nothing is sent', async () => {
    // One that nothing is released for gets its boot manager as one that is not known does
    const ULTRA3 = { program: 'stock', model: 'hk10ultra3' }, without = firmware([{ watches: ['hk10promaxplus'] }]);
    for (const [watch, known, files] of [[{ program: 'stock' }, true], [{ program: 'stock', model: 'hk10promax' }, true, without], [{ program: 'stock', model: 'unknown', name: 'HK12 ULTRA4' }, false],
      [ULTRA3, true], [ULTRA3, false, without]]) {
      for (const model of ['hk10promaxplus', OTHER.key]) {
        const p = page(watch, { model, files });
        await connected(p, FILE);
        assert.deepEqual([p.s.name, p.s.known, p.s.step, p.s.alert, p.w.came], ['ram-cannot', known, 1, true, 0]);
        p.press('agree', true);
        p.press('go');
        await p.clock.pass(MINUTE);
        assert.deepEqual([p.s.name, p.w.came], ['ram-cannot', 0]);
        // Let go by itself, it is not looked for again
        const { connects } = p.w;
        p.w.lose();
        await p.clock.pass(10 * MINUTE);
        assert.deepEqual([p.s.name, p.w.connects], ['ram-connect', connects]);
      }
    }
  });

  test('with a boot manager built without it: its version, and nothing sent; from JanusOS, that is started again', async () => {
    for (const watch of [JBM, JANUS, { ...NEW }]) {
      const p = page({ ...watch, ramLoad: false });
      await connected(p, FILE);
      if (watch === JANUS) assert.ok(await p.until('ram-cannot'), p.seen.join(' '));
      assert.deepEqual([p.s.name, p.s.version, p.s.known, !!p.s.starts, p.w.begun.length], ['ram-cannot', '0.9.0', undefined, watch !== NEW && watch.installed === true, 0]);
      if (!p.s.starts) continue;
      p.press('later');
      assert.ok(await p.until('start'));
      await p.clock.pass(5000);
      assert.deepEqual([p.w.program, p.w.inRam, p.f.conn], ['janus', null, 'off']);
    }
  });

  test('the program does not start: the watch\'s word on it, and the same again or another file', async () => {
    const p = page({ ...JANUS, ram: 'fails' });
    await connected(p, FILE);
    assert.ok(await p.until('t-failed'));
    assert.deepEqual([p.s.why.reason, p.s.why.at, p.s.step, p.s.want], ['watch-failed', 'ram', 2, 'ram']);
    const { length } = p.w.begun;
    await p.clock.pass(10 * MINUTE);
    assert.equal(p.w.begun.length, length);
    p.w.ram = undefined;
    p.press('again');
    assert.ok(await p.until('ram-done'), p.seen.join(' '));
    const q = page({ ...JBM, ram: 'fails' });
    await connected(q, FILE);
    assert.ok(await q.until('t-failed'));
    q.press('refile');
    assert.equal(q.s.name, 'ram-file');
  });
});

describe('stopped', () => {
  test('until it has stopped the file stays what it was; then the same goes on with what was said of it, another one does not', async () => {
    for (const file of [null, ram('JanusOS 0.9.6')]) {
      const p = page(NEW);
      await connected(p, FILE);
      p.press('agree', true);
      p.press('go');
      assert.ok(await p.until((s) => s.name === 'ram-load' && s.percent > 0));
      await p.press('program', ram('JanusOS 0.9.7'), 'other.zip');
      p.press('refile');
      assert.deepEqual([p.s.name, p.s.filename, p.s.file.version], ['ram-load', 'mine.zip', '0.9.5']);
      p.press('halt');
      assert.ok(await p.until('ram-file'));
      if (file) await p.press('program', file);
      p.press('run');
      if (file) {
        await p.clock.pass(MINUTE);
        assert.deepEqual([p.s.name, p.s.ticked, p.w.inRam], ['ram-fit', false, null]);
      } else {
        assert.ok(await p.until('ram-done'), p.seen.join(' '));
      }
    }
  });

  test('at each message: the watch is at its menu, and the file still there', async () => {
    const plain = page(JANUS);
    await use(plain, 'ram', { file: FILE });
    let stopped = 0;
    for (let n = 1; n <= plain.w.came; n++) {
      const p = page(JANUS), at = p.clock.realm();
      p.w.faults.onWrite = (i) => { if (i === n) at.setTimeout(() => p.press('halt'), 0); };
      await connected(p, FILE);
      assert.ok(await p.until((s) => ['ram-file', 'ram-done'].includes(s.name)), `${n}: ${p.seen.join(' ')}`);
      if (p.s.name === 'ram-done') continue;
      stopped++;
      await p.clock.pass(MINUTE);
      assert.deepEqual([p.s.name, p.s.file.version, p.f.conn, p.w.program, p.w.v.screen, p.w.inRam], ['ram-file', '0.9.5', 'on', 'jbm', 11, null], n);
      p.press('run');
      assert.ok(await p.until('ram-done'), `${n}: ${p.seen.join(' ')}`);
      assert.equal(p.w.trust.numbers.length, 1);
    }
    assert.ok(stopped > 8, stopped);
  });
});

describe('what runs, looked at at the end', () => {
  // At the end of the way, with another watch near by; the chooser gives what is picked
  async function ends(watch, near, file = FILE) {
    const p = page(watch), other = p.other = new Watch({ session: {}, ...JANUS, janusVersion: '0.9.5', ...near, clock: p.clock.realm() }), theirs = radio(other);
    all.push(other);
    const mine = p.radio.bluetooth.requestDevice;
    p.from = 'ours';
    p.radio.bluetooth.requestDevice = (o) => (p.from === 'ours' ? mine(o) : p.from === 'none' ? Promise.reject(Object.assign(new Error(), { name: 'NotFoundError' })) : theirs.bluetooth.requestDevice(o));
    assert.ok(await use(p, 'ram', { file }), p.seen.join(' '));
    await p.clock.pass(3000);
    p.look = async (from) => {
      p.from = from;
      p.press('check');
      assert.deepEqual([p.s.busy, p.s.asks], [true, true]);
      assert.ok(await p.clock.until(() => !p.s.busy, MINUTE));
      await p.clock.pass(2000);
      assert.equal(p.f.conn, 'off');
      return p.s;
    };
    return p;
  }
  const key = (p) => placeOf(p.storage).value;

  test('ours: its version, and it is let go for good', async () => {
    for (const watch of [JBM, JANUS, { ...JANUS, ram: 'before' }]) {
      const p = await ends(watch);
      const s = await p.look('ours');
      assert.deepEqual([s.name, s.check, s.asks], ['ram-done', { version: 'JanusOS 0.9.5', ended: false }, false]);
      assert.deepEqual([key(p), p.w.trust.numbers.length, p.installer.asksOnly], [null, 1, false]);
      assert.ok(!p.seen.slice(p.seen.indexOf('ram-done')).includes('compare'));
    }
  });

  test('another watch that runs the same answers first: a different one, no number, the key kept, and then ours', async () => {
    const p = await ends(JANUS);
    for (let i = 0; i < 2; i++) {
      const s = await p.look('other');
      assert.deepEqual([s.check, s.asks, !!key(p), p.other.trust.numbers.length], [{ another: true }, true, true, 0]);
    }
    assert.equal((await p.look('ours')).check.version, 'JanusOS 0.9.5');
    assert.deepEqual([p.w.trust.numbers.length, p.other.trust.numbers.length], [1, 0]);
  });

  test('nothing picked, or not to be connected to: asked again as they like', async () => {
    const p = await ends(JANUS);
    assert.deepEqual([(await p.look('none')).check, p.s.asks], [null, true]);
    p.w.reachable = false;
    p.radio.bluetooth.requestDevice = async () => p.w.dev;
    assert.deepEqual([(await p.look('ours')).check, p.s.asks], [{ failed: true }, true]);
    p.w.reachable = true;
    assert.equal((await p.look('ours')).check.version, 'JanusOS 0.9.5');
  });

  test('back at what is installed: that the program runs no more, with what does', async () => {
    const p = await ends({ ...JANUS, ram: 'crashes', janusVersion: '0.9.1' });
    assert.deepEqual((await p.look('ours')).check, { version: 'JanusOS 0.9.1', ended: true });
  });

  test('the key too old to tell: no offer any more, and pressed all the same nothing goes', async () => {
    const p = await ends(JANUS);
    await p.clock.pass(9 * MINUTE);
    assert.equal(p.s.asks, true);
    await p.clock.pass(MINUTE);
    assert.equal(p.s.asks, false);
    const { connects } = p.w;
    p.press('check');
    await p.clock.pass(MINUTE);
    assert.equal(p.w.connects, connects);
  });

  test('left while it connects: let go, and nothing of it stays', async () => {
    const p = await ends(JANUS);
    p.w.faults.slow = { at: p.w.connects + 1, ms: 5000 };
    p.press('check');
    await p.clock.pass(1000);
    p.press('start');
    assert.equal(p.s.name, 'start');
    await p.clock.pass(MINUTE);
    assert.deepEqual([p.s.name, p.f.conn, key(p), p.installer.asksOnly], ['start', 'off', null, false]);
    // The next way is one as any other
    p.w.faults = {};
    assert.ok(await use(p, 'ram', { file: FILE }), p.seen.join(' '));
  });

  test('known by JBM\'s last answer lost: it is there again and has said so', async () => {
    const plain = page({ ...JBM, ram: 'before' });
    await use(plain, 'ram', { file: FILE });
    const p = page({ ...JBM, ram: 'before', faults: { mute: plain.w.went } });
    assert.ok(await use(p, 'ram', { file: FILE }));
    assert.deepEqual([p.s.check?.version, p.s.asks], ['JanusOS 0.9.5', false]);
    await p.clock.pass(3000);
    assert.deepEqual([p.f.conn, key(p)], ['off', null]);
  });
});

describe('loaded again', () => {
  test('the page has no file any more, and sends nothing until there is one and a press', async () => {
    for (const [watch, when] of [[JANUS, 'ram-load'], [NEW, 'ram-fit']]) {
      const p = page(watch);
      await connected(p, FILE);
      assert.equal(p.s.name, when);
      await p.reload(1000);
      await p.clock.pass(MINUTE);
      const { came } = p.w;
      assert.deepEqual([p.s.name, p.s.file, p.s.way, p.flow.busy()], ['ram-file', null, 'ram', false]);
      await p.clock.pass(5 * MINUTE);
      assert.equal(p.w.came, came);
      assert.ok(await use(p, 'ram', { file: FILE }), p.seen.join(' '));
      assert.equal(p.w.trust.numbers.length, 1);
    }
  });

  test('at its end it is the start', async () => {
    const p = page(JBM);
    await use(p, 'ram', { file: FILE });
    await p.reload(1000);
    assert.equal(p.s.name, 'start');
  });
});
