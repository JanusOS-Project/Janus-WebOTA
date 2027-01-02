// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Packages, as the watch's own firmware takes them and dfu does:
 *
 *   ota/ctrl_packet.bin  the control packet, see dfu/pkg.c
 *   ota/outapp.bin       image 0, the main program (Janus, or JBM)
 *   ota/res.bin          image 3, a file system image (Janus's /sys), ours only
 *   ota/sys.bin          image 11, the same in pages, those not all 0xff only (sparse()), ours
 *   ota/jbm.bin    image 9, JBM's own update, ours only
 *   ota/ota.ini          what the phone app reads: cpu_mode, flash_type; and in a section of ours,
 *                        [janus], the model the programs are built for, which only the page reads
 *
 * An image file is its bytes in packets: SHA-256 of up to 2048 bytes (32), their offset in the
 * image (4), the bytes. Packages are made by JanusOS's tools, and for the tests by test/make.mjs.
 */
import { DfuError, IMG, PACKET_DATA, PACKET_HEAD, crc32, u16, u32 } from './protocol.js';
import { utf8 } from './text.js';

const IMAGE_FILES = [
  { id: IMG.HCPU, name: 'ota/outapp.bin' },
  { id: IMG.RES, name: 'ota/res.bin' },
  { id: IMG.JBM, name: 'ota/jbm.bin' },
  { id: IMG.RAM, name: 'ota/ram.bin' },
  { id: IMG.SYS_SPARSE, name: 'ota/sys.bin' },
];

// ---- zip

/*
 * The files of a zip, by name: stored or deflated entries, as the stock packages have them.
 * inflate(bytes) undoes a raw deflate, now or as a promise: the browser's, or the phone's own. whole: each file is held
 * against the zip's own sum of it, for a zip that nothing else has checked
 */
export async function readZip(buf, inflate, whole = false) {
  const z = new Uint8Array(buf);
  let eocd = -1;
  for (let i = z.length - 22; i >= Math.max(0, z.length - 65557); i--) {
    if (u32(z, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new DfuError('not-a-zip');
  const count = u16(z, eocd + 10);
  let p = u32(z, eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (u32(z, p) !== 0x02014b50) throw new DfuError('zip-broken');
    const method = u16(z, p + 10), crc = u32(z, p + 16), csize = u32(z, p + 20), nlen = u16(z, p + 28);
    const xlen = u16(z, p + 30), clen = u16(z, p + 32), local = u32(z, p + 42);
    const name = utf8(z.subarray(p + 46, p + 46 + nlen)).replace(/\\/g, '/');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const start = local + 30 + u16(z, local + 26) + u16(z, local + 28);
    const data = z.subarray(start, start + csize);
    if (method === 0) files[name] = data.slice();
    else if (method === 8) files[name] = await inflated(name, data, inflate);
    else throw new DfuError('zip-method', { file: name, method });
    if (whole && crc32(files[name]) !== crc) throw new DfuError('zip-broken', { file: name });
  }
  return files;
}

// What does not inflate was damaged on its way
async function inflated(name, data, inflate) {
  try {
    return await inflate(data);
  } catch {
    throw new DfuError('zip-broken', { file: name });
  }
}

// ---- packages

function parseIni(text) {
  const out = {};
  let sec = null;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith(';') || t.startsWith('#')) continue;
    const m = t.match(/^\[(.+)\]$/);
    if (m) { sec = out[m[1]] = {}; continue; }
    const kv = t.match(/^([^=]+)=(.*)$/);
    if (kv && sec) sec[kv[1].trim()] = kv[2].trim();
  }
  return out;
}

/**
 * The package in a zip: { ctrl, images: [{ id, name, body }], ini }, images in the order they
 * are sent. Throws if a file is missing or an image file is not packets; with whole, as readZip() has it, also if one is
 * damaged.
 */
export async function readPackage(buf, inflate, whole = false) {
  const files = await readZip(buf, inflate, whole);
  const ctrl = files['ota/ctrl_packet.bin'];
  if (!ctrl) throw new DfuError('no-control-packet');
  const images = IMAGE_FILES.filter((f) => files[f.name]).map((f) => ({ ...f, body: files[f.name] }));
  if (!images.length) throw new DfuError('no-image');
  for (const i of images) checkPackets(i.name, i.body);
  const ini = files['ota/ota.ini'] ? parseIni(utf8(files['ota/ota.ini'])) : {};
  return { ctrl, images, ini };
}

// The bytes of an image, its packets' headers taken out
export function imageData(body) {
  const out = [];
  for (let off = 0; off < body.length; off += PACKET_DATA + PACKET_HEAD)
    out.push(body.subarray(off + PACKET_HEAD, Math.min(off + PACKET_DATA + PACKET_HEAD, body.length)));
  const d = new Uint8Array(out.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of out) { d.set(a, o); o += a.length; }
  return d;
}

function checkPackets(name, body) {
  const step = PACKET_DATA + PACKET_HEAD;
  for (let off = 0, k = 0; off < body.length; off += step, k++) {
    if (body.length - off <= PACKET_HEAD || u32(body, off + 32) !== k * PACKET_DATA)
      throw new DfuError('bad-image', { file: name, packet: k + 1 });
  }
}

/*
 * A main program's first words, past the first packet's head: the stack in SRAM, or in PSRAM's
 * data alias at 0x60000000 as Janus's programs have it, and the reset vector at 0x10000000 and
 * up, where the bootloader runs it in PSRAM. Catches a file that is no image for the watch
 * before it is sent.
 */
export function checkHcpu(body) {
  if (body.length < PACKET_HEAD + 8) return { ok: false };
  const sp = u32(body, PACKET_HEAD), reset = u32(body, PACKET_HEAD + 4);
  const ok = (reset & 0xff000000) === 0x10000000 &&
    ((sp & 0xff000000) === 0x20000000 || (sp & 0xff000000) === 0x60000000);
  return { ok, sp: '0x' + sp.toString(16), reset: '0x' + reset.toString(16) };
}

/*
 * /sys in pages, as JBM takes it (jbm/jobs/install/sparse.h): a head of magic "JSP1", the
 * image's length, the page size and 0; a record of each page that is not all 0xff, its offset and
 * its bytes, those the image has of its last page; and 0xffffffff. Pages of 0xff, wherever they
 * are, are not sent: JBM erases the whole image's range first.
 */
export const SPARSE_MAGIC = 0x3150534a;
export const SPARSE_END = 0xffffffff;

// The image again from its form: { data, pages } with the pages sent; throws on a broken form
export function unsparse(form) {
  if (form.length < 20 || u32(form, 0) !== SPARSE_MAGIC || u32(form, 12) !== 0)
    throw new DfuError('bad-sys', { what: 'head' });
  const len = u32(form, 4), page = u32(form, 8), data = new Uint8Array(len).fill(0xff);
  if (!page) throw new DfuError('bad-sys', { what: 'head' });
  let o = 16, next = 0, pages = 0;
  for (;;) {
    if (o + 4 > form.length) throw new DfuError('bad-sys', { what: 'cut-short' });
    const off = u32(form, o);
    o += 4;
    if (off === SPARSE_END) break;
    if (off % page || off < next || off >= len) throw new DfuError('bad-sys', { what: 'page', at: off });
    const n = Math.min(page, len - off);
    data.set(form.subarray(o, o + n), off);
    o += n;
    next = off + page;
    pages++;
  }
  if (o !== form.length) throw new DfuError('bad-sys', { what: 'past-end' });
  return { data, pages, page };
}
