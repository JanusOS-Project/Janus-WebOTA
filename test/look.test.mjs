// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The run of the workflow once an hour: of which commit it makes the site, when it does, and that no way through the
 * workflow, nor one run after another, gives out what has not been tested.
 */
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { fetchReleases } from '../tools/fetch.mjs';
import { makeFirmware } from '../tools/firmware.mjs';
import { isChanged, passedCommit } from '../tools/look.mjs';
import { github } from './github.mjs';
import { makeRelease, writeSums } from './made-release.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'webota-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
let count = 0;
const place = () => join(tmp, String(++count));
const quiet = () => {};
const made = (o) => { const d = place(); makeRelease(d, { program: 2000, sys: 2048, watches: ['hk10promaxplus'], ...o }); return d; };

describe('the commit that the site is made of', () => {
  const sha = (n) => String(n).repeat(40), run = (n, o = {}) => ({ head_sha: sha(n), event: 'push', head_branch: 'main', conclusion: 'success', created_at: `2026-01-0${n}T00:00:00Z`, ...o });
  const is = (name, runs, n) => test(name, async (t) => {
    const { runsApi, asked } = await github(t, [], { runs });
    const commit = passedCommit({ runsApi, token: 'secret' });
    if (n) assert.equal(await commit, sha(n));
    else await assert.rejects(commit, /no run for main has gone well/);
    assert.ok(asked.every(([, token]) => token === 'Bearer secret'));
  });
  is('the newest that was pushed', [run(3), run(2), run(1)], 3);
  is('not one whose run failed, was stopped, or is not through', [run(5, { conclusion: null }), run(4, { conclusion: 'cancelled' }), run(3, { conclusion: 'failure' }), run(2), run(1)], 2);
  is('one run by hand, which tests as a push does', [run(3, { event: 'workflow_dispatch' }), run(2, { conclusion: 'failure' }), run(1)], 3);
  is('a push after one run by hand', [run(3), run(2, { event: 'workflow_dispatch' })], 3);
  // A run once an hour goes well too, and is at the newest commit, tested or not
  is('not one of a run once an hour', [run(4, { event: 'schedule' }), run(3, { conclusion: 'failure' }), run(2)], 2);
  is('not one of a pull request, nor of another branch', [run(4, { event: 'pull_request' }), run(3, { head_branch: 'other' }), run(2)], 2);
  is('none', [run(1, { conclusion: 'failure' })], null);
  // An API that does not do as asked is not believed
  is('whatever the API answers', () => [run(5, { conclusion: 'failure' }), run(4, { event: 'schedule' }), run(3, { head_branch: 'x' }), run(2, { head_sha: 'main' }), run(1)], 1);
});

describe('whether there is something new', () => {
  const APPS = [{ tag: 'v0.0.2', at: '2026-01-03T00:00:00Z' }];
  const world = () => ({ releases: [{ tag: 'janusos-v0.0.2', dir: made({ of: 'janusos', version: '0.0.2' }) }, { tag: 'jbm-v0.0.2', dir: made({ of: 'jbm', version: '0.0.2' }), prerelease: true }, { tag: 'v0.0.1', dir: made() }], apps: [...APPS] });
  const is = (name, change, changed) => test(name, async (t) => {
    const { releases, apps } = world(), live = place(), from = place(), said = [];
    const at = await github(t, releases, { apps, site: () => live });
    await fetchReleases(from, { ...at, log: quiet });
    await makeFirmware(from, join(live, 'firmware'), quiet);
    t.mock.method(console, 'log', (line) => said.push(line));
    assert.equal(await isChanged({ ...at, log: quiet }), false);
    change({ releases, apps, live, of: (tag) => releases.find((r) => r.tag === tag) });
    at.asked.length = 0;
    if (changed instanceof RegExp) return assert.rejects(isChanged({ ...at, log: quiet }), changed);
    assert.equal(await isChanged({ ...at, log: quiet }), changed);
    // Not one package was fetched for that
    assert.deepEqual(at.asked.filter(([url]) => url.endsWith('.zip')), []);
  });
  is('a release of JBM', ({ releases }) => releases.push({ tag: 'jbm-v0.0.3', dir: made({ of: 'jbm', version: '0.0.3' }) }), true);
  is('a release of JanusOS', ({ releases }) => releases.unshift({ tag: 'janusos-v0.0.3', dir: made({ of: 'janusos', version: '0.0.3' }) }), true);
  is('a release taken back', ({ of }) => { of('janusos-v0.0.2').draft = true; }, true);
  is('a pre-release that is one no more', ({ of }) => { of('jbm-v0.0.2').prerelease = false; }, true);
  is('a package made anew', ({ of }) => {
    const { dir } = of('janusos-v0.0.2'), name = 'janus-hk10promaxplus-v0.0.2.zip', b = readFileSync(join(dir, name));
    b[b.length >> 1] ^= 1;
    writeFileSync(join(dir, name), b);
    writeSums(dir);
  }, true);
  is('other news of a release', ({ of }) => { const { dir } = of('jbm-v0.0.2'), p = join(dir, 'about.json'); writeFileSync(p, readFileSync(p, 'utf8').replace('one', 'more')); writeSums(dir); }, true);
  is('a new phone app', ({ apps }) => apps.push({ tag: 'v0.0.3', at: '2026-01-04T00:00:00Z' }), true);
  is('no list that is out', ({ live }) => rmSync(live, { recursive: true }), true);
  is('a list that is out and is none', ({ live }) => writeFileSync(join(live, 'firmware', 'index.json'), '<!doctype html>'), true);
  // Nothing of these is on the page
  is('a release that is left out', ({ releases }) => releases.push({ tag: 'fonts-v0.0.1', dir: null }), false);
  is('a phone app still to be tried', ({ apps }) => apps.push({ tag: 'v0.0.3', at: '2026-01-04T00:00:00Z', prerelease: true }), false);
  is('files the page has no use for', ({ of }) => { const { dir } = of('v0.0.1'); writeFileSync(join(dir, 'symbols-v0.0.1.tar.xz'), 'other'); writeSums(dir); }, false);
  // As it would stop the site, before anything is made
  is('a release that is not what its tag says', ({ of }) => { of('jbm-v0.0.2').tag = 'jbm-v0.0.9'; }, /jbm-v0\.0\.9: its about\.json says that it is jbm 0\.0\.2/);
  is('a release without one of its files', ({ of }) => rmSync(join(of('janusos-v0.0.2').dir, 'janus-hk10promaxplus-v0.0.2.zip')), /janus-hk10promaxplus-v0\.0\.2\.zip is not among its files/);
});

/*
 * The workflow's jobs as GitHub takes them: one without a condition of its own on how those before it went is left out if one
 * of them, at whatever distance, did not go well; and "left out" is not "went well"
 */
describe('the workflow', () => {
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const jobs = Object.fromEntries(yml.slice(yml.indexOf('\njobs:\n')).split(/^ {2}(?=\w+:\n)/m).slice(1).map((text) => {
    const needs = /^ {4}needs: (.+)$/m.exec(text)?.[1] ?? '';
    return [/^\w+/.exec(text)[0], { text, needs: needs.match(/\w+/g) ?? [], when: /^ {4}if: (.+)$/m.exec(text)?.[1].replace(/^\$\{\{(.+)\}\}$/, '$1') ?? 'true' }];
  }));

  // Which jobs run, and how the whole run ends: one job that failed is enough, and one left out does not count
  function run({ event = 'push', ref = 'refs/heads/main', changed = 'true', fails = [], cancelled = false }) {
    const needs = {}, before = (job) => jobs[job].needs.flatMap((n) => [n, ...before(n)]);
    for (const [job, { needs: its, when }] of Object.entries(jobs)) {
      assert.ok(its.every((n) => needs[n]), `${job} is before one that it needs`);
      const all = /\b(success|always|cancelled|failure)\(\)/.test(when) || before(job).every((n) => needs[n].result === 'success');
      const runs = all && new Function('github', 'needs', 'cancelled', `return ${when}`)({ event_name: event, ref }, needs, () => cancelled);
      const result = !runs ? 'skipped' : fails.includes(job) ? 'failure' : 'success';
      needs[job] = { result, outputs: job === 'look' && result === 'success' ? { commit: 'passed', changed } : {} };
    }
    const ran = Object.keys(needs).filter((job) => needs[job].result !== 'skipped');
    return { ran: ran.join(' '), conclusion: cancelled ? 'cancelled' : ran.some((job) => needs[job].result === 'failure') ? 'failure' : 'success' };
  }

  const is = (name, o, ran) => test(`${name}: ${ran}`, () => assert.equal(run(o).ran, ran));
  is('a push', {}, 'test quick site deploy');
  is('a push whose tests failed', { fails: ['test'] }, 'test quick');
  is('a push whose site is not made', { fails: ['site'] }, 'test quick site');
  // The page does not wait for it
  is('a push that quick failed for', { fails: ['quick'] }, 'test quick site deploy');
  is('by hand', { event: 'workflow_dispatch' }, 'test quick site deploy');
  is('by hand, whose tests failed', { event: 'workflow_dispatch', fails: ['test'] }, 'test quick');
  is('by hand, of another branch', { event: 'workflow_dispatch', ref: 'refs/heads/other' }, 'test quick site');
  is('a push to a branch of the next release', { ref: 'refs/heads/dev/next' }, 'test quick');
  is('a pull request', { event: 'pull_request', ref: 'refs/pull/1/merge' }, 'test quick');
  is('once an hour, and nothing is new', { event: 'schedule', changed: 'false' }, 'look');
  is('once an hour, and something is', { event: 'schedule' }, 'look site deploy');
  is('once an hour, and it could not be found out', { event: 'schedule', fails: ['look'] }, 'look');
  is('once an hour, and the site is not made', { event: 'schedule', fails: ['site'] }, 'look site');
  is('stopped by hand', { event: 'schedule', cancelled: true }, 'look');

  // What quick is given: an input is empty in a run that has none
  const given = (name) => new RegExp(`^ {6}${name}: (.+)$`, 'm').exec(jobs.quick.text)[1];
  const janusos = ({ ref = 'refs/heads/main', typed = '' } = {}) => new Function('github', 'inputs', `return ${given('janusos').replace(/^\$\{\{(.+)\}\}$/, '$1')}`)({ ref }, { janusos: typed });

  test('quick is of the commit that is pushed, and for main always with the main of JanusOS', () => {
    assert.equal(given('webota'), '${{ github.sha }}');
    for (const typed of ['', 'main', 'dev/next']) assert.equal(janusos({ typed }), 'main');
    assert.equal(janusos({ ref: 'refs/pull/1/merge' }), 'main');
    assert.equal(janusos({ ref: 'refs/heads/other', typed: 'main' }), 'main');
    assert.equal(janusos({ ref: 'refs/heads/other', typed: 'dev/next' }), 'dev/next');
  });

  test('quick only reads, and no job that fails is passed over', () => {
    assert.match(yml, /^permissions:\n {2}contents: read\n\n/m);
    assert.doesNotMatch(jobs.quick.text, /permissions:|secrets:/);
    assert.match(jobs.quick.text, /^ {4}uses: JanusOS-Project\/JanusOS\/\.github\/workflows\/e2e\.yml@[0-9a-f]{40} # \S+$/m);
    assert.doesNotMatch(yml, /continue-on-error/);
  });

  const fits = (list, what) => [...(list ?? '').matchAll(/[^\s,']+/g)].some(([p]) => new RegExp(`^${p.replaceAll('.', '\\.').replace(/\*+/g, (stars) => (stars.length > 1 ? '.*' : '[^/]*'))}$`).test(what));
  // A push to another branch starts no run, nor one of nothing but documents: GitHub compares the files of all its commits
  const starts = (files, branch = 'main') => {
    const on = (key) => new RegExp(`^ {2}push:\\n(?: {4}.+\\n)*? {4}${key}: \\[(.+)\\]$`, 'm').exec(yml)?.[1];
    return fits(on('branches'), branch) && files.some((f) => !fits(on('paths-ignore'), f));
  };
  test('a push starts a run on main and on dev/**', () => {
    for (const [branch, yes] of [['main', true], ['dev/next', true], ['dev/a/b', true], ['other', false], ['main/x', false]]) assert.equal(starts(['lib/install.js'], branch), yes, branch);
  });

  /*
   * main from its first push on, a step after another, and which push is on the page after each. What one push breaks stays
   * broken in those after it, whatever they change, until one mends it
   */
  const CODE = ['lib/install.js'], OTHER = ['page/page.css', 'README.md'], TEXT = ['README.md', 'docs/design.md'];
  const push = (files, o = {}) => ({ files, ...o }), hand = { event: 'workflow_dispatch', typed: 'dev/next' }, hour = { event: 'schedule', changed: 'false' }, release = { event: 'schedule', changed: 'true' };
  const dev = { files: CODE, branch: 'dev/next' };
  const outAfter = (name, steps, page) => test(`${name}: ${page}`, async (t) => {
    const runs = [], broken = new Set(), { runsApi } = await github(t, [], { runs }), sha = (n) => String(n).repeat(40), seen = [];
    let pushed = 0, out = null;
    for (const [i, { event = 'push', files, breaks, mends, changed, typed, branch = 'main' }] of [push(CODE), ...steps].entries()) {
      if (branch !== 'main') {
        // Its tests go well whatever main has, and it is no push to main: 9 on the page would be it
        assert.ok(starts(files, branch));
        const { ran, conclusion } = run({ event, ref: `refs/heads/${branch}` });
        if (ran.endsWith('deploy')) out = sha(9);
        runs.unshift({ head_sha: sha(9), event, head_branch: branch, conclusion, created_at: new Date(Date.UTC(2026, 0, 1, i)).toISOString() });
        seen.push(out[0]);
        continue;
      }
      if (event === 'push') pushed++;
      if (breaks) broken.add(breaks);
      broken.delete(mends);
      if (event !== 'push' || starts(files)) {
        const { ran, conclusion } = run({ event, changed, fails: event === 'schedule' ? [] : [...broken].filter((job) => job !== 'quick' || janusos({ typed }) === 'main') });
        if (ran.endsWith('deploy')) out = event === 'schedule' ? await passedCommit({ runsApi }) : sha(pushed);
        runs.unshift({ head_sha: sha(pushed), event, head_branch: 'main', conclusion, created_at: new Date(Date.UTC(2026, 0, 1, i)).toISOString() });
      }
      seen.push(out[0]);
    }
    assert.equal(seen.join(' '), page);
  });
  describe('which push is on the page, when the tests of the second fail', () => {
    const bad = push(CODE, { breaks: 'test' });
    outAfter('and the third changes something else', [bad, push(OTHER), hour, release], '1 1 1 1 1');
    outAfter('and the third is of documents alone', [bad, push(TEXT), hour, release], '1 1 1 1 1');
    outAfter('and a release comes before the third', [bad, release, push(OTHER), release], '1 1 1 1 1');
    outAfter('and it is run again by hand', [bad, hand, release], '1 1 1 1');
    outAfter('and the third mends it', [bad, push(CODE, { mends: 'test' }), release], '1 1 3 3');
    outAfter('and it has documents too', [push([...TEXT, ...CODE], { breaks: 'test' }), release], '1 1 1');
  });
  // It is out with its own push and with each one after it, as the page does not wait for quick. A run once an hour
  // never puts it there, and with a release it puts back what went well last
  describe('which push is on the page, when quick fails for the second', () => {
    const bad = push(CODE, { breaks: 'quick' });
    outAfter('and the third changes something else', [bad, push(OTHER), hour, release], '1 2 3 3 1');
    outAfter('and the third is of documents alone', [bad, push(TEXT), hour, release], '1 2 2 2 1');
    outAfter('and a release comes before the third', [bad, release, push(OTHER), release], '1 2 1 3 1');
    outAfter('and it is run again by hand, with a branch of JanusOS that it works with', [bad, hand, release], '1 2 2 1');
    outAfter('and the third mends it', [bad, push(CODE, { mends: 'quick' }), release], '1 2 3 3');
    outAfter('and it has documents too', [push([...TEXT, ...CODE], { breaks: 'quick' }), release], '1 2 1');
  });
  outAfter('a push to dev/** is never on the page', [dev, release, push(CODE, { breaks: 'test' }), dev, release, push(CODE, { mends: 'test' }), dev, release], '1 1 1 1 1 1 3 3 3');
  outAfter('nor one by hand there', [{ ...dev, event: 'workflow_dispatch' }, release], '1 1 1');
  outAfter('documents alone change nothing on the page', [push(TEXT), release, push(OTHER)], '1 1 1 3');

  test('once an hour the site is of the commit whose tests passed, and else of the one that was tested', () => {
    const checkouts = (job) => [...jobs[job].text.matchAll(/^ {6}- (?:if: (.+)\n {8})?uses: actions\/checkout@.+\n((?: {8,}.+\n)*)/gm)].map(([, when = null, more]) => [when, /ref: (.+)/.exec(more)?.[1] ?? null]);
    assert.deepEqual(checkouts('site'), [["github.event_name != 'schedule'", null], ["github.event_name == 'schedule'", '${{ needs.look.outputs.commit }}']]);
    // The list is compared by the code that made the one that is out
    assert.deepEqual(checkouts('look'), [[null, null], [null, '${{ steps.passed.outputs.commit }}']]);
    assert.match(jobs.look.text, /commit: \$\{\{ steps\.passed\.outputs\.commit \}\}\n {6}changed: \$\{\{ steps\.changed\.outputs\.changed \}\}\n/);
    assert.match(jobs.look.text, /- id: passed\n {8}run: \.github\/ci\.sh passed\n[\s\S]*- id: changed\n {8}run: \.github\/ci\.sh changed\n/);
  });

  test('once an hour, without a secret, and no run takes the place of one that waits', () => {
    assert.match(yml, /^ {4}- cron: '\d+ \* \* \* \*'$/m);
    assert.doesNotMatch(yml, /secrets\./);
    // Without queue: max a run once an hour would throw a push out that waits for another
    assert.match(yml, /^concurrency:\n {2}group: .+\n {2}cancel-in-progress: false\n {2}queue: max\n/m);
  });
});
