// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * crypto.subtle for the demo's page on plain http: the calls that lib/session.js, lib/keep.js and
 * lib/manifest.js make, and no others. Its keys are plain objects, which IndexedDB takes as it takes a
 * CryptoKey; that their bytes can be read out of them does no harm, as they are a made-up watch's.
 */
import { AesGcm } from './aes-gcm.mjs';
import { checkPublic, newSecret, publicOf, shared } from './p256.mjs';
import { hkdf, hmac, join, sha256 } from './sha256.mjs';

// By their form, not their class: they come from the page's window, whose classes are others
const bytesOf = (d) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const failed = (what) => Object.assign(new Error(what), { name: 'OperationError' });
const TAG = 16;

export const keyOf = (type, algorithm, extractable, usages, bytes) => ({ type, algorithm: typeof algorithm === 'string' ? { name: algorithm } : { ...algorithm }, extractable, usages: [...usages], bytes: bytes.slice() });

function used(key, name, usage) {
  if (key?.algorithm?.name !== name || !key.usages.includes(usage)) throw Object.assign(new Error(`not a key for ${name} to ${usage}`), { name: 'InvalidAccessError' });
  return key.bytes;
}

// The tables of a key are made once: each message of an install has the same
const ciphers = new WeakMap();
function cipher(key, usage) {
  const bytes = used(key, 'AES-GCM', usage);
  if (!ciphers.has(key)) ciphers.set(key, new AesGcm(bytes));
  return ciphers.get(key);
}

export const subtle = {
  async digest(algorithm, data) {
    if ((algorithm.name ?? algorithm) !== 'SHA-256') throw failed(`no digest ${algorithm.name ?? algorithm}`);
    return sha256(bytesOf(data)).buffer;
  },

  async importKey(format, data, algorithm, extractable, usages) {
    const bytes = bytesOf(data), name = algorithm.name ?? algorithm;
    if (format !== 'raw' || !['ECDH', 'HMAC', 'HKDF', 'AES-GCM'].includes(name)) throw failed(`no ${name} key in ${format}`);
    if (name === 'ECDH') checkPublic(bytes);
    return keyOf(name === 'ECDH' ? 'public' : 'secret', algorithm, extractable, usages, bytes);
  },

  async exportKey(format, key) {
    if (format !== 'raw' || !key.extractable) throw failed('this key cannot be read out');
    return key.bytes.slice().buffer;
  },

  async generateKey(algorithm, extractable, usages) {
    if (algorithm.name !== 'ECDH' || algorithm.namedCurve !== 'P-256') throw failed(`no keys of ${algorithm.name} are made`);
    const secret = newSecret(random);
    return { privateKey: keyOf('private', algorithm, extractable, usages, secret), publicKey: keyOf('public', algorithm, true, [], publicOf(secret)) };
  },

  async deriveBits({ public: theirs }, mine, length) {
    if (length !== 256) throw failed(`not ${length} bits`);
    return shared(used(mine, 'ECDH', 'deriveBits'), theirs.bytes).buffer;
  },

  async deriveKey({ salt, info }, secret, algorithm, extractable, usages) {
    return keyOf('secret', algorithm, extractable, usages, hkdf(used(secret, 'HKDF', 'deriveKey'), bytesOf(salt), bytesOf(info), algorithm.length / 8));
  },

  async sign(algorithm, key, data) { return hmac(used(key, 'HMAC', 'sign'), bytesOf(data)).buffer; },

  async encrypt({ iv }, key, data) {
    const { sealed, tag } = cipher(key, 'encrypt').seal(bytesOf(iv), bytesOf(data));
    return join(sealed, tag).buffer;
  },

  async decrypt({ iv }, key, data) {
    const b = bytesOf(data), open = b.length >= TAG && cipher(key, 'decrypt').open(bytesOf(iv), b.subarray(0, -TAG), b.subarray(-TAG));
    if (!open) throw failed('the tag is not the message\'s');
    return open.buffer;
  },
};
