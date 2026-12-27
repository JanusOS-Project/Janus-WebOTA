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
  'restart-refused', 'button-refused', 'backup-refused', 'log-refused', 'crash-refused',
  // Stopped, by the watch as the page asked it, or by the page
  'watch-stopped', 'aborted', 'stopped',
  // JBM's screen
  'no-screen',
  // A backup
  'page-bad', 'read-failed', 'pages-missing', 'file-not-written', 'not-a-backup',
  // A package file
  'not-a-zip', 'zip-broken', 'zip-method', 'no-control-packet', 'no-image', 'bad-image', 'bad-sys',
  // The watch is not the one picked
  'named-other', 'named-unknown', 'model-other', 'model-unknown',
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
    this.name = 'DfuError';
    this.reason = reason;
    Object.assign(this, more);
  }
}
