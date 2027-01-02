// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way of a watch the page has nothing for, where it is not that of the others in flow.js: JBM backs
 * the flash up, for whoever is to make the watch a known one. What stays on the watch then is the user's
 * to say: its own firmware is put back by a press alone, or JBM stays there. w is the Flow.
 *
 * The same way puts the watch's own firmware back where the JBM on it is one for other watches (w.installs): then it
 * ends in the first install, and not here.
 *
 * JBM goes back to the watch's own firmware by itself only if no page was ever let in, after three starts of
 * ten minutes (jbm/start/fallback.h). After that it stays until somebody puts that firmware back.
 */
import { SCREEN } from '../lib/remote.js';
import { FAILED } from '../lib/rules.js';
import { watchWords } from '../lib/watch-words.js';

// JBM not met this long after it was sent: it may not run at all
const GONE_MS = 150000;

// What JBM's menu says on such a watch at any time, which is no word on what was asked of it
const EVER = ['model-unknown', 'jbm-foreign', 'flash-unknown', 'flash-unreadable'];

// A restore refused for one of these is refused the next time as well
export const NEVER = ['flash-unreadable', 'taken-over'];

const STEP = { 'other-before': 0, 'other-connect1': 1, helper: 1, 'other-connect2': 2, compare: 2, 'other-backup': 3, 'other-run': 3, 'other-choose': 4,
  'other-back': 4, 'other-look': 4, 'other-done': 4, 'other-stays': 4, 'other-stuck': 4 };
const WANTS = { helper: 1, backup: 3, restore: 4 };

const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');

// A name without the few digits of the watch's own address that some have at their end
const bare = (name) => name.trim().replace(/[\s_-]+(?:[0-9A-F]{2}:?){2,6}$/i, '');

/*
 * What is told of the watch to those who may add it, as far as it is known: which it is, by the name it
 * has on its own firmware and by what JBM read; its chip and partitions; JBM's version. Nothing that is
 * this one watch's
 */
export function note({ f, told }) {
  if (f.program === 'stock') told.name = bare(f.name);
  if (f.program !== 'jbm') return;
  told.helper = f.version ?? 'unknown';
  if (f.vendor) told.vendor = { ...f.vendor, name: bare(f.vendor.name) };
  if (f.parts?.length) told.parts = f.parts;
  if (f.nandId?.length) told.id = hex(f.nandId);
  if (f.nand) told.nand = f.nand;
}

export const other = {
  // A link that is new
  arrive(w) {
    const { f } = w;
    if (f.program === 'stock') {
      w.sent = null;
      // JBM was here: it is not there any more, whoever has seen to that, and is not sent once more unasked
      const back = w.restoring || w.told.helper;
      if (back && !w._bad().length) return w._returned();
      if (w.restoring) {
        // Another watch's, which the browser may have too
        w.restoring.look = true;
        w._leave();
        return w.connector.disconnect();
      }
      w.want = w.agreed ? 'helper' : null;
      return undefined;
    }
    if (f.program === 'janus') return w._bad().length ? undefined : w._fail({ reason: 'other-watch' });
    if (w.sent) w.sent.link = null;
    if (w.want === 'helper') w.want = null;
    if (w.restoring) {
      const { restarted } = w.restoring;
      w.restoring = null;
      // From a restore that failed: at its menu it can be asked for again
      if (restarted) return undefined;
      if (f.view.screen === SCREEN.RESTORE_ASK) {
        // The answer to that went with the link: asked for once more
        w.want = 'restore';
        return undefined;
      }
      // It was to be gone: why it is not, if the watch says so
      const why = watchWords(f.view.why);
      other.stuck(w, why && !EVER.includes(why.reason) ? why : { reason: 'not-back', program: 'stock' });
    }
    return undefined;
  },

  // What is asked of the program for what is wanted
  action: ({ f, want }) => ({ stock: 'send-jbm', jbm: want === 'helper' ? null : want }[f.program]),

  // The watch cannot be put back: a screen of its own, not one of the troubles. False for anything else
  fails(w, why) {
    if (w.want !== 'restore' || w.f.conn !== 'on') return false;
    other.stuck(w, why);
    return true;
  },

  stuck(w, why) {
    w.stuck = why;
    w.want = null;
  },

  // The link is not there: true if it is not to be connected to again by itself
  off(w) {
    if (w.action === 'restore') return true;
    // Somebody at the watch has done it
    if (!w.restoring && !w.want && w.view.screen === SCREEN.RESTORING) w.restoring = {};
    if (!w.restoring || w.restoring.look) return false;
    if (w.f.conn === 'off') {
      w.restoring.look = true;
      w.met = false;
    }
    return true;
  },

  press: {
    // Yes, it is back, as they see on the watch
    back: (w) => w._returned(),

    // No more of the backup: they say what comes next
    stop(w) {
      w.halted = true;
      if (w.f.task !== 'backup') w.want = null;
    },

    // JBM stays on the watch, let go for whoever has a use for it
    keep(w) {
      if (w.want || w.f.task) return;
      w._end();
      w.done.helper = true;
    },

    // From a restore that failed there is only the restart, and then whichever of the two programs runs: JBM
    // is connected to by itself, and its own firmware the user sees
    async restart(w) {
      if (w.f.conn !== 'on' || w.f.task || w.f.view?.screen !== SCREEN.RESTORE_FAILED) return;
      const { stuck } = w;
      Object.assign(w, { stuck: null, restoring: { look: true, restarted: true } });
      const end = await w._run('reboot');
      if (end && !end.lost) Object.assign(w, { stuck, restoring: null });
    },

    // What to tell us, and back from it
    tell: (w) => { w.aside = 'tell'; },
  },

  // JBM was sent, and has never been seen on the watch
  unseen: (w) => !!w.sent && !w.told.helper,

  // At JBM's menu, or where it is restarted from
  menu: ({ f }) => f.conn === 'on' && f.program === 'jbm' && !!f.view && !f.task && [SCREEN.MENU, ...FAILED].includes(f.view.screen),

  step(w, { name }) {
    if (STEP[name] !== undefined) return STEP[name];
    if (name === 't-notfound') return w.sent ? 2 : 1;
    if (name === 'other-tell') return w.stuck || w.restoring ? 4 : 2;
    if (name === 't-model') return w.f.program === 'stock' ? 1 : 2;
    return WANTS[w._wants()] ?? (w.f.program === 'jbm' ? 3 : 2);
  },

  screen(w, on) {
    const { f } = w, told = { ...w.told, kept: w.kept };
    const stuck = (why) => ({ name: 'other-stuck', why, kept: w.kept, menu: other.menu(w), again: !NEVER.includes(why.reason),
      failed: w.view.screen === SCREEN.RESTORE_FAILED });
    if (w.done) return { name: w.done.helper ? 'other-stays' : 'other-done', kept: w.kept, told };
    if (w.aside === 'tell') return { name: 'other-tell', told: { ...told, why: w.stuck } };
    if (w.restoring) return { name: w.restoring.look ? 'other-look' : 'other-back' };
    if (w.pick && !on) return other.again(w);
    if (on && w._bad().length) return w._mismatch();
    if (w.stuck) return stuck(w.stuck);
    if ((w.want || w.sent?.link) && (w.met || on)) return w._doing(on) ?? (w.want === 'backup' ? { name: 'other-run', ...w.progress() } : { name: 'other-back' });
    if (!on && w.met) return w._lost(true);
    if (w.installs) return on && f.program === 'jbm' ? w._misfit() : other.again(w);
    if (on && f.program === 'jbm') {
      if (f.view.noBackup) return stuck({ reason: 'flash-unreadable' });
      return { name: w.kept || w.halted ? 'other-choose' : 'other-backup', menu: other.menu(w), kept: w.kept, told, ram: !!f.ramLoad };
    }
    if (!w.agreed) return { name: 'other-before', ticked: w.ticked };
    return other.unseen(w) || w.told.helper ? other.again(w) : { name: 'other-connect1' };
  },

  // To be picked: the one that was sent, which may not run at all if it is not there for long
  again: (w) => (other.unseen(w) ? { name: 'other-connect2', called: w.told.name ?? null, gone: w.now() - w.sent.at > GONE_MS } : { name: 't-again', program: 'jbm' }),
};
