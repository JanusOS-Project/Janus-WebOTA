// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * SHA-256 (FIPS 180-4), HMAC (RFC 2104) and HKDF (RFC 5869) on it, in the language alone: a page on plain
 * http has no crypto.subtle. For the demo's made-up watch, whose secrets are worth nothing: no care is taken
 * of what the time it takes tells.
 */
const K = Uint32Array.of(
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2);
const BLOCK = 64, SIZE = 32;

export function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const w = new Uint32Array(64);

function block(s, b, o) {
  for (let i = 0; i < 16; i++, o += 4) w[i] = (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15], y = w[i - 2];
    w[i] = w[i - 16] + w[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
  }
  let [a, c, d, e, f, g, h, k] = s;
  for (let i = 0; i < 64; i++) {
    const t = (k + (((f >>> 6) | (f << 26)) ^ ((f >>> 11) | (f << 21)) ^ ((f >>> 25) | (f << 7))) + ((f & g) ^ (~f & h)) + K[i] + w[i]) | 0;
    const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
    k = h; h = g; g = f; f = (e + t) | 0; e = d; d = c; c = a; a = (t + u) | 0;
  }
  s[0] += a; s[1] += c; s[2] += d; s[3] += e; s[4] += f; s[5] += g; s[6] += h; s[7] += k;
}

export function sha256(data) {
  const s = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
  const whole = data.length - (data.length % BLOCK);
  for (let o = 0; o < whole; o += BLOCK) block(s, data, o);
  // The rest, a bit, zeros and the length in bits
  const rest = data.length - whole, end = new Uint8Array(rest + 9 > BLOCK ? 2 * BLOCK : BLOCK), v = new DataView(end.buffer);
  end.set(data.subarray(whole));
  end[rest] = 0x80;
  v.setUint32(end.length - 8, Math.floor(data.length / 2 ** 29));
  v.setUint32(end.length - 4, data.length << 3);
  for (let o = 0; o < end.length; o += BLOCK) block(s, end, o);
  const out = new Uint8Array(SIZE), d = new DataView(out.buffer);
  s.forEach((x, i) => d.setUint32(4 * i, x));
  return out;
}

export function hmac(key, data) {
  const k = new Uint8Array(BLOCK);
  k.set(key.length > BLOCK ? sha256(key) : key);
  return sha256(join(k.map((x) => x ^ 0x5c), sha256(join(k.map((x) => x ^ 0x36), data))));
}

export function hkdf(secret, salt, info, length) {
  const key = hmac(salt, secret), out = new Uint8Array(length);
  for (let i = 1, o = 0, t = new Uint8Array(0); o < length; i++, o += SIZE) {
    t = hmac(key, join(t, info, Uint8Array.of(i)));
    out.set(t.subarray(0, length - o), o);
  }
  return out;
}
