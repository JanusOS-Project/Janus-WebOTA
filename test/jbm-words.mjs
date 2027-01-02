// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Every sentence JBM can send in its view's why, read from its C source: no list of them is kept here. Each string of
 * the source counts as one unless it is known to go elsewhere, so a new one is found wherever it is written. One put
 * together by snprintf() is given with what goes into it, and each as the view cuts it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Its screen's own texts, the simulator and the boot loader's part: none of them writes a why
const ELSEWHERE = /^jbm\/(front|sim|vendor)\//;
const VIEW = 'jbm/session/include/jbm/session/view.h', LINK = 'dfu/include/dfu/dfu.h';

// Calls whose strings are for the log, for the compiler or to be compared
const QUIET = /^(LOG_\w+|printk|BUILD_ASSERT|_Static_assert|strn?cmp|logram_start|boot_version_start|cleared|charger_if_known|fallback_(clear|restart|alone))$/;
// The same by what the string is written to: where a model's name was read, for the log; a version
const QUIET_TO = /(^|\W)(\*?from\s*=|snprintf\(\s*s_info\.version\s*,)/;
// And by itself: a reason that fallback_restart() logs; a sentence that is said again with its number at once
const QUIET_TEXT = ['no web page in %d s'], QUIET_WHOLE = ['The backup failed: it did not start.'];

// The names a watch's own firmware may have, of up to 32 letters, and its number
const NAMED = [['HK12 ULTRA4', 6300], ['A'.repeat(32), 4294967295]];
const FAILED = '%s failed (%d)', NOT_BACK = 'Not restored: %s.';
// What goes into a sentence that is put together, where the call does not say it itself
const FILLS = {
  [FAILED]: (by) => by.failed.flatMap((s) => [[s, -5], [s, -2147483648]]),
  [NOT_BACK]: (by) => by.notBack.map((s) => [s]),
  '%s needs a boot manager of its own.': (by) => by.models.map((s) => [s]),
  '%.*s (%u) is not a watch JBM knows.': () => NAMED,
  'The battery is at %d%%: let it charge to %d%% first.': () => [[0, 50], [49, 50], [99, 100]],
};

const CONVERSION = /%(?:%|(?:\.\*|\.?\d+)?l*([sdu]))/g;
const conversions = (format) => [...format.matchAll(CONVERSION)].map((m) => m[1]).filter(Boolean);
function printed(format, values) {
  const left = [...values];
  return format.replace(CONVERSION, (m, kind) => (kind ? String(left.shift()) : '%'));
}

const unquoted = (s) => s.replace(/\\(.)/g, (m, c) => ({ n: '\n', t: '\t' }[c] ?? c));

/*
 * The strings of a C file, each with what it stands in: line, fn, the function; before, its statement up to it; calls,
 * the calls around it, the nearest last, { name, arg, at }, at the same for all strings of one call
 */
function strings(source) {
  const out = [], token = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"((?:[^"\\]|\\.)*)"|'(?:[^'\\]|\\.)+'|[A-Za-z_]\w*|[^\s\w]/g;
  let calls = [], from = 0, depth = 0, word = '', last = '', named = null, fn = null;
  for (const m of source.matchAll(token)) {
    const [t, text] = m;
    if (t.startsWith('/*') || t.startsWith('//')) continue;
    if (text !== undefined) {
      const one = { line: source.slice(0, m.index).split('\n').length, fn, text: unquoted(text), before: source.slice(from, m.index), calls: calls.map((c) => ({ ...c })) };
      // Two next to each other are one
      if (last.startsWith('"')) out.at(-1).text += one.text;
      else out.push(one);
    } else if (t === '(') {
      if (!depth && !calls.length) named = word;
      calls.push({ name: word, arg: 0, at: m.index });
    } else if (t === ')') {
      calls.pop();
    } else if (t === ',' && calls.length) {
      calls.at(-1).arg++;
    } else if (t === ';' || t === '{' || t === '}') {
      if (t === '{' && !depth++) fn = last === ')' ? named : null;
      if (t === '}' && !--depth) fn = null;
      calls = [];
      from = m.index + 1;
    }
    word = /^\w/.test(t) ? t : '';
    last = t;
  }
  return out;
}

const roomIn = (source, what) => Number(source.match(what)?.[1]) - 1;

/**
 * @param read   gives a file of the tree by its path
 * @param names  the paths of the tree
 * @return { room, said }: how long a why can be, and the sentences as they are sent, { text, whole, from }: whole as it
 *         was before it was cut, from, where it is written
 */
export function wordsOf(read, names) {
  const room = Math.min(roomIn(read(VIEW), /\bchar why\[(\d+)\]/), roomIn(read(LINK), /#define DFU_VIEW_WHY\s+(\d+)/));
  if (!(room > 0)) throw new Error(`the room for a why is not found in ${VIEW} and ${LINK}`);
  const by = { failed: [], notBack: [], models: [] }, formats = [], said = [], known = [];
  for (const file of names.filter((n) => /^jbm\/.*\.c$/.test(n) && !ELSEWHERE.test(n))) {
    for (const s of strings(read(file))) {
      const call = s.calls.at(-1), from = `${file}:${s.line}`;
      if (s.fn === 'model_name') by.models.push(s.text);
      // One word is a key or a name; a sentence of one word has its full stop
      if (!/ |\.$/.test(s.text) || s.fn === 'model_name') continue;
      if (s.calls.some((c) => QUIET.test(c.name)) || QUIET_TO.test(s.before) || QUIET_TEXT.includes(s.text)) continue;
      if (call?.name === 'session_fail' && call.arg === 0) by.failed.push(s.text);
      else if (file === 'jbm/start/early_back.c') by.notBack.push(s.text);
      else if (call?.name === 'snprintf' && call.arg === 2) formats.push({ format: s.text, from, file, at: call.at });
      else if (call?.name === 'snprintf' && call.arg > 2) known.push({ text: s.text, from, file, at: call.at, arg: call.arg - 3 });
      else said.push({ whole: s.text, from });
    }
  }
  // Of the models those that are a name to somebody; and the table of names the watches' own firmware has
  by.models = by.models.filter((m) => m.includes(' '));
  const isModel = (x) => by.models.some((m) => m.toLowerCase() === x.toLowerCase());
  for (const { format, from, file, at } of formats) {
    const kinds = conversions(format), parts = known.filter((k) => k.file === file && k.at === at);
    let all = FILLS[format]?.(by);
    if (!all && parts.length && kinds.join() === 's') all = parts.map((p) => [p.text]);
    if (!all && !kinds.includes('s')) all = [-5, -2147483648].map((n) => kinds.map(() => n));
    if (!all?.length) throw new Error(`${from}: nobody here knows what goes into "${format}" (FILLS)`);
    for (const values of all) said.push({ whole: printed(format, values), from });
  }
  // Strings that an snprintf() of "%s" alone takes, whose format is no sentence
  for (const k of known) if (!formats.some((f) => f.file === k.file && f.at === k.at)) said.push({ whole: k.text, from: k.from });
  return { room, said: said.filter((s) => !isModel(s.whole) && !QUIET_WHOLE.includes(s.whole)).map((s) => ({ text: s.whole.slice(0, room), ...s })) };
}

const paths = (dir, at) => readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? paths(dir, `${at}/${e.name}`) : [`${at}/${e.name}`]));

// The sources in a checkout of JanusOS: as they lie there, and of each release of JBM that it has the tag of
export function sourcesIn(dir) {
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
  const out = [{ name: 'the checkout', read: (n) => readFileSync(join(dir, n), 'utf8'), names: paths(dir, 'jbm') }];
  let tags = [];
  try {
    tags = git('tag', '--list', 'v*', 'jbm-v*').split('\n').filter(Boolean);
  } catch { /* The sources alone, without their history */ }
  for (const tag of tags) out.push({ name: tag, read: (n) => git('show', `${tag}:${n}`), names: git('ls-tree', '-r', '--name-only', tag, 'jbm').split('\n') });
  return out;
}
