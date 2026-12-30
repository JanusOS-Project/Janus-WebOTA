#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   fetch.mjs TO [FROM]
 *
 * The files the page needs of the public releases of JBM and JanusOS, each release's in a directory of the new directory
 * TO: SHA256SUMS, NOTICE, about.json or release.json and the plain packages, all held against the sums here, and by
 * firmware.mjs again. They are the newest MOST of each program by number, and those of both in one, which is 0.0.1. In
 * app.json is the newest phone app.
 *
 * The tag says what a release is: jbm-v0.0.2, janusos-v0.0.2, or v0.0.1 for both in one. Left out, and said, is one with
 * another tag, without the file that says what it is, with one of a later format, or for no watch known here. One that is
 * not what its tag and that file say stops it all.
 *
 * FROM is a directory to take them from in place of GitHub, with one release's files or a directory for each release, and
 * app.json, if there is one; nothing is asked of the network then. Else nothing is sent but the requests for the
 * files, and GITHUB_TOKEN, if there is one, to GitHub's API alone: it raises the number of requests that are answered.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { compareVersions } from '../lib/manifest.js';
import { APP, FIRMWARE } from '../page/links.js';
import { ABOUT, APP_FILE, JOINT, NOTICE, PRE, SUMS, Stop, appIn, main, openRelease, packagesOf, programsOf, releasesIn, sameRelease, warn } from './release.mjs';

export const apiOf = (repository) => repository.replace('https://github.com/', 'https://api.github.com/repos/');
const TAG = /^(?:(jbm|janusos)-)?v(\d+\.\d+\.\d+)$/;
export const MOST = 20;
// The most the API gives at once
const PAGE = 100;
const TRIES = 3;

export async function get(url, name, headers = {}) {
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

// Something of GitHub's API, whose lists have PAGE at a time
export async function ask(url, name, token) {
  return JSON.parse(await get(url, name, { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: `Bearer ${token}` } : {}) }));
}

// The releases of a repository that are public
async function publicAt(api, name, token) {
  const all = [];
  for (let page = 1; ; page++) {
    const some = await ask(`${api}/releases?per_page=${PAGE}&page=${page}`, name, token);
    all.push(...some);
    if (some.length < PAGE) return all.filter((r) => !r.draft);
  }
}

// The sources (openRelease()) of what is public, the newest first, with the tag, the program and the version of each
async function releasesAt(api, token, log) {
  const found = [];
  for (const { tag_name: tag, prerelease, assets } of await publicAt(api, 'the list of releases', token)) {
    const at = Object.fromEntries(assets.map((a) => [a.name, a])), [, program = null, version] = TAG.exec(tag) ?? [], about = program ? ABOUT : JOINT;
    if (!version) log(`${tag}: left out, its tag is not like jbm-v0.0.2, janusos-v0.0.2 or v0.0.1`);
    else if (!at[about]) log(`${tag}: left out, it has no ${about}`);
    else {
      const asset = (name) => {
        if (!at[name]) throw new Stop(`${tag}: ${name} is not among its files`);
        return at[name];
      };
      found.push({ where: tag, tag, program, version, about, pre: prerelease, read: async (name) => get(asset(name).browser_download_url, `${tag}: ${name}`), sizeOf: (name) => asset(name).size });
    }
  }
  return found.sort((a, b) => compareVersions(b.version, a.version));
}

// The newest phone app that is not still to be tried, as the list has it; null if there is none
async function newestApp(api, token) {
  const [newest] = (await publicAt(api, "the list of the app's releases", token)).filter((r) => !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name))
    .map((r) => ({ version: r.tag_name.slice(1), date: r.published_at.slice(0, 10), url: `${APP}/releases/tag/${r.tag_name}` })).sort((a, b) => compareVersions(b.version, a.version));
  return newest ?? null;
}

/**
 * The releases that the page is to have, opened (openRelease()), and the newest app.
 *
 * @param o  from, a directory; else api and appApi, the addresses of the repositories at GitHub's API, and token; log(line)
 *           of what is left out
 * @return   { releases, app }
 */
export async function chooseReleases({ from = null, api = apiOf(FIRMWARE), appApi = apiOf(APP), token = null, log = warn } = {}) {
  const releases = [];
  for (const source of from ? releasesIn(from, log) : await releasesAt(api, token, log)) {
    // Those of both in one count for each program, and are had whatever came after them: releases.json has no others
    if (!from && releases.filter((r) => (source.program ? programsOf(r).includes(source.program) : !r.program)).length >= MOST) continue;
    const r = await openRelease(source, log);
    if (!r) continue;
    if (source.tag && (r.program !== source.program || r.version !== source.version)) throw new Stop(`${source.tag}: its ${r.about} says that it is ${r.program ? `${r.program} ` : ''}${r.version}`);
    if (releases.some((other) => sameRelease(other, r))) throw new Stop(`${source.where}: there is another ${r.version}`);
    releases.push(r);
  }
  if (!releases.length) throw new Stop(`no release with an ${ABOUT} or a ${JOINT} is for a watch known here`);
  return { releases, app: from ? appIn(from) : await newestApp(appApi, token) };
}

// o: chooseReleases()'s. Gives the directories that came
export async function fetchReleases(to, o) {
  if (existsSync(to)) throw new Stop(`${to} is there already`);
  const { releases, app } = await chooseReleases(o);
  for (const r of releases) {
    const dir = join(to, r.dir);
    mkdirSync(dir, { recursive: true });
    for (const name of [SUMS, r.about, NOTICE, ...packagesOf(r).map((p) => p.file)]) writeFileSync(join(dir, name), await r.file(name));
    if (r.pre) writeFileSync(join(dir, PRE), '');
  }
  if (app) writeFileSync(join(to, APP_FILE), JSON.stringify(app));
  return releases.map((r) => r.dir);
}

await main(import.meta.url, async ([to, from]) => {
  if (!to) throw new Stop('usage: fetch.mjs TO [FROM]');
  console.log(`${to}: ${(await fetchReleases(to, { from, token: process.env.GITHUB_TOKEN })).join(', ')}`);
});
