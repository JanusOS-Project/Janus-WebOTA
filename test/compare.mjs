// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * All cases of one way (cases.mjs) gone through at JanusOS's own page and at install.js, as a worker
 * of install.test.mjs: { way } in, what came of it out. Three times:
 *
 *   same    install.js with the original's rules alone: what the watch is sent, byte for byte, when,
 *           on which link, what it did, what the page then knew. All of it the same, in each case, but
 *           for three differences on purpose. Where a package begins while JBM still answers
 *           packets of one it gave up, the original takes such an answer for its own and fails, and
 *           this one goes on (sender.js stale()): all before that answer has to be the same (aside).
 *           Where the link goes after a restart, before the watch has said what it is, the original
 *           leaves it to the user to pick the watch again, and this one connects by itself (install.js
 *           take()): the bytes and their order, what was done and how it ends have to be the same, and
 *           the chooser needed less often (alone). Where the link goes right after JBM's answer to a button, the
 *           original goes on over the next link with what it had begun over that one, and breaks if JBM is back at its
 *           menu, which its watch here is not (asThen()); this one has the button pressed again (install.js
 *           screen()), and so has either after a reload there: all before that has to be the same (over)
 *   quiet   without the original's question for a command line, which this page does not ask. The
 *           messages then have other numbers and times, so only the cases that go by neither are held
 *           against each other, by the bytes
 *   strict  with the checks before a write, as the page has them. The same again where all is
 *           known and right; where not, nothing is begun (begun)
 */
import { parentPort, workerData } from 'node:worker_threads';

import { MSG, u16 } from '../lib/protocol.js';
import { watchByName } from '../lib/watches.js';
import { WAYS, all, mixed } from './cases.mjs';
import { NewPage } from './new-page.mjs';
import { OriginalPage, asThen } from './original-page.mjs';
import { go } from './user.mjs';

async function original(o) {
  try {
    return await go((x) => OriginalPage.load(x), asThen(o));
  } finally {
    OriginalPage.restore();
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The difference on purpose: a the original's run, b this one's
const aside = (a, b) => a.met.length > 0 && a.met[0] === b.met[0] && b.ok &&
  same(a.wire.slice(0, a.met[0]), b.wire.slice(0, a.met[0])) && !same(a.wire, b.wire);

const chooser = (x) => x === 'chooser';
const alone = (a, b) => same(a.wire.map((x) => x[2]), b.wire.map((x) => x[2])) && same(a.begun, b.begun) && same(a.facts, b.facts) && a.ok === b.ok &&
  same(a.log.filter((x) => !chooser(x)), b.log.filter((x) => !chooser(x))) && b.log.filter(chooser).length < a.log.filter(chooser).length;

// The writes but for the question for a command line, a whole frame of its own, and when they came
const bytes = (r) => r.wire.map(([, link, hex]) => `${link} ${hex}`)
  .filter((x) => u16(Buffer.from(x.split(' ')[1], 'hex'), 4) !== MSG.SHELL_RUN || !/ 0100/.test(x));

// Where the two part, this one answers a screen of JBM's again: the link had gone with the answer before as its last
// write. Up to there all is the same, and when it came
const answers = (x) => u16(Buffer.from(x.split(' ')[1], 'hex'), 4) === MSG.ANSWER;
function over(a, b) {
  const [x, y] = [bytes(a), bytes(b)], at = y.findIndex((m, i) => m !== x[i]);
  if (at < 1 || !b.ok || !answers(y[at])) return false;
  const link = +y[at].split(' ')[0] - 1, until = (r) => r.wire.filter((m) => m[1] <= link);
  return answers(y.slice(0, at).findLast((m) => +m.split(' ')[0] === link) ?? '0 000000000000') && same(until(a), until(b));
}

// Something begun on a watch that is not the one picked, off its charger or low: its own firmware tells
// its name and nothing else
const wrong = (r, model) => r.begun.filter((b) => (b.program === 'stock' ? watchByName(b.name)?.key !== model :
  b.model !== model || !b.charging || !(b.battery >= 50)));

export async function compare(cases) {
  const out = { cases: 0, ends: 0, sendings: 0, different: [], aside: [], alone: [], over: [], quiet: 0, noisy: [], strict: 0, closed: 0, wrong: [], stuck: [] };
  const sendings = new Set();
  for (const [name, o] of cases) {
    const a = await original(o);
    out.cases++;
    if (a.ok) out.ends++;
    sendings.add(a.wire.map((x) => x[2]).join());
    const b = await go((x) => NewPage.load(x), o);
    if (!same(a, b)) (aside(a, b) ? out.aside : alone(a, b) ? out.alone : over(a, b) ? out.over : out.different).push(name);
    const f = o.watch?.faults ?? {};
    if (a.ok && !o.at && !o.stopAt && !o.reloadAt && !f.dropAtWrite && !f.dropAtAnswer && !f.late && !f.twice && !f.mute) {
      out.quiet++;
      if (!same(bytes(b), bytes(await go((x) => NewPage.load(x, { asks: false }), o)))) out.noisy.push(name);
    }
    const s = await go((x) => NewPage.load(x, { strict: true }), o);
    if (same(b, s)) out.strict++;
    else out.closed++;
    if (wrong(s, o.model ?? 'hk10promaxplus').length) out.wrong.push(name);
    // On the watch that was picked nothing keeps it closed for good
    if (a.ok && !s.ok && (o.watch?.model ?? 'hk10promaxplus') === (o.model ?? 'hk10promaxplus')) out.stuck.push(name);
  }
  out.sendings = sendings.size;
  return out;
}

async function* casesOf(way) {
  if (way === 'mixed') {
    for (let seed = 1; seed <= 500; seed++) yield mixed(seed);
    return;
  }
  yield* all(way, await original(WAYS[way]));
}

if (parentPort) {
  const cases = [];
  for await (const c of casesOf(workerData.way)) cases.push(c);
  parentPort.postMessage(await compare(cases));
}
