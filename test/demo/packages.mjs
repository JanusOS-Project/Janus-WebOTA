// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's firmware/ for the demo, made in the browser: the list of ../releases.mjs, and packages of the right
 * form with nothing in them. Not signed, so no watch would take one.
 */
import { FORMAT } from '../../lib/manifest.js';
import { put32 } from '../../lib/protocol.js';
import { packets, sparse, writeZip } from '../make.mjs';
import { sha256 } from './crypto/sha256.mjs';

// Bytes of the setup helper, of JanusOS's program and of its /sys: a tenth of the real ones, and enough for a
// bar that does not jump
export const SIZE = { helper: 160 * 1024, program: 320 * 1024, sys: 480 * 1024 };

const HELPER = 'Janus Boot Manager';
const text = (s) => new TextEncoder().encode(s);

// A main program as far as the page looks: linked for the watch (lib/package.js checkHcpu()), its name in it
function program(length, name) {
  const d = new Uint8Array(length);
  put32(d, 0, 0x20010000);
  put32(d, 4, 0x10020001);
  d.set(text(`${name}\0`), 1024);
  return d;
}

const pack = (model, images) => writeZip({ 'ota/ctrl_packet.bin': new Uint8Array(600), ...Object.fromEntries(Object.entries(images).map(([name, d]) => [`ota/${name}.bin`, packets(d, sha256)])),
  'ota/ota.ini': text(`[janus]\nmodel=${model}\n`) });

// By name, their list releases.json among them
export function madeFirmware(all) {
  const files = {}, releases = all.map(({ watches, ...about }) => {
    const { version } = about, models = {};
    for (const model of watches) {
      const made = { stock: [`jbm-${model}-v${version}-install.zip`, { outapp: program(SIZE.helper, `${HELPER} ${version}`) }],
        janus: [`janus-${model}-v${version}.zip`, { outapp: program(SIZE.program, `JanusOS ${version}`), sys: sparse(new Uint8Array(SIZE.sys)) }] };
      models[model] = {};
      for (const [kind, [file, images]] of Object.entries(made)) {
        const d = files[`${version}/${file}`] = pack(model, images);
        models[model][kind] = { file, size: d.length, sha256: [...sha256(d)].map((b) => b.toString(16).padStart(2, '0')).join('') };
      }
    }
    return { ...about, models };
  });
  files['releases.json'] = text(JSON.stringify({ format: FORMAT, releases }));
  return files;
}
