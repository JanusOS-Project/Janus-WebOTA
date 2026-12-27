// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM's own words for why something did not go, in its view's why, as names of reasons.js: JBM
 * says them in English, on its screen and over the link, and has no codes for them (its
 * jbm/session/menu.c and view.c, jbm/jobs/install/install.c, jbm/start/recovery.c, jbm/watch/model.c).
 * A sentence not known here, as one of a newer JBM, is given as it came: watch-said.
 */

// What the view has room for; a longer sentence is cut there
const ROOM = 63;

const SAID = new Map(Object.entries({
  'Put the watch on its charger first.': { reason: 'charger' },
  'The battery does not read: nothing begun.': { reason: 'battery-unknown' },
  'The package is for another watch.': { reason: 'package-model' },
  'The package is not JanusOS.': { reason: 'package-not-taken' },
  'The package does not fit.': { reason: 'package-not-taken' },
  'Its program alone needs a /sys installed.': { reason: 'needs-sys' },
  // The link was lost under it
  'The web page went before JanusOS came.': { reason: 'link-gone' },
  'The web page went: JanusOS did not all come in.': { reason: 'link-gone' },
  'The web page went: JBM did not all come in.': { reason: 'link-gone' },
  'The backup failed: the web page went.': { reason: 'link-gone' },
  // What came was not what was sent
  'JanusOS did not all come in.': { reason: 'came-broken' },
  'JanusOS did not check out.': { reason: 'came-broken' },
  'The new JBM did not all come in.': { reason: 'came-broken' },
  // A backup
  'The backup failed: the web page stopped it.': { reason: 'stopped' },
  'The backup failed: a page did not come whole.': { reason: 'pages-missing' },
  'The backup failed: the flash did not read.': { reason: 'flash-unreadable' },
  'The backup failed: the phone could not keep it.': { reason: 'file-not-written' },
  "The backup failed: another watch's was under way.": { reason: 'wrong-watch' },
  'The backup failed: no flash to read.': { reason: 'flash-unreadable' },
  // Why its menu is open
  'JanusOS asked for this menu.': { reason: 'menu-asked' },
  'The crown and the down key were held at power-on.': { reason: 'menu-keys' },
  'JanusOS is not installed yet.': { reason: 'not-installed' },
  'JanusOS in the flash is damaged.': { reason: 'janus-damaged' },
  'JanusOS did not start, several times in a row.': { reason: 'failed-trials' },
  // A watch JBM writes nothing to
  'The takeover recorded no model.': { reason: 'flash-unknown' },
  "The flash's tables do not read.": { reason: 'flash-unknown' },
  "The watch's backup boot table could not be set right.": { reason: 'flash-unknown' },
  "The vendor's firmware says nothing of the watch.": { reason: 'flash-unknown' },
  'Its flash is a chip JBM cannot write.': { reason: 'flash-unknown' },
  'The flash can only be backed up.': { reason: 'flash-unknown' },
  'The flash does not read: no backup.': { reason: 'flash-unreadable' },
}));

// "<what> failed (N)", what it was at as it stopped on its error screen
const AT = new Map(Object.entries({
  'Reading the flash': 'read', Preparing: 'prepare', 'Writing the boot state': 'boot-state',
  'Recording JanusOS': 'record', 'Taking the watch over': 'take-over', 'Starting the new JBM': 'new-jbm',
}));
export const FAILED_AT = [...AT.values(), 'backup'];

for (const [s, r] of [...SAID]) SAID.set(s.slice(0, ROOM), r);

// The reason JBM gives, or null if it gives none
export function watchWords(why) {
  if (!why) return null;
  const known = SAID.get(why);
  if (known) return { ...known };
  let m = /^The battery is at (\d+)%: let it charge to (\d+)% first\.$/.exec(why);
  if (m) return { reason: 'battery-low', battery: Number(m[1]), least: Number(m[2]) };
  m = /^(.*) failed \((-?\d+)\)$/.exec(why);
  if (m && AT.has(m[1])) return { reason: 'watch-failed', at: AT.get(m[1]), code: Number(m[2]) };
  m = /^The backup failed: it did not start \((-?\d+)\)\.$/.exec(why);
  if (m) return { reason: 'watch-failed', at: 'backup', code: Number(m[1]) };
  return { reason: 'watch-said', text: why };
}
