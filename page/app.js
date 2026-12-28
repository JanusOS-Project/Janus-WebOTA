// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page put together in a browser: what the library and the flow are given of it, what the user
 * presses given to the flow, and the flow's screen shown.
 */
import { Connector } from '../lib/connect.js';
import { Installer } from '../lib/install.js';
import { Keeper } from '../lib/keep.js';
import { DfuError } from '../lib/reasons.js';
import { OTHER, WATCHES } from '../lib/watches.js';
import { Back } from './back.js';
import { patch } from './dom.js';
import { Files } from './files.js';
import { Flow } from './flow.js';
import { KeyStore, textStore } from './store.js';
import { report } from './report.js';
import { LANGUAGES, firstLanguage, texts } from './texts.js';
import { VERSION, view } from './view.js';

const $ = (id) => document.getElementById(id);
const kept = textStore('localStorage'), session = textStore('sessionStorage');

// The time of day, which the key's age is counted in over a reload
const clock = { now: () => Date.now(), setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (t) => clearTimeout(t) };

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function get(name) {
  // Asked anew each time: a list of another release than its packages helps nobody
  const r = await fetch(`../firmware/${name}`, { cache: 'no-cache', credentials: 'same-origin' });
  if (!r.ok) throw new DfuError('download-failed', { status: r.status });
  return new Uint8Array(await r.arrayBuffer());
}

/*
 * Where a backup goes: a file the browser writes as it comes, where it has the picker (null if the user
 * picks none); else held in memory, and saved at its end
 */
async function place(model) {
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const name = `${model}-nand-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.jnsbk`;
  if (window.showSaveFilePicker) {
    const file = await window.showSaveFilePicker({ suggestedName: name });
    // Begun again, it is written from its beginning
    return { open: async () => ({ sink: await file.createWritable() }) };
  }
  return { open: async () => ({ keep: (parts) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' }));
    a.download = name;
    a.click();
  } }) };
}

const { bluetooth, crypto } = { bluetooth: navigator.bluetooth, crypto: globalThis.crypto };
const supported = !!(bluetooth?.requestDevice && crypto?.subtle && globalThis.DecompressionStream);
// The watch picked at first, until somebody picks one
const FIRST = 'hk10promaxplus';
const model = kept.getItem('janus.model');
let flow = null, copied = false, lang = firstLanguage(kept.getItem('janus.lang'), navigator.languages);

const changed = () => flow?.tick();
const installer = new Installer({ clock, watch: [...WATCHES, OTHER].some((w) => w.key === model) ? model : FIRST, onChange: changed,
  log: (level, what, more) => console.debug(what, more ?? '') });
const connector = new Connector({ installer, bluetooth, storage: kept, newAbort: () => new AbortController(), crypto, keys: new Keeper(new KeyStore(), clock) });

// ---- shown

let asked = false, last = null, t = null;

function show() {
  if (asked || !flow) return;
  asked = true;
  // Not requestAnimationFrame, which does not come to a page in the background: it is to show how it
  // stands once it is looked at again
  setTimeout(() => {
    asked = false;
    draw();
  }, 30);
}

function draw() {
  back.sync();
  const now = flow.screen(), screen = `${now.name} ${now.why?.reason ?? ''}`;
  if (screen !== last) copied = false;
  const s = { ...now, copied };
  if (t?.lang !== lang) t = texts(lang);
  const v = view(s, t);
  document.documentElement.lang = LANGUAGES[lang].tag;
  document.title = v.title;
  $('app').className = v.first ? 'first-body' : '';
  $('main').className = v.wide ? 'wide' : '';
  $('stage').className = v.stageOff ? 'off' : '';
  for (const part of ['head', 'rail', 'content', 'stage', 'foot']) patch($(part), v[part].flat().filter(Boolean));
  if (screen !== last) {
    // Another screen: read from its title on, by the eye and by a screen reader
    if (last !== null) {
      window.scrollTo(0, 0);
      $('content').querySelector('h1')?.focus({ preventScroll: true });
    }
    last = screen;
    document.documentElement.dataset.screen = s.name;
  }
  awake(flow.busy());
}

const back = new Back({ history, on: () => !!flow.way, start: () => flow.press('start') });
// Each screen begins at its top, one that back came to as well
history.scrollRestoration = 'manual';

// The screen of a phone kept on while something is written: with it off, the browser stops the page
let lock = null, wanted = false;
async function awake(on) {
  wanted = on && document.visibilityState === 'visible';
  if (wanted && !lock) {
    lock = true;
    lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
    lock?.addEventListener('release', () => { lock = null; });
  }
  if (!wanted && lock?.release) lock.release().catch(() => {});
}

flow = new Flow({ clock, installer, connector, files: new Files({ get, crypto, inflate }), onChange: show, place, supported,
  memory: { get: () => JSON.parse(session.getItem('janus.way') ?? 'null'), set: (m) => (m ? session.setItem('janus.way', JSON.stringify(m)) : session.removeItem('janus.way')) } });

// ---- pressed

const copy = (text) => navigator.clipboard.writeText(text).then(() => { copied = true; show(); }, () => {});
const PRESS = {
  lang: (l) => { kept.setItem('janus.lang', lang = l); },
  model: (m) => { kept.setItem('janus.model', m); flow.press('model', m); },
  copy: () => copy(location.href),
  report: () => copy(report(flow.screen().told, VERSION).text),
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-press]');
  if (!b || b.disabled) return;
  const { press, value } = b.dataset;
  if (PRESS[press]) PRESS[press](value);
  else flow.press(press, value);
  back.sync();
  if (press === 'swap' || press === 'unknown') kept.setItem('janus.model', installer.f.watch);
  show();
});

document.addEventListener('change', async (e) => {
  const { press } = e.target.dataset;
  if (press === 'agree') flow.press('agree', e.target.checked);
  if (press === 'version') flow.press('version', e.target.value);
  // One to be installed, or one for the watch's RAM
  if (['file', 'program'].includes(press) && e.target.files[0]) {
    const [file] = e.target.files, bytes = new Uint8Array(await file.arrayBuffer());
    e.target.value = '';
    await flow.press(press, bytes, file.name);
  }
  show();
});

// The arrows go from one model to the other, as in any choice of one
document.addEventListener('keydown', (e) => {
  if (e.target.getAttribute?.('role') !== 'radio' || !/^Arrow/.test(e.key)) return;
  e.preventDefault();
  const all = [...e.target.parentElement.children], next = all[(all.indexOf(e.target) + (/Down|Right/.test(e.key) ? 1 : all.length - 1)) % all.length];
  next.focus();
  next.click();
});

window.addEventListener('popstate', () => {
  back.popped();
  show();
});
window.addEventListener('beforeunload', (e) => { if (flow.busy()) e.preventDefault(); });
window.addEventListener('pagehide', () => connector.leave());
// Back from the browser's cache of pages: begun again, its link gone
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
document.addEventListener('visibilitychange', show);

if (supported) flow.resume();
draw();
