// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's firmware/ for the demo, made in the browser: the lists of ../releases.mjs, and packages of the right
 * form with nothing in them; and the files somebody may pick, of which there is one for each thing the page says of
 * a file. Not signed, so no watch would take one.
 */
import { INDEX_FORMAT } from '../../lib/manifest.js';
import { IMG, put32 } from '../../lib/protocol.js';
import { WATCHES } from '../../lib/watches.js';
import { isMade } from '../made.mjs';
import { packets, sparse, writeZip } from '../make.mjs';
import { NEWEST, RELEASES } from '../releases.mjs';
import { sha256 } from './crypto/sha256.mjs';

// Bytes of the boot manager, of JanusOS's program and of its /sys, and of a program for RAM: a tenth of the real ones,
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

const pack = (model, images, ctrl) => writeZip({ 'ota/ctrl_packet.bin': ctrl, ...Object.fromEntries(Object.entries(images).map(([name, d]) => [`ota/${name}.bin`, packets(d, sha256)])),
  'ota/ota.ini': text(model ? `[janus]\nmodel=${model}\n` : '') });

// A program for the watch's RAM. The made-up watch cannot read a control packet, and is told what is behind this one
function ram(model, name) {
  const data = program(SIZE.ram, name), ctrl = new Uint8Array(600);
  ctrl.set(sha256(data));
  isMade(ctrl, [{ id: IMG.RAM, data }]);
  return pack(model, { ram: data }, ctrl);
}

// The packages of a release of one program for a watch: by their kind, the name and the images
const PACKAGES = {
  jbm: (model, version, helper = program(SIZE.helper, `${HELPER} ${version}`)) => ({ stock: [`jbm-${model}-v${version}-install.zip`, { outapp: helper }], jbm: [`jbm-${model}-v${version}-update.zip`, { jbm: helper }] }),
  janusos: (model, version) => ({ janus: [`janus-${model}-v${version}.zip`, { outapp: program(SIZE.program, `JanusOS ${version}`), sys: sparse(new Uint8Array(SIZE.sys)) }] }),
};

// By name, their list index.json among them. A release of both programs in one (joint) is one directory
export function madeFirmware(lists) {
  const files = {}, programs = Object.fromEntries(Object.entries(PACKAGES).map(([name, made]) => [name, lists[name].map(({ watches, joint, ...about }) => {
    const { version } = about, dir = joint ? version : `${name}-${version}`, models = {};
    for (const model of watches) {
      models[model] = {};
      for (const [kind, [file, images]] of Object.entries(made(model, version))) {
        const ctrl = new Uint8Array(600);
        // Which watch it is for only its control packet says: on another one its boot manager is the wrong one
        ctrl.set(sha256(text(file)));
        isMade(ctrl, [], model);
        const d = files[`${dir}/${file}`] = pack(model, images, ctrl);
        models[model][kind] = { file, size: d.length, sha256: [...sha256(d)].map((b) => b.toString(16).padStart(2, '0')).join('') };
      }
    }
    return { ...about, dir, models };
  })]));
  files['index.json'] = text(JSON.stringify({ format: INDEX_FORMAT, watches: Object.fromEntries(WATCHES.map((w) => [w.key, { name: w.name }])), programs }));
  return files;
}

/*
 * What there is to pick in place of a file of the user's own, by the name it goes by in the demo: { name, bytes }. A
 * JanusOS for RAM for each watch, newer than the one installed, so that it can be told from that; one that was made to
 * be installed, for RAM all the same; a program for RAM that does not say what it is for; and, from firmware, the packages above, one that is to be installed
 */
export function madeFiles(firmware) {
  const { version } = RELEASES.find((r) => r.pre), janus = Object.keys(firmware).find((f) => f.startsWith(`janusos-${NEWEST.version}/`));
  return { ...Object.fromEntries(['hk10promaxplus', 'hk10promax', 'hk10ultra3'].map((model) => [`ram-${model}`, { name: `janus-${model}-v${version}-ram.zip`, bytes: ram(model, `JanusOS ${version}+ram`) }])),
    'ram-changes': { name: 'my-janus.zip', bytes: ram('hk10promaxplus', `JanusOS ${version}`) },
    'ram-none': { name: 'blinky-ram.zip', bytes: ram(null, 'Blinky 1.0') }, janus: { name: janus.split('/')[1], bytes: firmware[janus] } };
}
