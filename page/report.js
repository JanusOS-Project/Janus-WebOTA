// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What the user can tell us of a watch the page has nothing for, as a text to copy or to begin an issue
 * with: which watch it is, its chip and partitions, and how it went. It is English whatever the page's
 * language, for whoever reads it there. The page sends it nowhere: it is the user who does. Nothing of it is
 * this one watch's: told is made of names, numbers and versions the same in each of its kind (other.js
 * note()).
 */
import { ISSUE } from './links.js';
import { detailOf } from './troubles.js';

const at = (n) => `0x${n.toString(16)}`;

// told: other.js's; version, the page's. { text, link }
export function report(told, version) {
  const { name, vendor: v, nand: n, parts, why } = told;
  const text = [
    ['Watch', name ?? v?.name ?? 'unknown'],
    ['Original system', v && `${v.name}, type ${v.typeId}, version ${v.version}`],
    ['Flash', told.id && `ID ${told.id}`],
    ['Flash layout', n && `page ${n.pageSize} + ${n.spareSize}, ${n.pagesPerBlock} pages a block, ${n.blocks} blocks`],
    ['Boot manager', told.helper ?? 'not seen'], ['Page', version], ['Backup', told.kept ? 'saved' : 'none'],
    ['Original system not put back', why && `${detailOf(why)}${why.text ? `: ${why.text}` : ''}`],
    ['Partitions', parts?.map((p) => `\n  ${p.name} ${at(p.base)} ${at(p.size)}`).join('')],
  ].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`).join('\n');
  return { text, link: `${ISSUE}?title=${encodeURIComponent(`Another watch: ${name ?? v?.name ?? 'unknown'}`)}&body=${encodeURIComponent(`\`\`\`\n${text}\n\`\`\`\n`)}` };
}
