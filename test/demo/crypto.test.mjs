// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The demo's cryptography: against the session's vectors (test/session.json), and against node's own with
 * bytes made up anew each time. The made-up watch's side of the session runs here on the demo's node:crypto and
 * Buffer, as it does in the browser.
 */
import assert from 'node:assert/strict';
import crypto, { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { MSG, fragments, message, parseMessage } from '../../lib/protocol.js';
import { Frames, Opener, Sealer, Session, commitment, keyId, pairing, proof, publicKey, sendingKeys } from '../../lib/session.js';
import { Clock, realClock } from '../clock.mjs';
import { AesGcm } from './crypto/aes-gcm.mjs';
import * as shim from './crypto/node.mjs';
import { publicOf, shared } from './crypto/p256.mjs';
import { hkdf, hmac, sha256 } from './crypto/sha256.mjs';
import { keyOf, subtle } from './crypto/web.mjs';

const V = JSON.parse(readFileSync(new URL('../session.json', import.meta.url)));
const NodeBuffer = globalThis.Buffer;
const un = (hex) => new Uint8Array(NodeBuffer.from(hex, 'hex'));
const hex = (b) => NodeBuffer.from(b).toString('hex');
const random = (n) => new Uint8Array(crypto.randomBytes(n));
const demo = { subtle, getRandomValues: (b) => webcrypto.getRandomValues(b) };
const P256 = { name: 'ECDH', namedCurve: 'P-256' }, HMAC = { name: 'HMAC', hash: 'SHA-256', length: 256 };
const secretOf = (d) => keyOf('private', P256, false, ['deriveBits'], un(d));
const hmacKey = (k) => subtle.importKey('raw', un(k), HMAC, false, ['sign']);
const aesKey = (k, use) => subtle.importKey('raw', un(k), 'AES-GCM', false, [use]);

// Around the blocks of 16 and 64 bytes, and as long as a message
const LENGTHS = [0, 1, 15, 16, 17, 31, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 4372];

test('SHA-256, HMAC and HKDF are node\'s', () => {
  for (const n of LENGTHS) {
    const data = random(n), key = random(n % 100);
    assert.equal(hex(sha256(data)), crypto.createHash('sha256').update(data).digest('hex'), `${n} bytes`);
    assert.equal(hex(hmac(key, data)), crypto.createHmac('sha256', key).update(data).digest('hex'), `${n} bytes`);
  }
  for (const n of [16, 32, 100]) {
    const [secret, salt, info] = [random(32), random(32), random(16)];
    assert.equal(hex(hkdf(secret, salt, info, n)), hex(crypto.hkdfSync('sha256', secret, salt, info, n)));
  }
});

test('P-256 is node\'s', () => {
  for (let i = 0; i < 8; i++) {
    const [a, b] = [0, 1].map(() => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return e; });
    const mine = new Uint8Array(32);
    // node leaves out the zeros a key begins with
    mine.set(a.getPrivateKey(), 32 - a.getPrivateKey().length);
    assert.equal(hex(publicOf(mine)), a.getPublicKey('hex'));
    assert.equal(hex(shared(mine, new Uint8Array(b.getPublicKey()))), a.computeSecret(b.getPublicKey(), null, 'hex'));
  }
  // The least and the greatest key, the second the first's mirror image
  const one = new Uint8Array(32), last = un('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632550');
  one[31] = 1;
  assert.equal(hex(publicOf(one).subarray(0, 33)), hex(publicOf(last).subarray(0, 33)));
  for (const no of [new Uint8Array(32), un('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'), new Uint8Array(31)]) assert.throws(() => publicOf(no));
});

test('AES-256-GCM is node\'s, and what was changed is not opened', () => {
  for (const n of LENGTHS) {
    const key = random(32), iv = random(12), data = random(n), g = new AesGcm(key);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const due = [c.update(data, null, 'hex') + c.final('hex'), c.getAuthTag().toString('hex')];
    const { sealed, tag } = g.seal(iv, data);
    assert.deepEqual([hex(sealed), hex(tag)], due, `${n} bytes`);
    assert.equal(hex(g.open(iv, sealed, tag)), hex(data));
    tag[n % 16] ^= 1;
    assert.equal(g.open(iv, sealed, tag), null);
    tag[n % 16] ^= 1;
    if (!n) continue;
    sealed[n >> 1] ^= 0x10;
    assert.equal(g.open(iv, sealed, tag), null);
  }
});

test('the page\'s side of the session, by its vectors', async () => {
  for (const v of V.pair) {
    const pair = un(v.pair), B = un(v.watch_public), na = un(v.client_nonce), nb = un(v.watch_nonce);
    assert.equal(hex(await commitment(demo, pair, B, nb)), v.commitment);
    const { number, key } = await pairing(demo, { pair, mine: secretOf(v.client_private), theirs: await publicKey(demo, B), B, na, nb });
    assert.deepEqual([number, hex(await keyId(demo, key)), hex(await proof(demo, key, na, nb))], [v.number, v.id, v.proof], v.name);
    const k = await sendingKeys(demo, key, na, nb);
    assert.deepEqual([hex(k.toWatch.bytes), hex(k.toClient.bytes)], [v.to_watch, v.to_client]);
  }
  for (const v of V.resume) {
    const key = await hmacKey(v.key);
    assert.deepEqual([hex(await keyId(demo, key)), hex(await proof(demo, key, un(v.client_nonce), un(v.watch_nonce)))], [v.id, v.proof], v.name);
  }
  for (const v of V.seal) assert.equal(hex(await new Sealer(demo, await aesKey(v.key, 'encrypt'), v.sequence - 1).seal(un(v.message))), v.sealed, v.name);
  for (const v of V.receive) {
    const o = new Opener(demo, await aesKey(v.key, 'decrypt')), got = [];
    for (const s of v.sealed) { const m = await o.open(un(s)); got.push(m && hex(m)); }
    assert.deepEqual([got, o.ends], [v.taken, v.ends], v.name);
  }
  for (const v of V.keys_refused) assert.equal(await publicKey(demo, un(v.public)), null, v.name);
});

test('a key goes where IndexedDB keeps it and is one afterwards, and does only what it is for', async () => {
  const { privateKey, publicKey: mine } = await subtle.generateKey(P256, false, ['deriveBits']);
  await assert.rejects(subtle.exportKey('raw', privateKey));
  assert.equal(hex(await subtle.exportKey('raw', mine)), hex(publicOf(privateKey.bytes)));
  const key = await hmacKey('07'.repeat(32));
  assert.equal(hex(await keyId(demo, structuredClone(key))), hex(await keyId(demo, key)));
  await assert.rejects(subtle.encrypt({ iv: new Uint8Array(12) }, key, new Uint8Array(1)));
  await assert.rejects(subtle.decrypt({ iv: new Uint8Array(12) }, await aesKey('07'.repeat(32), 'encrypt'), new Uint8Array(16)));
});

// ---- the made-up watch's side

registerHooks({ resolve: (what, from, next) => (what === 'node:crypto' && from.parentURL?.endsWith('watch-session.mjs?demo') ?
  { url: new URL('crypto/node.mjs', import.meta.url).href, shortCircuit: true } : next(what, from)) });
const { WatchSession, WatchTrust, untrusted } = await import('../watch-session.mjs?demo');
globalThis.Buffer = shim.Buffer;

for (const c of V.connections) {
  test(`the watch's side of a whole connection: ${c.name}`, () => {
    const nonces = c.watch_random.map(un), t = new WatchTrust({ clock: new Clock().realm(), user: () => 'by hand', random: () => shim.Buffer.from(nonces.shift()) });
    if (c.key && c.name.startsWith('resumed')) t.key = shim.Buffer.from(un(c.key));
    const out = [], rx = new Frames();
    const s = new WatchSession(t, { send: (m, sealed) => out.push(...fragments(sealed ? s.seal(m) : m, c.mtu, sealed ? 2 : 1)), end() {} });
    const program = (id) => un(c.steps.find((x) => x.from === 'watch' && !x.message.startsWith('8f0002008000') && parseMessage(un(x.message)).id === id + 1).message);
    for (const step of c.steps) {
      if (step.user) s.answered({ allows: 'allows', refuses: 'refuses', 'does nothing': 'nothing' }[step.user]);
      else if (step.from === 'watch') assert.deepEqual(out.splice(0).map(hex), step.frames, step.message.slice(0, 20));
      else {
        for (const m of step.frames.map((f) => rx.push(un(f))).filter(Boolean)) {
          const { id, body } = parseMessage(m.category === 2 ? s.open(m.bytes) : m.bytes);
          const own = m.category === 1 ? s.plain(id, body) : null;
          for (const a of own ?? (m.category === 2 || id === MSG.DEVICE_INFO ? [program(id)] : untrusted(id))) s.send(a, m.category === 2);
        }
      }
    }
  });
}

test('both sides, with keys made up here: allowed, then known again', async () => {
  const trust = new WatchTrust({ clock: realClock, user: () => 'by hand', random: shim.randomBytes }), numbers = [];
  let kept = null;
  const connect = async () => {
    const link = { clock: realClock, mtu: 244, connected: true, live: true, disconnect() { this.connected = false; } }, frames = new Frames();
    const w = new WatchSession(trust, { send: (m, sealed) => out(m, sealed), end() {} });
    const out = (m, sealed) => { for (const f of sealed ? fragments(w.seal(m), 244, 2) : fragments(m, 244)) queueMicrotask(() => link.onNotify(f)); };
    link.write = async (f) => {
      const m = frames.push(f);
      if (!m) return;
      if (m.category === 2) return out(w.open(m.bytes), true);
      const { id, body } = parseMessage(m.bytes);
      for (const a of w.plain(id, body) ?? [message(MSG.DEVICE_INFO_RSP, Object.assign(new Uint8Array(962), { 2: 6, 348: 4 }))]) out(a, false);
    };
    const keys = { load: () => kept, save: (key, id) => { kept = { key, id }; }, drop() {}, lasts() {}, ended() {} };
    return new Session(link, { crypto: demo, keys, onNumber: (n) => { numbers.push(n); setTimeout(() => w.answered('allows')); } }).open();
  };
  for (let i = 0; i < 2; i++) {
    const l = await connect(), back = new Promise((r) => { l.onNotify = (f) => r(hex(f.subarray(4))); });
    await l.write(fragments(message(200, Uint8Array.of(1, 2, 3)), 4000)[0]);
    assert.equal(await back, hex(message(200, Uint8Array.of(1, 2, 3))));
  }
  assert.deepEqual(numbers, trust.numbers);
  assert.equal(numbers.length, 1);
});
