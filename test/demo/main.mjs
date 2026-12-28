// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The demo put together: the page in its frame, the panel beside it, and what is pressed there.
 */
import './crypto/buffer.mjs';
import { patch } from '../../page/dom.js';
import { textStore } from '../../page/store.js';
import { LANGUAGES, firstLanguage, texts } from '../../page/texts.js';
import { NEWEST, RELEASES } from '../releases.mjs';
import { Demo } from './demo.mjs';
import { Dialogs } from './dialogs.mjs';
import { bar, panel } from './panel.mjs';
import { EVENTS } from './states.mjs';
import { words } from './texts.mjs';

const $ = (id) => document.getElementById(id);
const NARROW = matchMedia('(max-width: 860px)');
// Between two looks at how things stand
const LOOK_MS = 150, NOTE_MS = 6000;

const store = textStore('sessionStorage'), kept = JSON.parse(store.getItem('demo.panel') ?? '{}');
// On a phone the page is what is seen first
const shown = { open: kept.open ?? !NARROW.matches, width: kept.width ?? 'full', note: null };

const dialogs = new Dialogs($('windows'));
const demo = window.demo = new Demo({ releases: RELEASES, place: $('page'), dialogs, onNote: (note) => {
  shown.note = note;
  setTimeout(() => { shown.note = null; }, NOTE_MS);
} });

const path = Object.keys(demo.firmware).find((f) => f.startsWith(`${NEWEST.version}/janus-`));
const file = { name: path.split('/')[1], url: URL.createObjectURL(new Blob([demo.firmware[path]], { type: 'application/zip' })) };

const DO = {
  open: (v) => { shown.open = v === 'yes'; },
  width: (v) => { shown.width = v; },
  pace: (v) => demo.setPace(v),
  answer: (v) => demo.watch.answer(v === 'yes'),
  begin: () => demo.begin(),
  state: (v) => demo.begin(v),
  event: (v) => EVENTS[v].do(demo),
  skip: () => demo.skip(),
  opened: () => { demo.opens = null; },
  jump: (v) => {
    // On a phone it would lie over what was asked for
    if (NARROW.matches) shown.open = false;
    demo.jump(v);
  },
};

let lang = null, t = null, pageTexts = null;

function draw() {
  // The page's language, as soon as it has one
  const is = Object.keys(LANGUAGES).find((l) => LANGUAGES[l].tag === demo.lang) ?? lang ?? firstLanguage(demo.shelves.localStorage.getItem('janus.lang'), navigator.languages);
  if (is !== lang) {
    lang = is;
    t = words(lang);
    pageTexts = texts(lang);
    document.documentElement.lang = LANGUAGES[lang].tag;
    document.title = `${pageTexts.plain('page.brand')} · ${t('title')}`;
  }
  document.body.className = [shown.open && 'open', shown.width === 'phone' && 'narrow', demo.hurry && 'hurries'].filter(Boolean).join(' ');
  // Where the page has all of the window, it sees for itself what that is
  demo.setDevice(shown.width === 'phone' ? 'phone' : NARROW.matches ? null : 'desk');
  $('going').textContent = demo.hurry ? t('going') : '';
  patch($('bar'), bar(demo, t, shown).flat().filter(Boolean));
  patch($('more'), shown.open ? panel(demo, t, pageTexts, { ...shown, file }).flat().filter(Boolean) : []);
  dialogs.draw(t);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-do]');
  if (!b || b.disabled) return;
  DO[b.dataset.do](b.dataset.value);
  store.setItem('demo.panel', JSON.stringify({ open: shown.open, width: shown.width }));
  draw();
});

window.addEventListener('pagehide', () => demo.keep());

setInterval(draw, LOOK_MS);
draw();
