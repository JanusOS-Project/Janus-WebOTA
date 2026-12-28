// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Diffie-Hellman on P-256 (SEC 1, SEC 2), with BigInt: some 10 ms for a key on a desk. As sha256.mjs, for
 * secrets that are worth nothing.
 */
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const G = [0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n, 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n];

const mod = (a) => { const r = a % P; return r < 0n ? r + P : r; };
const toNumber = (b) => b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
const toBytes = (n) => Uint8Array.from({ length: 32 }, (_, i) => Number((n >> BigInt(8 * (31 - i))) & 0xffn));

function inverse(a) {
  let [r, s, x, y] = [P, mod(a), 0n, 1n];
  while (s) {
    const q = r / s;
    [r, s, x, y] = [s, r - q * s, y, x - q * y];
  }
  return mod(x);
}

// Points as X, Y, Z of x = X / Z^2, y = Y / Z^3; Z 0 is the point at infinity
function twice([x, y, z]) {
  const d = mod(z * z), g = mod(y * y), b = mod(x * g), a = mod(3n * (x - d) * (x + d));
  const x3 = mod(a * a - 8n * b);
  return [x3, mod(a * (4n * b - x3) - 8n * g * g), mod(2n * y * z)];
}

// b with a Z of 1
function plus(a, [x2, y2]) {
  const [x1, y1, z1] = a;
  if (!z1) return [x2, y2, 1n];
  const zz = mod(z1 * z1), h = mod(x2 * zz - x1), r = mod(y2 * zz * z1 - y1);
  if (!h) return r ? [1n, 1n, 0n] : twice(a);
  const hh = mod(h * h), hhh = mod(h * hh), v = mod(x1 * hh), x3 = mod(r * r - hhh - 2n * v);
  return [x3, mod(r * (v - x3) - y1 * hhh), mod(z1 * h)];
}

function times(n, point) {
  let q = [1n, 1n, 0n];
  for (let i = 255n; i >= 0n; i--) {
    q = twice(q);
    if ((n >> i) & 1n) q = plus(q, point);
  }
  const z = inverse(q[2]), zz = mod(z * z);
  return [mod(q[0] * zz), mod(q[1] * zz * z)];
}

function scalar(bytes) {
  const n = toNumber(bytes);
  if (bytes.length !== 32 || !n || n >= N) throw new Error('not a private key of P-256');
  return n;
}

// A public key's point: uncompressed, its numbers below the prime, on the curve
function point(b) {
  const x = toNumber(b.subarray(1, 33)), y = toNumber(b.subarray(33));
  if (b.length !== 65 || b[0] !== 4 || x >= P || y >= P || mod(y * y - (x * x - 3n) * x - B)) throw new Error('not a public key of P-256');
  return [x, y];
}

export const checkPublic = (b) => { point(b); };

export function publicOf(secret) {
  const [x, y] = times(scalar(secret), G), out = new Uint8Array(65);
  out[0] = 4;
  out.set(toBytes(x), 1);
  out.set(toBytes(y), 33);
  return out;
}

export const shared = (secret, theirs) => toBytes(times(scalar(secret), point(theirs))[0]);

// random(n) gives n bytes: one in 2^32 is no key
export function newSecret(random) {
  for (;;) {
    const b = random(32);
    try {
      scalar(b);
      return b;
    } catch { /* another */ }
  }
}
