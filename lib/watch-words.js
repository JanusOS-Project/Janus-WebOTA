// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM's own words for why something did not go, in its view's why, as names of reasons.js: JBM
 * says them in English, on its screen and over the link, and has no codes for them (its
 * jbm/session/menu.c and view.c, jbm/jobs/install/install.c, jbm/jobs/restore/, jbm/start/recovery.c and
 * early_back.c, jbm/watch/model.c).
 * A sentence not known here, as one of a newer JBM, is given as it came: watch-said. One that no JBM has any more
 * stays here: a watch may have the JBM that said it. test/jbm-words.test.mjs holds the table against JBM's source.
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
  'This JBM runs from RAM.': { reason: 'jbm-in-ram' },
  // Its start waits for a page to be let in
  'Connect to the watch from the web page on your phone.': { reason: 'number-needed' },
  // Asked for at the watch
  'Not powered off: this watch might not turn on again.': { reason: 'not-powered-off' },
  // A watch JBM writes nothing to
  'The takeover recorded no model.': { reason: 'flash-unknown' },
  "The flash's tables do not read.": { reason: 'flash-unknown' },
  'Its partition table is not one JBM knows.': { reason: 'flash-unknown' },
  "The watch's backup boot table could not be set right.": { reason: 'flash-unknown' },
  "The vendor's firmware says nothing of the watch.": { reason: 'flash-unknown' },
  'Its flash is a chip JBM cannot write.': { reason: 'flash-unknown' },
  'The flash can only be backed up.': { reason: 'flash-unknown' },
  'JBM installs nothing on this flash.': { reason: 'flash-unknown' },
  'The flash does not read: no backup.': { reason: 'flash-unreadable' },
  'The flash does not read: no backup, no restore.': { reason: 'flash-unreadable' },
  // The watch's own firmware not put back
  "The watch is taken over: the vendor's firmware is gone.": { reason: 'taken-over' },
  'The watch is still being checked.': { reason: 'checking' },
}));

const UNKNOWN = 'is not a watch JBM knows.';

// The same, whose own words tell more than the reason: given with it
const TOLD = [
  { reason: 'original-bad', said: ["The vendor's other slot is not in the flash.", "The vendor's other slot has no image it can run.",
    "The vendor's other slot does not read.", "The vendor's other slot does not hold a program.", "The vendor's other slot holds JBM too.",
    "The vendor's other slot is where JanusOS goes.", 'the other original slot is not in the flash', 'the other original slot has no image it can run',
    'the other original slot does not read', 'the other original slot does not hold a program', 'the other original slot holds JBM too',
    "the vendor's other slot is not in the flash", "the vendor's other slot has no image it can run", "the vendor's other slot does not read",
    "the vendor's other slot does not hold a program", "the vendor's other slot holds JBM too", "the vendor's other slot is the one JBM is in"] },
  { reason: 'tables-bad', said: ["The watch's table does not read.", "The watch's two tables do not agree.", "The watch runs none of the vendor's slots.",
    'the table at 0x0 does not read', 'the two tables do not agree', "JBM's slot does not read", 'the backup table does not read',
    'the table runs no code slot', 'the backup table did not write', 'no NAND to go back with', 'its flash is a chip JBM cannot write',
    'the boot record does not read', 'an install was cut as it wrote the backup table', 'JBM does not know which vendor slot it is in',
    "the backup table's block does not read", "the backup table's block holds something else", 'the backup table did not write, nor erase again',
    'the backup table does not read, and neither JBM slot holds this JBM'] },
  // Taken over, the way back is to the JBM from before in the other slot
  { reason: 'taken-over', said: ['JBM has begun to take the watch over', 'the other JBM slot holds no JBM the record has', 'the other JBM slot does not read',
    'the other JBM slot is not a JBM', 'the other JBM slot is not what the record has', "the other JBM slot is this JBM's version, or none"] },
  // Asked for its next start, which would not have known of it
  { reason: 'watch-failed', said: ['The watch does not keep it over a restart.'] },
];
for (const { reason, said } of TOLD) {
  for (const text of said) {
    SAID.set(text, { reason, text });
    // By its next start: its menu says so, and why
    SAID.set(`Not restored: ${text}.`, { reason, text });
  }
}

// "<what> failed (N)", what it was at as it stopped on its error screen
const AT = new Map(Object.entries({
  'Reading the flash': 'read', Preparing: 'prepare', 'Writing the boot state': 'boot-state',
  'Recording JanusOS': 'record', 'Taking the watch over': 'take-over', 'Starting the new JBM': 'new-jbm', 'Starting the program': 'ram',
  'Starting JanusOS': 'janus', "Telling the watch's model": 'model',
}));
export const FAILED_AT = [...AT.values(), 'backup', 'table'];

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
  // Its menu, on a watch it does not know: its name and number. A long name leaves no room for all of it
  m = / \(\d+\) (is not a watch .*)$/.exec(why);
  if (m && (m[1] === UNKNOWN || (why.length === ROOM && UNKNOWN.startsWith(m[1])))) return { reason: 'model-unknown', text: why };
  // On one it knows that has another JBM
  if (/ needs a boot manager of its own\.$/.test(why)) return { reason: 'jbm-foreign', text: why };
  // The watch's own firmware not put back, for a reason not known here
  m = /^Not restored: (.*)\.$/.exec(why);
  if (m) return { ...(SAID.get(m[1]) ?? { reason: 'watch-said' }), text: m[1] };
  // The watch's own firmware put back: nothing written, or half of it
  m = /^Writing the table failed \((-?\d+)\)(\.|: it may not start\.)$/.exec(why);
  if (m) return m[2] === '.' ? { reason: 'watch-failed', at: 'table', code: Number(m[1]) } : { reason: 'tables-broken', code: Number(m[1]) };
  return { reason: 'watch-said', text: why };
}
