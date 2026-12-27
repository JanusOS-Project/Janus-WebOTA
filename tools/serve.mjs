#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   serve.mjs [PORT] [DIRECTORY]
 *
 * The page on this machine alone, at http://localhost:8000/: Web Bluetooth and the ciphers work on
 * https and on localhost, not from a file. Every answer is the file as it is now.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

import { ROOT, main } from './release.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.zip': 'application/zip', '.svg': 'image/svg+xml' };

export function serve(root, port = 0) {
  const server = createServer(async (q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://localhost').pathname);
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    const data = file.startsWith(normalize(root + sep)) && !file.includes(`${sep}.`) ? await readFile(file).catch(() => null) : null;
    if (!data) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(data);
  });
  return new Promise((yes, no) => {
    server.once('error', no);
    // Not 'localhost', which may be ::1 alone, where a client may look for it at 127.0.0.1 alone
    server.listen(port, '127.0.0.1', () => yes({ server, url: `http://localhost:${server.address().port}/` }));
  });
}

await main(import.meta.url, async ([port = '8000', root = ROOT]) => {
  console.log((await serve(root, Number(port))).url);
});
