// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * GitHub as far as tools/ sees it: the API with the releases of the firmware and of the phone app, a page at a time,
 * and with the runs of the page's workflow; and at another address the files of the releases, and the site that is out.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

/**
 * @param releases  the firmware's: { tag, dir (its files), draft, prerelease }
 * @param o         apps, the app's: { tag, at (published), draft, prerelease }; runs, the workflow's as the API has them;
 *                  or a function that gives them whatever was asked for; site, a function that gives the directory of the site that is out, null for none;
 *                  fails(path, n), the status that the n-th request for a path gets in place of its answer
 * @return          asked, each request as [path, its token]; and what fetch.mjs and look.mjs take: api, appApi, runsApi, live
 */
export async function github(t, releases, { apps = [], runs = [], site = () => null, fails = () => null } = {}) {
  const asked = [], listen = (answer) => new Promise((yes) => {
    const server = createServer((q, r) => {
      asked.push([q.url, q.headers.authorization ?? null]);
      const status = fails(q.url, asked.filter(([u]) => u === q.url).length);
      const data = status ? null : answer(new URL(q.url, 'http://x'));
      r.writeHead(status ?? (data ? 200 : 404)).end(data);
    }).listen(0, '127.0.0.1', () => yes(`http://127.0.0.1:${server.address().port}`));
    t.after(() => { server.close(); server.closeAllConnections(); });
  });
  const file = (path) => (path && existsSync(path) ? readFileSync(path) : null);
  const to = await listen(({ pathname }) => {
    const [, tag, ...name] = pathname.split('/');
    return file(tag === 'site' ? site() && join(site(), ...name) : name.length === 1 && join(releases.find((x) => x.tag === tag)?.dir ?? '/none', name[0]));
  });
  const firmware = ({ tag, dir, draft = false, prerelease = false }) => ({ tag_name: tag, draft, prerelease,
    assets: (dir ? readdirSync(dir) : ['janus.zip']).map((name) => ({ name, size: dir ? statSync(join(dir, name)).size : 1, browser_download_url: `${to}/${tag}/${name}` })) });
  const app = ({ tag, at, draft = false, prerelease = false }) => ({ tag_name: tag, draft, prerelease, published_at: at, assets: [] });
  const api = await listen(({ pathname, searchParams: s }) => {
    if (pathname === '/repos/a/page/actions/workflows/pages.yml/runs') {
      if (typeof runs === 'function') return JSON.stringify({ workflow_runs: runs() });
      return JSON.stringify({ workflow_runs: runs.filter((r) => ['event', 'branch', 'status'].every((k) => !s.has(k) || s.get(k) === r[{ branch: 'head_branch', status: 'conclusion' }[k] ?? k])).slice(0, Number(s.get('per_page') ?? 30)) });
    }
    const [all, as] = { '/repos/a/b/releases': [releases, firmware], '/repos/a/app/releases': [apps, app] }[pathname] ?? [];
    if (!all) return null;
    const n = Number(s.get('per_page')), from = (Number(s.get('page')) - 1) * n;
    return JSON.stringify(all.slice(from, from + n).map(as));
  });
  return { asked, api: `${api}/repos/a/b`, appApi: `${api}/repos/a/app`, runsApi: `${api}/repos/a/page`, live: `${to}/site/firmware/index.json` };
}
