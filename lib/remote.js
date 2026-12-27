// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * JBM's screen and buttons over the link (dfu/remote.c): asked for once, the
 * view comes again each time it changes, whatever else is going on over the link; answers go
 * back as the watch's own buttons give them, and as the page's own install, backup and Stop
 * do. Screens and answers are numbered as jbm/session/view.h has them: screens 1, 2, 4, 8,
 * 12, 20, 23 and 24, and answers 0 to 3 and 12, are those of screens and buttons the watch no
 * longer has.
 */
import { DfuError, Endpoint, ERR, MSG, sendMessage, u16, u32 } from './protocol.js';

export const SCREEN = {
  CHECKING: 0, BACKING_UP: 3, PREPARING: 5, WAITING: 6, RECEIVING: 7,
  VERIFYING: 9, TRYING: 10, MENU: 11,
  POWER_OFF: 13, ERROR: 14, RESTORE_ASK: 15, RESTORING: 16,
  RESTORE_REFUSED: 17, RESTORE_FAILED: 18, TRYING_SELF: 19,
  RECEIVING_SELF: 21, ERASING: 22,
};

export const ANSWER = {
  // On the restore's screens; and Restart on the error screens
  CANCEL: 4, RESTORE: 5, BOOT: 6, INSTALL: 7, BACKUP: 8, REBOOT: 9, SHUT_DOWN: 10,
  // Not a button of the watch's: the page's, which sends it back to its menu from any screen
  // but the restore's under way, stopping what is under way there: the page's Stop
  TO_MENU: 11,
  // The menu's "Restore vendor firmware", which asks to confirm first (jbm/front/remote.h)
  RESTORE_ITEM: 0x80,
};

// BACKUP_ONLY: the flash cannot be used, a menu of the backup, the restart and powering off;
// NO_BACKUP: nor read, its chip's size not known, no backup either;
// TAKEN_OVER: the watch's own firmware gone, no restore of it on the menu
const FLAG = { CHARGING: 1, CAN_BOOT: 2, CAN_INSTALL: 4, INSTALLED: 8, BACKUP_ONLY: 0x10,
  NO_BACKUP: 0x20, TAKEN_OVER: 0x40, BACKUP_WAIT: 0x80 };

/*
 * A VIEW's body: the view, or null if JBM has none yet. Version 2 has the blocks
 * erased and all to erase, done of total, while the watch erases, and on the menu a total while
 * the JanusOS installed is still read back (checking), canBoot not known yet; version 1 had the
 * seconds of a wait there, taken as none
 */
export function parseView(b) {
  const version = b.length >= 4 ? u16(b, 2) : 0;
  if (b.length < 80 || u16(b, 0) !== ERR.NONE || (version !== 1 && version !== 2)) return null;
  let end = 16;
  while (end < 80 && b[end] !== 0) end++;
  return {
    seq: u32(b, 4),
    screen: b[8],
    battery: b[9] === 0xff ? null : b[9],
    charging: !!(b[10] & FLAG.CHARGING),
    canBoot: !!(b[10] & FLAG.CAN_BOOT),
    canInstall: !!(b[10] & FLAG.CAN_INSTALL),
    installed: !!(b[10] & FLAG.INSTALLED),
    checking: version >= 2 && b[8] === SCREEN.MENU && u16(b, 14) !== 0,
    backupWait: !!(b[10] & FLAG.BACKUP_WAIT),
    backupOnly: !!(b[10] & FLAG.BACKUP_ONLY),
    noBackup: !!(b[10] & FLAG.NO_BACKUP),
    takenOver: !!(b[10] & FLAG.TAKEN_OVER),
    percent: b[11],
    done: version >= 2 ? u16(b, 12) : 0,
    total: version >= 2 ? u16(b, 14) : 0,
    why: String.fromCharCode(...b.subarray(16, end)),
  };
}

export class Remote {
  /**
   * @param link    as Endpoint has it
   * @param onView  called with each view, parsed, and null while JBM has none
   */
  constructor(link, onView, opts = {}) {
    this.link = link;
    this.onView = onView;
    this.timeoutMs = opts.timeoutMs ?? 10000;
    // The answers sent and not answered yet, in order: { take, fail }
    this.pending = [];
    // The view last seen, whose screen an answer is given on
    this.view = null;
  }

  // Ask for the view; it comes to onView, now and at each change
  async start() {
    this.link.listeners = { ...this.link.listeners,
      [MSG.VIEW]: (m) => { this.view = parseView(m.body); this.onView(this.view); },
      [MSG.ANSWER_RSP]: (m) => this.pending.shift()?.take(u16(m.body, 0)) };
    // Something must take the link's notifications even before a backup or a send starts
    if (!this.link.onNotify) new Endpoint(this.link);
    await sendMessage(this.link, MSG.VIEW_GET);
  }

  /*
   * A button of the screen the view last seen shows: resolves once JBM took it,
   * else throws with its code, DFU_ERR_UNEXPECT_STATE if the watch has moved on meanwhile
   */
  async answer(a, screen = this.view?.screen) {
    if (screen === undefined) throw new DfuError('no-screen');
    let entry;
    const code = new Promise((resolve, reject) => {
      const { clock } = this.link;
      const t = clock.setTimeout(() => this._drop(entry, new DfuError('no-answer')), this.timeoutMs);
      entry = {
        take: (c) => { clock.clearTimeout(t); resolve(c); },
        fail: (e) => { clock.clearTimeout(t); reject(e); },
      };
      this.pending.push(entry);
    });
    // The link may go before the message is all sent, and code is not waited for yet
    code.catch(() => {});
    try {
      await sendMessage(this.link, MSG.ANSWER, Uint8Array.of(a, screen));
    } catch (e) {
      this._drop(entry, e);
    }
    const c = await code;
    if (c !== ERR.NONE) throw new DfuError('button-refused', { code: c, button: a, screen });
  }

  _drop(entry, e) {
    const i = this.pending.indexOf(entry);
    if (i >= 0) this.pending.splice(i, 1);
    entry.fail(e);
  }

  // The link went: the answers sent get none
  gone() {
    for (const e of this.pending.splice(0)) e.fail(new DfuError('link-gone'));
  }

  stop() {
    if (!this.link.listeners) return;
    delete this.link.listeners[MSG.VIEW];
    delete this.link.listeners[MSG.ANSWER_RSP];
  }
}
