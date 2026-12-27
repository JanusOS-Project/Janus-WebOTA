// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * install.js and connect.js against the page they come from: the same user at the same made-up
 * watch, in the same time, and whatever goes wrong at whichever message, the watch is sent the same
 * bytes in the same order at the same millisecond (compare.mjs, cases.mjs). The two differences there are on
 * purpose are counted by themselves: compare.mjs's aside and alone.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Worker } from 'node:worker_threads';

import { WAYS } from './cases.mjs';

const worker = (way) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./compare.mjs', import.meta.url), { workerData: { way }, execArgv: ['--no-warnings'] });
  w.once('message', resolve);
  w.once('error', reject);
});

describe('against the original', { concurrency: 6 }, () => {
  for (const way of [...Object.keys(WAYS), 'mixed']) {
    test(way, async (t) => {
      const r = await worker(way);
      t.diagnostic(`${way}: ${r.cases} cases, ${r.different.length} different, ${r.aside.length} and ${r.alone.length} on purpose, ${r.ends} to the end, ${r.sendings} sendings; ` +
        `${r.quiet} without the question, ${r.noisy.length} different; with the checks ${r.strict} the same, ${r.closed} not begun or later`);
      assert.deepEqual(r.different, []);
      // Only JBM's own update begins right from its menu, with nothing asked first that those answers precede
      for (const n of r.aside) assert.match(n, /^self-update: packet \d damaged, again at once/);
      if (way === 'self-update') assert.ok(r.aside.length > 0);
      for (const n of r.alone) assert.match(n, /: (link lost at |mixed )/);
      assert.ok(r.alone.length > 0 && r.alone.length < 60, r.alone.length);
      assert.deepEqual(r.noisy, []);
      assert.deepEqual(r.wrong, []);
      assert.deepEqual(r.stuck, []);
      // The loops did loop, and most of it does get done in the end
      assert.ok(r.cases >= 500 && r.ends > r.cases * 0.9 && r.sendings > 40, JSON.stringify(r));
    });
  }
});
