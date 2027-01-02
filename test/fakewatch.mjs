// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A watch for the page: navigator.bluetooth with the watch's devices, whose link is ModelLink's
 * (model.mjs). It has the watch's own firmware, which takes JBM as an update of itself and restarts
 * into it as another Bluetooth device; JBM with its screens, as jbm/session/ of JanusOS goes between
 * them: the menu; the install asked for, begun only on the charger with 50%, the watch taken over the
 * first time, then waited for; the place made for each image, block by block; JanusOS coming in, read
 * back and started; JBM's own update coming in and started; the backup asked for, read and ended; and
 * JanusOS, which restarts into JBM. The page's Back to the menu stops what is under way: a package at
 * its next packet, refused, at the page's abort after it, or once nothing has come for 2 s; a lost link
 * or a package given up ends it, back at the menu saying why; the packets still on their way are then
 * answered one by one, as not expected any more. Each answer and change is slowed down as the watch's
 * link is.
 *
 * On a watch JBM does not know (model 'unknown'), or whose flash it only reads (backupOnly), it installs
 * nothing and asks for no charger; it backs up, puts the watch's own firmware back, and goes back to it by
 * itself after three starts of ten minutes in which no page was let in.
 *
 * Either of the two programs may be one from before the session (before): it takes plain messages, says no address of
 * its own, and JanusOS no partition table. Such a JBM on a watch it has taken over takes its own update as every one
 * does: the new one comes up on trial, for a few seconds, and is then the watch's, or does not get through that and
 * the one from before is there again. Either way JanusOS starts, if there is one that does. One with the session does the
 * same if it is told to (trials), and else restarts right into the menu of the new one.
 *
 * There are two JBMs, one for the Pro Max and the Pro Max+ and one for the ULTRA3 (lib/watches.js). The one that comes
 * in is the one of the package (made.mjs): on a watch of the other kind it calls the model unknown, and nobody sees
 * anything on its screen. Which of them came is in jbms.
 *
 * On any watch it takes a program into its RAM, at its menu, which stays on its screen meanwhile, and starts it:
 * the program that runs then is the one that came, until the next restart. A JanusOS that runs so is another
 * Bluetooth device at each of its starts, and JBM is at the address of its own after it.
 *
 * What it was sent is in wire, each write with its time and the link it came over; what it did in
 * log; what it was as something was begun on it, in begun; what was written to its flash, in flash. faults has it go wrong at a message, counted
 * over all links: the link lost, an answer late, twice, never or a refusal. All its waits are the
 * clock's it is given.
 */
import { MSG, ERR, crc32, fragments, message, parseMessage, put16, put32, u16, u32 } from '../lib/protocol.js';
import { TAKEN_OVER } from '../lib/watches.js';
import { realClock } from './clock.mjs';
import { madeFor, madeOf } from './made.mjs';
import { Frames } from '../lib/session.js';
import { WatchSession, WatchTrust, untrusted } from './watch-session.mjs';
import { ModelLink, PRO_MAX_LAYOUT, ULTRA3_LAYOUT, UsageModel, deviceInfoMessage, shellResult, usageDays, viewMessage } from './model.mjs';

const S = { BACKING_UP: 3, PREPARING: 5, WAITING: 6, RECEIVING: 7, VERIFYING: 9, TRYING: 10, MENU: 11,
  ERROR: 14, RESTORE_ASK: 15, RESTORING: 16, RESTORE_REFUSED: 17, RESTORE_FAILED: 18, TRYING_SELF: 19, RECEIVING_SELF: 21, ERASING: 22 };
const A = { CANCEL: 4, RESTORE: 5, RESTORE_ITEM: 0x80, BOOT: 6, INSTALL: 7, BACKUP: 8, REBOOT: 9, TO_MENU: 11 };
const F = { CHARGING: 1, CAN_BOOT: 2, CAN_INSTALL: 4, INSTALLED: 8, BACKUP_ONLY: 0x10, NO_BACKUP: 0x20, TAKEN_OVER: 0x40 };
// The starts without a page let in after which JBM goes back to the watch's own firmware, and how long each is
const ALONE_STARTS = 3;
const ALONE_MS = 600000;
// How long JBM's update runs on trial, until it is up for long enough
const TRIAL_MS = 4000;
const IMG_JBM = 9, IMG_RAM = 10;
// What JBM's menu says after a backup, by the page's word on its end (backup.js END)
const ENDED = ['', 'the web page stopped it', 'a page did not come whole', 'the flash did not read', 'the phone could not keep it', "another watch's was under way"]
  .map((x) => x && `The backup failed: ${x}.`);
// The blocks each image's place takes to erase, and how long a block takes
const ERASE_BLOCKS = 10;
const ERASE_MS = 60;
// What the watch waits, sent back to its menu while a package comes, for the next packet
const STOP_MS = 2000;
const SERVICE = '00000000-0000-0000-6473-5f696c666973';
const NAND = { pageSize: 2048, spareSize: 64, pagesPerBlock: 64, blocks: 32, id: [0x3c, 0xd1, 0xd1] };
// What JBM read of the watch's own firmware: its name, number, version and partition table,
// the table only before the takeover (jbm/watch/model.c)
const VENDOR = {
  name: 'HK10 PRO MAX ', typeId: 6248, version: '3.03',
  parts: [{ name: 'secure_data', base: 0x80000, size: 0x20000 }, { name: 'upay_safety', base: 0xa0000, size: 0x20000 },
    { name: 'sys', base: 0xc0000, size: 0x200000 }, { name: 'solution_code_Y', base: 0x660000, size: 0x389000 }],
};
// The watch with a JBM of its own: its key and its own firmware's name
const ULTRA3 = 'hk10ultra3', ULTRA3_NAME = 'HK10 ULTRA3';

// An ftab: the watch's own firmware's, as layout has it, or with JBM's slots at places (watches.js TAKEN_OVER)
function ftab(places, layout = PRO_MAX_LAYOUT) {
  const b = new Uint8Array(4 + 16 * 16);
  put32(b, 0, 0x53454346);
  for (const p of layout.filter((x) => x.ftab)) {
    const t = places && places.find((x) => x.ftab === p.ftab);
    put32(b, 4 + 16 * p.ftab, 0x62000000 + (t ? t.base : p.base));
    put32(b, 8 + 16 * p.ftab, t?.size ?? p.size);
  }
  return b;
}

class Watch {
  /**
   * @param o  program ('stock', 'jbm', 'janus'), model, takenOver, installed, broken (installed, but
   *           failed its trials), battery (null: does not read), charging, delayMs (each answer's),
   *           selfVersion (the new JBM's), failTakeover (the takeover fails, its error
   *           screen shown), ramLoad (JBM says it loads a program into RAM), usage (JanusOS keeps a
   *           power diary: usageDays()'s options), or shell (it has a command line without one),
   *           selfBattery (what the battery reads once JBM is up, if another), nand (its chip, if
   *           another than NAND), clock, faults: {
   *           crashAt (reset at the n-th message), dropAtWrite (one or a list), dropAtAnswer (the link lost as the n-th message comes in, or
   *           its n-th goes out; awayMs, how long it is then not heard), dropInWrite (the link lost once the n-th
   *           message has its answer, and the write it came by not over yet), slow ({ at, ms }, how long the
   *           n-th connect takes), batteryAt (one percent more a moment after the n-th message), late ({ at, ms }), twice, again (a sealed one's
   *           bytes twice, as somebody else could send them), mute (the n-th message it sends), refuse ({ id, code, nth }), staleMs (how long connects fail
   *           after the page's reload), onWrite (called with each whole message's number) }, adverts
   *           (the browser can hear advertisements), noDevices (it has no getDevices()), granted (the
   *           devices the user picked some other day, 'fake-stock' and 'fake-janus'), session (JBM
   *           and JanusOS take nothing without the link's session; as WatchTrust's options), moves
   *           (JBM is another Bluetooth device than JanusOS), forgets (no K is left over a restart);
   *           before, which of 'jbm' and 'janus' is a program from before the session, until another is installed, and
   *           version, that JBM's; trials, the update of a JBM with the session comes up on trial as well, and hands K on;
   *           failTrials, how many updates do not get through their trial; janusInfo, 7 for a JanusOS that says which
   *           JBM is beside it, 6 for one that does not, and newInfo, that of the one that comes in; tellsJbm: it
   *           would say, and does not know ('') or says another version; foreign,
   *           its update is one that does not know the watch by its tables: it only backs it up, and never confirms itself;
   *           name, its own firmware's Bluetooth name, if another than its model's; model 'unknown', one JBM
   *           does not know: with the ULTRA3's name it is that one, and the JBM on it, if there is one, the Pro Max's; backupOnly, its flash is only read: JBM knows nothing of the watch then, and puts
   *           the watch's own firmware back in its next start; noBackup, not read either; refuses, why it does
   *           not put that back, and fails, why it does not get done; torn, its next start finds that out, on
   *           a flash that JBM writes too; asked, its menu says that JanusOS asked for it; dark, JBM never comes up;
   *           ram, how a program in RAM does: 'fails', JBM cannot start it, 'crashes', back to what is installed,
   *           'silent', it is never heard, 'before', a JanusOS from when it did not go by another address yet;
   *           inRam, { program, version, model }, the JanusOS that runs is one from RAM, built for the model;
   *           places, where JBM's slots are once it has taken the watch over, if not at its own places;
   *           deaf, JBM does not hear that the page has gone before its wait for it began, for the original page alone;
   *           menuMs, how long a JBM that has just started answers a page before it has its menu, and says nothing of JanusOS
   */
  constructor(o) {
    this.program = o.program ?? 'jbm';
    this.model = o.model ?? 'hk10promaxplus';
    this.takenOver = o.takenOver ?? false;
    this.places = o.places ?? null;
    this.broken = o.broken ?? false;
    this.installed = o.installed ?? false;
    this.deaf = o.deaf ?? false;
    this.menuMs = o.menuMs ?? 0;
    this.early = false;
    this.battery = o.battery === undefined ? 80 : o.battery;
    this.charging = o.charging ?? true;
    this.delayMs = o.delayMs ?? 4;
    this.failTakeover = o.failTakeover ?? false;
    this.ramLoad = o.ramLoad ?? true;
    this.usage = o.usage ? new UsageModel(usageDays(o.usage)) : null;
    this.shell = o.shell ?? false;
    this.version = o.version ?? '0.9.0';
    this.janusVersion = o.janusVersion ?? '0.9.0';
    this.newVersion = o.newVersion ?? null;
    // The version in the program of the JanusOS that comes in, as lib/kind.js finds it
    this.comes = null;
    this.nand = { ...NAND, ...o.nand };
    this.clock = o.clock ?? realClock;
    this.faults = o.faults ?? {};
    this.adverts = o.adverts ?? false;
    this.noDevices = o.noDevices ?? false;
    // Writes and messages: how many came in, how many went out, and each write
    this.came = 0;
    this.went = 0;
    // As each package and each install was begun: what the watch was then
    this.begun = [];
    // Each image as it began: which it is, and the version of the JBM that takes it
    this.took = [];
    // What an action sent, link by link, whether it came sealed or plain
    this.said = [];
    this.trust = o.session ? new WatchTrust({ clock: this.clock, ...o.session }) : null;
    this.moves = o.moves ?? false;
    this.forgets = o.forgets ?? false;
    this.before = [...o.before ?? []];
    this.trials = o.trials ?? false;
    this.failTrials = o.failTrials ?? 0;
    this.janusInfo = o.janusInfo ?? 6;
    this.newInfo = o.newInfo ?? this.janusInfo;
    this.tellsJbm = o.tellsJbm ?? true;
    this.foreign = o.foreign ?? false;
    // JBM's update runs on trial: { version, before }, of the one it is to take the place of
    this.trial = null;
    this.ultra3 = this.model === ULTRA3 || o.name?.trimEnd() === ULTRA3_NAME;
    this.name = o.name ?? (this.ultra3 ? ULTRA3_NAME : null);
    // Whether the JBM on it is one for other watches; and the watch that each was made for that came in
    this.misfit = this.ultra3 && this.model !== ULTRA3;
    this.jbms = [];
    this.noBackup = o.noBackup ?? false;
    this.backupOnly = (o.backupOnly ?? false) || this.noBackup;
    this.refuses = o.refuses ?? null;
    this.fails = o.fails ?? null;
    this.torn = o.torn ?? false;
    this.asked = o.asked ?? false;
    this.failedRuns = o.failedRuns ?? 'jbm';
    this.dark = o.dark ?? false;
    this.ram = o.ram ?? null;
    // The program that runs from RAM, { program, version }, null for one from the flash; how many there were
    this.inRam = o.inRam ?? null;
    this.rams = 0;
    this.flash = [];
    // JBM's starts so far in which no page was let in; why it is still here, of its start before
    this.alone = 0;
    this.aloneTimer = null;
    this.wasIn = false;
    this.back = null;
    this.links = 0;
    this.wire = [];
    // Where in wire a package's beginning, not yet answered, met an answer to a packet of the one before
    this.met = [];
    // Whether it is heard at all, and until when a connect fails all the same
    this.reachable = true;
    this.staleUntil = 0;
    // The devices the user picked in the chooser, which a page then has again
    this.granted = new Set(o.granted);
    // Those picked in it, one after the other
    this.picked = [];
    this.connects = 0;
    // The watch's own firmware, a package of it left half done; and one taken whole, about to restart
    this.half = false;
    this.restarting = false;
    this.selfVersion = o.selfVersion ?? '0.9.2';
    this.log = [];
    this.v = { seq: 1, screen: S.MENU, percent: 0, done: 0, total: 0, why: this.menuWhy() };
    this.radio = null;
    this.link = null;
  }

  // There is a JanusOS that starts
  get starts() { return this.installed && !this.broken; }

  // The program that runs is one from before the session
  get old() { return this.before.includes(this.program); }

  // Another one of program is there now, which has the session
  renewed(program) { this.before = this.before.filter((x) => x !== program); }

  // The JBM of a package made for model is the one on it now
  gets(model) {
    if (!model) return;
    this.jbms.push(model);
    this.misfit = (model === ULTRA3) !== this.ultra3;
    if (this.misfit) this.model = 'unknown';
    else if (this.ultra3) this.model = ULTRA3;
  }

  // Whether JBM knows the watch and can write its flash: it takes no package else, and asks for no charger
  get known() { return this.model !== 'unknown' && !this.backupOnly; }

  // Where its own firmware has its two slots
  get layout() { return this.ultra3 ? ULTRA3_LAYOUT : PRO_MAX_LAYOUT; }

  get slotB() { return this.layout.find((p) => p.ftab === 8); }

  // The name its own firmware goes by, as BlueZ has it, no space at its end
  get stockName() { return this.name ?? (this.model === 'hk10promax' ? 'HK10 PRO MAX' : 'HK10 PRO MAX+'); }

  menuWhy() {
    if (this.back) return `Not restored: ${this.back}.`;
    if (this.noBackup) return 'The flash does not read: no backup, no restore.';
    if (this.backupOnly) return this.takenOver ? 'The flash can only be backed up.' : 'JBM installs nothing on this flash.';
    if (!this.known) return `${this.stockName} (6300) is not a watch JBM knows.`;
    if (this.installed && this.broken) return 'JanusOS did not start, several times in a row.';
    return this.asked ? 'JanusOS asked for this menu.' : '';
  }

  // The Bluetooth device it is now, of the page open
  get dev() {
    const d = this.radio?.devices, inRam = this.program === 'janus' && this.inRam && this.ram !== 'before';
    if (inRam && d) return (d[`ram${this.rams}`] ??= new Device(this, `ram${this.rams}`));
    return d?.[this.program === 'stock' ? 'stock' : this.moves && this.program === 'jbm' && !this.old ? 'jbm' : 'janus'] ?? null;
  }

  flags() {
    return (this.charging ? F.CHARGING : 0) | (this.installed && !this.early ? F.INSTALLED | (this.broken ? 0 : F.CAN_BOOT) : 0) | (this.known ? F.CAN_INSTALL : 0) |
      (this.backupOnly ? F.BACKUP_ONLY : 0) | (this.noBackup ? F.NO_BACKUP : 0) | (this.takenOver ? F.TAKEN_OVER : 0);
  }

  view() {
    const v = this.v;
    return { seq: v.seq, screen: v.screen, battery: this.battery, flags: this.flags(), percent: v.percent,
      done: v.done, total: v.total, why: v.why };
  }

  show(screen, o = {}) {
    Object.assign(this.v, { screen, percent: 0, done: 0, total: 0, why: '' }, o, { seq: this.v.seq + 1 });
    this.log.push(`screen ${screen}${this.v.why ? ` ${this.v.why}` : ''}`);
    this.push();
  }

  push() {
    if (this.link?.up && this.program === 'jbm') this.link.out([{ exact: true, msg: viewMessage(this.view()) }]);
  }

  // Why a write may not begin now, as the menu says it; '' if it may
  powerWhy() {
    if (!this.known) return '';
    if (!this.charging) return 'Put the watch on its charger first.';
    if (this.battery === null) return 'The battery does not read: nothing begun.';
    if (this.battery < 50) return `The battery is at ${this.battery}%: let it charge to 50% first.`;
    return '';
  }

  // Back at the menu, why if it did not go to its end; a package under way given up
  toMenu(why = '') {
    this.stop = false;
    this.clock.clearTimeout(this.stopTimer);
    this.taking = false;
    this.show(S.MENU, { why });
  }

  // The install asked for: the charger first, the takeover the first time, then the wait
  install() {
    this.show(S.PREPARING);
    const why = this.powerWhy();
    if (why) return this.clock.setTimeout(() => this.toMenu(why), 30);
    // On a watch taken over that one can be updated first
    if (this.old && this.takenOver) this.log.push('JanusOS through the JBM from before');
    if (this.started) {
      this.log.push('going on with slot A');
      return this.clock.setTimeout(() => this.waitPackage(), 50);
    }
    this.started = true;
    this.flash.push('the install, prepared');
    this.clock.setTimeout(() => {
      if (this.failTakeover) return this.show(S.ERROR, { why: 'Taking the watch over failed (-5)' });
      this.takenOver = true;
      this.waitPackage();
    }, 300);
  }

  waitPackage() {
    this.taking = true;
    this.waits(S.WAITING);
  }

  // A screen on which JBM waits for the page: one that has gone before it was so far has gone from it at once.
  // Not for the original page (deaf), which takes what the next link shows for the answer it waits for, and breaks
  waits(screen) {
    this.show(screen);
    if (!this.deaf && this.link && !this.link.up) this.lost();
  }

  // The yes to "Restore vendor firmware?": checked now, then written, by its next start where the flash is only read
  restore() {
    if (this.refuses) return this.show(S.RESTORE_REFUSED, { why: this.refuses });
    this.flash.push('the table, back to its own firmware');
    this.show(S.RESTORING);
    if (this.fails && !this.backupOnly && !this.torn) return this.clock.setTimeout(() => this.show(S.RESTORE_FAILED, { why: this.fails }), 1000);
    return this.clock.setTimeout(() => {
      if (!this.fails) return this.restart('stock');
      this.back = this.fails;
      return this.restart('jbm');
    }, 3000);
  }

  // A page let in: from now on JBM stays, until its own firmware is put back
  letIn() {
    this.wasIn = true;
    this.clock.clearTimeout(this.aloneTimer);
  }

  // This start of JBM's, unless a page is let in: past the last one the watch's own firmware, if there is a way
  aloneFrom() {
    this.clock.clearTimeout(this.aloneTimer);
    if (this.program !== 'jbm' || this.known || this.takenOver || this.wasIn) return;
    this.aloneTimer = this.clock.setTimeout(() => {
      const over = ++this.alone >= ALONE_STARTS && !this.noBackup && !this.refuses && !this.fails;
      if (over) this.alone = 0;
      this.log.push(`nobody came, start ${this.alone}`);
      this.restart(over ? 'stock' : 'jbm');
    }, ALONE_MS);
  }

  answer(a, screen) {
    // Back to the menu and the restart, on any screen but the restore's under way
    const control = a === A.TO_MENU || a === A.REBOOT;
    // Its restart over a restore that failed, and nothing else
    if (this.v.screen === S.RESTORE_FAILED && a !== A.REBOOT) return ERR.UNEXPECT_STATE;
    const ok = control ? this.v.screen !== S.RESTORING : screen === this.v.screen;
    this.log.push(`answer ${a} on ${screen}${ok ? '' : ': not shown'}`);
    if (!ok) return ERR.UNEXPECT_STATE;
    const at = this.v.screen;
    if (a === A.REBOOT) this.clock.setTimeout(() => this.restart(at === S.RESTORE_FAILED ? this.failedRuns : 'jbm'), 50);
    else if (a === A.TO_MENU && [S.RECEIVING, S.RECEIVING_SELF, S.ERASING].includes(at)) this.stopping();
    else if (a === A.TO_MENU && at === S.ERROR) this.clock.setTimeout(() => this.restart('jbm'), 50);
    else if (a === A.TO_MENU && at !== S.MENU) this.clock.setTimeout(() => this.toMenu(), 50);
    else if (a === A.INSTALL && at === S.MENU && this.known) this.clock.setTimeout(() => this.install(), 50);
    else if (a === A.RESTORE_ITEM && at === S.MENU && !this.noBackup && !this.takenOver) this.clock.setTimeout(() => this.show(S.RESTORE_ASK), 50);
    else if (a === A.RESTORE && at === S.RESTORE_ASK) this.clock.setTimeout(() => this.restore(), 50);
    else if (a === A.CANCEL && [S.RESTORE_ASK, S.RESTORE_REFUSED].includes(at)) this.clock.setTimeout(() => this.toMenu(this.menuWhy()), 50);
    else if (a === A.BACKUP && at === S.MENU && !this.noBackup) {
      const why = this.powerWhy();
      this.clock.setTimeout(() => (why ? this.toMenu(why) : this.waits(S.BACKING_UP)), 50);
    } else if (a === A.BOOT && this.installed) this.clock.setTimeout(() => this.restart('janus'), 50);
    else return ERR.UNEXPECT_STATE;
    return ERR.NONE;
  }

  // The program that came into RAM, by the name and version it has in it as JanusOS and JBM do
  runs(data) {
    if (this.ram === 'fails') return this.show(S.ERROR, { why: 'Starting the program failed (-8)' });
    if (this.ram === 'crashes') return this.restart(this.installed && !this.broken ? 'janus' : 'jbm');
    const m = /(JanusOS|Janus Boot Manager) (\d[^\0]*)\0/.exec(Array.from(data, (x) => String.fromCharCode(x)).join(''));
    this.restart(m?.[1] === 'JanusOS' ? 'janus' : 'jbm');
    this.inRam = { program: m?.[1] ?? null, version: m?.[2] ?? null };
    this.rams++;
    this.log.push(`from RAM: ${m ? `${m[1]} ${m[2]}` : 'a program of its own'}`);
    if (!m || this.ram === 'silent') this.clock.setTimeout(() => { this.reachable = false; }, 500);
    return undefined;
  }

  // Sent back to the menu while a package comes: at its next packet, or once nothing comes
  stopping() {
    this.stop = true;
    this.log.push('stopping the package');
    this.clock.clearTimeout(this.stopTimer);
    this.stopTimer = this.clock.setTimeout(() => {
      if (!this.stop) return;
      this.log.push('nothing more came: stopped');
      this.toMenu();
    }, STOP_MS);
  }

  setBattery(pct, charging) {
    this.battery = pct;
    this.charging = charging;
    this.v.seq++;
    this.push();
  }

  // The link gone, as Bluetooth lost: what was under way for the page ends, back at the menu
  lost() {
    const at = this.v.screen;
    this.half = false;
    if (this.program !== 'jbm') return;
    if ([S.RECEIVING, S.ERASING].includes(at) && !this.self) this.toMenu('The web page went: JanusOS did not all come in.');
    else if ([S.RECEIVING_SELF, S.ERASING].includes(at)) this.toMenu('The web page went: JBM did not all come in.');
    else if (at === S.WAITING) this.toMenu('The web page went before JanusOS came.');
    else if (at === S.BACKING_UP) this.toMenu('The backup failed: the web page went.');
  }

  // The link gone without a restart, and not heard for a while
  lose(awayMs = this.faults.awayMs ?? 1500) {
    this.reachable = false;
    this.dev?.drop();
    this.clock.setTimeout(() => { this.reachable = true; }, awayMs);
  }

  /*
   * A crash, the watchdog or the power gone for a moment: no K is left for what comes up. JBM is then at the
   * address that is its own, as a watch that JanusOS has run on may have a phone's bond; JanusOS where it was
   */
  crash() {
    this.log.push('crashed');
    this.restart(this.program, false, this.moves || (this.program === 'jbm' && !this.old));
  }

  // The new JBM started by the one there, which hands K over to it if it has the session
  tryNew() {
    const { version, before } = this, passes = this.failTrials <= 0, kept = !this.old && !this.forgets;
    if (!passes) this.failTrials--;
    this.dev?.drop();
    this.renewed('jbm');
    this.version = this.selfVersion;
    this.restart('jbm', kept);
    const trial = this.trial = { version, before };
    // Until the watch is restarted
    if (this.foreign) {
      this.backupOnly = true;
      return;
    }
    this.clock.setTimeout(() => {
      if (this.trial !== trial) return;
      if (passes) {
        this.trial = null;
        this.log.push('the new JBM confirmed');
      }
      if (!passes || this.starts) this.restart('janus', kept && passes);
    }, TRIAL_MS);
  }

  restart(program, kept = !this.forgets, moves = this.moves || (this.program === 'janus' && !!this.inRam)) {
    this.dev?.drop();
    // A program from before the session hands no K over, and none leaves it for the watch's own firmware
    kept &&= !this.old && program !== 'stock';
    // Whatever restarts a JBM on trial, the one from before is there again, and starts JanusOS
    if (this.trial) {
      Object.assign(this, { version: this.trial.version, before: this.trial.before, trial: null });
      if (this.foreign) this.backupOnly = false;
      this.log.push('the JBM from before is back');
      program = this.starts ? 'janus' : 'jbm';
    }
    this.moves = moves;
    this.restarting = false;
    this.reachable = false;
    this.program = program;
    this.inRam = null;
    if (program === 'stock') Object.assign(this, { back: null, wasIn: false, alone: 0 });
    this.trust?.restarted(kept);
    this.log.push(`restarted into ${program}`);
    this.v = { seq: this.v.seq + 1, screen: S.MENU, percent: 0, done: 0, total: 0, why: this.menuWhy() };
    this.started = false;
    this.taking = false;
    this.stop = false;
    this.clock.setTimeout(() => { this.reachable = !(this.dark && this.program === 'jbm'); }, 500);
    this.early = program === 'jbm' && this.menuMs > 0;
    if (this.early) this.v.screen = S.CHECKING;
    this.aloneFrom();
  }
}

// ModelLink with JBM's screens around its answers
class Link extends ModelLink {
  constructor(w) {
    super(244, { clock: w.clock, backup: 'ready', nand: { ...w.nand, id: Uint8Array.from(NAND.id), badBlock: -1, correctedPage: -1, eccFailPage: -1, readErrPage: -1 } });
    this.w = w;
    this.up = true;
    this.q = Promise.resolve();
    this.n = ++w.links;
    this.frames = new Frames();
    if (w.early) {
      w.clock.setTimeout(() => {
        w.early = false;
        if (w.v.screen === S.CHECKING) w.show(S.MENU, { why: w.menuWhy() });
      }, w.menuMs);
    }
    // Whether JBM takes an image's packets now (dfu/rx.c ST_IMAGE); a FILE_INIT not yet answered
    this.image = false;
    this.begins = false;
    // The watch's own firmware has none
    this.session = w.trust && w.program !== 'stock' && !w.old ? new WatchSession(w.trust, {
      send: (msg, sealed) => this.out([{ msg, sealed }]), end: () => { if (this.up) w.dev?.drop(); } }) : null;
  }

  // Answers in order, each after the link's delay
  out(list) {
    const w = this.w, { late, twice, again, mute, dropAtAnswer } = w.faults;
    for (const a of list) {
      const n = ++w.went;
      const ms = w.delayMs + (late?.at === n ? late.ms : 0);
      this.q = this.q.then(() => new Promise((r) => w.clock.setTimeout(r, ms))).then(() => {
        if (!this.up || mute === n) return;
        const { id, body } = a.msg ? parseMessage(a.msg) : a;
        if (id === MSG.FILE_INIT_RSP) this.begins = false;
        if (this.begins && id === MSG.IMAGE_PACKET_RSP && u16(body, 0) === ERR.UNEXPECT_STATE) w.met.push(w.wire.length);
        const frames = this.framesOf(a);
        for (const f of frames) this.onNotify(f);
        if (again === n && frames[0][0] === 2) for (const f of frames) this.onNotify(f);
        if (twice === n) for (const f of this.framesOf(a)) this.onNotify(f);
        if (dropAtAnswer === n) w.lose();
      });
    }
  }

  // As they go over the air: all sealed once the connection is trusted
  framesOf(a) {
    const msg = a.msg || message(a.id, a.body);
    if (!(a.sealed ?? this.session?.trusted)) return fragments(msg, this.mtu);
    return fragments(this.session.seal(msg), this.mtu, 2);
  }

  async write(bytes) {
    const w = this.w;
    if (!this.up) throw new Error('GATT Server is disconnected');
    w.wire.push({ t: w.clock.now(), link: this.n, bytes: bytes.slice() });
    const m = this.frames.push(bytes);
    if (!m) return;
    const n = ++w.came;
    w.faults.onWrite?.(n);
    if (w.faults.batteryAt === n) w.clock.setTimeout(() => w.setBattery(w.battery + 1, w.charging), 20);
    if (w.faults.crashAt === n) {
      // Before its answer, as the page waits for it
      w.clock.setTimeout(() => w.crash(), 1);
      return;
    }
    if ([w.faults.dropAtWrite].flat().includes(n)) {
      w.lose();
      return;
    }
    this.out(this.taken(m));
    if (w.faults.dropInWrite === n) {
      await new Promise((r) => w.clock.setTimeout(r, w.delayMs + 20));
      if (this.up) w.lose();
      throw new Error('GATT Server is disconnected');
    }
  }

  // The answers to what came, through the session's gate where there is one
  taken({ category, bytes }) {
    const s = this.session;
    if (!s) return category === 1 ? this.did(bytes) : [];
    if (category === 2) {
      const open = s.open(bytes);
      return open ? this.did(open) : [];
    }
    const { id, body } = parseMessage(bytes);
    const own = s.plain(id, body);
    if (own) return own.map((msg) => ({ msg, sealed: false }));
    if (id === MSG.DEVICE_INFO) return this.answerOf(bytes);
    this.w.log.push(`message ${id} without trust`);
    return untrusted(id).map((msg) => ({ msg, sealed: false }));
  }

  did(msg) {
    if (this.w.program === 'jbm') this.w.letIn();
    this.w.said.push([this.n, [...msg].map((b) => b.toString(16).padStart(2, '0')).join('')]);
    return this.answerOf(msg);
  }

  code(id, len, c) {
    const r = new Uint8Array(len);
    put16(r, 0, c);
    return [{ exact: true, msg: message(id, r) }];
  }

  answerOf(raw) {
    const w = this.w;
    const { id, body } = parseMessage(raw);
    if (id === MSG.FILE_INIT || (id === MSG.ANSWER && body[0] === A.INSTALL)) {
      w.begun.push({ id, program: w.program, name: w.dev?.name, model: w.model, battery: w.battery, charging: w.charging });
    }
    if (id === MSG.FILE_INIT) this.begins = true;
    if (w.program === 'jbm') {
      if (id === MSG.IMAGE_PACKET && !this.image) return this.code(MSG.IMAGE_PACKET_RSP, 2, ERR.UNEXPECT_STATE);
      if ([MSG.FILE_INIT, MSG.INIT_EXT, MSG.IMAGE_END, MSG.ABORT].includes(id)) this.image = false;
    }
    const no = w.faults.refuse;
    if (no?.id === id && (no.seen = (no.seen ?? 0) + 1) === (no.nth ?? 1)) return this.refuse(id, no.code);
    if (w.program === 'stock') return this.stock(id, body);
    if (id === MSG.INIT_EXT) {
      w.madeFor = madeFor(body);
      this.toRam = null;
      const [one, ...more] = madeOf(body);
      if (w.program === 'jbm' && one?.id === IMG_RAM && !more.length) {
        // Refused by a build that loads none, then taken at the menu alone; whatever the watch, its charger and battery
        if (!w.ramLoad || w.v.screen !== S.MENU) {
          w.log.push('the program for RAM refused');
          return this.code(MSG.INIT_EXT_RSP, 12, w.ramLoad ? ERR.NOT_READY : ERR.FW_INVALID);
        }
        this.toRam = one.data;
        return super._answer({ id, body });
      }
      if (w.program === 'jbm' && w.model === 'unknown') {
        w.log.push('the package refused: not a watch it knows');
        return this.code(MSG.INIT_EXT_RSP, 12, ERR.HW_VERSION);
      }
    }
    switch (id) {
    case MSG.DEVICE_INFO: return [{ exact: true, msg: this.info() }];
    case MSG.VIEW_GET:
      if (w.program !== 'jbm') return [];
      return [{ exact: true, msg: viewMessage(w.view()) }];
    case MSG.ANSWER: return this.code(MSG.ANSWER_RSP, 2, w.answer(body[0], body[1]));
    case MSG.INIT_EXT:
      // From the menu, JBM's own update: only on the charger with 50%
      if (w.program === 'jbm' && !w.taking && w.v.screen === S.MENU && w.powerWhy()) {
        w.log.push('the new JBM refused: power');
        return this.code(MSG.INIT_EXT_RSP, 12, ERR.USER_REJECT);
      }
      break;
    case MSG.ABORT:
      w.log.push('abort');
      // Of a program for the RAM nothing is left, and its screen has not changed
      this.toRam = null;
      // Sent back to the menu first, the Stop: stopped, no failure
      if (w.stop && [S.RECEIVING, S.RECEIVING_SELF].includes(w.v.screen)) w.toMenu();
      else if (w.v.screen === S.RECEIVING) w.toMenu('JanusOS did not all come in.');
      else if (w.v.screen === S.RECEIVING_SELF) w.toMenu('The new JBM did not all come in.');
      return [];
    case MSG.BACKUP_INFO: {
      // The pages the page reads, as dfu/backup.c takes them: the whole chip without
      const chip = w.nand.pagesPerBlock * w.nand.blocks;
      const size = body.length >= 8 ? u32(body, 4) : 0;
      const from = size ? Math.min(Math.floor(u32(body, 0) / NAND.pageSize), chip) : 0;
      const end = size ? Math.min(Math.ceil((u32(body, 0) + size) / NAND.pageSize), chip) : chip;
      w.range = { from, count: end - from };
      if (size) w.log.push(`backup range ${from} +${end - from}`);
      break;
    }
    case MSG.BACKUP_READ:
      if (w.v.screen !== S.BACKING_UP) return this.notReady(u32(body, 0));
      w.log.push(`backup read from ${u32(body, 0)}`);
      w.v.percent = w.range?.count ? Math.min(100, Math.floor((Math.max(0, u32(body, 0) - w.range.from) * 100) / w.range.count)) : 0;
      w.v.seq++;
      w.push();
      return this.read(u32(body, 0), u32(body, 4));
    case MSG.BACKUP_END:
      w.log.push(`backup end ${body[0]}`);
      if (w.v.screen === S.BACKING_UP) this.w.clock.setTimeout(() => w.toMenu(ENDED[body[0]]), 50);
      return [{ exact: true, msg: message(MSG.BACKUP_END_RSP, new Uint8Array(2)) }];
    case MSG.IMAGE_START: {
      w.self = body[9] === IMG_JBM;
      const r = super._answer({ id, body });
      if (this.toRam) {
        this.image = true;
        return r;
      }
      w.flash.push(`image ${body[9]}`);
      w.took.push({ image: body[9], by: w.version });
      // Its place erased first, a block at a time, then the answer
      w.show(S.ERASING, { total: ERASE_BLOCKS });
      const step = (n) => {
        if (!this.up) return;
        if (w.stop) {
          this.out(this.code(MSG.IMAGE_START_RSP, 4, ERR.USER_REJECT));
          return w.toMenu();
        }
        if (n < ERASE_BLOCKS) {
          w.v.done = n + 1;
          w.v.seq++;
          w.push();
          return this.w.clock.setTimeout(() => step(n + 1), ERASE_MS);
        }
        w.show(w.self ? S.RECEIVING_SELF : S.RECEIVING);
        this.image = true;
        this.out(r);
      };
      this.w.clock.setTimeout(() => step(0), ERASE_MS);
      return [];
    }
    case MSG.IMAGE_PACKET: {
      // At a safe point: the package stopped, as the page sent the watch back to its menu
      if (w.stop) {
        w.log.push('stopped at a packet');
        this.image = false;
        w.toMenu();
        return this.code(MSG.IMAGE_PACKET_RSP, 2, ERR.USER_REJECT);
      }
      const r = super._answer({ id, body });
      const c = this.cur;
      if (!w.self) w.comes = /JanusOS (\d[!-~]*)\0/.exec(String.fromCharCode(...body))?.[1] ?? w.comes;
      // The page's packets as SiFli's first version numbers them (lib/sender.js)
      const pct = Math.floor((u16(body, 2) * 100) / c.packets);
      if (pct !== w.v.percent) {
        w.v.percent = pct;
        w.v.seq++;
        w.push();
      }
      return r;
    }
    case MSG.TRANSMISSION_END: {
      const r = super._answer({ id, body });
      if (this.toRam) {
        const data = this.toRam;
        this.toRam = null;
        w.log.push('a program in RAM');
        this.w.clock.setTimeout(() => w.runs(data), 300);
        return r;
      }
      w.taking = false;
      if (w.self) {
        w.log.push('JBM in');
        w.gets(w.madeFor);
        w.show(S.TRYING_SELF);
        this.w.clock.setTimeout(() => {
          if (w.old || w.trials) return w.tryNew();
          w.version = w.selfVersion;
          return w.restart('jbm');
        }, 300);
        return r;
      }
      w.log.push('JanusOS in');
      w.janusVersion = w.newVersion ?? w.comes ?? w.janusVersion;
      w.janusInfo = w.newInfo;
      w.show(S.VERIFYING);
      this.w.clock.setTimeout(() => w.show(S.TRYING), 200);
      this.w.clock.setTimeout(() => {
        w.installed = true;
        w.broken = false;
        w.renewed('janus');
        w.restart('janus');
      }, 400);
      return r;
    }
    case MSG.REBOOT:
      // JanusOS's: into JBM's menu, or itself again
      if (w.program === 'janus' && body[0] <= 1) {
        w.log.push(`reboot ${body[0]}`);
        this.w.clock.setTimeout(() => w.restart(body[0] === 1 ? 'jbm' : 'janus'), 50);
        return this.code(MSG.REBOOT_RSP, 2, ERR.NONE);
      }
      return this.code(MSG.REBOOT_RSP, 2, ERR.NOT_READY);
    case MSG.SHELL_RUN:
      if (w.program !== 'janus' || !(w.usage || w.shell)) return [];
      return [{ exact: true, msg: w.usage ? w.usage.result(body) : shellResult('', body) }];
    default: break;
    }
    return super._answer({ id, body });
  }

  /*
   * The watch's own firmware: SiFli's messages alone. A package left half done, its link still up
   * and no ABORT, has it refuse the next one
   */
  stock(id, body) {
    const w = this.w;
    if (id === MSG.ABORT) {
      w.log.push('abort');
      w.half = false;
      return [];
    }
    // Refused before anything is written, with an ABORT in place of the answer (sender.test.mjs has its bytes)
    if (id === MSG.FILE_INIT && w.faults.abort) {
      w.log.push(`aborted with ${w.faults.abort}`);
      return [{ exact: true, msg: message(MSG.ABORT, Uint8Array.of(w.faults.abort, 0)) }];
    }
    if (id === MSG.FILE_INIT && w.half) return this.refuse(id, ERR.UNEXPECT_STATE);
    if (id === MSG.FILE_INIT) w.half = true;
    if (id === MSG.INIT_EXT) w.madeFor = madeFor(body);
    if (id < MSG.IMAGE_START || id > MSG.ABORT) return [];
    if (id === MSG.IMAGE_START) w.flash.push('JBM, into its other slot');
    if (id === MSG.TRANSMISSION_END) {
      w.half = false;
      w.log.push('JBM in');
      w.gets(w.madeFor);
      w.renewed('jbm');
      w.restarting = true;
      w.clock.setTimeout(() => w.restart('jbm'), 1000);
    }
    return super._answer({ id, body });
  }

  // SiFli's refusal of message id, and what JBM then does
  refuse(id, code) {
    const w = this.w;
    w.log.push(`refused message ${id} with ${code}`);
    if (id === MSG.IMAGE_PACKET) this.image = false;
    const { toRam } = this;
    this.toRam = null;
    const [rsp, len, one] = { [MSG.FILE_INIT]: [MSG.FILE_INIT_RSP, 12], [MSG.INIT_EXT]: [MSG.INIT_EXT_RSP, 12],
      [MSG.IMAGE_START]: [MSG.IMAGE_START_RSP, 4], [MSG.IMAGE_PACKET]: [MSG.IMAGE_PACKET_RSP, 2],
      [MSG.IMAGE_END]: [MSG.IMAGE_END_RSP, 2], [MSG.TRANSMISSION_END]: [MSG.END_IND, 1, true],
      [MSG.ANSWER]: [MSG.ANSWER_RSP, 2], [MSG.REBOOT]: [MSG.REBOOT_RSP, 2],
      [MSG.BACKUP_INFO]: [MSG.BACKUP_INFO_RSP, 32], [MSG.BACKUP_END]: [MSG.BACKUP_END_RSP, 2],
      [MSG.DEVICE_INFO]: [MSG.DEVICE_INFO_RSP, 4], [MSG.BACKUP_READ]: [MSG.BACKUP_READ_DONE, 8] }[id];
    if (w.program === 'jbm' && !toRam) {
      if (id === MSG.INIT_EXT && w.taking) w.show(S.WAITING, { why: 'The package is not JanusOS.' });
      else if ([MSG.IMAGE_PACKET, MSG.IMAGE_END, MSG.TRANSMISSION_END, MSG.IMAGE_START].includes(id)) {
        w.toMenu(w.self ? 'The new JBM did not all come in.' : id === MSG.IMAGE_END ? 'JanusOS did not check out.' : 'JanusOS did not all come in.');
      }
    }
    if (one) return [{ exact: true, msg: message(rsp, Uint8Array.of(code)) }];
    return this.code(rsp, len, code);
  }

  notReady(first) {
    const d = new Uint8Array(8);
    put16(d, 0, ERR.NOT_READY);
    put32(d, 4, first);
    return [{ exact: true, msg: message(MSG.BACKUP_READ_DONE, d) }];
  }

  // Pages as model.mjs makes them, page 0 the ftab at 0x0, which only a JBM from before wrote to
  read(first, count) {
    const nand = this.opts.nand;
    count = Math.min(count, nand.pagesPerBlock, nand.pagesPerBlock * nand.blocks - first);
    const out = [];
    for (let i = first; i < first + count; i++) {
      const data = new Uint8Array(nand.pageSize).fill(0xff);
      if (i === 0) data.set(ftab(this.w.takenOver && this.w.places, this.w.layout));
      else for (let k = 0; k < data.length; k += 64) data[k] = i & 0xff;
      const spare = new Uint8Array(nand.spareSize).fill(0xff);
      const b = new Uint8Array(16 + data.length + spare.length);
      put32(b, 0, i);
      put16(b, 6, data.length); put16(b, 8, spare.length);
      b.set(data, 16); b.set(spare, 16 + data.length);
      put32(b, 12, crc32(b.subarray(16)));
      out.push({ exact: true, msg: message(MSG.BACKUP_PAGE, b) });
    }
    const d = new Uint8Array(8);
    put32(d, 4, first + count);
    out.push({ exact: true, msg: message(MSG.BACKUP_READ_DONE, d) });
    return out;
  }

  info() {
    const w = this.w;
    const b = deviceInfoMessage(true, w.program === 'janus', w.program === 'janus' ? null :
      w.backupOnly ? null : { ...VENDOR, ...(w.name && { name: w.name, typeId: 6300 }), parts: w.takenOver ? [] : VENDOR.parts.map((p) => (p.name === 'solution_code_Y' ? { ...p, base: w.slotB.base, size: w.slotB.size } : p)) },
      w.program === 'janus' && w.janusInfo >= 7 && !w.old ? (w.tellsJbm === true ? w.version : w.tellsJbm) : null).slice(4);
    const str = (o, n, t) => { b.fill(0, o, o + n); for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    const version = w.program === 'janus' ? `JanusOS ${w.inRam?.version ?? w.janusVersion}` : `Janus Boot Manager ${w.inRam?.version ?? w.version}`;
    // A JanusOS in RAM says the watch it was built for, whichever it is on
    str(4, 24, (w.program === 'janus' && w.inRam?.model) || (w.backupOnly ? 'unknown' : w.model));
    str(28, 32, version.slice(0, 31));
    str(349, 48, version);
    b[60] = 3; b.set(NAND.id, 61);
    const t = ftab(w.takenOver && (w.places ?? TAKEN_OVER), w.layout);
    b.fill(0, 72, 332);
    const none = w.backupOnly || (w.old && w.program === 'janus');
    put16(b, 70, none ? 0 : t.length); if (!none) b.set(t, 72);
    b.fill(0, 332, 349);
    if (w.program !== 'janus') {
      [w.nand.pageSize, w.nand.spareSize, w.nand.pagesPerBlock, w.nand.blocks].forEach((v, i) => put32(b, 332 + 4 * i, v));
      b[348] = w.ramLoad ? 1 : 0;
    }
    if (w.trust && !w.old) b[348] |= 4 | (w.moves || (w.inRam && w.program === 'janus') ? 8 : 0);
    return message(MSG.DEVICE_INFO_RSP, b);
  }

}

// A Web Bluetooth device and its one characteristic: the watch's own firmware is one, JBM and
// JanusOS another
class Device extends EventTarget {
  constructor(w, which) {
    super();
    this.w = w;
    this.which = which;
    this.id = `fake-${which}`;
    const dev = this;
    this.ch = new (class extends EventTarget {
      async startNotifications() {}
      async stopNotifications() {}
      async writeValueWithoutResponse(b) { await dev.link.write(new Uint8Array(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength)); }
    })();
    this.gatt = {
      connected: false,
      connect: async () => {
        const { slow } = w.faults;
        // Undone while it is under way it fails, as Chrome's does
        await new Promise((r, no) => {
          this.undo = () => no(new Error('Connection attempt aborted'));
          w.clock.setTimeout(r, ++w.connects === slow?.at ? slow.ms : 100);
        });
        this.undo = null;
        if (w.clock.now() < w.staleUntil) throw new Error('GATT Error Unknown.');
        if (!w.reachable || w.dev !== this) throw new Error('Bluetooth Device is no longer in range.');
        this.open();
        return { getPrimaryService: async () => ({ getCharacteristic: async () => this.ch }) };
      },
      disconnect: () => {
        this.undo?.();
        this.undo = null;
        this.drop();
      },
    };
    if (w.adverts) {
      this.watchAdvertisements = async ({ signal }) => {
        const look = () => {
          if (signal.aborted) return;
          if (w.reachable && w.dev === this) this.dispatchEvent(new Event('advertisementreceived'));
          w.clock.setTimeout(look, 200);
        };
        w.clock.setTimeout(look, 200);
      };
    }
  }

  // The chooser has the name the watch goes by now
  get name() {
    if (this.which === 'stock') return this.w.stockName;
    if (this.which.startsWith('ram')) return 'JanusOS';
    if (this.which === 'jbm' || (this.w.moves && !this.w.old && this.which === 'janus')) return this.which === 'jbm' ? 'Janus Boot Manager' : 'JanusOS';
    return this.w.program === 'janus' ? 'JanusOS' : 'Janus Boot Manager';
  }

  open() {
    this.link = new Link(this.w);
    this.w.link = this.link;
    this.link.onNotify = (f) => {
      const ev = new Event('characteristicvaluechanged');
      this.ch.value = new DataView(f.buffer, f.byteOffset, f.byteLength);
      Object.defineProperty(ev, 'target', { value: this.ch });
      this.ch.dispatchEvent(ev);
    };
    this.gatt.connected = true;
    this.w.log.push('connected');
  }

  drop() {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.link.up = false;
    this.link.session?.lost();
    this.w.log.push('link lost');
    this.w.lost();
    if (!this.dead) this.dispatchEvent(new Event('gattserverdisconnected'));
  }
}

// What a page's navigator.bluetooth is over the watch w. A page loaded again has its own
export function radio(w) {
  const devices = { stock: new Device(w, 'stock'), jbm: new Device(w, 'jbm'), janus: new Device(w, 'janus') };
  const r = {
    devices,
    // The page gone: its link with it, and nothing more heard by it
    dispose(staleMs = 0) {
      for (const d of Object.values(devices)) {
        d.dead = true;
        d.drop();
      }
      w.staleUntil = w.clock.now() + staleMs;
    },
    bluetooth: {
      requestDevice: async () => {
        w.log.push('chooser');
        if (!w.reachable) throw Object.assign(new Error('User cancelled the requestDevice() chooser.'), { name: 'NotFoundError' });
        w.granted.add(w.dev.id);
        w.picked.push(w.dev.id);
        return w.dev;
      },
      getDevices: async () => Object.values(devices).filter((d) => w.granted.has(d.id)),
    },
  };
  if (w.noDevices) delete r.bluetooth.getDevices;
  w.radio = r;
  return r;
}

export { Watch };

export { SERVICE };
