// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * All faults of one way over the link's session, as a worker of secure.test.mjs: { way, more (the
 * watch's options besides) } in, out how many cases, which did not get to their end, which had a second
 * number compared, and which began something on a watch that was not ready for it.
 */
import { parentPort, workerData } from 'node:worker_threads';

import { WAYS, faults, unfinished } from './cases.mjs';
import { NewPage } from './new-page.mjs';
import { go } from './user.mjs';

const { way, more } = workerData;
const load = (o) => NewPage.load(o, { asks: false, strict: true, secure: true });
const guarded = (o) => ({ ...o, watch: { ...o.watch, session: {}, ...more } });
const plain = await go(load, guarded(WAYS[way]));
const out = { cases: 0, not: [], again: [], wrong: [] };
for (const [name, o] of [...faults(way, plain), ...unfinished(way, plain)]) {
  const r = await go(load, guarded(o));
  out.cases++;
  if (!r.ok) out.not.push(name);
  if (r.numbers.length > 1) out.again.push(name);
  if (r.begun.some((b) => b.program === 'jbm' && !(b.charging && b.battery >= 50))) out.wrong.push(name);
}
for (let n = 1; n <= plain.went; n++) {
  // The same bytes a second time, as anybody could send them: not taken, and nothing changes
  const r = await go(load, guarded({ ...WAYS[way], watch: { ...WAYS[way].watch, faults: { again: n } } }));
  out.cases++;
  if (!r.ok || JSON.stringify(r.said) !== JSON.stringify(plain.said)) out.wrong.push(`${way}: the bytes of answer ${n} twice`);
}
parentPort.postMessage(out);
