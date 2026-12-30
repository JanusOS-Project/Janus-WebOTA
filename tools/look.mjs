#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   look.mjs passed | changed
 *
 * What the workflow asks once an hour, before it makes the site anew (docs/publishing.md). The answer is a line,
 * commit=... or changed=..., and is in the file GITHUB_OUTPUT too, from where the steps and jobs after it have it.
 *
 * passed: the commit to make the site of. Such a run tests nothing, so it is the one of the newest push to main, or run by
 * hand there, that went well to its end: tested and given out. One that failed, and one that is not through yet, is not it.
 *
 * changed: whether the list of the releases that are public now (index.json) would be another than the one that is out.
 * What a release says of itself and its sums are all that is fetched for it. A list that cannot be had counts as another.
 */
import { appendFileSync } from 'node:fs';

import { SOURCE } from '../page/links.js';
import { apiOf, ask, chooseReleases, get } from './fetch.mjs';
import { INDEX, Stop, listsOf, main, packagesOf } from './release.mjs';

const LIVE = `${SOURCE.replace(/^https:\/\/github\.com\/([^/]+)/, (_, owner) => `https://${owner.toLowerCase()}.github.io`)}/firmware/${INDEX}`;
const EVENTS = ['push', 'workflow_dispatch'];

export async function passedCommit({ runsApi = apiOf(SOURCE), token = null } = {}) {
  const runs = [];
  for (const event of EVENTS) {
    runs.push(...(await ask(`${runsApi}/actions/workflows/pages.yml/runs?branch=main&event=${event}&status=success&per_page=1`, 'the list of runs', token)).workflow_runs);
  }
  // That is what was asked for. Looked at all the same: what goes out untested hangs on it
  const [newest] = runs.filter((r) => EVENTS.includes(r.event) && r.head_branch === 'main' && r.conclusion === 'success' && /^[0-9a-f]{40}$/.test(r.head_sha))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  if (!newest) throw new Stop('no run for main has gone well: there is no commit to make the site of');
  return newest.head_sha;
}

// o: chooseReleases()'s, and live, the address of the list that is out
export async function isChanged({ live = LIVE, ...o } = {}) {
  const { releases, app } = await chooseReleases(o);
  for (const r of releases) {
    r.models = {};
    for (const { model, kind, file } of packagesOf(r)) (r.models[model] ??= {})[kind] = { file, size: r.sizeOf(file), sha256: r.sumOf(file) };
  }
  try {
    return (await get(live, 'the list that is out')).toString() !== listsOf(releases, app)[INDEX];
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.log(e.message);
    return true;
  }
}

await main(import.meta.url, async ([what]) => {
  const token = process.env.GITHUB_TOKEN;
  let said;
  if (what === 'passed') said = `commit=${await passedCommit({ token })}`;
  else if (what === 'changed') said = `changed=${await isChanged({ token })}`;
  else throw new Stop('usage: look.mjs passed | changed');
  console.log(said);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${said}\n`);
});
