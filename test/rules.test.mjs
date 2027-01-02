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
import { actionWhy, atLeast, behind, jbmOf, missing, newer, powerWhy } from '../lib/rules.js';
import { packets } from './make.mjs';
import { OTHER, WATCHES, checkWatch, watchByKey } from '../lib/watches.js';
import { program } from './user.mjs';

const image = (d) => packets(d, () => new Uint8Array(32));
const pkg = { images: [{ id: IMG.HCPU, body: image(program(4096, 'JanusOS 0.0.1')) }] };
const file = (more) => ({ kind: 'janus', model: 'hk10promaxplus', checked: true, pkg, ...more });
const newJbm = (more) => file({ kind: 'jbm', version: '0.0.2', ...more });
const view = (more) => ({ screen: SCREEN.MENU, battery: 80, charging: true, canInstall: true, canBoot: true, installed: true, ...more });
const base = { conn: 'on', watch: 'hk10promaxplus', bad: [] };
const jbm = (more, v) => ({ ...base, program: 'jbm', version: 'Janus Boot Manager 0.0.1', model: 'hk10promaxplus', trust: 'sealed', takenOver: true, view: view(v), ...more });
const janus = (more) => ({ ...base, program: 'janus', model: 'hk10promaxplus', trust: 'sealed', ...more });
const stock = (more) => ({ ...base, program: 'stock', name: 'HK10 PRO MAX+', ...more });
const why = (r) => r?.reason ?? null;

test('a write begins with everything known, and with nothing less', () => {
  assert.equal(missing('install', jbm(), file(), false), null);
  assert.equal(missing('update', janus(), file(), false), null);
  assert.equal(missing('self-update', jbm(), newJbm(), false), null);
  assert.equal(missing('send-jbm', stock(), file({ kind: 'stock' }), true), null);
  // A program from before the session, which takes plain messages
  assert.equal(missing('update', janus({ trust: 'plain' }), file(), false), null);
  assert.equal(missing('self-update', jbm({ trust: 'plain' }), newJbm(), false), null);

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
    ['package-not-linked', 'self-update', jbm(), { kind: 'jbm', version: '0.0.2', pkg: { images: [{ id: IMG.JBM, body: image(new Uint8Array(4096)) }] } }],
    ['not-agreed', 'install', jbm({ takenOver: false })],
    ['not-agreed', 'install', jbm({ takenOver: undefined })],
    ['not-agreed', 'send-jbm', stock()],
    ['charger', 'install', jbm({}, { charging: false })],
    ['battery-unknown', 'install', jbm({}, { battery: null })],
    ['battery-low', 'install', jbm({}, { battery: 49 })],
    ['battery-low', 'self-update', jbm({}, { battery: 0 }), { kind: 'jbm', version: '0.0.2' }],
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

/*
 * Into the RAM: on whatever watch it is, at JBM's menu, or from JanusOS, which goes there first. It writes nothing, so
 * it needs neither a charger nor a battery, but the program has to be for this watch
 */
test('a program into the RAM: on any watch, made for it by all that is said, or by the user\'s word', () => {
  const ram = (more) => file({ kind: 'ram', pkg: { images: [] }, ...more });
  const say = (f, x, agreed) => why(actionWhy('load-ram', f, x) ?? missing('load-ram', f, x, agreed));
  const at = (more, v) => jbm({ ramLoad: true, ...more }, v);
  const views = [{}, { backupOnly: true, canInstall: false }, { backupOnly: true, noBackup: true, canInstall: false }, { battery: 1, charging: false }, { battery: null, takenOver: true }];
  for (const watch of ['hk10promax', 'hk10promaxplus', OTHER.key]) {
    // Whichever was picked, the watch that is there counts
    for (const v of views) for (const takenOver of [true, false, undefined]) assert.equal(say(at({ watch, takenOver, bad: [{ reason: 'model-other' }] }, v), ram(), false), null);
    assert.equal(say(janus({ watch }), ram(), false), null);
    for (const f of [at({ watch, model: 'unknown' }), at({ watch, model: undefined })]) {
      assert.equal(say(f, ram(), false), 'fit-unknown');
      // The same word on both sides, for no watch there is
      assert.equal(say(f, ram({ model: f.model ?? null }), false), 'fit-unknown');
      assert.equal(say(f, ram(), true), null);
      assert.equal(say(f, ram({ model: null }), true), null);
    }
    const closed = [
      ['fit-unknown', at(), { model: null }], ['fit-unknown', at(), { model: 'hk11' }], ['fit-unknown', janus({ model: undefined })],
      // No word of the user's changes these
      ['package-model', at(), { model: 'hk10promax' }, true], ['package-model', janus(), { model: 'hk10promax' }, true],
      ['no-ram-load', at({ ramLoad: false }), {}, true], ['no-ram-load', at({ ramLoad: undefined }), {}, true],
      ['not-trusted', at({ trust: undefined }), {}, true], ['not-trusted', janus({ trust: undefined }), {}, true],
      ['package-unchecked', at(), { checked: undefined }, true],
      ['jbm-starting', at({ view: undefined }), {}, true], ['not-jbm', stock(), {}, true],
      ...Object.values(SCREEN).filter((x) => x !== SCREEN.MENU).map((screen) => ['not-at-menu', at({}, { screen }), {}, true]),
      ...['stock', 'janus', 'code', 'jbm', null].map((kind) => ['package-kind', at(), { kind }, true]),
    ];
    for (const [reason, f, more, agreed = false] of closed) assert.equal(say({ ...f, watch }, ram(more), agreed), reason, `${reason}, ${watch}`);
    assert.equal(why(actionWhy('load-ram', at({ watch }))), 'no-package');
  }
});

test('each action only where the watch takes it', () => {
  const say = (action, f, x) => why(actionWhy(action, f, x));
  for (const a of ['send-jbm', 'install', 'update', 'self-update', 'load-ram', 'backup', 'restore', 'start', 'reboot', 'to-menu', 'restart-janus', 'to-jbm']) {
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
  assert.equal(say('dance', jbm()), 'no-such-action');
});

test('the watch\'s own firmware back: from JBM\'s menu, as long as it is there, also of a flash that is only read', () => {
  const say = (f) => why(actionWhy('restore', f) ?? missing('restore', f, undefined, false));
  const there = (more, v) => jbm({ takenOver: false, ...more }, { installed: false, canBoot: false, ...v });
  for (const watch of ['hk10promax', 'hk10promaxplus', OTHER.key]) {
    for (const model of ['hk10promaxplus', 'unknown', undefined]) {
      const on = (more, v) => there({ watch, model, ...more }, v);
      assert.equal(say(on()), null);
      assert.equal(say(on({ takenOver: undefined }, { backupOnly: true, canInstall: false, battery: 3, charging: false })), null);
      assert.equal(say(on({ trust: 'plain' })), null);
      assert.equal(say(on({ trust: undefined })), 'not-trusted');
      assert.equal(say(on({ takenOver: true })), 'taken-over');
      assert.equal(say(on({}, { takenOver: true })), 'taken-over');
      assert.equal(say(on({}, { backupOnly: true, noBackup: true })), 'flash-unreadable');
      assert.equal(say(on({ view: undefined })), 'jbm-starting');
      for (const screen of Object.values(SCREEN).filter((x) => x !== SCREEN.MENU)) assert.equal(say(on({}, { screen })), 'not-at-menu');
      assert.equal(say({ ...on(), program: 'janus' }), 'not-jbm');
      assert.equal(say({ ...on(), program: 'stock' }), 'not-jbm');
    }
  }
});

test('a boot manager from before the session: updated first, and JanusOS then through the new one', () => {
  const old = (more, v) => jbm({ trust: 'plain', version: 'Janus Boot Manager 0.0.1-1a2b3c4', ...more }, v);
  const say = (action, f, x) => why(actionWhy(action, f, x) ?? missing(action, f, x, false));
  for (const kind of ['janus', 'code']) assert.deepEqual(missing('install', old(), file({ kind }), true), { reason: 'jbm-behind', version: 'Janus Boot Manager 0.0.1-1a2b3c4' });
  // Said before what the user would do something about for nothing
  assert.equal(say('install', old({}, { charging: false, battery: 3 }), file()), 'jbm-behind');
  assert.equal(say('install', old({}, { screen: SCREEN.WAITING }), file()), 'jbm-behind');
  // Whatever number either of them says
  for (const version of ['0.0.1', '0.0.0', undefined]) assert.equal(say('self-update', old({ version: 'Janus Boot Manager 0.9.0' }), newJbm({ version })), null);
  // What it does for a watch as ever, and what the user can do about JanusOS alone
  for (const action of ['start', 'backup', 'reboot']) assert.equal(say(action, old()), null);
  assert.equal(say('load-ram', old({ ramLoad: true }), file({ kind: 'ram' })), null);
  // JanusOS says nothing of the JBM beside it: asked again there
  assert.equal(say('update', janus({ trust: 'plain' }), file()), null);
  // Only one that can be updated: not before the takeover, nor by JBM's word alone, its table not there yet
  for (const takenOver of [false, undefined]) for (const v of [{}, { takenOver: true }]) {
    assert.equal(say('self-update', old({ takenOver }, v), file({ kind: 'jbm' })), 'not-taken-over');
    assert.equal(missing('install', old({ takenOver }, v), file(), true), null);
  }
  for (const f of [jbm(), old({ trust: 'sealed' })]) assert.equal(behind(f), false);
  assert.equal(behind(old()), true);
  assert.equal(behind(janus({ trust: 'plain', takenOver: true })), false);
});

test('what is known of the JBM of a watch: by itself, or by the JanusOS beside it', () => {
  for (const version of ['0.0.2', '0.0.1-1a2b3c4', '0.0.1-1a2b3c4+debug', '0.0.2-dirty']) {
    assert.equal(jbmOf(jbm({ version: `Janus Boot Manager ${version}` })), version);
    assert.equal(jbmOf(janus({ version: 'JanusOS 0.0.9', jbm: version })), version);
  }
  // What it does not say is not known, and neither is what is no version
  for (const f of [jbm({ version: undefined }), jbm({ version: 'JanusOS 0.0.2' }), jbm({ version: 'Janus Boot Manager test' }), jbm({ version: 'Janus Boot Manager ' }),
    janus({ version: 'JanusOS 0.0.2' }), janus({ jbm: null }), janus({ jbm: 'test' }), stock(), { conn: 'off' }]) assert.equal(jbmOf(f), null);
});

test('which of two versions is the newer: only where both are known', () => {
  const up = ['0.0.1-1a2b3c4', '0.0.1', '0.0.2-dirty', '0.0.2', '0.0.10', '0.1.0'];
  up.forEach((a, i) => up.forEach((b, k) => assert.deepEqual([newer(a, b), atLeast(a, b)], [i > k, i >= k], `${a}, ${b}`)));
  for (const none of [null, undefined, '', 'test']) for (const say of [newer, atLeast]) assert.deepEqual([say(none, '0.0.1'), say('0.0.1', none), say(none, none)], [false, false, false]);
});

test('JanusOS goes through a JBM as new as it needs, and through none that is older or not known', () => {
  const say = (version, needs, more) => why(missing('install', jbm({ version: version && `Janus Boot Manager ${version}`, ...more }), file({ needs }), true));
  for (const [version, needs] of [['0.0.1', '0.0.1'], ['0.0.2', '0.0.1'], ['0.0.10', '0.0.9'], ['0.0.2-dirty', '0.0.1'], ['0.0.1-1a2b3c4', '0.0.0'], ['0.0.1', null], ['0.0.1-1a2b3c4', undefined], [undefined, null]]) assert.equal(say(version, needs), null, `${version}, ${needs}`);
  for (const [version, needs] of [['0.0.1', '0.0.2'], ['0.0.2-1a2b3c4', '0.0.2'], ['0.0.2-dirty', '0.0.2'], ['0.0.9', '0.0.10'], [undefined, '0.0.1'], ['test', '0.0.0']]) assert.equal(say(version, needs), 'jbm-behind', `${version}, ${needs}`);
  assert.deepEqual(missing('install', jbm(), file({ needs: '0.0.2' }), true), { reason: 'jbm-behind', version: 'Janus Boot Manager 0.0.1', needs: '0.0.2' });
  // Before the takeover too, where JBM takes no update of its own; and before what the user would do something about for nothing
  assert.equal(say('0.0.1', '0.0.2', { takenOver: false }), 'jbm-behind');
  assert.equal(say('0.0.1', '0.0.2', { view: view({ battery: 3, charging: false }) }), 'jbm-behind');
  assert.equal(say('0.0.1', '0.0.2', { view: view({ screen: SCREEN.WAITING }) }), 'jbm-behind');
  // From JanusOS the watch goes to JBM first, which is asked again
  for (const beside of ['0.0.1', null]) assert.equal(missing('update', janus({ jbm: beside }), file({ needs: '0.0.2' }), false), null);
});

test('JBM is not replaced by an equal or older one, nor where one of the two is not known; but by a file of the user\'s own', () => {
  const say = (version, comes, more) => why(missing('self-update', jbm({ version: version && `Janus Boot Manager ${version}` }), newJbm({ version: comes, ...more }), false));
  for (const [version, comes] of [['0.0.1', '0.0.2'], ['0.0.2-1a2b3c4', '0.0.2'], ['0.0.2-dirty', '0.0.2'], ['0.0.9', '0.0.10']]) assert.equal(say(version, comes), null, `${version}, ${comes}`);
  for (const [version, comes] of [['0.0.2', '0.0.2'], ['0.0.3', '0.0.2'], ['0.0.2', '0.0.2-1a2b3c4'], ['0.0.10', '0.0.9']]) {
    assert.equal(say(version, comes), 'jbm-newest', `${version}, ${comes}`);
    assert.equal(say(version, comes, { own: true }), null);
  }
  for (const [version, comes] of [[undefined, '0.0.2'], ['test', '0.0.2'], ['0.0.1', undefined], ['0.0.1', null]]) {
    assert.equal(say(version, comes), 'jbm-unknown', `${version}, ${comes}`);
    assert.equal(say(version, comes, { own: true }), null);
  }
  assert.deepEqual(missing('self-update', jbm(), newJbm({ version: '0.0.1' }), false), { reason: 'jbm-newest', version: 'Janus Boot Manager 0.0.1', offered: '0.0.1' });
  // All the rest holds for the user's own as well
  assert.equal(why(missing('self-update', jbm({}, { battery: 3 }), newJbm({ own: true }), false)), 'battery-low');
  assert.equal(why(missing('self-update', jbm(), newJbm({ own: true, checked: false }), false)), 'package-unchecked');
});

test('a partition table there cannot be: nothing is written, whatever else is right; a backup and a program for RAM are', () => {
  const strange = (f) => ({ ...f, takenOver: false, strangeTable: true, version: 'JanusOS 0.0.0' }), stop = { reason: 'table-unknown', version: 'JanusOS 0.0.0' };
  // Each of them goes on another watch, by a file of the user's own too, and with their word for it
  const writes = [['install', jbm(), 'janus'], ['install', jbm(), 'code'], ['update', janus(), 'janus'], ['send-jbm', stock(), 'stock'], ['self-update', jbm({ version: 'Janus Boot Manager 0.0.0' }), 'jbm'], ['restore', jbm({ takenOver: false })]];
  for (const [action, f, kind] of writes) {
    const x = kind && file({ kind, version: '0.0.1' });
    assert.equal(actionWhy(action, f, x) ?? missing(action, f, x, true), null, action);
    for (const agreed of [false, true]) for (const watch of [f.watch, OTHER.key, null]) assert.deepEqual(missing(action, strange({ ...f, watch }), x, agreed), stop, action);
  }
  // What JBM says of itself changes nothing
  for (const v of [{ takenOver: true }, { takenOver: false }, { screen: SCREEN.WAITING }]) assert.deepEqual(missing('install', strange(jbm({}, v)), file(), true), stop);
  const f = strange(jbm({ ramLoad: true })), x = file({ kind: 'ram', pkg: { images: [] } });
  assert.equal(actionWhy('backup', f) ?? missing('backup', f), null);
  assert.equal(actionWhy('load-ram', f, x) ?? missing('load-ram', f, x, true), null);
  assert.equal(actionWhy('start', f) ?? missing('start', f), null);
});

const TAKES = ['send-jbm', 'backup', 'load-ram', 'restore', 'reboot', 'to-menu'];
const other = (more) => stock({ watch: OTHER.key, name: 'HK12 ULTRA4', ...more });

test('JBM goes on a watch the page does not know with everything known, and with nothing less', () => {
  const send = (f, x, agreed = true) => why(actionWhy('send-jbm', f, x) ?? missing('send-jbm', f, x, agreed));
  // The JBM of the Pro Max is in the package of each of the two
  for (const model of ['hk10promax', 'hk10promaxplus']) assert.equal(send(other(), file({ kind: 'stock', model })), null);
  for (const name of ['HK9 PRO', 'HK10 ULTRA 3', 'HK10 PRO MAX+ Call', 'Watch 9', 'ＧＴ']) assert.equal(send(other({ name }), file({ kind: 'stock' })), null, name);
  const closed = [
    ['model-missing', other({ name: undefined })],
    ['model-missing', other({ name: '' })],
    ['model-missing', other({ name: ' ' })],
    // One that is known is not another, by its name alone too
    ['model-missing', other({ name: 'HK10 PRO MAX+' })],
    ['model-missing', other({ name: 'HK10 PRO MAX ' })],
    ['named-other', other({ name: 'HK10 PRO MAX+', bad: [{ reason: 'named-other', model: 'hk10promaxplus' }] })],
    // Of ours, taken for the watch's own
    ['model-missing', other({ name: 'JanusOS' })],
    ['model-missing', other({ name: 'Janus Boot Manager' })],
    ['not-agreed', other(), {}, false],
    ['package-kind', other(), { kind: 'janus' }],
    ['package-kind', other(), { kind: 'code' }],
    ['package-kind', other(), { kind: 'jbm' }],
    ['package-model-missing', other(), { model: null }],
    ['package-model-missing', other(), { model: 'hk11' }],
    // And the JBM of the ULTRA3 is for no other
    ['package-model', other(), { model: 'hk10ultra3' }],
    ['package-model', other({ name: 'HK10 ULTRA3', released: [] }), { model: 'hk10ultra3' }],
    ['package-unchecked', other(), { checked: false }],
    ['package-not-linked', other(), { pkg: { images: [{ id: IMG.HCPU, body: image(new Uint8Array(4096)) }] } }],
    ['not-stock', other({ program: 'jbm', trust: 'sealed', view: view() })],
  ];
  for (const [reason, f, more, agreed] of closed) assert.equal(send(f, file({ kind: 'stock', ...more }), agreed), reason, `${reason}: ${f.name}`);
  // Known, the other rule of the two on its own: nothing begins past either
  for (const model of ['unknown', undefined]) assert.equal(why(missing('send-jbm', other({ program: 'jbm', trust: 'sealed', model }), file({ kind: 'stock' }), true)), 'model-missing');
});

test('a JBM goes to the watches it is for and to no other: by the word of its package, by that of the watch, and by both being known', () => {
  const KEYS = WATCHES.map((w) => w.key), says = { program: 'jbm', name: 'Janus Boot Manager', version: 'Janus Boot Manager 0.0.1', trust: 'sealed', takenOver: true, view: view() };
  // Each watch there can be on its own firmware, and with its JBM; the ULTRA3 with the Pro Max's; and one not known here
  const there = [...WATCHES.flatMap((w) => [[w.key, { program: 'stock', name: w.ble[0] }], [w.key, { ...says, model: w.key }]]),
    ['hk10ultra3', { ...says, model: 'unknown', vendor: { name: 'HK10 ULTRA3' } }], [null, { program: 'stock', name: 'HK12 ULTRA4' }]];
  const went = new Set();
  for (const picked of [...KEYS, OTHER.key]) for (const released of [undefined, [], ['hk10promaxplus'], KEYS]) for (const [is, at] of there) for (const model of [...KEYS, 'hk11', null]) {
    const f = { conn: 'on', watch: picked, released, ...at }, w = picked === OTHER.key ? OTHER : watchByKey(picked), name = `${picked}, for ${released}: ${model} to ${is}, ${at.program} ${at.model ?? ''}`;
    f.bad = checkWatch(w, f);
    const [action, kind] = at.program === 'stock' ? ['send-jbm', 'stock'] : ['self-update', 'jbm'], x = file({ kind, model, version: '0.0.2' });
    // On an ULTRA3 nothing was released for, the JBM that goes on any watch not known here
    const goes = w === OTHER ? action === 'send-jbm' && ['hk10promax', 'hk10promaxplus'].includes(model) && (!is || (is === 'hk10ultra3' && !!released && !released.includes(is))) :
      model === picked && is === picked && at.model !== 'unknown';
    assert.equal(!(actionWhy(action, f, x) ?? missing(action, f, x, true)), goes, name);
    // What is known for sure is enough by itself
    assert.equal(!missing(action, { ...f, bad: [] }, x, true), goes, `missing alone, ${name}`);
    // And so is the package's word, whatever the watch says
    const other = w === OTHER ? model === 'hk10ultra3' : model && model !== picked;
    if (w !== OTHER || action === 'send-jbm') assert.deepEqual(actionWhy(action, { ...f, bad: [] }, x), other ? { reason: 'package-model', model } : null, `the package alone, ${name}`);
    if (goes) went.add(`${model} to ${is}${w === OTHER ? ' as another' : ''}`);
  }
  assert.deepEqual([...went].sort(), ['hk10promax to hk10promax', 'hk10promax to hk10ultra3 as another', 'hk10promax to null as another', 'hk10promaxplus to hk10promaxplus',
    'hk10promaxplus to hk10ultra3 as another', 'hk10promaxplus to null as another', 'hk10ultra3 to hk10ultra3']);
});

test('nothing else is ever done to a watch the page does not know, whatever it is and whatever there is for it', () => {
  const some = (...all) => all;
  const names = some(undefined, '', 'HK12 ULTRA4', 'HK10 PRO MAX+', 'HK10 ULTRA3', 'Janus Boot Manager', 'JanusOS'), models = some(undefined, 'unknown', 'hk10promaxplus', 'hk10ultra3');
  const views = [undefined, ...[SCREEN.MENU, SCREEN.WAITING, SCREEN.RECEIVING, SCREEN.ERROR].flatMap((screen) => [{}, { backupOnly: true }, { noBackup: true, backupOnly: true }, { takenOver: true }].map((x) => view({ screen, ...x })))];
  const files = [undefined, ...['stock', 'janus', 'code', 'jbm'].flatMap((kind) => ['hk10promaxplus', 'hk10ultra3', OTHER.key, null].map((model) => file({ kind, model })))];
  let n = 0;
  for (const program of some(undefined, 'stock', 'jbm', 'janus')) for (const name of names) for (const model of models) for (const v of views) for (const takenOver of some(undefined, false, true)) {
    const f = { conn: 'on', watch: OTHER.key, bad: [], program, name, model, view: v, takenOver, trust: 'sealed' };
    for (const x of files) {
      for (const a of ['install', 'update', 'self-update', 'start', 'restart-janus', 'to-jbm', 'dance']) {
        assert.equal(why(actionWhy(a, f, x)), 'other-watch', a);
        n++;
      }
      for (const a of ['install', 'update', 'self-update']) assert.ok(!x || missing(a, f, x, true), a);
      if (actionWhy('send-jbm', f, x) === null && missing('send-jbm', f, x, true) === null) assert.deepEqual([program, name, x.kind, x.model], ['stock', 'HK12 ULTRA4', 'stock', 'hk10promaxplus']);
    }
  }
  assert.ok(n > 100000, n);
  // Not on a link that is none either
  assert.equal(why(actionWhy('install', { conn: 'off', watch: OTHER.key })), 'other-watch');
  // And each of the rest is open somewhere
  const at = (screen) => ({ conn: 'on', watch: OTHER.key, bad: [], program: 'jbm', model: 'unknown', trust: 'sealed', view: view({ screen }) });
  const open = [['send-jbm', other(), file({ kind: 'stock' })], ['backup', at(SCREEN.MENU)], ['load-ram', { ...at(SCREEN.MENU), ramLoad: true }, file({ kind: 'ram' })], ['restore', at(SCREEN.MENU)], ['reboot', at(SCREEN.MENU)], ['to-menu', at(SCREEN.BACKING_UP)]];
  assert.deepEqual(open.map(([a]) => a), TAKES);
  for (const [a, f, x] of open) assert.equal(actionWhy(a, f, x), null, a);
});
