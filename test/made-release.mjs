// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The files of a made-up release, as JanusOS's tools/release/package.py leaves them: the plain packages of
 * both watches, some the page has no use for, what the release says of itself, NOTICE and SHA256SUMS.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { IMG } from '../lib/protocol.js';
import { WATCHES } from '../lib/watches.js';
import { ABOUT, JOINT, PRE, sha256 } from '../tools/release.mjs';
import { sparse } from './make.mjs';
import { program, zip } from './user.mjs';

export function writeSums(dir) {
  const names = readdirSync(dir).filter((n) => n !== 'SHA256SUMS' && n !== PRE).sort();
  writeFileSync(join(dir, 'SHA256SUMS'), names.map((n) => `${sha256(readFileSync(join(dir, n)))}  ${n}\n`).join(''));
}

/**
 * @param o  of, 'jbm' or 'janusos', the one program it is a release of, with an about.json; without it, it is one of both
 *           in one, as 0.0.1 is, with a release.json; version, its programs' own; date, watches, changes and needs, as that
 *           file has them; pre, still to be tried; program and sys, their sizes in bytes
 */
export function makeRelease(dir, { of = null, version = '0.0.1', date = '2026-01-02', watches = WATCHES.map((w) => w.key), changes = { en: ['one', 'two'], zh: ['一', '二'] }, pre = false,
  needs = of === 'janusos' ? { jbm: '0.0.1' } : undefined, program: len = 9000, sys: sysLen = 6 * 2048 } = {}) {
  mkdirSync(dir, { recursive: true });
  const sys = new Uint8Array(sysLen).fill(0xff);
  for (let i = 0; i < sysLen * 0.4; i++) sys[i] = (i * 13) & 0xff;
  const jbm = program(len, `Janus Boot Manager ${version}`), janus = program(len, `JanusOS ${version}`);
  for (const { key } of WATCHES) {
    const put = (name, images) => { if (!of || name.startsWith(of === 'jbm' ? 'jbm-' : 'janus-')) writeFileSync(join(dir, name), zip(images, key)); };
    put(`jbm-${key}-v${version}-install.zip`, [{ id: IMG.HCPU, data: jbm }]);
    put(`jbm-${key}-v${version}-update.zip`, [{ id: IMG.JBM, data: jbm }]);
    put(`janus-${key}-v${version}.zip`, [{ id: IMG.HCPU, data: janus }, { id: IMG.SYS_SPARSE, data: sparse(sys) }]);
    put(`janus-${key}-v${version}-trace.zip`, [{ id: IMG.HCPU, data: janus }, { id: IMG.SYS_SPARSE, data: sparse(sys) }]);
  }
  writeFileSync(join(dir, `symbols-${of ? `${of}-` : ''}v${version}.tar.xz`), 'symbols');
  writeFileSync(join(dir, 'NOTICE'), 'JanusOS and Janus Boot Manager\n');
  writeFileSync(join(dir, of ? ABOUT : JOINT), JSON.stringify(of ? { format: 2, program: of, version, date, watches, needs, changes } : { format: 1, version, date, watches, changes }));
  if (pre) writeFileSync(join(dir, PRE), '');
  writeSums(dir);
}
