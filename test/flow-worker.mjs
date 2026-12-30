// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Whatever goes wrong on one way through the page, as a worker of flow-faults.test.mjs: { way, more (the
 * watch's options besides), what (faults, refusals, states, resets or mixed) } in, out how many cases, and by
 * name those that did not get to their end, that had something begun on a watch not ready for it, and how
 * many had more than one number; the most numbers and picks one took, and the longest, in s.
 */
import { isMainThread, parentPort, workerData } from 'node:worker_threads';

import { IMG } from '../lib/protocol.js';
import { SCREEN } from '../lib/remote.js';
import { atLeast } from '../lib/rules.js';
import { watchByName } from '../lib/watches.js';
import { HELPER, RAM, WAYS, faults, mixed, refusals, resets, states, unfinished } from './cases.mjs';
import { FlowPage, firmware, use } from './flow-page.mjs';

// cases.mjs's ways as the page has them
const GOALS = { stock: ['first'], 'stock-again': ['first'], takeover: ['first'], backup: ['first', { backup: true }], update: ['up'], repair: ['fix'], 'repair-empty': ['fix'], helper: ['up', { helper: true }],
  ...Object.fromEntries(Object.entries(RAM).map(([way, o]) => [way, ['ram', { file: o.goal.ram }]])) };

export async function run(name, o, more = {}) {
  // needs, the lowest JBM of the JanusOS there is; onward, as use() has it
  const { needs, onward, ...its } = more;
  const [goal, how] = GOALS[name], watch = { session: {}, janusVersion: '0.0.0', newVersion: '0.0.1', ...o.watch, ...its };
  watch.faults = { ...watch.faults };
  if (watch.faults.refuse) watch.faults.refuse = { ...watch.faults.refuse };
  let reload = false;
  watch.faults.onWrite = (n) => { if (n === o.reloadAt) reload = true; };
  const p = new FlowPage({ watch, model: o.model, ...(needs && { files: firmware({ jbm: [{}], janusos: [{ needs: { jbm: needs } }] }) }) });
  // How often they pressed for the same again, or for all of it once the page was loaded anew
  let again = 0;
  const press = p.press.bind(p);
  p.press = (what, ...values) => { if (what === 'again') again++; return press(what, ...values); };
  for (const [k, v] of Object.entries(o.stored ?? {})) p.storage.setItem(k, v);
  for (const [ms, fn] of o.at ?? []) p.clock.realm().setTimeout(() => fn(p.w), ms);
  const ok = await use(p, goal, { ...how, onward, minutes: Math.max(40, o.minutes ?? 0), each: async () => {
    if (!reload) return false;
    reload = false;
    again++;
    await p.reload(watch.faults.staleMs ?? 0);
    return true;
  } });
  // Of a program for the RAM nothing is written at all
  if (goal === 'ram') return { ok, p, wrong: p.w.flash.length > 0 };
  // Begun on a watch with too little charge, off its charger, or not the one picked as far as it says: the
  // watch's own firmware has no more than its name. Or JanusOS through a JBM that is to be updated first; or told that
  // it is done with nothing installed
  const wrong = p.w.log.includes('JanusOS through the JBM from before') || (ok && p.w.log.includes('JanusOS in') === !!how?.helper) || apart(p, needs, again, ok) || p.w.begun.some((b) => (b.program === 'jbm' && !(b.charging && b.battery >= 50)) ||
    (b.program === 'stock' ? watchByName(b.name)?.key : b.model) !== p.f.watch);
  return { ok, p, wrong };
}

/*
 * JBM and JanusOS updated apart: JBM sent to one as new, or taken a second time without a press, a JanusOS through one
 * it is not for, or something said at the end that is not so
 */
function apart({ s, w }, needs, again, ok) {
  if (!w.trials) return false;
  const helped = w.log.filter((x) => x === `screen ${SCREEN.TRYING_SELF}`).length;
  return w.took.some(({ image, by }) => (image === IMG.JBM ? atLeast(by, w.selfVersion) : !!needs && !atLeast(by, needs))) || helped > 1 + again ||
    (ok && (w.program !== 'janus' || s.version !== w.janusVersion || (!!s.helper && s.helper !== w.version) || (s.renewed && !atLeast(w.version, w.selfVersion))));
}

export async function* cases(way, what, more) {
  if (what === 'refusals') return yield* refusals(way);
  if (what === 'states') return yield* states(way);
  const { w } = (await run(way, WAYS[way] ?? RAM[way] ?? HELPER[way], more)).p;
  if (what === 'resets') return yield* resets(way, w);
  // The page has no Stop of its own but the backup's
  for (const c of faults(way, w)) if (!c[1].stopAt) yield c;
  yield* unfinished(way, w);
}

async function* some(what) {
  for (let seed = 1; seed <= what; seed++) {
    const [name, o] = mixed(seed);
    const way = name.split(':')[0];
    if (GOALS[way]) yield [name, o, way];
  }
}

if (!isMainThread) {
  const { way, what, more } = workerData;
  const out = { cases: 0, not: [], wrong: [], numbers: 0, asked: 0, picked: 0, s: 0 };
  for await (const [name, o, its = way] of typeof what === 'number' ? some(what) : cases(way, what, more)) {
    const r = await run(its, o, more);
    out.cases++;
    if (!r.ok) out.not.push(`${name}: ${r.p.seen.slice(-4).join(' ')} ${r.p.s.why?.reason ?? ''}`);
    if (r.wrong) out.wrong.push(name);
    if (r.p.w.trust?.numbers.length > 1) out.numbers++;
    out.asked = Math.max(out.asked, r.p.w.trust?.numbers.length ?? 0);
    out.picked = Math.max(out.picked, r.p.w.picked.length);
    out.s = Math.max(out.s, Math.round(r.p.clock.t / 1000));
  }
  parentPort.postMessage(out);
}
