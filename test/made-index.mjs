// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's firmware/ in memory: packages of made-up releases of JBM and of JanusOS, and their list, index.json
 * (lib/manifest.js), as the page finds them on its server.
 */
import { createHash } from 'node:crypto';

import { INDEX_FORMAT, compareVersions } from '../lib/manifest.js';
import { IMG } from '../lib/protocol.js';
import { WATCHES } from '../lib/watches.js';
import { sparse } from './make.mjs';
import { program, zip } from './user.mjs';

const ALL = WATCHES.map((w) => w.key);

// The packages of a release of one program for a watch: by their kind, the name and the images
const PACKAGES = {
  jbm: (model, version, { len }) => {
    const data = program(len, `Janus Boot Manager ${version}`);
    return { stock: [`jbm-${model}-v${version}-install.zip`, [{ id: IMG.HCPU, data }]], jbm: [`jbm-${model}-v${version}-update.zip`, [{ id: IMG.JBM, data }]] };
  },
  janusos: (model, version, { len, sysLen }) => {
    const sys = new Uint8Array(sysLen).fill(0xff);
    for (let i = 0; i < sysLen * 0.4; i++) sys[i] = (i * 13) & 0xff;
    return { janus: [`janus-${model}-v${version}.zip`, [{ id: IMG.HCPU, data: program(len, `JanusOS ${version}`) }, { id: IMG.SYS_SPARSE, data: sparse(sys) }]] };
  },
};

/**
 * The files by name, index.json among them.
 *
 * @param all  { jbm, janusos }, the releases of each, or an array, of both in one as 0.0.1 was: { version, date, pre,
 *             changes, watches, needs, joint (it lies where one of both in one does), program and sys (the bytes of a program and of /sys) }
 */
export function madeIndex(all) {
  const files = {}, both = Array.isArray(all), lists = both ? { jbm: all, janusos: all } : all;
  const programs = Object.fromEntries(Object.keys(PACKAGES).map((name) => [name, (lists[name] ?? []).map((o) => {
    const { version = '0.0.1', date = '2026-01-02', pre = false, changes = { en: ['one', 'two'], zh: ['一', '二'] }, watches = ALL, needs, joint = both, program: len = 9000, sys: sysLen = 6 * 2048 } = o;
    const dir = joint ? version : `${name}-${version}`;
    const models = Object.fromEntries(watches.map((model) => [model, Object.fromEntries(Object.entries(PACKAGES[name](model, version, { len, sysLen })).map(([kind, [file, images]]) => {
      const bytes = files[`${dir}/${file}`] = zip(images, model);
      return [kind, { file, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }];
    }))]));
    return { version, date, pre, changes, ...(needs && { needs }), dir, models };
  }).sort((a, b) => compareVersions(b.version, a.version))]));
  files['index.json'] = new TextEncoder().encode(JSON.stringify({ format: INDEX_FORMAT, watches: Object.fromEntries(WATCHES.map((w) => [w.key, { name: w.name }])), programs }));
  return files;
}
