// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's firmware/ for the demo, made in the browser: the list of ../releases.mjs, and packages of the right
 * form with nothing in them; and the files somebody may pick, of which there is one for each thing the page says of
 * a file. Not signed, so no watch would take one.
 */
import { FORMAT } from '../../lib/manifest.js';
import { IMG, put32 } from '../../lib/protocol.js';
import { isMade } from '../made.mjs';
import { packets, sparse, writeZip } from '../make.mjs';
import { NEWEST, RELEASES } from '../releases.mjs';
import { sha256 } from './crypto/sha256.mjs';

// Bytes of the setup helper, of JanusOS's program and of its /sys, and of a program for RAM: a tenth of the real ones,
// and enough for a bar that does not jump
export const SIZE = { helper: 160 * 1024, program: 320 * 1024, sys: 480 * 1024, ram: 320 * 1024 };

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

const pack = (model, images, ctrl = new Uint8Array(600)) => writeZip({ 'ota/ctrl_packet.bin': ctrl, ...Object.fromEntries(Object.entries(images).map(([name, d]) => [`ota/${name}.bin`, packets(d, sha256)])),
  'ota/ota.ini': text(model ? `[janus]\nmodel=${model}\n` : '') });

// A program for the watch's RAM. The made-up watch cannot read a control packet, and is told what is behind this one
function ram(model, name) {
  const data = program(SIZE.ram, name), ctrl = new Uint8Array(600);
  ctrl.set(sha256(data));
  isMade(ctrl, [{ id: IMG.RAM, data }]);
  return pack(model, { ram: data }, ctrl);
}

// By name, their list releases.json among them
export function madeFirmware(all) {
  const files = {}, releases = all.map(({ watches, ...about }) => {
    const { version } = about, models = {};
    for (const model of watches) {
      const helper = program(SIZE.helper, `${HELPER} ${version}`);
      const made = { stock: [`jbm-${model}-v${version}-install.zip`, { outapp: helper }], jbm: [`jbm-${model}-v${version}-update.zip`, { jbm: helper }],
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

/*
 * What there is to pick in place of a file of the user's own, by the name it goes by in the demo: { name, bytes }. A
 * JanusOS for RAM for each watch, newer than the one installed, so that it can be told from that; one that was made to
 * be installed, for RAM all the same; a program for RAM that does not say what it is for; and, from firmware, the packages above, one that is to be installed
 */
export function madeFiles(firmware) {
  const { version } = RELEASES.find((r) => r.pre), janus = Object.keys(firmware).find((f) => f.startsWith(`${NEWEST.version}/janus-`));
  return { ...Object.fromEntries(['hk10promaxplus', 'hk10promax'].map((model) => [`ram-${model}`, { name: `janus-${model}-v${version}-ram.zip`, bytes: ram(model, `JanusOS ${version}+ram`) }])),
    'ram-changes': { name: 'my-janus.zip', bytes: ram('hk10promaxplus', `JanusOS ${version}`) },
    'ram-none': { name: 'blinky-ram.zip', bytes: ram(null, 'Blinky 1.0') }, janus: { name: janus.split('/')[1], bytes: firmware[janus] } };
}
