// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What a reason (lib/reasons.js) comes to for the user: the few things they can do about any of them.
 * Each kind has a title and what to do in the texts, trouble.<kind>.title and .lead; the reason itself
 * stands small below, for whoever is asked for help.
 */
export const TROUBLES = {
  // The watch is not to be reached, or does not answer
  link: ['no-answer', 'link-gone', 'link-changed', 'bad-answer', 'connect-taken', 'connect-failed', 'link-failed', 'not-back', 'pick-again',
    'not-connected', 'number-needed', 'not-trusted', 'another-watch', 'model-missing'],
  // It did not take what was sent, or not whole: the same once more
  broken: ['package-refused', 'start-refused', 'image-refused', 'packet-refused', 'image-bad', 'end-refused', 'restart-refused', 'button-refused',
    'came-broken', 'other-version', 'ram-silent', 'no-screen', 'screen-missing', 'screen-other', 'watch-failed', 'janus-damaged', 'original-bad', 'tables-bad', 'tables-broken', 'busy', 'jbm-starting', 'not-at-menu', 'at-menu', 'checking',
    'no-such-action', 'not-stock', 'not-jbm', 'not-janus', 'taken-over', 'charger', 'battery-unknown', 'battery-low'],
  // The watch's own firmware refused it for that: nothing goes on by itself, as nobody says when there is enough
  battery: ['stock-battery-low'],
  // The package is not one for this watch or this page
  file: ['not-a-zip', 'zip-broken', 'zip-method', 'no-control-packet', 'no-image', 'bad-image', 'bad-sys', 'package-kind', 'package-model',
    'package-model-missing', 'package-unchecked', 'package-not-linked', 'package-not-taken', 'needs-sys', 'wrong-watch', 'not-a-backup', 'fit-unknown'],
  download: ['manifest-bad', 'download-failed', 'package-altered'],
  // This page has none for the watch
  none: ['no-package', 'other-watch'],
  // Nothing is written to a watch like this
  watch: ['flash-unknown', 'flash-unreadable', 'named-other', 'named-unknown', 'model-other', 'model-unknown', 'jbm-foreign', 'table-unknown'],
  // Its boot manager was updated, and is still the one from before
  helper: ['jbm-stayed'],
  // It is too old for this JanusOS, and nothing here can be done about it
  behind: ['jbm-behind'],
  start: ['failed-trials'],
  unfinished: ['not-installed', 'menu-asked', 'menu-keys'],
  between: ['in-between'],
  old: ['session-version', 'jbm-too-old', 'no-ram-load', 'jbm-unknown'],
  // The package of it is no newer than the one on the watch
  newest: ['jbm-newest'],
  // A file of it that the watch takes only once JanusOS is there
  early: ['not-taken-over'],
  backup: ['backup-refused', 'page-bad', 'read-failed', 'pages-missing', 'file-not-written'],
  stopped: ['watch-stopped', 'aborted', 'stopped', 'number-refused', 'number-nobody', 'watch-busy', 'not-agreed'],
  // The boot manager was itself loaded into RAM
  inram: ['jbm-in-ram'],
  // Asked for on the watch: it stays on
  power: ['not-powered-off'],
  // The watch's own words, not known here
  said: ['watch-said'],
};

/*
 * Why a file of the user's own cannot be used, by what there is to say of it, start.file.bad.<name>: it is none of ours or
 * not all there, it is damaged, it is for another watch or does not say for which, it is of ours and not for this place
 */
const BAD = { none: ['not-a-zip', 'zip-method', 'no-control-packet', 'no-image'], broken: ['zip-broken', 'bad-image', 'bad-sys'], model: ['package-model', 'package-model-missing'] };
export function badOf({ reason, kind }) {
  if (reason === 'package-kind') return kind ? 'kind' : 'none';
  return Object.keys(BAD).find((name) => BAD[name].includes(reason)) ?? null;
}

const KIND = Object.fromEntries(Object.entries(TROUBLES).flatMap(([kind, reasons]) => reasons.map((r) => [r, kind])));

// Those that say the same whatever failed
const ANY = { backup: ['link', 'watch', 'said'], ram: ['link', 'between', 'stopped', 'said'] };

// what: 'backup' or 'ram', a program for the watch's RAM, where that is what failed, whatever it failed on
export const troubleOf = (why, what) => (what && !ANY[what].includes(KIND[why.reason]) ? what : KIND[why.reason] ?? 'broken');

// The reason with what belongs to it, for whoever is asked for help
export function detailOf(why) {
  const { reason, ...more } = why;
  return [reason, ...Object.entries(more).filter(([k, v]) => k !== 'text' && ['string', 'number'].includes(typeof v)).map(([k, v]) => `${k} ${v}`)].join(', ');
}
