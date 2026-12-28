// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What a package is, from what it holds, for the page to offer it only where it goes: the
 * images' ids (protocol.js IMG), and, for a main program, which program it is, by the name and
 * version it carries in its bytes, as each prints them at its start: "Janus Boot Manager 0.2" (the
 * JBM's DEVICE_INFO version, jbm/start/wake.c) or "JanusOS 0.2" (main/).
 *
 *   stock  JBM as a main program: for an update of the watch's own firmware
 *   jbm    JBM's own update: for JBM
 *   janus  JanusOS and /sys: installed by JBM
 *   code   JanusOS's program alone: installed by JBM, over the /sys there
 *   ram    a program run from RAM, until the watch restarts: for a JBM built to load one
 */
import { IMG } from './protocol.js';
import { imageData } from './package.js';
import { asciiBytes } from './text.js';

export const KINDS = ['stock', 'jbm', 'janus', 'code', 'ram'];

// "<name> <version>" in data, the version up to its NUL: the first of them, or null
function named(data, name) {
  const pat = asciiBytes(`${name} `);
  // From one of its first byte to the next: a program is megabytes, and an engine without a
  // compiler, as the Android app's, takes a second to go through one a byte at a time
  outer: for (let i = data.indexOf(pat[0]); i >= 0 && i + pat.length < data.length; i = data.indexOf(pat[0], i + 1)) {
    for (let k = 1; k < pat.length; k++) if (data[i + k] !== pat[k]) continue outer;
    let end = i + pat.length;
    while (end < data.length && end - i < 64 && data[end] >= 0x20 && data[end] < 0x7f) end++;
    const v = String.fromCharCode(...data.subarray(i + pat.length, end));
    // A version starts with a digit: "Janus Boot Manager %s" and the like are not one
    if (data[end] === 0 && /^[0-9]/.test(v)) return v;
  }
  return null;
}

/*
 * The package's { kind, version, program, model }, kind one of KINDS or null for one the page
 * does not know, version the program's as it carries it, null if not found, and model the watch it
 * says it is for, a key of watches.js, null if it does not say
 */
export function packageKind(pkg) {
  return { ...programKind(pkg), model: pkg.ini?.janus?.model ?? null };
}

/*
 * Whether a program leaves the watch's flash as it is while it runs from RAM, by what programKind() read of it: a
 * JanusOS built for that says so in its version. Any other JanusOS does what it does where it is installed: it mounts
 * /user, saves settings and may confirm a slot. Null for one that this cannot be told of. The rule is that of the
 * firmware's tools/webota/mkpkg.mjs
 */
export function leavesFlash({ program, version }) {
  return program === 'janus' && version ? /\+(ram|record)/.test(version) : null;
}

function programKind(pkg) {
  const ids = pkg.images.map((i) => i.id);
  const one = (id) => pkg.images.find((i) => i.id === id);
  const prog = (img) => {
    const d = imageData(img.body);
    const jbm = named(d, 'Janus Boot Manager');
    if (jbm) return { program: 'jbm', version: jbm };
    const janus = named(d, 'JanusOS');
    return janus ? { program: 'janus', version: janus } : { program: null, version: null };
  };
  if (ids.length === 1 && ids[0] === IMG.JBM) {
    // JBM's own update must be a JBM: it replaces the one that takes the rest
    const p = prog(one(IMG.JBM));
    return { kind: p.program === 'jbm' ? 'jbm' : null, ...p };
  }
  if (ids.length === 1 && ids[0] === IMG.RAM) return { kind: 'ram', ...prog(one(IMG.RAM)) };
  const hcpu = one(IMG.HCPU);
  if (!hcpu) return { kind: null, program: null, version: null };
  const p = prog(hcpu);
  const sys = ids.includes(IMG.RES) || ids.includes(IMG.SYS_SPARSE);
  if (p.program === 'jbm') return { kind: sys || ids.length > 1 ? null : 'stock', ...p };
  if (p.program === 'janus') return { kind: sys ? 'janus' : ids.length === 1 ? 'code' : null, ...p };
  return { kind: null, ...p };
}
