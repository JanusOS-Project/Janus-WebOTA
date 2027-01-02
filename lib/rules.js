// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What may be done now, from what the watch has said: each action, open, or closed with the reason
 * (reasons.js). Nothing here talks to the watch; install.js gathers the facts and asks here before
 * each action, so that no page and no app can go past it.
 *
 * The facts, any of them missing while not known:
 *   conn       'off', 'connecting', 'on'
 *   program    what answers the link: 'stock', 'jbm', 'janus'
 *   watch      the key of the watch picked (watches.js), OTHER's for one the page does not know
 *   version    the version the program says, its name before it ("JanusOS 0.0.2")
 *   jbm        the version of the JBM beside JanusOS, alone, null where JanusOS does not say it (watches.js askDevice)
 *   name       the watch's Bluetooth name
 *   model      the watch the program takes it for, from DEVICE_INFO
 *   bad        what of the watch is not the model picked, for sure (watches.js checkWatch)
 *   vendor     what JBM read of the watch's own firmware, its name with it (watches.js askDevice)
 *   released   the keys of the watches that the list has something for (watches.js goesByOther)
 *   trust      'sealed', by the session (session.js); 'plain' with a program from before it
 *   takenOver  the table the boot loader goes by runs JBM's slots (watches.js takenOver)
 *   strangeTable  it is none that a watch the program knows can have (watches.js strangeTable)
 *   view       JBM's screen (remote.js parseView)
 *   ramLoad    JBM is built to load a program into RAM (watches.js askDevice)
 *   task       what is being done, its name
 *   ended      what the last task came to, if it did not get to its end: { name, failed (false if
 *              it was stopped), why } (install.js)
 *
 * A program does only its own: the watch's own firmware takes JBM, and nothing else; JBM
 * backs the flash up, installs and starts JanusOS, with /sys or its program alone, and updates
 * itself, from its menu, and gives the watch its own firmware back as long as that is there; one built for
 * it loads a program into RAM, on any watch, and writes nothing for it; JanusOS
 * restarts itself, or into JBM, which installs its updates.
 * Nothing is gone on with: what stops or fails is begun again from its start.
 *
 * Two questions, asked one after the other. actionWhy() is what the watch can do now: the rules
 * JanusOS's own page has, which the watch keeps as well. missing() is what must be known for
 * sure before the first byte of a write goes, and closes on everything that is not known.
 *
 * JBM is not one for all watches: a package of it goes to those it is for (watches.js jbm), by what the package says and
 * by what the watch says, each on its own, and both by missing() too. On the others its screen is dark.
 *
 * On a watch the page does not know (OTHER) JBM changes nothing but which of the watch's two programs
 * starts: it backs the flash up, loads a program into RAM, which is gone with the next restart, and puts the
 * watch's own firmware back. Nothing else is ever done to it,
 * whatever it turns out to be and whatever package there is: OTHER_TAKES is all.
 */
import { compareVersions, numberOf } from './manifest.js';
import { checkHcpu } from './package.js';
import { IMG } from './protocol.js';
import { ANSWER, SCREEN } from './remote.js';
import { OTHER, goesByOther, ownFirmware, watchByKey, watchByName } from './watches.js';

// The screens that say what went wrong, and have the watch restarted from them
export const FAILED = [SCREEN.ERROR, SCREEN.RESTORE_FAILED];

// The least charge a write begins with, as JBM has it (CONFIG_JBM_BATTERY_MIN)
export const BATTERY_MIN = 50;

// All there is for a watch the page does not know
const OTHER_TAKES = ['send-jbm', 'backup', 'load-ram', 'restore', 'reboot', 'to-menu'];

// JBM at its menu, where it takes what the page asks; or why not
function menu(f) {
  if (f.program !== 'jbm') return { reason: 'not-jbm' };
  const v = f.view;
  if (!v) return { reason: 'jbm-starting' };
  if (v.screen !== SCREEN.MENU) return { reason: 'not-at-menu', screen: v.screen };
  return null;
}

/*
 * The answer that sends the watch back to its menu from the screen it shows, stopping what is
 * under way there: null on the menu itself, and while the restore writes, which nothing stops
 */
export function backToMenu(v) {
  if (!v || v.screen === SCREEN.MENU || v.screen === SCREEN.RESTORING) return null;
  return ANSWER.TO_MENU;
}

/*
 * Why an action cannot be done now, or null if it can. file is the package for it: { kind,
 * model } (kind.js) and more, undefined for none
 */
export function actionWhy(action, f, file) {
  const writes = (...kinds) => {
    if (f.bad?.length) return f.bad[0];
    if (!file) return { reason: 'no-package' };
    if (!kinds.includes(file.kind)) return { reason: 'package-kind', kind: file.kind };
    // To one the page does not know goes the JBM of the Pro Max, which is in the Pro Max+'s package too, and no other
    if (file.model && (f.watch === OTHER.key ? (watchByKey(file.model)?.jbm ?? OTHER.jbm) !== OTHER.jbm : file.model !== f.watch)) return { reason: 'package-model', model: file.model };
    return null;
  };
  if (f.watch === OTHER.key && !OTHER_TAKES.includes(action)) return { reason: 'other-watch', action };
  // What stops every action: the link, a task under way
  if (f.conn !== 'on') return { reason: 'not-connected' };
  if (f.task) return { reason: 'busy', task: f.task };
  const v = f.view;
  switch (action) {
  case 'send-jbm':
    return f.program !== 'stock' ? { reason: 'not-stock' } : writes('stock');
  case 'start':
    return menu(f) ?? (v.canBoot ? null : v.checking ? { reason: 'checking' } : v.installed ? { reason: 'failed-trials' } : { reason: 'not-installed' });
  case 'install':
    if (f.program !== 'jbm') return { reason: 'not-jbm' };
    if (!v) return { reason: 'jbm-starting' };
    if (v.noBackup || v.backupOnly) return { reason: 'flash-unknown' };
    // Waiting for it already, as after a takeover cut short: sent at once
    if (v.screen !== SCREEN.WAITING && menu(f)) return menu(f);
    if (v.screen === SCREEN.MENU && !v.canInstall) return { reason: 'flash-unknown' };
    // Its program alone goes with the /sys there: not before one is
    if (file?.kind === 'code' && !v.installed && !v.canBoot) return { reason: 'needs-sys' };
    return writes('janus', 'code');
  case 'update':
    // JanusOS takes no package of its own: JBM installs it, restarted into first
    return f.program !== 'janus' ? { reason: 'not-janus' } : writes('janus', 'code');
  case 'self-update':
    if (menu(f)) return menu(f);
    if (v.noBackup || v.backupOnly) return { reason: 'flash-unknown' };
    // Until the watch is taken over its own firmware starts it, not JBM
    if (!f.takenOver) return { reason: 'not-taken-over' };
    return writes('jbm');
  case 'backup':
    if (menu(f)?.reason === 'not-jbm' || !v) return menu(f);
    return v.noBackup ? { reason: 'flash-unreadable' } : menu(f);
  case 'load-ram':
    // Into its RAM alone: whichever watch it is, whatever its flash, its charger and its battery. From JanusOS JBM
    // is restarted into first, and asked again there
    if (f.program !== 'janus') {
      if (menu(f)) return menu(f);
      if (!f.ramLoad) return { reason: 'no-ram-load', version: f.version };
    }
    if (!file) return { reason: 'no-package' };
    if (file.kind !== 'ram') return { reason: 'package-kind', kind: file.kind };
    // The watch is what it says it is, whichever was picked
    return watchByKey(file.model) && watchByKey(f.model) && file.model !== f.model ? { reason: 'package-model', model: file.model } : null;
  case 'restore':
    // The watch has the last word: its answer is a question, or why not (install.js). Also of a flash JBM
    // only reads, where its next start writes the one table there is to be written
    if (menu(f)) return menu(f);
    if (v.takenOver || f.takenOver) return { reason: 'taken-over' };
    return v.noBackup ? { reason: 'flash-unreadable' } : null;
  case 'to-menu':
    if (f.program !== 'jbm') return { reason: 'not-jbm' };
    if (!v) return { reason: 'jbm-starting' };
    return backToMenu(v) === null ? { reason: 'at-menu' } : null;
  case 'reboot':
    // From the menu, and from the screens that say what went wrong, as the watch's own button
    if (f.program === 'jbm' && v && FAILED.includes(v.screen)) return null;
    return menu(f);
  case 'restart-janus':
  case 'to-jbm':
    return f.program === 'janus' ? null : { reason: 'not-janus' };
  default:
    return { reason: 'no-such-action', action };
  }
}

// The actions that write to the watch
const WRITES = ['send-jbm', 'install', 'update', 'self-update'];

// Why JBM must not begin a write by its charger and battery, as its screen has them; or null
export function powerWhy(v) {
  if (!v) return { reason: 'jbm-starting' };
  if (!v.charging) return { reason: 'charger' };
  if (v.battery === null) return { reason: 'battery-unknown' };
  if (v.battery < BATTERY_MIN) return { reason: 'battery-low', battery: v.battery, least: BATTERY_MIN };
  return null;
}

/*
 * Whether the JBM that answers is one from before the session on a watch it has taken over. JanusOS does not go through
 * it: it is updated first, by itself (self-update), and the new one takes JanusOS then. On a watch not taken over yet
 * it takes no update of its own
 */
export function behind(f) { return f.program === 'jbm' && f.trust === 'plain' && !!f.takenOver; }

// The version of the watch's JBM alone, by itself or by the JanusOS beside it; null where it is not known
export function jbmOf(f) {
  const says = f.program === 'janus' ? f.jbm : f.program === 'jbm' && f.version?.startsWith('Janus Boot Manager ') ? f.version.slice(19) : null;
  return numberOf(says) && says;
}

// Whether version a is a newer one than b, or no older than b: neither where one of the two is not known
const known = (...all) => all.every((v) => numberOf(v));
export const newer = (a, b) => known(a, b) && compareVersions(a, b) > 0;
export const atLeast = (a, b) => known(a, b) && compareVersions(a, b) >= 0;

/*
 * Why the package file must not go to the JBM that answers as its update, or null: only a newer one takes its place.
 * One from before the session is older than any, whatever its number says. A file of the user's own (file.own) is
 * theirs to choose
 */
function notNewer(f, file) {
  const is = jbmOf(f);
  if (file.own || behind(f) || newer(file.version, is)) return null;
  const they = { version: f.version, offered: file.version };
  return known(is, file.version) ? { reason: 'jbm-newest', ...they } : { reason: 'jbm-unknown', ...they };
}

/*
 * What is missing for a write to begin, or null if nothing is. All of it has to be known: that
 * nothing speaks against the write is not enough.
 *
 *   - the partition table is one there can be: the watch's own firmware's, or JBM's. Where it is another, nobody can
 *     say what a write goes over, not even that of its own firmware put back;
 *   - the watch says itself which it is, and it is the one picked: by its own firmware's name, or
 *     by what JBM or JanusOS says of it. One picked as unknown has its own firmware, with a name that
 *     is none of the known ones', or of one that goes by that as long as nothing is released for it, which is to be
 *     known too (watches.js goesByOther);
 *   - who is at the other end is known, by the session, unless the program has none;
 *   - JBM is no older than the session where it installs JanusOS, as far as it can be updated first (behind()), and no
 *     older than that JanusOS needs (file.needs, a version, by its release or by who asks for a newer one);
 *   - JBM's own update is newer than the JBM there, unless it is the user's own file (notNewer());
 *   - the package says which watch it is for, it is this one, or for an unknown one any with the JBM that goes there
 *     (OTHER.jbm), its programs are linked for the watch, and its bytes were checked: against the release's SHA-256, or
 *     the user took it from a file of their own (file.checked, set by who read it);
 *   - before the watch's own system is gone for good the user has said that they know (agreed);
 *   - the watch is on its charger with 50% or more. JBM tells both. Its own firmware does not: there
 *     agreed stands for them too, and what is written is only its second slot, which it
 *     checks before it starts it. JanusOS does not either: from there the watch only
 *     restarts into JBM, and this is asked again there, before the first write.
 *
 * The watch's own firmware put back takes no package, and of these the first and who is at the other end alone.
 *
 * A program loaded into RAM writes nothing, and needs less: who is at the other end; its file read; and that it
 * was made for this watch, by the package's word and the watch's own, or by the user's (agreed), as for a watch
 * nobody knows yet.
 */
export function missing(action, f, file, agreed) {
  const { view: v, program: p } = f, other = f.watch === OTHER.key;
  const trusted = p === 'stock' || f.trust === 'sealed' || f.trust === 'plain';
  if (f.strangeTable && (action === 'restore' || WRITES.includes(action))) return { reason: 'table-unknown', version: f.version };
  if (action === 'restore') return trusted ? null : { reason: 'not-trusted' };
  if (action === 'load-ram') {
    if (!trusted) return { reason: 'not-trusted' };
    if (!file.checked) return { reason: 'package-unchecked' };
    return agreed || (watchByKey(f.model) && file.model === f.model) ? null : { reason: 'fit-unknown', model: f.model ?? null };
  }
  if (!WRITES.includes(action)) return null;
  if (other && action !== 'send-jbm') return { reason: 'other-watch', action };
  const named = watchByName(f.name ?? ''), is = p === 'stock' ? named?.key : f.model;
  if (other ? p !== 'stock' || !ownFirmware(f.name) || (named && !goesByOther(named, f.released)) : !f.watch || is !== f.watch) return { reason: 'model-missing' };
  if (!trusted) return { reason: 'not-trusted' };
  if (action === 'install' && behind(f)) return { reason: 'jbm-behind', version: f.version };
  if (action === 'install' && file.needs && !atLeast(jbmOf(f), file.needs)) return { reason: 'jbm-behind', version: f.version, needs: file.needs };
  if (other ? watchByKey(file.model)?.jbm !== OTHER.jbm : file.model !== f.watch) return { reason: 'package-model-missing' };
  if (!file.checked) return { reason: 'package-unchecked' };
  if (!file.pkg.images.every((i) => ![IMG.HCPU, IMG.JBM].includes(i.id) || checkHcpu(i.body).ok)) return { reason: 'package-not-linked' };
  if (action === 'self-update' && notNewer(f, file)) return notNewer(f, file);
  if (!agreed && (p === 'stock' || (p === 'jbm' && !f.takenOver && !v?.takenOver))) return { reason: 'not-agreed' };
  return p === 'jbm' ? powerWhy(v) : null;
}
