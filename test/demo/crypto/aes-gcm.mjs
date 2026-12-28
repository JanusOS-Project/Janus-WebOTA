// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * AES-256-GCM (FIPS 197, SP 800-38D) with an iv of 12 bytes, a tag of 16 and nothing beside the message: what the
 * link's session uses of it. An install goes through it twice, sealed and opened, and a backup too: so it goes by
 * tables, some 20 MB a second on a desk. As sha256.mjs, for secrets that are worth nothing.
 */
const TAG = 16;

// The S-box, and with it a column's four products, for one of its bytes: the others are these turned
const S = new Uint8Array(256), T = new Uint32Array(256);
for (let p = 1, q = 1, i = 0; i < 255; i++) {
  // p goes through all numbers by 3, q through their inverses by 1/3
  p ^= ((p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 0xff;
  q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
  if (q & 0x80) q ^= 0x09;
  const x = q ^ (q << 1) ^ (q << 2) ^ (q << 3) ^ (q << 4);
  S[p] = (x ^ (x >> 8) ^ 0x63) & 0xff;
}
S[0] = 0x63;
S.forEach((s, i) => {
  const two = ((s << 1) ^ (s & 0x80 ? 0x11b : 0)) & 0xff;
  T[i] = (two << 24) | (s << 16) | (s << 8) | (two ^ s);
});

const ROUNDS = 14;
const turned = (x, n) => (x >>> n) | (x << (32 - n));
const subbed = (x) => (S[x >>> 24] << 24) | (S[(x >>> 16) & 255] << 16) | (S[(x >>> 8) & 255] << 8) | S[x & 255];

function schedule(key) {
  if (key.length !== 32) throw new Error('not a key of AES-256');
  const k = new Uint32Array(4 * (ROUNDS + 1)), v = new DataView(key.buffer, key.byteOffset, 32);
  for (let i = 0; i < 8; i++) k[i] = v.getUint32(4 * i);
  for (let i = 8, r = 1; i < k.length; i++) {
    let x = k[i - 1];
    if (i % 8 === 0) {
      x = subbed(turned(x, 24)) ^ (r << 24);
      r <<= 1;
    } else if (i % 8 === 4) x = subbed(x);
    k[i] = k[i - 8] ^ x;
  }
  return k;
}

// The four words of in, into out
function encrypt(k, input, out) {
  let a = input[0] ^ k[0], b = input[1] ^ k[1], c = input[2] ^ k[2], d = input[3] ^ k[3], i = 4;
  for (; i < 4 * ROUNDS; i += 4) {
    const e = T[a >>> 24] ^ turned(T[(b >>> 16) & 255], 8) ^ turned(T[(c >>> 8) & 255], 16) ^ turned(T[d & 255], 24) ^ k[i];
    const f = T[b >>> 24] ^ turned(T[(c >>> 16) & 255], 8) ^ turned(T[(d >>> 8) & 255], 16) ^ turned(T[a & 255], 24) ^ k[i + 1];
    const g = T[c >>> 24] ^ turned(T[(d >>> 16) & 255], 8) ^ turned(T[(a >>> 8) & 255], 16) ^ turned(T[b & 255], 24) ^ k[i + 2];
    d = T[d >>> 24] ^ turned(T[(a >>> 16) & 255], 8) ^ turned(T[(b >>> 8) & 255], 16) ^ turned(T[c & 255], 24) ^ k[i + 3];
    a = e; b = f; c = g;
  }
  const last = (x, y, z, u, n) => ((S[x >>> 24] << 24) | (S[(y >>> 16) & 255] << 16) | (S[(z >>> 8) & 255] << 8) | S[u & 255]) ^ k[i + n];
  out[0] = last(a, b, c, d, 0); out[1] = last(b, c, d, a, 1); out[2] = last(c, d, a, b, 2); out[3] = last(d, a, b, c, 3);
}

// What the four bits that fall off at the end come back as, in the upper half of the first word
const FALLEN = Uint32Array.of(0x0000, 0x1c20, 0x3840, 0x2460, 0x7080, 0x6ca0, 0x48c0, 0x54e0, 0xe100, 0xfd20, 0xd940, 0xc560, 0x9180, 0x8da0, 0xa9c0, 0xb5e0);

// The hash's key times each number of four bits, four words each
function products(h) {
  const m = new Uint32Array(64);
  let [a, b, c, d] = h;
  for (let i = 8; i; i >>= 1) {
    m.set([a, b, c, d], 4 * i);
    const out = d & 1;
    d = (d >>> 1) | (c << 31); c = (c >>> 1) | (b << 31); b = (b >>> 1) | (a << 31); a = (a >>> 1) ^ (out ? 0xe1000000 : 0);
  }
  for (let i = 2; i < 16; i <<= 1) for (let j = 1; j < i; j++) for (let n = 0; n < 4; n++) m[4 * (i + j) + n] = m[4 * i + n] ^ m[4 * j + n];
  return m;
}

// GHASH of data and its length, x its four words
function hash(m, data) {
  const x = new Uint32Array(4);
  const times = () => {
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = 3; i >= 0; i--) {
      for (let s = 0; s < 32; s += 4) {
        const out = d & 15, n = 4 * ((x[i] >>> s) & 15);
        d = ((d >>> 4) | (c << 28)) ^ m[n + 3];
        c = ((c >>> 4) | (b << 28)) ^ m[n + 2];
        b = ((b >>> 4) | (a << 28)) ^ m[n + 1];
        a = (a >>> 4) ^ (FALLEN[out] << 16) ^ m[n];
      }
    }
    x[0] = a; x[1] = b; x[2] = c; x[3] = d;
  };
  const whole = data.length & ~15;
  const add = (b, o) => { for (let i = 0; i < 4; i++, o += 4) x[i] ^= (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; };
  for (let o = 0; o < whole; o += 16) { add(data, o); times(); }
  if (whole < data.length) {
    const rest = new Uint8Array(16);
    rest.set(data.subarray(whole));
    add(rest, 0);
    times();
  }
  x[2] ^= Math.floor(data.length / 2 ** 29);
  x[3] ^= data.length << 3;
  times();
  return x;
}

export class AesGcm {
  constructor(key) {
    this.k = schedule(key);
    const h = new Uint32Array(4);
    encrypt(this.k, h, h);
    this.m = products(h);
  }

  // data under the key's stream from its second block on: the first is the tag's
  _stream(iv, data) {
    if (iv.length !== 12) throw new Error('not an iv of 12 bytes');
    const n = new Uint32Array(4), s = new Uint32Array(4), out = new Uint8Array(data.length), v = new DataView(iv.buffer, iv.byteOffset, 12);
    for (let i = 0; i < 3; i++) n[i] = v.getUint32(4 * i);
    n[3] = 1;
    for (let o = 0; o < data.length; o += 16) {
      n[3]++;
      encrypt(this.k, n, s);
      for (let i = 0, end = Math.min(16, data.length - o); i < end; i++) out[o + i] = data[o + i] ^ (s[i >> 2] >>> (24 - 8 * (i & 3)));
    }
    n[3] = 1;
    encrypt(this.k, n, s);
    return { out, first: s };
  }

  _tag(sealed, first) {
    const x = hash(this.m, sealed), tag = new Uint8Array(TAG), v = new DataView(tag.buffer);
    for (let i = 0; i < 4; i++) v.setUint32(4 * i, x[i] ^ first[i]);
    return tag;
  }

  // { sealed, tag }
  seal(iv, data) {
    const { out, first } = this._stream(iv, data);
    return { sealed: out, tag: this._tag(out, first) };
  }

  // The message, or null if the tag is not its own
  open(iv, sealed, tag) {
    const { out, first } = this._stream(iv, sealed), due = this._tag(sealed, first);
    return tag.length === TAG && due.every((x, i) => x === tag[i]) ? out : null;
  }
}
