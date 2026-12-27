// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What may be done now (rules.js): nothing is written with a check missing or unknown, and each
 * action is open only where the watch takes it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { IMG } from '../lib/protocol.js';
import { SCREEN } from '../lib/remote.js';
import { actionWhy, missing, powerWhy } from '../lib/rules.js';
import { packets } from './make.mjs';
import { program } from './user.mjs';

const image = (d) => packets(d, () => new Uint8Array(32));
const pkg = { images: [{ id: IMG.HCPU, body: image(program(4096, 'JanusOS 0.0.1')) }] };
const file = (more) => ({ kind: 'janus', model: 'hk10promaxplus', checked: true, pkg, ...more });
const view = (more) => ({ screen: SCREEN.MENU, battery: 80, charging: true, canInstall: true, canBoot: true, installed: true, ...more });
const base = { conn: 'on', watch: 'hk10promaxplus', bad: [] };
const jbm = (more, v) => ({ ...base, program: 'jbm', model: 'hk10promaxplus', trust: 'sealed', takenOver: true, view: view(v), ...more });
const janus = (more) => ({ ...base, program: 'janus', model: 'hk10promaxplus', trust: 'sealed', ...more });
const stock = (more) => ({ ...base, program: 'stock', name: 'HK10 PRO MAX+', ...more });
const why = (r) => r?.reason ?? null;

test('a write begins with everything known, and with nothing less', () => {
  assert.equal(missing('install', jbm(), file(), false), null);
  assert.equal(missing('update', janus(), file(), false), null);
  assert.equal(missing('self-update', jbm(), file({ kind: 'jbm' }), false), null);
  assert.equal(missing('send-jbm', stock(), file({ kind: 'stock' }), true), null);
  // A program from before the session, which takes plain messages
  assert.equal(missing('install', jbm({ trust: 'plain' }), file(), false), null);

  const closed = [
    ['model-missing', 'install', jbm({ model: undefined })],
    ['model-missing', 'install', jbm({ model: 'hk10promax' })],
    ['model-missing', 'install', jbm({ watch: null })],
    ['model-missing', 'update', janus({ model: undefined })],
    ['model-missing', 'send-jbm', stock({ name: undefined })],
    ['model-missing', 'send-jbm', stock({ name: 'HK10 PRO MAX' })],
    ['model-missing', 'send-jbm', stock({ name: 'HK10 PRO MAX+ Call' })],
    ['not-trusted', 'install', jbm({ trust: undefined })],
    ['not-trusted', 'update', janus({ trust: undefined })],
    ['package-model-missing', 'install', jbm(), { model: null }],
    ['package-model-missing', 'install', jbm(), { model: 'hk10promax' }],
    ['package-unchecked', 'install', jbm(), { checked: undefined }],
    ['package-unchecked', 'update', janus(), { checked: false }],
    ['package-not-linked', 'install', jbm(), { pkg: { images: [{ id: IMG.HCPU, body: image(new Uint8Array(4096)) }] } }],
    ['not-agreed', 'install', jbm({ takenOver: false })],
    ['not-agreed', 'install', jbm({ takenOver: undefined })],
    ['not-agreed', 'send-jbm', stock()],
    ['charger', 'install', jbm({}, { charging: false })],
    ['battery-unknown', 'install', jbm({}, { battery: null })],
    ['battery-low', 'install', jbm({}, { battery: 49 })],
    ['battery-low', 'self-update', jbm({}, { battery: 0 })],
    ['jbm-starting', 'install', jbm({ view: undefined })],
  ];
  for (const [reason, action, f, more] of closed) assert.equal(why(missing(action, f, file(more), false)), reason, `${reason}, ${action}`);
  // A yes to the hard truths is a yes to nothing else
  assert.equal(why(missing('install', jbm({ takenOver: false }, { battery: 30 }), file(), true)), 'battery-low');
  assert.equal(missing('install', jbm({ takenOver: false }), file(), true), null);
  assert.equal(powerWhy(view({ battery: 50 })), null);
});

test('what does not write needs none of it', () => {
  for (const a of ['backup', 'start', 'reboot', 'to-menu', 'restart-janus', 'to-jbm']) assert.equal(missing(a, {}, undefined, false), null);
});

test('each action only where the watch takes it', () => {
  const say = (action, f, x) => why(actionWhy(action, f, x));
  for (const a of ['send-jbm', 'install', 'update', 'self-update', 'backup', 'start', 'reboot', 'to-menu', 'restart-janus', 'to-jbm']) {
    assert.equal(say(a, { conn: 'off' }), 'not-connected');
    assert.equal(say(a, jbm({ task: 'backup' })), 'busy');
  }
  assert.equal(say('send-jbm', jbm(), file({ kind: 'stock' })), 'not-stock');
  assert.equal(say('send-jbm', stock(), file()), 'package-kind');
  assert.equal(say('send-jbm', stock(), file({ kind: 'stock' })), null);
  assert.equal(say('install', stock(), file()), 'not-jbm');
  assert.equal(say('install', jbm({ view: undefined }), file()), 'jbm-starting');
  assert.equal(say('install', jbm({}, { screen: SCREEN.RECEIVING }), file()), 'not-at-menu');
  assert.equal(say('install', jbm({}, { screen: SCREEN.WAITING }), file()), null);
  assert.equal(say('install', jbm({}, { backupOnly: true }), file()), 'flash-unknown');
  assert.equal(say('install', jbm({}, { canInstall: false }), file()), 'flash-unknown');
  assert.equal(say('install', jbm({}, { installed: false, canBoot: false }), file({ kind: 'code' })), 'needs-sys');
  assert.equal(say('install', jbm()), 'no-package');
  assert.equal(say('install', jbm(), file({ model: 'hk10promax' })), 'package-model');
  assert.equal(say('install', jbm({ bad: [{ reason: 'model-other', model: 'hk10promax' }] }), file()), 'model-other');
  assert.equal(say('install', jbm(), file()), null);
  assert.equal(say('update', jbm(), file()), 'not-janus');
  assert.equal(say('update', janus(), file()), null);
  assert.equal(say('self-update', jbm({ takenOver: false }), file({ kind: 'jbm' })), 'not-taken-over');
  assert.equal(say('self-update', jbm(), file({ kind: 'jbm' })), null);
  assert.equal(say('start', jbm({}, { canBoot: false, checking: true })), 'checking');
  assert.equal(say('start', jbm({}, { canBoot: false })), 'failed-trials');
  assert.equal(say('start', jbm({}, { canBoot: false, installed: false })), 'not-installed');
  assert.equal(say('backup', jbm({}, { noBackup: true })), 'flash-unreadable');
  assert.equal(say('to-menu', jbm()), 'at-menu');
  assert.equal(say('to-menu', jbm({}, { screen: SCREEN.RECEIVING })), null);
  assert.equal(say('reboot', jbm({}, { screen: SCREEN.ERROR })), null);
  assert.equal(say('reboot', jbm({}, { screen: SCREEN.RECEIVING })), 'not-at-menu');
  assert.equal(say('to-jbm', jbm()), 'not-janus');
  assert.equal(say('restore', jbm()), 'no-such-action');
});
