// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's drawings: icons, the watch with what its screen shows, the browser's chooser. The setup
 * helper (JBM) is drawn from the view it sends, so that the drawing has what the watch has: its words
 * are English whatever the page's language, as the watch has no others.
 */
import { SCREEN } from '../lib/remote.js';
import { h, spans } from './dom.js';

export const HELPER = 'Janus Boot Manager';
export const RESTORE = 'Restore vendor firmware';

const path = (d) => h('path', { d });
const icon = (width, ...inside) => h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, inside);
const circle = (cx, cy, r) => h('circle', { cx, cy, r });
const rect = (x, y, width, height, rx) => h('rect', { x, y, width, height, rx });

export const ICONS = {
  check: icon(4, path('M5 13l5 5 9-11')),
  bang: icon(4, path('M12 4v9M12 19v.1')),
  ok: icon(2, circle(12, 12, 9.5), path('M8 12.5l3 3 5.5-6.5')),
  alert: icon(2, path('M12 3.5L2.5 20h19z'), path('M12 10v4.5M12 17.3v.1')),
  cross: icon(2, circle(12, 12, 9.5), path('M9 9l6 6M15 9l-6 6')),
  back: icon(2, path('M14.5 5l-7 7 7 7')),
  arrow: icon(2, path('M4 12h15M13 6l6 6-6 6')),
  plug: icon(2, path('M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4')),
  battery: icon(2, rect(7, 5, 10, 16, 2.5), path('M10.5 2.8h3M10 16.5h4M10 12.8h4')),
  disk: icon(2, path('M5 3.5h11l3.500 3.500V20.500H5zM8.500 3.500v5h6v-5M8 20.500v-7h8v7')),
  clock: icon(2, circle(12, 12, 9), path('M12 7v5l3.2 2')),
  nophone: icon(2, rect(7, 2.5, 10, 19, 2.5), path('M3 4l18 17')),
  watch: icon(2, rect(6, 6.5, 11, 11, 3.2), path('M8.5 6.5L9 3h5l.5 3.5M8.5 17.5L9 21h5l.5-3.5M19 10v3')),
};

export const MARK = h('svg.mark', { viewBox: '18 18 72 72', 'aria-hidden': 'true' }, h('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 4.6, 'stroke-linejoin': 'round',
  d: 'M43.13,44.69c5.6,-2.59 11.57,-3.64 16.46,-3.2 4.89,0.44 8.66,2.32 10.72,4.82 2.07,2.49 2.45,5.54 1.55,8.23 -0.9,2.7 -3.03,5.02 -5.6,6.55 -2.57,1.54 -5.55,2.31 -8.42,2.41 -2.87,0.09 -5.65,-0.45 -8.16,-1.48 -2.51,-1.02 -4.77,-2.51 -6.61,-4.46 -1.84,-1.94 -3.24,-4.36 -3.78,-7.18 -0.55,-2.82 -0.2,-6.05 1.39,-9.23 1.59,-3.17 4.45,-6.26 8.27,-8.42 3.82,-2.16 8.6,-3.34 13.18,-2.83 4.59,0.51 8.93,2.75 11.6,6.6 2.67,3.85 3.59,9.31 2.11,15.17 -1.48,5.87 -5.38,12.07 -10.84,16.97 -5.47,4.9 -12.42,8.42 -18.9,9.65 -6.47,1.23 -12.38,0.16 -16.06,-2.7 -3.69,-2.85 -5.11,-7.43 -4.06,-12.27 1.05,-4.85 4.54,-9.89 9.32,-13.77' }));

// ---- the watch

const stop = (offset, color, none) => h('stop', { offset, 'stop-color': `var(--${color})`, 'stop-opacity': none ? 0 : null });
const across = (id, y1, y2) => h('linearGradient', { id, x1: 0, y1, x2: 0, y2 }, stop(0, 'strap', true), stop('.55', 'strap'));

/*
 * The watch: a screen of 410x494 in its case, the crown and the lower key at the right. o: crown and
 * key, those marked; labels, their two names beside them; cable, on its charger; width in CSS pixels on
 * a desk; height on a phone, if another than the usual one
 */
export function watch(t, screen, { crown = false, key = false, labels = null, cable = false, width = 330, height = null } = {}) {
  const vw = labels ? 700 : 560;
  return h('svg.watch', { style: { width: `${Math.round((vw * width) / 560)}px`, ...(height ? { '--mh': height } : {}) }, viewBox: `0 40 ${vw} 774`, role: 'img', 'aria-label': t.plain('draw.watch') },
    h('defs', {}, across('strap-top', 0, 1), across('strap-end', 1, 0),
      h('linearGradient', { id: 'case', x1: 0, y1: 0, x2: 1, y2: 1 }, stop(0, 'case1'), stop('.55', 'case2'), stop(1, 'case3'))),
    h('path', { d: 'M122 40H438L470 190H90z', fill: 'url(#strap-top)' }), h('path', { d: 'M122 814H438L470 664H90z', fill: 'url(#strap-end)' }),
    cable && h('path', { d: 'M70 600C-46 640 14 760-62 860S-150 1090-150 1400', fill: 'none', stroke: 'var(--cable)', 'stroke-width': 13, 'stroke-linecap': 'round' }),
    h('rect', { x: 506, y: 246, width: 20, height: 124, rx: 10, fill: 'var(--case2)' }),
    h('rect', { x: 514, y: 258, width: 30, height: 100, rx: 11, fill: crown ? 'var(--go)' : 'var(--case3)' }),
    h('path', { d: 'M522 274h16M522 288h16M522 302h16M522 316h16M522 330h16M522 344h16', stroke: crown ? 'var(--go-ink)' : 'var(--case1)', 'stroke-width': 3, opacity: '.6' }),
    h('rect', { x: 508, y: 432, width: key ? 26 : 20, height: 132, rx: 10, fill: key ? 'var(--go)' : 'var(--case3)' }),
    h('rect', { x: 42, y: 148, width: 476, height: 558, rx: 122, fill: 'url(#case)' }),
    h('rect', { x: 53, y: 159, width: 454, height: 536, rx: 112, fill: '#000' }),
    h('foreignObject', { x: 75, y: 180, width: 410, height: 494 }, h('div.scr', {}, screen)),
    labels && [h('text.klabel', { x: 562, y: 318 }, labels[0]), h('text.klabel', { x: 562, y: 508 }, labels[1])]);
}

// An arc of part of a ring d wide, its line w wide
function ring(d, part, color, w) {
  const c = d / 2, r = c - w, l = 2 * Math.PI * r, of = { cx: c, cy: c, r, fill: 'none', 'stroke-width': w };
  return h('svg', { width: d, height: d }, h('circle', { ...of, stroke: '#2c2c2e' }),
    h('circle', { ...of, stroke: color, 'stroke-linecap': 'round', 'stroke-dasharray': `${l * part} ${l}`, transform: `rotate(-90 ${c} ${c})` }));
}

const bolt = (size) => h('svg', { width: size, height: size * 22 / 14, viewBox: '0 0 14 22', 'aria-hidden': 'true' },
  h('path', { d: 'M8.600 0 0 12.600h5.300L3.900 22 14 8.300H8.300L10.800 0z', fill: '#30D158' }));

// The default face of JanusOS
export const face = (t) => [h('div.date', {}, spans(t('draw.date'))), h('div.time', {}, '10:09'), h('div.sec', {}, '01'),
  h('div.card', {}, h('span.ic.steps', {}, '\ue536'), h('span.count', {}, '6,432'), h('span.goal', {}, t.plain('draw.goal')), h('span.track', {}, h('i'))),
  h('div.power', {}, ring(112, 0.86, '#30d158', 8), h('span.ic', {}, '\ue1a4'), h('span.count', {}, '86'))];

// The watch's own system, whose screens are not ours to draw: a battery; a download
export const charging = (percent) => [h('div.round', {}, ring(240, percent / 100, '#30d158', 15)), h('div.level', {}, `${percent}%`), h('div.bolt', {}, h('span.ic', {}, '\uea0b'))];
export const taking = (percent) => [h('div.round', {}, ring(240, percent / 100, '#fff', 15)),
  h('svg.arrow', { width: 80, height: 90, viewBox: '0 0 80 90', fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, path('M40 8v54M18 42l22 22 22-22M12 82h56'))];

// JanusOS asks, in the watch's language: taken to be the page's
export const janusAsks = (t, [a, b], seconds) => [h('div.left', {}, h('svg', { width: 52, height: 52 },
  h('circle', { cx: 26, cy: 26, r: 23, fill: 'none', stroke: '#2C2C2E', 'stroke-width': 5 }),
  h('circle', { cx: 26, cy: 26, r: 23, fill: 'none', stroke: '#D1D1D6', 'stroke-width': 5, 'stroke-linecap': 'round', pathLength: 100, 'stroke-dasharray': `${Math.round((seconds * 100) / 30)} 100`, transform: 'rotate(-90 26 26)' })), h('b', {}, seconds)),
h('div.asks', {}, t.plain('draw.ask')), h('div.digits', {}, h('span', {}, a), h('span', {}, b)), h('div.asks-lead', {}, spans(t('draw.ask.lead'))),
h('div.pill.go', {}, t.plain('draw.allow')), h('div.pill.no', {}, t.plain('draw.refuse'))];

// ---- JBM's screens, as its front (jbm/front/ui.c) lays them out

const battery = (v) => (v.battery === null ? h('div.bat.m24.none', {}, 'Battery unknown') : h('div.bat.m24', { class: v.charging ? null : 'none' }, v.charging && bolt(14), `${v.battery}%${v.charging ? ' Charging' : ''}`));
const KEEP = h('div.warn.m20', {}, 'Do not turn the watch off.');
const SPIN = h('svg', { width: 44, height: 44, viewBox: '0 0 44 44', fill: 'none', 'stroke-width': 5 }, h('circle', { cx: 22, cy: 22, r: 19.5, stroke: '#1D222C' }),
  h('path', { d: 'M22 2.500A19.500 19.500 0 0 1 22 41.500', stroke: '#2D6CF6', 'stroke-linecap': 'round' }));
const bar = (percent) => h('div.prg', {}, h('div.m32', {}, `${percent}%`), h('div.pb', {}, h('i', { style: { width: `${percent}%` } })));
const page = (title, body, ...rest) => h('div.jbm', {}, h('div.hd', {}, h('div.m32', {}, title), body && h('div.m24.dim', {}, body)), rest);

const OPEN = 'Keep the page or app open.';

export const helperAsks = ([a, b], seconds) => h('div.jbm.ques', {}, h('div.hd', {}, h('div.m26', {}, 'Allow this connection?'), h('div.m20.dim', {}, 'Allow only if the other screen shows the same number')),
  h('div.m32.code', {}, `${a} ${b}`), h('div.jbs.m26', {}, h('div.jb.tall', {}, 'Don’t allow'), h('div.jb.tall.blue', {}, 'Allow')), h('div.m24.dim', {}, `${seconds} s left`));

// v as remote.js's parseView() has it
export function helper(v) {
  const doing = v.installed ? 'Updating JanusOS' : 'Installing JanusOS';
  switch (v.screen) {
  case SCREEN.MENU: {
    const first = v.canBoot ? 'Start JanusOS' : v.takenOver || v.noBackup ? null : RESTORE;
    return h('div.jbm.menu', {}, h('div.hd', {}, h('div.m32', {}, HELPER), v.why && h('div.m24.dim', {}, v.why)),
      h('div.jacts.m26', {}, first && h('div.jb', {}, first), h('div.jbs', {}, h('div.jb', {}, 'Restart'), h('div.jb', {}, 'Power off'))), battery(v));
  }
  case SCREEN.WAITING: return page('Waiting for JanusOS', 'Connect to the watch from the web page on your phone.', battery(v));
  case SCREEN.BACKING_UP: return page('Backing up', OPEN, bar(v.percent), battery(v));
  case SCREEN.ERASING: return page(doing, 'Making room for the update.', bar(v.total ? Math.floor((v.done * 100) / v.total) : 0), KEEP, battery(v));
  case SCREEN.RECEIVING: return page(doing, OPEN, bar(v.percent), KEEP, battery(v));
  case SCREEN.RECEIVING_SELF: return page('Updating JBM', OPEN, bar(v.percent), KEEP, battery(v));
  case SCREEN.TRYING_SELF: return page('Starting the new JBM', 'JBM will check itself before continuing.', SPIN, KEEP, battery(v));
  case SCREEN.VERIFYING: return page('Checking JanusOS', 'Verifying the update...', SPIN, KEEP, battery(v));
  case SCREEN.TRYING: return page('Starting JanusOS', 'The watch will restart into JanusOS.', SPIN, KEEP, battery(v));
  case SCREEN.PREPARING: return page('Preparing', 'Getting ready to install JanusOS.', SPIN, KEEP, battery(v));
  case SCREEN.ERROR: return page('Something went wrong', v.why, h('div.jacts.m26', {}, h('div.jb', {}, 'Restart')), battery(v));
  case SCREEN.RESTORE_REFUSED: return page('Not restored', v.why || 'Nothing was changed.', battery(v));
  case SCREEN.RESTORE_FAILED: return page('Restoring failed', v.why, h('div.jacts.m26', {}, h('div.jb', {}, 'Restart')), battery(v));
  case SCREEN.RESTORE_ASK: return page(`${RESTORE}?`, 'The watch will restart with its original firmware.', battery(v));
  case SCREEN.RESTORING: return page('Restoring', 'The watch will restart with its original firmware.', SPIN, KEEP, battery(v));
  default: return page(HELPER, 'Checking the watch...', SPIN, battery(v));
  }
}

// ---- the browser's chooser: name, the watch in its list; null for an empty one

export const chooser = (t, name) => h('div.chooser', { role: 'img', 'aria-label': t.plain('draw.chooser') }, h('div.ct', {}, t.plain('draw.chooser.title')),
  h('div.list', {}, name ? h('div.row', {}, ICONS.watch, h('span', {}, name), h('span.badge', {}, 1)) : h('div.none', {}, t.plain('draw.chooser.none'))),
  h('div.cb', {}, h('span.sc', {}, t.plain('draw.chooser.scan')), h('span', {}, t.plain('draw.chooser.cancel')),
    h('span.p', { class: name ? null : 'off' }, t.plain('draw.chooser.pair'), name && h('span.badge', {}, 2))));
