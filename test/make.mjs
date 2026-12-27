// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Packages made, for the tests: the zip lib/package.js reads, signed with whatever key is given.
 * Needs node's crypto, so nothing a page or a phone runs has it.
 */
import crypto from 'node:crypto';

import { SPARSE_END, SPARSE_MAGIC } from '../lib/package.js';
import { IMG, PACKET_DATA, PACKET_HEAD, crc32, put16, put32 } from '../lib/protocol.js';

const IMAGE_FILES = [
  { id: IMG.HCPU, name: 'ota/outapp.bin' },
  { id: IMG.RES, name: 'ota/res.bin' },
  { id: IMG.JBM, name: 'ota/jbm.bin' },
  { id: IMG.RAM, name: 'ota/ram.bin' },
  { id: IMG.SYS_SPARSE, name: 'ota/sys.bin' },
];

// A zip of the files, stored as they are
export function writeZip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = enc.encode(name), crc = crc32(data);
    const h = new Uint8Array(30 + n.length);
    put32(h, 0, 0x04034b50); put16(h, 4, 20); put32(h, 14, crc);
    put32(h, 18, data.length); put32(h, 22, data.length); put16(h, 26, n.length);
    h.set(n, 30);
    const d = new Uint8Array(46 + n.length);
    put32(d, 0, 0x02014b50); put16(d, 4, 20); put16(d, 6, 20); put32(d, 16, crc);
    put32(d, 20, data.length); put32(d, 24, data.length); put16(d, 28, n.length);
    put32(d, 42, off); d.set(n, 46);
    parts.push(h, data);
    dir.push(d);
    off += h.length + data.length;
  }
  const dirLen = dir.reduce((s, d) => s + d.length, 0);
  const e = new Uint8Array(22);
  put32(e, 0, 0x06054b50); put16(e, 8, dir.length); put16(e, 10, dir.length);
  put32(e, 12, dirLen); put32(e, 16, off);
  const all = [...parts, ...dir, e], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of all) { out.set(a, o); o += a.length; }
  return out;
}

// /sys in pages, as lib/package.js's unsparse() reads it
export function sparse(data, page = PACKET_DATA) {
  const keep = [];
  for (let off = 0; off < data.length; off += page) {
    const p = data.subarray(off, Math.min(off + page, data.length));
    if (p.some((b) => b !== 0xff)) keep.push(off);
  }
  const size = (off) => Math.min(page, data.length - off);
  const out = new Uint8Array(16 + keep.reduce((s, off) => s + 4 + size(off), 0) + 4);
  put32(out, 0, SPARSE_MAGIC); put32(out, 4, data.length); put32(out, 8, page);
  let o = 16;
  for (const off of keep) {
    put32(out, o, off);
    out.set(data.subarray(off, off + size(off)), o + 4);
    o += 4 + size(off);
  }
  put32(out, o, SPARSE_END);
  return out;
}

// The control packet's versions, those of the stock 3.02 package
export const STOCK_VERSIONS = { dfuId: 1, hw: 0x33, sdk: 0x1b59, fw: 0x000f4629 };

/**
 * Make a package.
 *
 * @param images    [{ id, data: Uint8Array }]
 * @param keys      { root: 32 bytes, sigHash: 32 bytes, privateKey: PEM text }: SiFli's sifli02
 * @param versions  as STOCK_VERSIONS
 * @param spoil     for tests only: signedContent(content) and signedImage(id, data) give what
 *                  is signed in place of the content and an image
 * @param model     the watch the images are for, a key of watches.js; '' to say none
 * @return the zip's files, by name
 */
export function makePackage(images, keys, versions = STOCK_VERSIONS, spoil = {}, model = '') {
  const sha256 = (d) => new Uint8Array(crypto.createHash('sha256').update(d).digest());
  const key = crypto.createPrivateKey(keys.privateKey);
  const sign = (d) => new Uint8Array(crypto.sign('sha256', d, { key, padding: crypto.constants.RSA_PKCS1_PADDING }));

  const n = images.length;
  if (!n || n > 4) throw new Error('a package has 1 to 4 images');
  for (const img of images) if (!img.data.length) throw new Error(`image ${img.id} is empty`);
  const content = new Uint8Array(50 + 263 * n);
  content[0] = versions.dfuId;
  put32(content, 1, versions.hw); put32(content, 5, versions.sdk); put32(content, 9, versions.fw);
  // 32 bytes of image key stay 0: for images kept encrypted, which ours are not
  put16(content, 45, 3 + 263 * n);
  put16(content, 47, PACKET_DATA);
  content[49] = n;
  images.forEach((img, i) => {
    const e = 50 + 263 * i;
    content.set(sign(spoil.signedImage ? spoil.signedImage(img.id, img.data) : img.data), e);
    put32(content, e + 256, img.data.length);
    put16(content, e + 260, 0);
    content[e + 262] = img.id;
  });

  const iv = new Uint8Array(16);
  iv.set(keys.sigHash.subarray(0, 8));
  const c = crypto.createCipheriv('aes-256-ctr', keys.root, iv);
  const enc = new Uint8Array(Buffer.concat([c.update(content), c.final()]));
  const ctrl = new Uint8Array(32 + enc.length + 256);
  ctrl.set(sha256(content), 0);
  ctrl.set(enc, 32);
  ctrl.set(sign(spoil.signedContent ? spoil.signedContent(content.slice()) : content), 32 + enc.length);

  const files = { 'ota/ctrl_packet.bin': ctrl };
  for (const img of images) {
    const f = IMAGE_FILES.find((x) => x.id === img.id);
    if (!f) throw new Error(`no file name for image ${img.id}`);
    files[f.name] = packets(img.data, sha256);
  }
  files['ota/ota.ini'] = new TextEncoder().encode('[common]\ncpu_mode=SF525\nflash_type=nand\nis_include_all_bin=0\n' +
    (model ? `[janus]\nmodel=${model}\n` : ''));
  return files;
}

// An image in its packets, sha256(bytes) giving each one's hash
export function packets(data, sha256) {
  const count = Math.ceil(data.length / PACKET_DATA);
  const out = new Uint8Array(data.length + count * PACKET_HEAD);
  for (let k = 0, o = 0; k < count; k++) {
    const chunk = data.subarray(k * PACKET_DATA, (k + 1) * PACKET_DATA);
    out.set(sha256(chunk), o);
    put32(out, o + 32, k * PACKET_DATA);
    out.set(chunk, o + PACKET_HEAD);
    o += PACKET_HEAD + chunk.length;
  }
  return out;
}
