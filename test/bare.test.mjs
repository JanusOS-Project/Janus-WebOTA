// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The library needs nothing but the language: what else it uses is given to it.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const LIB = new URL('../lib/', import.meta.url);
// What a browser, node or both have and the Android app's engine has not
const NAMES = ['window', 'self', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'indexedDB', 'fetch', 'Request', 'Response', 'Blob', 'File', 'URL', 'URLSearchParams', 'Event', 'EventTarget', 'AbortController',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'queueMicrotask', 'requestAnimationFrame',
  'performance', 'Date', 'crypto', 'console', 'TextDecoder', 'TextEncoder', 'DecompressionStream', 'ReadableStream',
  'structuredClone', 'atob', 'btoa', 'alert', 'confirm', 'process', 'Buffer', 'require', 'globalThis', 'Intl'];

// Comments and strings out, so that only code is looked at
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1').replace(/'(?:\\.|[^'\\\n])*'/g, "''");

test('no module of the library names a global of a browser or of node', () => {
  const found = [];
  for (const f of readdirSync(LIB)) {
    const s = code(readFileSync(new URL(f, LIB), 'utf8'));
    for (const n of NAMES) if (new RegExp(`(?<![\\w.$])${n}(?![\\w$]|\\s*:)`).test(s)) found.push(`${f}: ${n}`);
  }
  assert.deepEqual(found, []);
});

test('it runs in a world with the language alone, and sends the same bytes', () => {
  const out = execFileSync(process.execPath, ['--no-warnings', '--experimental-vm-modules', new URL('bare.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.equal(out.trim(), 'the same bytes');
});
