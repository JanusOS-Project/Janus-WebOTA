// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * lib/host.js in a phone's hands (phone.mjs): a program into the watch's RAM and an update, and what the phone is told
 * at the end, which has to be true, whatever goes wrong at whichever message.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { describe, test } from 'node:test';

import * as host from '../lib/host.js';
import { MSG, ERR, u16 } from '../lib/protocol.js';
import { OLD_PLACES, TAKEN_OVER } from '../lib/watches.js';
import { CASES, FILES, Phone, SAME, play } from './phone.mjs';
import { PACKAGES, ram } from './user.mjs';

const JANUS = { program: 'janus', installed: true, takenOver: true }, HELPER = { program: 'jbm', installed: true, takenOver: true };
const OTHER = { program: 'jbm', model: 'unknown', name: 'HK10 ULTRA3' };
const load = async (watch, file = 'janus', more = {}, own = {}) => {
  const p = new Phone(host, watch, own), r = await p.act('load-ram', file, more);
  assert.ok(r.back && r.quiet, r.short);
  assert.deepEqual(p.w.flash, []);
  return { ...r, p, w: p.w };
};
const is = (r, ok, why, now, more = {}) => assert.deepEqual([r.ok, r.why?.reason ?? null, r.now], [ok, why, now], `${r.short} | ${r.w?.log.join(' | ')} ${JSON.stringify(more)}`);
const stop = (when) => ({ at: (e, p) => { if (when(e)) p.stop(); } });

test('what a file is, before a watch is there', async () => {
  const h = { inflate: (b) => new Uint8Array(inflateRawSync(b)) };
  assert.deepEqual(await host.read(h, FILES.janus), { kind: 'ram', program: 'janus', version: '0.9.5-dev', model: 'hk10promaxplus', leavesFlash: false });
  assert.deepEqual(await host.read(h, FILES.own), { kind: 'ram', program: null, version: null, model: null, leavesFlash: null });
  assert.equal((await host.read(h, ram('JanusOS 0.9.5+ram'))).leavesFlash, true);
  assert.equal((await host.read(h, FILES.install)).kind, 'janus');
  await assert.rejects(host.read(h, new Uint8Array(2000)), { reason: 'not-a-zip' });
});

describe('a program into the RAM', () => {
  test('from JanusOS, by way of JBM, for one number; from JBM; and its version is what is told', async () => {
    const a = await load(JANUS);
    is(a, true, null, 'janus');
    assert.equal(a.version, '0.9.5-dev');
    assert.equal(a.short, 'connect number connect restart prepare send start result');
    assert.equal(a.sent, 24);
    assert.deepEqual(a.w.inRam, { program: 'JanusOS', version: '0.9.5-dev' });
    assert.equal(a.w.trust.numbers.length, 1);
    const b = await load(HELPER, 'jbm');
    is(b, true, null, 'jbm');
    assert.equal(b.version, '0.9.7-dev');
  });

  test('one that has no name of ours: sent whole and started is all there is to tell', async () => {
    const r = await load(HELPER, 'own', { agreed: true });
    is(r, true, null, null);
    assert.deepEqual([r.version, r.w.inRam, r.p.asked], [null, { program: null, version: null }, []]);
  });

  test('from one that runs from RAM itself; and one from when that did not go by another address', async () => {
    const r = await load({ ...JANUS, inRam: { program: 'JanusOS', version: '0.9.4' } });
    is(r, true, null, 'janus');
    assert.deepEqual([r.w.inRam.version, r.w.dev.id, r.p.asked], ['0.9.5-dev', 'fake-ram1', ['jbm', 'janus']]);
    is(await load({ ...JANUS, ram: 'before' }), true, null, 'janus');
    // It says what it was built for; JBM knows better, and then the user has to
    const elsewhere = { program: 'janus', model: 'unknown', inRam: { program: 'JanusOS', version: '0.9.4', model: 'hk10promaxplus' } };
    is(await load(elsewhere), false, 'fit-unknown', 'jbm');
    is(await load(elsewhere, 'janus', { agreed: true }), true, null, 'janus');
  });

  test('without the key nothing is proven, whatever answers, and nobody is asked', async () => {
    for (const watch of [{ ...HELPER, forgets: true }, { ...HELPER, forgets: true, ram: 'crashes' }, { ...HELPER, session: null }]) {
      const r = await load(watch);
      is(r, false, 'ram-silent', null);
      assert.ok((r.w.trust?.numbers.length ?? 1) === 1 && r.ms < 200000, r.ms);
      // With none at all it is not even looked for
      assert.deepEqual([...new Set(r.p.asked)], r.w.trust ? ['janus'] : []);
    }
    // Nor of a program from before the session that is met because JBM's last answer was lost
    const { w: { went } } = await load({ ...HELPER, session: null });
    for (const faults of [{ dropAtAnswer: went - 1 }, { dropAtAnswer: went }, { mute: went }]) {
      const r = await load({ ...HELPER, session: null, faults }), began = r.w.log.includes('a program in RAM');
      is(r, false, began ? 'ram-silent' : 'link-gone', began ? null : 'jbm', JSON.stringify(faults));
    }
    // Lost by the app itself, on the way back: which watch there is, nobody knows
    let gone = false, kept = null;
    const store = { get: async () => (gone ? null : kept), set: async (v) => { kept = v; }, delete: async () => { kept = null; } };
    const at = (e, p) => { if (e.what === 'send' && e.percent > 40) p.stop(); gone ||= e.what === 'return'; };
    const lost = await load(JANUS, 'janus', { at }, { store });
    is(lost, false, 'stopped', null);
    assert.equal(lost.w.trust.numbers.length, 1);
  });

  test('another watch near by that runs the same is told from this one, and left alone', async () => {
    for (const [watch, ok, why, now, version] of [[{}, true, null, 'janus', '0.9.5-dev'], [{ ram: 'crashes' }, false, 'other-version', 'janus', '0.9.0'],
      [{ ram: 'silent' }, false, 'ram-silent', null, null], [{ ram: 'crashes', broken: true }, false, 'other-version', 'jbm', '0.9.0']]) {
      for (const near of [SAME, { ...SAME, session: null }]) {
        const r = await load({ ...JANUS, ...watch, near });
        is(r, ok, why, now);
        assert.equal(r.version, version);
        const { log, said, trust } = r.p.near;
        assert.ok(log.includes('connected'));
        // One from before the session answers what it is
        const more = said.filter(([, hex]) => u16(Buffer.from(hex, 'hex'), 0) !== MSG.DEVICE_INFO);
        assert.deepEqual([more.length, trust?.numbers.length ?? 0, r.w.trust.numbers.length], [0, 0, 1]);
      }
    }
  });

  test('with a key of the phone\'s own nobody is asked anything', async () => {
    const raw = webcrypto.getRandomValues(new Uint8Array(32));
    // As lib/session.js takes K, from which nothing can be read out
    const key = await webcrypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    for (const good of [true, false]) {
      const p = new Phone(host, JANUS, { key: { key, seconds: 600 } });
      p.w.trust.key = Buffer.from(good ? raw : raw.map((x) => x ^ 1));
      const r = await p.act('load-ram', 'janus');
      is({ ...r, w: p.w }, true, null, 'janus');
      assert.equal(p.w.trust.numbers.length, good ? 0 : 1);
    }
  });

  test('JBM at its second address, and a watch that is back late', async () => {
    is(await load({ ...JANUS, moves: true }), true, null, 'janus');
    is(await load({ ...JANUS, moves: true, faults: { slow: { at: 2, ms: 30000 } } }), true, null, 'janus');
    const dark = await load({ ...JANUS, moves: true, dark: true });
    is(dark, false, 'not-back', null);
    assert.ok(dark.ms < 200000, dark.ms);
  });

  test('does not start, crashes, or is not heard: told as it is, and JanusOS runs again if it ran before', async () => {
    is(await load({ ...JANUS, ram: 'fails' }), false, 'watch-failed', 'janus');
    is(await load({ ...HELPER, ram: 'fails' }), false, 'watch-failed', 'jbm');
    const back = await load({ ...JANUS, ram: 'crashes' });
    is(back, false, 'other-version', 'janus');
    assert.equal(back.version, '0.9.0');
    is(await load({ ...JANUS, broken: true, ram: 'crashes' }), false, 'other-version', 'jbm');
    is(await load({ ...HELPER, installed: false, ram: 'crashes' }), false, 'other-version', 'jbm');
    // Also with JBM's last answer lost: not a link that went too early
    const { w: { went } } = await load(JANUS);
    is(await load({ ...JANUS, ram: 'crashes', faults: { mute: went - 3 } }), false, 'other-version', 'janus');
    const silent = await load({ ...JANUS, ram: 'silent' });
    is(silent, false, 'ram-silent', null);
    assert.ok(silent.ms < 200000, silent.ms);
  });

  test('nor is another watch taken for this one on the way back, or where JBM\'s last answer is lost', async () => {
    const left = (r) => assert.deepEqual([r.p.near.trust.numbers.length, r.p.near.said.length, r.w.trust.numbers.length], [0, 0, 1], r.short);
    const back = await load({ ...JANUS, near: SAME }, 'janus', stop((e) => e.what === 'send' && e.percent > 40));
    is(back, false, 'stopped', 'janus');
    assert.equal(back.version, '0.9.0');
    left(back);
    const { w: { went } } = await load(JANUS);
    let lost = 0;
    for (const faults of [5, 4, 3, 2, 1, 0].flatMap((i) => [{ dropAtAnswer: went - i }, { mute: went - i }])) {
      // It comes near just then
      const r = await load({ ...JANUS, near: HELPER, faults }, 'janus', { at: (e, p) => { p.near.reachable = e.what === 'start'; } });
      const began = r.w.log.includes('a program in RAM');
      if (began || faults.dropAtAnswer) is(r, began, began ? null : 'link-gone', 'janus', JSON.stringify(faults));
      left(r);
      if (r.p.near.log.includes('connected')) lost++;
    }
    assert.ok(lost > 1, lost);
    // Met when JBM is not waited for any more: it changes nothing
    const at = (e, p) => {
      p.near.reachable = false;
      if (e.what === 'start') p.realm.setTimeout(() => { p.near.reachable = true; }, 61500);
    };
    const late = await load({ ...JANUS, ram: 'silent', near: HELPER, faults: { mute: went - 3 } }, 'janus', { at });
    is(late, false, 'ram-silent', null);
    assert.ok(late.p.near.log.includes('connected'));
    // Its own firmware on it, it is not even asked
    const stock = await load({ ...JANUS, ram: 'silent', near: { program: 'stock' } });
    is(stock, false, 'ram-silent', null);
    assert.ok(stock.p.near.log.includes('connected') && !stock.p.near.came);
  });

  test('a file that is none for it: nothing is asked of the watch', async () => {
    for (const [file, why, watch = JANUS] of [['install', 'package-kind'], ['self', 'package-kind'], ['other', 'package-model'], ['unsaid', 'fit-unknown'], ['own', 'fit-unknown'],
      ['janus', 'fit-unknown', OTHER], ['janus', 'not-jbm', { program: 'stock' }]]) {
      const r = await load(watch, file);
      is(r, false, why, watch.program, file);
      assert.deepEqual([r.begun, r.p.asked], [false, []]);
    }
    is(await load(JANUS, new Uint8Array(3000)), false, 'not-a-zip', null);
  });

  test('for a model nobody knows, as the package says: the user\'s word, on whatever watch', async () => {
    const file = ram('JanusOS 0.9.5-dev', 'hk11');
    is(await load(JANUS, file), false, 'fit-unknown', 'janus');
    is(await load(JANUS, file, { agreed: true }), true, null, 'janus');
  });

  test('with the user\'s word that it was made for this watch: any watch but one it is known not to be for', async () => {
    for (const file of ['unsaid', 'own']) assert.equal((await load(JANUS, file, { agreed: true })).ok, true);
    for (const more of [{}, { backupOnly: true }, { noBackup: true }, { battery: 3, charging: false }]) {
      assert.equal((await load({ ...OTHER, ...more }, 'janus', { agreed: true })).ok, true, JSON.stringify(more));
    }
    is(await load(JANUS, 'other', { agreed: true }), false, 'package-model', 'janus');
  });

  test('a JBM that loads none: its own word on it, and JanusOS runs again', async () => {
    const a = await load({ ...HELPER, ramLoad: false });
    is(a, false, 'no-ram-load', 'jbm');
    assert.deepEqual([a.begun, a.why.version], [false, 'Janus Boot Manager 0.9.0']);
    const b = await load({ ...JANUS, ramLoad: false });
    is(b, false, 'no-ram-load', 'janus');
    assert.equal(b.begun, true);
  });
});

describe('stopped', () => {
  test('before the watch is there, at the number, while it restarts, half way; and past that not any more', async () => {
    is(await load(JANUS, 'janus', stop((e) => e.what === 'connect')), false, 'stopped', 'janus');
    const n = await load(JANUS, 'janus', stop((e) => e.t === 'number'));
    is(n, false, 'stopped', 'janus');
    assert.ok(n.ms < 2000);
    is(await load(JANUS, 'janus', stop((e) => e.what === 'restart')), false, 'stopped', 'janus');
    // The key gone, JBM asks: the question is taken back, and not shown any more
    const asks = await load({ ...JANUS, forgets: true }, 'janus', stop((e) => e.what === 'restart'));
    is(asks, false, 'stopped', 'jbm');
    assert.equal(asks.said.filter((e) => e.t === 'number').length, 1);
    for (const at of [1, 40, 95]) {
      const r = await load(JANUS, 'janus', stop((e) => e.what === 'send' && e.percent >= at));
      is(r, false, 'stopped', 'janus');
      // To its menu first, then given up
      assert.match(r.w.log.join('\n'), /answer 11 on 11\nabort\nanswer 6 on 11/);
    }
    is(await load(HELPER, 'janus', stop((e) => e.what === 'send')), false, 'stopped', 'jbm');
    // Only the look for it ends
    const last = await load(JANUS, 'janus', stop((e) => e.what === 'start'));
    is(last, false, 'ram-silent', null);
    assert.ok(last.w.inRam && last.ms < 60000, last.ms);
  });

  test('what can be stopped is told', async () => {
    for (const e of (await load(JANUS)).said) if (e.t === 'progress') assert.equal(e.stoppable, ['prepare', 'send'].includes(e.what), e.what);
  });
});

describe('the number', () => {
  test('refused, or nobody there: not asked again by itself, also not after a restart in the middle', async () => {
    for (const [user, why] of [['refuses', 'number-refused'], ['nothing', 'number-nobody']]) {
      const a = await load({ ...JANUS, session: { user } });
      is(a, false, why, 'janus');
      assert.equal(a.w.trust.numbers.length, 1);
      let n = 0;
      const b = await load({ ...JANUS, forgets: true, session: { user: () => (n++ ? user : 'allows') } });
      is(b, false, why, 'jbm');
      assert.deepEqual([b.w.trust.numbers.length, b.begun], [2, true]);
    }
    // Allowed, and the watch reset before it has said what it is, the key gone with it
    const c = await load({ ...JANUS, faults: { crashAt: 4 } });
    is(c, false, 'number-needed', 'janus');
    assert.deepEqual([c.w.trust.numbers.length, c.begun], [1, false]);
  });
});

describe('an update', () => {
  const update = async (watch, file, more) => {
    const p = new Phone(host, watch), r = await p.act('update', file ?? 'install', more);
    assert.ok(r.back && r.quiet, r.short);
    return { ...r, p, w: p.w };
  };
  const NEW = { ...JANUS, newVersion: '0.9.1' };

  test('from JanusOS, and from JBM where one before was cut short; its version is what is told', async () => {
    for (const watch of [NEW, { ...NEW, program: 'jbm' }, { ...NEW, moves: true }]) {
      const r = await update(watch);
      is(r, true, null, 'janus');
      assert.equal(r.version, '0.9.1');
      assert.equal(r.w.trust.numbers.length, 1);
    }
  });

  test('the key gone with each restart: the watch asks each time, and it comes to its end', async () => {
    const r = await update({ ...NEW, forgets: true });
    is(r, true, null, 'janus');
    assert.equal(r.w.trust.numbers.length, 3);
  });

  test('held against the list\'s release, and for the watch that the app has', async () => {
    const sha = [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', PACKAGES.install))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const release = (o, more) => ({ version: '0.9.1', models: { hk10promaxplus: { janus: { file: 'a.zip', size: PACKAGES.install.length, sha256: sha, ...o } } }, ...more });
    const watch = 'hk10promaxplus';
    // The boot manager there is 0.9.0
    is(await update(NEW, 'install', { release: release({}, { needs: { jbm: '0.9.0' } }), watch }), true, null, 'janus');
    const old = await update(NEW, 'install', { release: release({}, { needs: { jbm: '0.9.1' } }), watch });
    is(old, false, 'jbm-behind', 'janus');
    assert.deepEqual([old.why.needs, old.w.flash, old.w.begun], ['0.9.1', [], []]);
    is(await update(NEW, 'install', { release: release(), watch }), true, null, 'janus');
    is(await update(NEW, 'install', { release: release({ sha256: sha.replace(/^./, (x) => (x === '0' ? '1' : '0')) }), watch }), false, 'package-altered', null);
    const r = await update(NEW, 'install', { watch: 'hk10promax' });
    is(r, false, 'model-other', 'janus');
    assert.deepEqual([r.begun, r.w.flash], [false, []]);
  });

  test('not begun low or off the charger, or on a watch that was not taken over: and JanusOS runs again', async () => {
    is(await update({ ...NEW, battery: 20 }), false, 'battery-low', 'janus');
    // Whatever stands on JBM's menu anyway
    is(await update({ ...NEW, battery: 20, asked: true }), false, 'battery-low', 'janus');
    is(await update({ ...NEW, charging: false }), false, 'charger', 'janus');
    // The first install is none of its actions, whatever it is told
    for (const agreed of [undefined, true]) {
      const r = await update({ program: 'jbm' }, 'install', { agreed });
      is(r, false, 'not-agreed', 'jbm');
      assert.deepEqual(r.w.flash, []);
    }
  });

  test('stopped, or the link lost, at each message: true at its end, and JBM looked for while a package is half there', async () => {
    const { sent, w: { went } } = await update(NEW);
    let half = 0;
    const holds = (r, at) => {
      const { w } = r, what = `${at}: ${r.short} ${r.why?.reason} ${r.now} | ${w.log.join(' | ')}`;
      assert.ok(r.now === null || r.now === w.program, what);
      if (r.ok) assert.ok(w.program === 'janus' && w.janusVersion === '0.9.1', what);
      assert.ok(w.trust.numbers.length <= 1, what);
    };
    for (let i = 1; i <= sent; i++) {
      let p = null;
      const r = await update({ ...NEW, faults: { onWrite: (n) => { if (n === i) p.stop(); } } }, 'install', { at: (e, x) => { p = x; } });
      holds(r, `stop ${i}`);
    }
    for (let i = 1; i <= went; i++) {
      const r = await update({ ...NEW, faults: { dropAtAnswer: i } });
      holds(r, `lost ${i}`);
      if (!r.w.log.includes('JanusOS in') && r.said.some((e) => e.what === 'send')) {
        assert.deepEqual(r.p.asked.slice(0, 2), ['jbm', 'jbm'], `${i}: ${r.short}`);
        half++;
      }
    }
    assert.ok(half > 5, half);
  });

  test('through a JBM from before the session: not begun, wherever its slots are, and JanusOS runs again', async () => {
    for (const places of [TAKEN_OVER, OLD_PLACES]) {
      // That JBM hands no key on: a new JanusOS would ask for a second number before it says what it is
      for (const [before, program, now] of [[['jbm', 'janus'], 'janus', 'janus'], [['jbm'], 'janus', null], [['jbm'], 'jbm', 'jbm']]) {
        const r = await update({ ...NEW, places, before, program, version: '0.0.1-5d6e7f8' });
        is(r, false, 'jbm-behind', now, before);
        assert.deepEqual([r.why.version, r.w.program, r.w.flash, r.w.begun], ['Janus Boot Manager 0.0.1-5d6e7f8', program, [], []]);
      }
    }
    // JanusOS alone from before it: its JBM is new, and takes it
    is(await update({ ...NEW, places: OLD_PLACES, before: ['janus'] }), true, null, 'janus');
  });

  test('another version comes up, or none', async () => {
    is(await update({ ...JANUS, newVersion: '0.9.0' }), false, 'other-version', 'janus');
  });
});

/*
 * With something wrong at each message, in both directions: an end comes, it is told once, and it is true: which program
 * the watch is in, and whether the one that was sent runs. Nobody is asked twice, and nothing is written
 */
describe('whatever goes wrong', { concurrency: 4 }, () => {
  const FAULTS = {
    'link lost at message': (n) => ({ dropAtWrite: n }), 'link lost at message, away 20 s': (n) => ({ dropAtWrite: n, awayMs: 20000 }),
    'link lost at answer': (n) => ({ dropAtAnswer: n }), 'reset at message': (n) => ({ crashAt: n }), 'no answer': (n) => ({ mute: n }), 'an answer twice': (n) => ({ twice: n }),
    'an answer 2 s late': (n) => ({ late: { at: n, ms: 2000 } }),
  };
  const wrong = (r) => {
    const { w } = r, out = [], runs = w.inRam?.version === '0.9.5-dev';
    if (r.ok !== runs) out.push(`${r.ok ? '' : 'not '}ok, but ${runs ? 'it runs' : 'it does not run'}`);
    if (r.now !== null && r.now !== w.program) out.push(`in ${w.program}`);
    // A reset takes K along
    const numbers = r.said.filter((e) => e.t === 'number').length;
    if (numbers > (w.log.includes('crashed') ? 2 : 1)) out.push(`${numbers} numbers`);
    // The longest is a packet's answer, which may have to wait for a flash (sender.js)
    if (r.ms > 320000) out.push(`${r.ms} ms`);
    if (r.said.filter((e) => e.t === 'result').length !== 1) out.push('no end, or two');
    return out;
  };

  for (const [from, watch] of [['JanusOS', JANUS], ['JBM', HELPER], ['JanusOS, JBM at its second address', { ...JANUS, moves: true }]]) {
    test(`from ${from}`, async (t) => {
      const plain = await load(watch), bad = [], left = [];
      let n = 0;
      for (const [name, fault] of Object.entries(FAULTS)) {
        for (let i = 1; i <= (/answer/.test(name) ? plain.w.went : plain.sent) + 1; i++) {
          const r = await load({ ...watch, faults: fault(i) });
          n++;
          for (const x of wrong(r)) bad.push(`${name} ${i}: ${x}: ${r.why?.reason} ${r.now} | ${r.w.log.join(' | ')}`);
          // After a reset it does not know the phone any more, and nobody is asked again only for the way back
          if (r.begun && !r.ok && r.now !== watch.program && !/reset/.test(name)) left.push(`${name} ${i}: ${r.why.reason}, ${r.now}`);
        }
      }
      assert.deepEqual(bad, []);
      t.diagnostic(`${n} cases, ${left.length} not left as before: ${left.join('; ')}`);
      assert.ok(n > 130, n);
      assert.deepEqual(left, []);
    });
  }

  test('refused by the watch, each message with each code', async () => {
    for (const id of ['REBOOT', 'FILE_INIT', 'INIT_EXT', 'IMAGE_START', 'IMAGE_PACKET', 'IMAGE_END', 'TRANSMISSION_END']) {
      for (const code of Object.values(ERR).filter((x) => x)) {
        const r = await load({ ...JANUS, faults: { refuse: { id: MSG[id], code } } });
        assert.deepEqual(wrong(r), [], `${id} ${code}: ${r.why?.reason} ${r.now} | ${r.w.log.join(' | ')}`);
        if (!r.ok) assert.equal(r.now, 'janus', `${id} ${code}: ${r.why.reason}`);
      }
    }
  });

  test('stopped after each message', async () => {
    const plain = await load(JANUS);
    for (let i = 1; i <= plain.sent; i++) {
      const p = new Phone(host, { ...JANUS, faults: { onWrite: (n) => { if (n === i) p.stop(); } } });
      const r = await p.act('load-ram', 'janus');
      assert.ok(r.back && r.quiet);
      // With all of it there it is begun, and only not looked for
      const begun = r.why?.reason === 'ram-silent';
      assert.deepEqual([wrong({ ...r, ok: r.ok || begun, w: p.w }), p.w.flash], [[], []], `${i}: ${r.short} | ${p.w.log.join(' | ')}`);
      assert.equal(r.now, begun ? null : 'janus', `${i}: ${r.short}`);
      if (r.short.endsWith('return result')) assert.equal(r.why.reason, 'stopped');
    }
  });
});

test('the same in a world that has the language alone', async () => {
  const args = ['--no-warnings', '--experimental-vm-modules', new URL('phone.mjs', import.meta.url).pathname];
  const bare = JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 24 }));
  assert.deepEqual(Object.keys(bare), Object.keys(CASES));
  for (const [name, c] of Object.entries(CASES)) assert.deepEqual(bare[name], await play(host, c), name);
});
