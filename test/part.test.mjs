// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Nothing is left out where the tests are divided: each is in one part, and the workflow has all of the parts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { parts } from './part.mjs';

test('each is in one part', () => {
  for (const of of [1, 2, 3, 4, 7]) {
    const all = Array.from({ length: of }, (_, i) => parts(`${i + 1}/${of}`));
    for (let i = 0; i < 20; i++) assert.equal(all.filter((mine) => mine()).length, 1);
  }
});

test('a part there is not is refused', () => {
  for (const wrong of ['0/2', '3/2', '1', '1/0', 'a/b', '1/2/3']) assert.throws(() => parts(wrong), /not as/);
});

test('the workflow has every part', () => {
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const [, list] = /^ {8}part:\n((?: {10}- .+\n)+)/m.exec(yml), has = {};
  for (const [, what, at, of] of list.matchAll(/- (\w+) (\d+)\/(\d+)$/gm)) (has[what] ??= []).push([Number(at), Number(of)]);
  assert.deepEqual(Object.keys(has).sort(), ['demo', 'page', 'test']);
  assert.equal(Object.values(has).flat().length, list.trim().split('\n').length, 'a line that is no part');
  for (const [what, all] of Object.entries(has)) assert.deepEqual(all, all.map((_, i) => [i + 1, all.length]), what);
});
