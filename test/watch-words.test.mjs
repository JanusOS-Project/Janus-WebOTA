// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM's English sentences as reasons (watch-words.js), as they are in the JanusOS the page began
 * with.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { REASONS } from '../lib/reasons.js';
import { FAILED_AT, watchWords } from '../lib/watch-words.js';

test('the sentences JBM has', () => {
  const says = {
    'Put the watch on its charger first.': { reason: 'charger' },
    'The battery is at 38%: let it charge to 50% first.': { reason: 'battery-low', battery: 38, least: 50 },
    'JanusOS did not start, several times in a row.': { reason: 'failed-trials' },
    'The web page went: JanusOS did not all come in.': { reason: 'link-gone' },
    'Taking the watch over failed (-5)': { reason: 'watch-failed', at: 'take-over', code: -5 },
    'Reading the flash failed (-116)': { reason: 'watch-failed', at: 'read', code: -116 },
  };
  Object.assign(says, {
    'HK10 ULTRA3 (6300) is not a watch JBM knows.': { reason: 'model-unknown', text: 'HK10 ULTRA3 (6300) is not a watch JBM knows.' },
    "The vendor's other slot does not read.": { reason: 'original-bad', text: "The vendor's other slot does not read." },
    'the two tables do not agree': { reason: 'tables-bad', text: 'the two tables do not agree' },
    'Not restored: the two tables do not agree.': { reason: 'tables-bad', text: 'the two tables do not agree' },
    "Not restored: the vendor's other slot holds JBM too.": { reason: 'original-bad', text: "the vendor's other slot holds JBM too" },
    'Not restored: the moon is full.': { reason: 'watch-said', text: 'the moon is full' },
    'JBM installs nothing on this flash.': { reason: 'flash-unknown' },
    'The flash does not read: no backup, no restore.': { reason: 'flash-unreadable' },
    "The watch is taken over: the vendor's firmware is gone.": { reason: 'taken-over' },
    'The watch does not keep it over a restart.': { reason: 'watch-failed', text: 'The watch does not keep it over a restart.' },
    'Writing the table failed (-5).': { reason: 'watch-failed', at: 'table', code: -5 },
    'Writing the table failed (-5): it may not start.': { reason: 'tables-broken', code: -5 },
  });
  // Cut in the middle where the watch's own name is long; on a watch it knows whose JBM is another; its next start's own words,
  // longer than the view
  const long = `${'A'.repeat(32)} (4294967295) is not a watch JB`;
  Object.assign(says, {
    [long]: { reason: 'model-unknown', text: long },
    'HK10 ULTRA3 needs a boot manager of its own.': { reason: 'jbm-foreign', text: 'HK10 ULTRA3 needs a boot manager of its own.' },
    'Its partition table is not one JBM knows.': { reason: 'flash-unknown' },
    'Not restored: the backup table does not read, and neither JBM s': { reason: 'tables-bad', text: 'the backup table does not read, and neither JBM slot holds this JBM' },
    'Not restored: the other JBM slot is not a JBM.': { reason: 'taken-over', text: 'the other JBM slot is not a JBM' },
    'Not powered off: this watch might not turn on again.': { reason: 'not-powered-off' },
    'This JBM runs from RAM.': { reason: 'jbm-in-ram' },
    "Telling the watch's model failed (-5)": { reason: 'watch-failed', at: 'model', code: -5 },
  });
  for (const [s, r] of Object.entries(says)) assert.deepEqual(watchWords(s), r, s);
  // Why its next start did not put the watch's own firmware back, each as JanusOS has it: the view cuts it at 63
  const back = { 'tables-bad': ['its flash is a chip JBM cannot write', 'the table at 0x0 does not read', 'the two tables do not agree', 'the table runs no code slot',
    'the boot record does not read', 'an install was cut as it wrote the backup table', 'JBM does not know which vendor slot it is in',
    "JBM's slot does not read", 'the backup table did not write'],
  'original-bad': ["the vendor's other slot is not in the flash", "the vendor's other slot has no image it can run", "the vendor's other slot does not read",
    "the vendor's other slot does not hold a program", "the vendor's other slot holds JBM too", "the vendor's other slot is the one JBM is in"] };
  for (const [reason, texts] of Object.entries(back)) {
    for (const text of texts) assert.deepEqual(watchWords(`Not restored: ${text}.`.slice(0, 63)), { reason, text });
  }
  assert.deepEqual([watchWords(''), watchWords(undefined)], [null, null]);
});

test('one it does not know comes through as it is', () => {
  for (const s of ['The moon is full.', 'HK12 (1) is not a watch J', 'Baking a cake failed (-5)', 'toString', 'constructor']) assert.deepEqual(watchWords(s), { reason: 'watch-said', text: s });
});

test('each gives a reason of the list', () => {
  assert.ok(FAILED_AT.length > 0);
  for (const s of ['x', 'The battery is at 1%: let it charge to 50% first.', 'Preparing failed (1)', 'The package does not fit.'])
    assert.ok(REASONS.includes(watchWords(s).reason));
});
