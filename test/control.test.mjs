// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Restarting the program against the stand-in watch: as JanusOS takes it, and as the
 * JBM, which takes none, refuses it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { REBOOT, reboot } from '../lib/control.js';
import { ModelLink } from './model.mjs';

test('restarted, into itself or JBM', async () => {
  const l = new ModelLink(244, { device: 'janus' });
  await reboot(l, REBOOT.AGAIN);
  await reboot(l, REBOOT.JBM);
  assert.deepEqual(l.reboots, [REBOOT.AGAIN, REBOOT.JBM]);
});

test('refused by a program that takes none, or for a place it does not go', async () => {
  await assert.rejects(reboot(new ModelLink(244), REBOOT.AGAIN), { reason: 'restart-refused', code: 4 });
  await assert.rejects(reboot(new ModelLink(244, { device: 'janus' }), 7), { reason: 'restart-refused', code: 2 });
});
