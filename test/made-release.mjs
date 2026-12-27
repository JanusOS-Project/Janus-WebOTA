// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The files of a made-up release, as JanusOS's tools/release/package.py leaves them: the plain
 * packages of both watches, some the page has no use for, NOTICE and SHA256SUMS.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { IMG } from '../lib/protocol.js';
import { WATCHES } from '../lib/watches.js';
import { sha256 } from '../tools/release.mjs';
import { sparse } from './make.mjs';
import { program, zip } from './user.mjs';

export function writeSums(dir) {
  const names = readdirSync(dir).filter((n) => n !== 'SHA256SUMS').sort();
  writeFileSync(join(dir, 'SHA256SUMS'), names.map((n) => `${sha256(readFileSync(join(dir, n)))}  ${n}\n`).join(''));
}

/**
 * @param o  version, its programs' own; sizes, of a program and of /sys, in bytes
 */
export function makeRelease(dir, { version = '0.0.1', program: len = 9000, sys: sysLen = 6 * 2048 } = {}) {
  mkdirSync(dir, { recursive: true });
  const sys = new Uint8Array(sysLen).fill(0xff);
  for (let i = 0; i < sysLen * 0.4; i++) sys[i] = (i * 13) & 0xff;
  const jbm = program(len, `Janus Boot Manager ${version}`), janus = program(len, `JanusOS ${version}`);
  for (const { key } of WATCHES) {
    const put = (name, images) => writeFileSync(join(dir, name), zip(images, key));
    put(`jbm-${key}-v${version}-install.zip`, [{ id: IMG.HCPU, data: jbm }]);
    put(`jbm-${key}-v${version}-update.zip`, [{ id: IMG.JBM, data: jbm }]);
    put(`janus-${key}-v${version}.zip`, [{ id: IMG.HCPU, data: janus }, { id: IMG.SYS_SPARSE, data: sparse(sys) }]);
    put(`janus-${key}-v${version}-trace.zip`, [{ id: IMG.HCPU, data: janus }, { id: IMG.SYS_SPARSE, data: sparse(sys) }]);
  }
  writeFileSync(join(dir, `symbols-v${version}.tar.xz`), 'symbols');
  writeFileSync(join(dir, 'NOTICE'), 'JanusOS and Janus Boot Manager\n');
  writeSums(dir);
}
