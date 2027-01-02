// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * lib/watch-words.js against JBM's source: each sentence JBM can send has its reason, and the page something to say to
 * it. It needs a checkout of JanusOS, which it only reads, in $JANUS_OS: .github/ci.sh words. Without one only the
 * reading of the source is tested, at a few lines of C.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { REASONS } from '../lib/reasons.js';
import { watchWords } from '../lib/watch-words.js';
import { detailOf, troubleOf } from '../page/troubles.js';
import en from '../page/texts/en.js';
import zh from '../page/texts/zh.js';
import { sourcesIn, wordsOf } from './jbm-words.mjs';

const { JANUS_OS } = process.env;

// The sentences the page does not know, as they are sent, each with where it is written
const unknown = (said) => said.filter(({ text }) => watchWords(text).reason === 'watch-said').map(({ from, text }) => `${from}: ${text}`);

// A JBM of a few lines, and body in its menu
const made = (body) => {
  const files = { 'jbm/session/include/jbm/session/view.h': 'struct v {\n\tchar why[64];\n};', 'dfu/include/dfu/dfu.h': '#define DFU_VIEW_WHY 64\n',
    'jbm/watch/model.c': 'const char *model_name(enum model m)\n{\n\treturn "HK10 ULTRA3";\n}\n',
    'jbm/start/early_back.c': 'static int f(const char **why)\n{\n\t*why = "the two tables do not agree";\n\treturn -1;\n}\n',
    'jbm/front/ui.c': 'static const char *s = "A text of its screen.";', 'jbm/session/menu.c': body };
  return wordsOf((n) => files[n], Object.keys(files)).said.map((s) => s.text);
};

test('a sentence is found wherever it is, and the log\'s and the screen\'s own are none', () => {
  assert.deepEqual(made('/* "In a comment." */ void f(void)\n{\n\tLOG_INF("for the log alone, %d", g(1));\n\tif (strcmp(a, "compared to this") == 0)\n\t\tfallback_clear("starting it");\n}'), []);
  for (const c of ['static const char *const WHY[] = { "The moon is full." };', 'const char *f(void)\n{\n\treturn a ? NULL : "The moon is full.";\n}', '#define WHY "The moon is full."\n',
    'void f(void)\n{\n\tLOG_INF("no: %d", 1);\n\trefuse(ERR, "The moon "\n\t       "is full.");\n}', 'void f(void)\n{\n\tsnprintf(why, sizeof(why), "%s", a ? "The moon is full." : b);\n}'])
    assert.deepEqual(made(c), ['The moon is full.'], c);
});

test('one that is put together is given with what goes into it, and as the view cuts it', () => {
  assert.deepEqual(made('void f(int rc)\n{\n\tsession_fail("Baking a cake", rc);\n}\nvoid session_fail(const char *what, int rc)\n{\n\tsnprintf(why, sizeof(why), "%s failed (%d)", what, rc);\n}'),
    ['Baking a cake failed (-5)', 'Baking a cake failed (-2147483648)']);
  assert.deepEqual(made('void f(void)\n{\n\tsnprintf(why, sizeof(why), "The cake failed: %s.", a ? "no eggs" : "it is burnt");\n}'), ['The cake failed: no eggs.', 'The cake failed: it is burnt.']);
  assert.deepEqual(made('void f(void)\n{\n\tsnprintf(why, sizeof(why), "Not restored: %s.", why);\n}'), ['Not restored: the two tables do not agree.']);
  assert.deepEqual(made('void f(void)\n{\n\tsnprintf(why, sizeof(why), "%s needs a boot manager of its own.", model_name(m));\n}'), ['HK10 ULTRA3 needs a boot manager of its own.']);
  const long = `${'So long a sentence '.repeat(5)}ends here.`;
  assert.deepEqual(made(`const char *s = "${long}";`), [long.slice(0, 63)]);
  // Put together from what nobody here knows of: said, and not left out
  assert.throws(() => made('void f(void)\n{\n\tsnprintf(why, sizeof(why), "The %s is full.", what());\n}'), /nobody here knows what goes into "The %s is full\."/);
});

test('each sentence of JBM, and of each release of it, has its reason and a text in both languages', { skip: !JANUS_OS && 'JANUS_OS is not set: a checkout of JanusOS' }, (t) => {
  for (const { name, read, names } of sourcesIn(JANUS_OS)) {
    const { said } = wordsOf(read, names);
    t.diagnostic(`${name}: ${new Set(said.map((s) => s.text)).size} sentences`);
    // Fewer than there ever were: the source is not read as it is written any more
    assert.ok(said.length > 90, name);
    assert.deepEqual(unknown(said), [], `${name}: these are not in lib/watch-words.js`);
    for (const { text } of said) {
      const why = watchWords(text), kind = troubleOf(why);
      assert.ok(REASONS.includes(why.reason), text);
      for (const all of [en, zh]) for (const part of ['title', 'lead']) assert.ok(all[`trouble.${kind}.${part}`], `${text}: trouble.${kind}.${part}`);
      assert.doesNotMatch(detailOf(why), /NaN|undefined/, text);
    }
  }
});
