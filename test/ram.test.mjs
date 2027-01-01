// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A program run from the watch's RAM, by install.js and connect.js. From JBM's menu it is what JanusOS's own page
 * does: the watch is sent the same bytes at the same millisecond until the program runs, whatever goes wrong. What
 * runs then is sent nothing, where that page asks it a few things. From JanusOS, which that page leaves to the user, it
 * goes by way of JBM. And whoever wants to see from the page what runs has the watch prove which one it is.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MSG, fragments, message, u16 } from '../lib/protocol.js';
import { RAM, all, resets } from './cases.mjs';
import { Clock } from './clock.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { NewPage, placeOf } from './new-page.mjs';
import { OriginalPage, Storage, asThen } from './original-page.mjs';
import { go } from './user.mjs';

const original = async (o) => {
  try {
    return await go((x) => OriginalPage.load(x), asThen(o));
  } finally {
    OriginalPage.restore();
  }
};
const id = ([, , hex]) => { const b = Buffer.from(hex, 'hex'); return b[0] === 1 && b.length >= 6 ? u16(b, 4) : null; };
// All that went until JBM had the program, and what went over the links after that one
function parts(r) {
  const end = r.wire.findLastIndex((x) => id(x) === MSG.TRANSMISSION_END);
  return r.runs ? [r.wire.slice(0, end + 1), r.wire.filter(([, link]) => link > r.wire[end][1])] : [r.wire, []];
}

/*
 * Not the same on purpose: with the link lost at JBM's last answer, this one looks whether the program runs, and
 * lets the watch go if not. Lost before that, JBM is looked for for a minute, as in any other package, and not for two. A
 * package again at once, as in compare.mjs (aside). And it goes by the watch that is there, not by the one picked
 */
const OTHERWISE = [/link lost at (message 15|answer 14)(?!\d)/, /lost at message \d+, away 70 s$/, /damaged, again at once/, /the watch says it is "hk10(promax|ultra3)"$/, /the other model picked$/];

const LAST = /: (link lost at message 15|link lost at answer 14|answer 1[45] |each answer after )/;

describe('against the original', () => {
  for (const [way, o] of Object.entries(RAM)) {
    test(way, async (t) => {
      const plain = await original(o), different = [], models = [], more = [], seen = { cases: 0, ends: 0, alone: 0 };
      assert.ok(plain.ok, plain.log.join(' | '));
      for (const [name, x] of all(way, plain)) {
        const a = await original(x), b = await go((y) => NewPage.load(y), x), s = await go((y) => NewPage.load(y, { strict: true }), x);
        seen.cases++;
        if (a.ok) seen.ends++;
        assert.deepEqual([a.flash, b.flash, s.flash], [[], [], []], name);
        if (/"hk10(promax|ultra3)"|model picked/.test(name)) models.push([!!a.runs, !!b.runs, !!s.runs]);
        const [before] = parts(a), [mine, then] = parts(b);
        if (JSON.stringify([before, a.runs]) !== JSON.stringify([mine, b.runs])) {
          // As after any restart: a link that goes before the watch has said what it is is connected to again by itself
          if (b.runs && a.runs && b.presses.length < a.presses.length) seen.alone++;
          else different.push(name);
        }
        // Loaded anew meanwhile, a page does not know that there is only one thing to ask
        if (!x.reloadAt && then.some((y) => id(y) !== MSG.DEVICE_INFO)) more.push([name, ...new Set(then.map(id))]);
        // The checks close nothing here: the package is for this watch, as it says itself
        if ((x.watch.model ?? 'hk10promaxplus') === 'hk10promaxplus' && JSON.stringify(b) !== JSON.stringify(s)) different.push(`${name}, with the checks`);
      }
      t.diagnostic(JSON.stringify(seen));
      assert.deepEqual(different.filter((x) => !OTHERWISE.some((y) => y.test(x))), []);
      assert.ok(different.length < 26, different.length);
      // With its last answer lost it may still be JBM that is there: that is asked for its screen
      for (const [name, ...ids] of more) {
        assert.match(name, LAST);
        assert.deepEqual(ids.filter((x) => ![MSG.DEVICE_INFO, MSG.VIEW_GET, MSG.SHELL_RUN].includes(x)), [], name);
      }
      assert.deepEqual(models, [[true, false, false], [true, false, false], [false, true, true]]);
      assert.ok(seen.cases > 300 && seen.ends > seen.cases * 0.9, JSON.stringify(seen));
    });
  }
});

describe('from JanusOS too, at a watch that has the session', () => {
  const JANUS = { program: 'janus', takenOver: true, installed: true, session: {} };
  const load = (o) => NewPage.load(o, { asks: false, strict: true, secure: true, agreed: false });

  test('by way of JBM, for one number, and nothing written, whatever goes wrong', async (t) => {
    let n = 0;
    const not = [];
    for (const more of [{}, { moves: true }]) {
      const o = { ...RAM['load-ram'], watch: { ...JANUS, ...more } }, plain = await go(load, o);
      assert.ok(plain.ok, plain.log.join(' | '));
      assert.deepEqual([plain.numbers.length, plain.facts.ended, plain.runs], [1, null, { program: 'JanusOS', version: '0.9.5' }]);
      const cases = [...all('load-ram', plain), ...resets('load-ram', plain)];
      for (const [name, x] of cases) {
        // Another watch, and one whose answer to what it is takes longer than anybody waits
        if (/says it is|other model|after 4000 ms/.test(name)) continue;
        const r = await go(load, { ...x, watch: { ...x.watch, ...o.watch, faults: x.watch.faults } });
        n++;
        assert.deepEqual(r.flash, [], name);
        if (!r.ok) not.push(name);
      }
    }
    t.diagnostic(`${n} cases, ${not.length} not to the end: ${not.join('; ')}`);
    assert.ok(n > 600);
    // JBM's screen, once lost on its way, is not sent again: a page has to ask (flow.js), which nobody does here
    assert.deepEqual(not.filter((x) => !/: (answer \d+ (never|70 s late)|reload at message \d+(, BlueZ holding on)?)$/.test(x)), []);
  });
});

describe('what runs, looked at from the page', () => {
  const JANUS = { program: 'janus', takenOver: true, installed: true, session: {} };
  // The watch with a program begun in its RAM, and another near by; the chooser gives what is picked
  const begun = async (watch, near, way = 'load-ram') => {
    const clock = new Clock(), there = (o) => { const w = new Watch({ ...JANUS, ...o, clock: clock.realm() }); return { w, ...radio(w) }; };
    const ours = there(watch), other = there({ janusVersion: '0.9.5', ...near }), storage = new Storage(), p = { ours: ours.w, other: other.w, clock, storage, from: ours };
    const page = p.page = await NewPage.load({ clock, storage, model: 'hk10promaxplus', bluetooth: { requestDevice: (o) => p.from.bluetooth.requestDevice(o) } },
      { asks: false, strict: true, secure: true, agreed: false });
    await page.pick('load-ram', RAM[way].goal.ram);
    page.connect();
    assert.ok(await clock.until(() => page.facts().trust === 'sealed' && page.facts().version, 10000));
    assert.ok(page.run('load-ram'));
    assert.ok(await clock.until(() => !page.facts().task, 2 * 60000));
    assert.deepEqual([page.facts().ended, page.facts().conn, page.installer.asksOnly], [null, 'off', true]);
    await clock.pass(3000);
    // As the user picks one: null, or why it is not it
    p.look = async (from) => {
      p.from = { ours, other }[from];
      let r = null, done = false;
      page.connector.connect().then(() => { done = true; }, (e) => { r = e.reason; done = true; });
      assert.ok(await clock.until(() => done, 60000));
      await clock.pass(3000);
      return r;
    };
    p.numbers = () => [p.ours.trust.numbers.length, p.other.trust.numbers.length];
    return p;
  };

  test('another watch that runs the same is a different one, and the next one picked may be it', async () => {
    const p = await begun(), { page } = p, before = p.ours.radio.devices.janus.id;
    const stays = () => assert.deepEqual(['janus.device', 'janus.device.janus'].map((k) => p.storage.getItem(k)), [before, before]);
    for (let i = 0; i < 2; i++) {
      assert.equal(await p.look('other'), 'another-watch');
      assert.deepEqual([page.facts().conn, page.facts().hint.reason, p.other.said], ['off', 'another-watch', []]);
    }
    stays();
    assert.ok(placeOf(p.storage).value);
    p.ours.said.length = 0;
    assert.equal(await p.look('ours'), null);
    const { program, version, trust, moves } = page.facts();
    assert.deepEqual([program, version, trust, moves], ['janus', 'JanusOS 0.9.5', 'sealed', true]);
    assert.ok(p.ours.said.every(([, x]) => u16(Buffer.from(x, 'hex'), 0) === MSG.DEVICE_INFO));
    // The one before the restart is still the one to go back to
    stays();
    assert.deepEqual([page.connector.last, page.connector.janus].map((d) => d.id), [before, before]);
    assert.deepEqual(p.numbers(), [1, 0]);
  });

  test('a JBM that runs so is asked for no screen, and not what a page asks besides', async () => {
    const p = await begun({ ram: 'before' }, {}, 'load-ram, a JBM');
    p.page.installer.besides = async (l) => { await l.write(fragments(message(MSG.VIEW_GET, new Uint8Array(0)), l.mtu)[0]); };
    p.ours.said.length = 0;
    assert.equal(await p.look('ours'), null);
    assert.deepEqual([p.page.facts().version, p.page.facts().view], ['Janus Boot Manager 0.9.7', undefined]);
    assert.ok(p.ours.said.length && p.ours.said.every(([, x]) => u16(Buffer.from(x, 'hex'), 0) === MSG.DEVICE_INFO));
    // The next action is one as any other
    p.page.disconnect();
    assert.equal(p.page.installer.asksOnly, false);
  });

  test('JBM\'s last answer lost and the key with it: nobody is asked only to see what runs', async () => {
    const watch = { ram: 'before', forgets: true }, { ours } = await begun(watch), numbers = ours.trust.numbers.length;
    const p = await begun({ ...watch, faults: { mute: ours.went } });
    assert.ok(p.ours.log.includes('connected'));
    assert.equal(p.ours.links, ours.links + 1);
    assert.deepEqual(p.numbers(), [numbers, 0]);
  });

  test('one with its own firmware, or from before the session: a different one', async () => {
    for (const near of [{ program: 'stock' }, { session: null }]) {
      const p = await begun({}, near);
      assert.equal(await p.look('other'), 'another-watch');
      assert.equal(p.other.flash.length, 0);
      if (near.program) assert.equal(p.other.came, 0);
      assert.equal(await p.look('ours'), null);
    }
  });

  test('without the key it is not known again, and no number is asked by itself: only once the user has let it go', async () => {
    const p = await begun({ forgets: true, moves: false });
    assert.equal(await p.look('ours'), 'another-watch');
    assert.equal(await p.look('ours'), 'another-watch');
    const asked = p.numbers()[0];
    p.page.disconnect();
    await p.clock.pass(3000);
    assert.equal(await p.look('ours'), null);
    assert.deepEqual([p.numbers(), p.page.facts().trust], [[asked + 1, 0], 'sealed']);
  });
});
