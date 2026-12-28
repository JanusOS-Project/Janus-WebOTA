// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * node:crypto and Buffer in a browser, as much of both as the made-up watch's side of the session has
 * (../../watch-session.mjs): the import map of index.html leads here. A cipher gives all it has at its end.
 */
import { AesGcm } from './aes-gcm.mjs';
import { newSecret, publicOf, shared } from './p256.mjs';
import { hkdf, hmac, join, sha256 } from './sha256.mjs';

export class Buffer extends Uint8Array {
  static alloc(n) { return new Buffer(n); }
  // A copy, of a text, an array or bytes of any window
  static from(x) { return new Buffer(typeof x === 'string' ? new TextEncoder().encode(x) : x); }
  static concat(list) { return new Buffer(join(...list).buffer); }

  view() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
  equals(b) { return this.length === b.length && this.every((x, i) => x === b[i]); }
  readUInt32LE(o) { return this.view().getUint32(o, true); }
  writeUIntLE(v, o, n) { for (let i = 0; i < n; i++) this[o + i] = Math.floor(v / 256 ** i); }
  readBigUInt64LE(o) { return this.view().getBigUint64(o, true); }
  writeBigUInt64LE(v, o = 0) { this.view().setBigUint64(o, v, true); }
}

const only = (is, name) => { if (is !== name) throw new Error(`only ${name} here, not ${is}`); };

// What a hash or a cipher is given, held until its end
class Held {
  constructor(end) { Object.assign(this, { end, given: [] }); }

  update(b) {
    this.given.push(Buffer.from(b));
    return this instanceof Cipher ? Buffer.alloc(0) : this;
  }

  digest() { return Buffer.from(this.end(join(...this.given))); }
}

class Cipher extends Held {
  setAuthTag(tag) { this.tag = Buffer.from(tag); }
  getAuthTag() { return this.tag; }
  final() { return Buffer.from(this.end(join(...this.given), this)); }
}

export function createHash(name) {
  only(name, 'sha256');
  return new Held(sha256);
}

export function createHmac(name, key) {
  only(name, 'sha256');
  return new Held((data) => hmac(key, data));
}

export function hkdfSync(name, secret, salt, info, length) {
  only(name, 'sha256');
  return hkdf(secret, salt, Buffer.from(info), length).buffer;
}

export function createCipheriv(name, key, iv) {
  only(name, 'aes-256-gcm');
  return new Cipher((data, c) => {
    const { sealed, tag } = new AesGcm(key).seal(iv, data);
    c.setAuthTag(tag);
    return sealed;
  });
}

export function createDecipheriv(name, key, iv) {
  only(name, 'aes-256-gcm');
  return new Cipher((data, { tag }) => {
    const open = new AesGcm(key).open(iv, data, tag);
    if (!open) throw new Error('Unsupported state or unable to authenticate data');
    return open;
  });
}

export const randomBytes = (n) => crypto.getRandomValues(Buffer.alloc(n));

export function createECDH(name) {
  only(name, 'prime256v1');
  let secret = newSecret(randomBytes);
  return { setPrivateKey: (b) => { secret = b; }, getPublicKey: () => Buffer.from(publicOf(secret)), computeSecret: (theirs) => Buffer.from(shared(secret, theirs)) };
}

// make.mjs imports the whole; what the demo uses of it needs none of this
export default { createHash, createHmac, hkdfSync, createCipheriv, createDecipheriv, createECDH, randomBytes };
