#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   fetch.mjs TO [FROM]
 *
 * The files the page needs of JanusOS's public releases, each release's in a directory of the new directory TO:
 * SHA256SUMS, NOTICE, release.json and the plain packages, all held against the sums here, and by
 * firmware.mjs again. They are the newest MOST by number. A release from before there was a release.json, or for no watch
 * known here, is left out; one that has the file and is not what it says stops it all.
 *
 * FROM is a directory to take them from in place of GitHub, with one release's files or a directory for each release;
 * nothing is asked of the network then. Else nothing is sent but the requests for the files, and
 * GITHUB_TOKEN, if there is one, to GitHub's API alone: it raises the number of requests that are answered.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { compareVersions } from '../lib/manifest.js';
import { FIRMWARE } from '../page/links.js';
import { ABOUT, NOTICE, PRE, SUMS, Stop, main, openRelease, packagesOf, releasesIn } from './release.mjs';

const API = FIRMWARE.replace('https://github.com/', 'https://api.github.com/repos/');
export const MOST = 20;
// The most the API gives at once
const PAGE = 100;
const TRIES = 3;

async function get(url, name, headers = {}) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(120000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      // Not there is not there the next time either
      if (r.status < 500) n = TRIES;
      throw new Error(`${r.status} ${r.statusText}`);
    } catch (e) {
      if (n >= TRIES) throw new Stop(`${name} did not come from ${url}: ${e.cause?.message ?? e.message}`);
      await new Promise((y) => setTimeout(y, 2000 * n));
    }
  }
}

// The sources (openRelease()) of what is public, the newest first, with the tag of each
async function releasesAt(api, token, log) {
  const all = [], headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  for (let page = 1; ; page++) {
    const some = JSON.parse(await get(`${api}/releases?per_page=${PAGE}&page=${page}`, 'the list of releases', headers));
    all.push(...some);
    if (some.length < PAGE) break;
  }
  const found = [];
  for (const { draft, tag_name: tag, prerelease, assets } of all) {
    if (draft) continue;
    const at = Object.fromEntries(assets.map((a) => [a.name, a.browser_download_url]));
    if (!at[ABOUT]) {
      log(`${tag}: left out, it has no ${ABOUT}`);
      continue;
    }
    if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Stop(`${tag}: the tag is not of the form v0.0.1`);
    found.push({ where: tag, tag, pre: prerelease, read: (name) => {
      if (!at[name]) throw new Stop(`${tag}: ${name} is not among its files`);
      return get(at[name], `${tag}: ${name}`);
    } });
  }
  return found.sort((a, b) => compareVersions(b.tag.slice(1), a.tag.slice(1)));
}

/**
 * @param o  from, a directory; else api, the address of the repository at GitHub's API, and token; log(line)
 * @return   the versions that came
 */
export async function fetchReleases(to, { from = null, api = API, token = null, log = console.log } = {}) {
  if (existsSync(to)) throw new Stop(`${to} is there already`);
  const came = [];
  for (const source of from ? releasesIn(from, log) : await releasesAt(api, token, log)) {
    if (!from && came.length === MOST) break;
    const r = await openRelease(source), dir = join(to, r.version);
    if (source.tag && source.tag !== `v${r.version}`) throw new Stop(`${source.tag}: its ${ABOUT} says that it is ${r.version}`);
    if (!r.watches.length) {
      log(`${source.where}: left out, it is for no watch known here`);
      continue;
    }
    if (existsSync(dir)) throw new Stop(`${source.where}: there is another ${r.version}`);
    mkdirSync(dir, { recursive: true });
    for (const name of [SUMS, ABOUT, NOTICE, ...packagesOf(r).map((p) => p.file)]) writeFileSync(join(dir, name), await r.file(name));
    if (r.pre) writeFileSync(join(dir, PRE), '');
    came.push(r.version);
  }
  if (!came.length) throw new Stop(`no release with a ${ABOUT} is for a watch known here`);
  return came;
}

await main(import.meta.url, async ([to, from]) => {
  if (!to) throw new Stop('usage: fetch.mjs TO [FROM]');
  console.log(`${to}: ${(await fetchReleases(to, { from, token: process.env.GITHUB_TOKEN })).join(', ')}`);
});
