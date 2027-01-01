// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The panel beside the page, as objects of page/dom.js: the watch as it is now with its two buttons, how the demo
 * goes, and the tables of states.mjs as buttons. A button says what it does in data-do, with data-value; main.mjs
 * does it.
 */
import { parseView } from '../../lib/remote.js';
import { h } from '../../page/dom.js';
import { charging, face, helper, helperAsks, janusAsks, taking, watch } from '../../page/draw.js';
import { viewMessage } from '../model.mjs';
import { WAITS } from './demo.mjs';
import { AUTO, EVENTS, JUMPS, STATES } from './states.mjs';

const ENDS = ['done', 'up-done', 'fix-done', 'up-latest', 'other-done', 'other-stays', 'ram-done'];

const button = (what, value, text, o = {}) => h('button', { type: 'button', 'data-do': what, 'data-value': value, 'data-key': `${what} ${value}`, disabled: !!o.off, 'aria-pressed': o.on === undefined ? null : String(o.on), class: o.kind }, text);

// The boot manager of other watches runs on it, and nobody sees anything
const dark = (w) => w.program === 'jbm' && w.misfit;

// What it is, what it does and how it is, for the line and for the drawing
function now(d, t) {
  const { watch: at } = d, { w } = at, v = parseView(viewMessage(w.view()).subarray(4));
  const state = at.gone || at.clock.t < at.awayUntil ? 'program.away' : at.silent ? 'program.ram.own' : !at.up || w.restarting ? 'program.restarts' : w.inRam ? 'program.ram' : dark(w) ? 'program.jbm.dark' : `program.${w.program}`;
  const does = at.takes !== null ? 'does.taking' : w.program === 'jbm' && at.up ? `does.${v.screen}` : null;
  return { v, restarts: !at.up || w.restarting, program: t(state, { version: w.inRam?.version ?? w.janusVersion }), does: does && t.has(does) ? t(does, { percent: v.percent }) : null,
    battery: `${t('battery', { battery: w.battery })} · ${t(w.charging ? 'charger.on' : 'charger.off')}`, link: t(at.linked ? 'link.on' : 'link.off') };
}

const halves = (digits) => [digits.slice(0, 3), digits.slice(3)];
const left = (d, until) => Math.max(0, Math.ceil((until - d.clock.t) / 1000));

function drawn(d, n, pageTexts) {
  const { w } = d.watch, { asks } = d.watch;
  if (dark(w)) return null;
  if (asks) return w.program === 'janus' ? janusAsks(pageTexts, halves(asks.digits), left(d, asks.until)) : helperAsks(halves(asks.digits), left(d, asks.until));
  // A program of somebody's own has a screen of its own too
  if (d.watch.silent) return h('div.level', {}, 'Blinky');
  if (n.restarts) return null;
  if (w.program === 'janus') return face(pageTexts);
  if (w.program === 'jbm') return helper(n.v);
  return d.watch.takes === null ? charging(w.battery) : taking(d.watch.takes);
}

// Always in sight, on a phone too: the watch in a line, and what it asks
export function bar(d, t, { open, note }) {
  const n = now(d, t), { opens, watch: { asks } } = d;
  return [h('div.name', {}, h('b', {}, t('title')), h('span', { role: 'status' }, note ? t(`note.${note}`) : [n.program, n.does, n.battery].filter(Boolean).join(' · ')), button('open', open ? 'no' : 'yes', t(open ? 'close' : 'open'), { kind: 'fold' })),
    asks && h('div.asks-now', { role: 'status' }, h('p', {}, h('b', {}, t('asks', { number: halves(asks.digits).join(' ') })), h('small', {}, t(asks.refuses ? 'asks.refuses' : 'asks.allows', { n: left(d, asks.answeredAt) }))),
      button('answer', 'no', t('refuse')), button('answer', 'yes', t('allow'), { kind: 'main' })),
    opens && h('div.opens', { role: 'status' }, h('p', {}, h('b', {}, t('opens')), h('small', {}, opens.address)), opens.text && [h('p', {}, h('small', {}, t('opens.text'))), h('pre', { tabindex: 0 }, `${opens.title}\n\n${opens.text}`)],
      button('opened', '', t('opens.close'), { kind: 'main wide' })),
    // Open, the panel has the button at all times: one more would move what somebody is about to press
    !open && ENDS.includes(d.screen) && !d.hurry && button('begin', '', t('again.done'), { kind: 'main wide' })];
}

const part = (title, ...inside) => h('section', { 'data-key': title }, h('h2', {}, title), inside);
const choice = (what, t, now, values) => h('div.choice', { role: 'group', 'aria-label': t(what) }, h('span', {}, t(what)), values.map((v) => button(what, v, t(`${what}.${v}`), { on: v === now })));

export function panel(d, t, pageTexts, { width }) {
  const n = now(d, t);
  const ways = { ...Object.fromEntries(Object.keys(AUTO).map((w) => [w, Object.keys(JUMPS).filter((s) => JUMPS[s].way === w && !s.startsWith('t-'))])), rest: Object.keys(JUMPS).filter((s) => !JUMPS[s].way || s.startsWith('t-')) };
  return [h('p.lead-in', {}, t('lead')),
    h('div.now', {}, h('div', { 'aria-hidden': 'true' }, watch(pageTexts, drawn(d, n, pageTexts), { cable: d.watch.w.charging, width: 132 })),
      h('div', {}, h('b', {}, n.program), n.does && h('p', {}, n.does), h('p', {}, n.battery), h('p', {}, n.link))),
    h('div.how', {}, button('begin', '', t('again'), { kind: 'main' }), button('skip', '', t('skip'), { off: !WAITS[d.screen] })),
    choice('pace', t, d.pace, ['quick', 'real']), h('p.hint', {}, t(`pace.${d.pace}.what`)), h('div.widths', {}, choice('width', t, width, ['full', 'phone'])),
    part(t('states'), h('p.hint', {}, t('states.what')), h('div.list', {}, Object.keys(STATES).map((s) => button('state', s, t(`state.${s}`, { version: STATES[s]?.janusVersion ?? STATES[s]?.version }), { on: s === d.state })))),
    part(t('events'), h('div.list', {}, Object.entries(EVENTS).map(([name, { on, linked }]) => {
      const is = !!on?.(d);
      return button('event', name, t(is ? `event.${name}.on` : `event.${name}`), { on: on && is, off: linked && !d.watch.linked });
    })), h('p.hint', {}, t('events.linked'))),
    h('details', { 'data-key': 'jumps' }, h('summary', {}, t('jumps')), Object.entries(ways).map(([way, screens]) => [h('h3', {}, t(`way.${way}`)), h('div.chips', {}, screens.map((s) => button('jump', s, t(`to.${s}`), { on: s === d.screen })))])),
    h('p.hint', {}, t('files'))];
}
