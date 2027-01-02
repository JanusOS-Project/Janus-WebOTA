// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Why something did not go, or cannot be done now, as fixed names: whoever shows them to a person
 * has the words, one text for each in each language. An error has its name in reason, the watch's
 * own number in code, and what else belongs to it beside them. A why that is no error, as that of an
 * action not to be done now, is a plain object of the same kind.
 *
 * No text for a person is in the library. JBM says its own whys in English over the link;
 * watch-words.js finds the names of those it knows.
 */
export const REASONS = [
  // The link
  'no-answer', 'link-gone', 'link-changed', 'bad-answer', 'connect-taken',
  // The watch refuses: what it was asked is in the name, its number in code
  'package-refused', 'wrong-watch', 'start-refused', 'image-refused', 'packet-refused', 'image-bad', 'end-refused',
  'restart-refused', 'button-refused', 'backup-refused',
  // Stopped, by the watch as the page asked it, or by the page
  'watch-stopped', 'aborted', 'stopped',
  // JBM's screen: none yet; another than the one waited for; not the one it was to go to
  'no-screen', 'screen-missing', 'screen-other',
  // A backup
  'page-bad', 'read-failed', 'pages-missing', 'file-not-written', 'not-a-backup',
  // A package file
  'not-a-zip', 'zip-broken', 'zip-method', 'no-control-packet', 'no-image', 'bad-image', 'bad-sys',
  // The release's packages: their list, one that did not come, one that is not what the list says
  'manifest-bad', 'download-failed', 'package-altered',
  // The watch is not the one picked
  'named-other', 'named-unknown', 'model-other', 'model-unknown',
  // It may well be, but the JBM on it is one for other watches: its own firmware has to go back first
  'jbm-foreign',
  // An action cannot be done now (rules.js)
  'not-connected', 'busy', 'no-such-action', 'not-stock', 'not-jbm', 'not-janus', 'jbm-starting', 'not-at-menu', 'at-menu',
  'checking', 'failed-trials', 'not-installed', 'not-taken-over', 'flash-unknown', 'flash-unreadable', 'jbm-too-old',
  'no-package', 'package-kind', 'package-model', 'needs-sys', 'other-watch', 'taken-over', 'no-ram-load',
  // The watch's partition table is none there can be; its JBM is from before the session, or older than JanusOS needs,
  // and has to be updated first; it was, and is the one from before all the same; the one to take its place is not
  // newer; or nobody can say whether it is
  'table-unknown', 'jbm-behind', 'jbm-stayed', 'jbm-newest', 'jbm-unknown',
  // What must be known before a write is not
  'model-missing', 'package-model-missing', 'package-unchecked', 'package-not-linked', 'not-agreed',
  'charger', 'battery-unknown', 'battery-low',
  // The watch's own firmware takes nothing on so little charge. It does not say how much there is, nor how much it wants
  'stock-battery-low',
  // Nor that a program for the RAM was made for this watch, which the user has not said either
  'fit-unknown',
  // What was sent was taken whole, but another version answers; or a program in RAM does not answer at all
  'other-version', 'ram-silent',
  // JBM's own words (watch-words.js)
  'package-not-taken', 'came-broken', 'menu-asked', 'menu-keys', 'janus-damaged', 'watch-failed', 'watch-said', 'jbm-in-ram', 'not-powered-off',
  // and why the watch's own firmware was not put back: it is not whole; its boot tables are not as they have
  // to be; they are now half written
  'original-bad', 'tables-bad', 'tables-broken',
  // The session (session.js): the user did not allow it on the watch, or did nothing; the watch cannot
  // ask now, for seconds; what came is not the watch's; another version; a number is to be compared,
  // and nobody was there to; no trust
  'number-refused', 'number-nobody', 'watch-busy', 'in-between', 'session-version', 'number-needed', 'not-trusted',
  // Any watch may have answered, and it is not the one that has the key
  'another-watch',
  // The link was not to be had: the chosen watch did not connect; it is another Bluetooth device
  // now, for the user to pick; it did not come back in time
  'connect-failed', 'link-failed', 'pick-again', 'not-back',
];

export class DfuError extends Error {
  /**
   * @param reason  one of REASONS
   * @param more    what belongs to it: code, the watch's own number, and others by the reason
   */
  constructor(reason, more = {}) {
    // For a developer's console and the log, never for the page
    const rest = Object.entries(more).map(([k, v]) => ` ${k} ${v}`).join(',');
    super(reason + (rest && `:${rest}`));
    this.reason = reason;
    Object.assign(this, more);
  }

  get name() { return 'DfuError'; }
}

// An error as the facts have it: its reason and what belongs to it, no Error
export function plain(e) {
  return e instanceof DfuError ? { ...e } : { reason: 'link-failed', text: e?.message ?? String(e) };
}
