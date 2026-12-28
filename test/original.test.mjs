// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The original page against the made-up watch: that the frozen files are the ones taken, and that
 * the harness gets each way through with them, so that a comparison with it (install.test.mjs) is
 * one with something that works.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';

import { OriginalPage, asThen } from './original-page.mjs';
import { go } from './user.mjs';

after(() => OriginalPage.restore());

// tools/webota/src of JanusOS 15958add188832089590f3aca83d1bd645aed7d1
const SUMS = {
  app: 'fcdb0dad66b16aff15f265cd43cf61cec739007e0b529bfde52cae53e86d0a3e',
  backup: 'a45ab19e8dbc6c39f0d77a8d2573f12adc4a8e1c764429458251c0dce4350a89',
  ble: 'cb39c4ae0fad34e5dd57a99b2f8c13741117b9f546182788fd7e4d9eec781dfd',
  control: 'b20742dac22e4c74879649750f66a6e7537dc2cbebee95f9b7af4f4e01eb4a36',
  kind: 'f8ea6324efb9f731f05ca372e2e4a2a83ed16711fd3de35357c6ed2b9118bd8d',
  log: '1e930d3c8d10d4a98bc15936bd47ccfc6014de37fbcad95bb661d7fec92858f6',
  package: 'bfbd849fbf2cb8d01f71e24bec0e3a37e4ea09c4c871db92bec878dd738638e3',
  protocol: '84136bde62ea3d1f52375bbb1616d038a2d1a1d1e7578c30df9c21e7f7e57f8c',
  remote: 'cc595745df6096140221465300622f17a8d108af42636ca508d8b6078e6f1d3c',
  resources: 'e00f3b463100c7bf1243ce741e83d7192d889cfacea2d93f20f98b3d725b0274',
  rules: 'fb152d6e6d023db768db6a8c8e6612f4feb679db3bad8c3c5bdebab987f4e59a',
  sender: '34b01bff90503325e566f5bca78cf388bf021b7e82977eaed2a8bc194eae54cb',
  shell: '6a08b6a8282fa07f93e9fb0a3b010596748d1aa12e82e4e1ad3e6103a79a3c39',
  watches: '537fea4b1ee478e0fa05d520ce5486e7951ffdb1c8939f992cd04aa369bf1f89',
};

test('the original is what was taken from JanusOS, byte for byte', () => {
  for (const [name, sum] of Object.entries(SUMS)) {
    const b = readFileSync(new URL(`original/${name}.js`, import.meta.url));
    assert.equal(createHash('sha256').update(b).digest('hex'), sum, name);
  }
});

const WAYS = {
  'from the stock firmware': { o: { watch: { program: 'stock' } }, saw: /JBM in.*restarted into jbm.*answer 7 on 11.*JanusOS in.*restarted into janus/s },
  'with a backup first': { o: { watch: { program: 'stock' }, goal: { backup: true } }, saw: /answer 8 on 11.*backup end 0.*answer 7 on 11.*JanusOS in/s },
  'updated from JanusOS': { o: { watch: { program: 'janus', takenOver: true, installed: true } }, saw: /reboot 1.*restarted into jbm.*answer 7 on 11.*JanusOS in/s },
  'repaired from JBM': { o: { watch: { takenOver: true, installed: true, broken: true } }, saw: /answer 7 on 11.*JanusOS in/s },
  "JBM's own update": { o: { watch: { takenOver: true, installed: true }, goal: { self: true } }, saw: /JBM in.*restarted into jbm/s },
};

for (const [name, { o, saw }] of Object.entries(WAYS)) {
  test(`the original page: ${name}`, async () => {
    const r = await go((x) => OriginalPage.load(x), asThen(o));
    assert.ok(r.ok, r.log.join(' | '));
    assert.match(r.log.join('\n'), saw);
    assert.ok(r.presses.every(([, , taken]) => taken));
  });
}
