// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way of a program that is run from the watch's RAM, for developers: a file, the watch, and JBM loads the one
 * into the other. It is for any watch that has JBM, whichever was picked at the start, one the page does not know
 * too, and it writes nothing to the flash. w is the Flow.
 *
 * The way is over as JBM has begun the program. Where that is to be found, if it has Bluetooth at all, the page
 * cannot know: the user looks at the watch. A JanusOS or a JBM can be asked which it is, if they pick it once more
 * (install.js asksOnly).
 */
import { leavesFlash, packageKind } from '../lib/kind.js';
import { readPackage } from '../lib/package.js';
import { DfuError, plain } from '../lib/reasons.js';
import { SCREEN } from '../lib/remote.js';
import { OTHER, answersAs, goesByOther, watchByKey, watchByName } from '../lib/watches.js';

// What closes it on the watch that is there, by the rules (rules.js), and the screen that says so
const SHUT = { 'no-ram-load': 'ram-cannot', 'package-model': 'ram-model', 'fit-unknown': 'ram-fit' };

const STEP = { 'ram-file': 0, 'ram-connect': 1, 'ram-cannot': 1, 'ram-model': 1, 'ram-fit': 1, 'ram-load': 2, 'ram-done': 3 };

// The kinds that go the other way, by the start's own file
export const INSTALLS = ['stock', 'jbm', 'janus', 'code'];

/*
 * The file: file, a program for RAM, or why it is none, with its bytes, its name and the watch it is for, for the other
 * way; go, the user went on with it; shut, the reason for which this watch does not take it
 */
export const fresh = () => ({ file: null, why: null, bytes: null, name: null, model: null, go: false, shut: null });

const agreedNot = (w) => Object.assign(w, { ticked: false, agreed: false });

export const ram = {
  // A link that is new
  arrive(w) {
    w.load.shut = null;
    w.want = w.load.go && w.f.program !== 'stock' ? 'ram' : null;
  },

  action: ({ want }) => (want === 'ram' ? 'load-ram' : null),

  file: ({ load }) => load.file,

  // Whether the program is known to write to the flash while it runs: what is installed does not stay as it is then
  changes: ({ done, load }) => (done ?? load).file?.leavesFlash === false,

  // The watch or the user has to be another first: a screen of its own, not one of the troubles
  fails(w, why) {
    if (!SHUT[why?.reason]) return false;
    w.load.shut = why;
    w.want = null;
    return true;
  },

  // The link is not there. It is connected to again by itself, but not where they are at the file
  off(w) {
    if (!w.load.go) w.met = false;
    return false;
  },

  // JBM has all of it: from here its link goes, and the library looks for what there is to be seen of it
  begins: ({ installer }) => installer.asksOnly || installer.progress()?.step === 'ram-starts',

  // JBM has begun it. Where the link is there again, it was asked already
  ended(w) {
    const { connector, f, load: { file, name } } = w;
    w.done = { file, name, check: f.conn === 'on' ? { version: f.version } : null };
    w.want = null;
    if (w.done.check) connector.disconnect();
  },

  // Whoever is picked now may be another watch, and what they said of this one was of this one
  picks: (w) => { agreedNot(w); },

  press: {
    // The file, or none
    async program(w, bytes, name = null) {
      if (w.f.task) return;
      const { trip } = w, load = w.load = { ...fresh(), bytes, name };
      agreedNot(w);
      w.want = null;
      if (!bytes) return;
      try {
        const pkg = await readPackage(bytes, w.files.inflate), is = packageKind(pkg);
        load.model = is.model;
        if (is.kind !== 'ram') throw new DfuError('package-kind', { kind: is.kind });
        load.file = { pkg, ...is, leavesFlash: leavesFlash(is), checked: true };
      } catch (e) {
        load.why = plain(e);
      }
      if (w.trip === trip) w.tick();
    },

    // On with the file, over the link there is or the next one
    run(w) {
      if (!w.load.file) return;
      w.load.go = true;
      w.fails = 0;
      w.arrived = null;
    },

    // Back to the file
    refile(w) {
      Object.assign(w.load, { go: false, shut: null });
      Object.assign(w, { want: null, trouble: null, pick: null });
    },

    // A package to be installed, picked here: it goes where it belongs
    instead(w) {
      const { bytes, name, model, why } = w.load;
      if (!INSTALLS.includes(why?.kind)) return undefined;
      w._home();
      // JanusOS is for the watch it names, and not for one that is only backed up, and so is a boot manager of its own
      if (w.f.watch === OTHER.key && (why.kind !== 'stock' || (watchByKey(model) && watchByKey(model).jbm !== OTHER.jbm))) w.press_model(model);
      return w.press_file(bytes, name);
    },

    // No more of it, as long as JBM has not all of it
    halt(w) {
      if (w.f.task === 'load-ram' && w.installer.stop()) w.load.go = false;
    },

    // This one is let go, for another with the same file
    another(w) {
      w._leave();
      w.connector.disconnect();
    },

    /*
     * At the end: which program it is that runs. The watch shows by its key that it is this one; one that cannot is
     * another as far as the page knows, no number is asked, and they may pick again
     */
    async check(w) {
      const { connector, done, f, installer } = w;
      if (!ram.asks(w)) return;
      done.check = null;
      let is = null;
      try {
        if (await connector.connect()) is = f.version ? { version: f.version, ended: !answersAs(f, done.file) } : { failed: true };
      } catch (e) {
        is = e.reason === 'another-watch' ? { another: true } : { failed: true };
      }
      done.check = is;
      if (is?.version) connector.disconnect();
      else installer.link?.disconnect();
      w.tick();
    },
  },

  // Whether the watch can be asked what runs: by a program that answers, as long as the key is good
  asks({ connector, done, f }) {
    return !!done?.file.program && f.conn === 'off' && !!connector.keys?.good;
  },

  step(w, { name }) { return STEP[name] ?? (w.action || w._wants() ? 2 : 1); },

  // Seconds and percent of what goes over the air; restarts, into JBM first; starts, JBM has all of it
  progress(w) {
    const p = w.installer.progress(), starts = ram.begins(w);
    if (p?.total) w.top = Math.max(w.top, (p.done * 98) / p.total);
    return { percent: starts ? 99 : Math.floor(w.top), left: starts ? null : w._left(p, 3), restarts: p?.step === 'into-jbm', starts, stops: !!p?.stoppable };
  },

  screen(w, on) {
    const { action, done, f, load, pick } = w, { file, name, why } = done ?? load, of = { file, filename: name };
    if (done) return { name: 'ram-done', ...of, check: done.check, asks: ram.asks(w) || f.conn === 'connecting' };
    if (!load.go && !action) return { name: 'ram-file', ...of, why, installs: INSTALLS.includes(why?.kind) };
    if (pick && !on) return { name: 't-again', program: pick };
    // One that is known and has nothing released for it gets its boot manager as one that is not
    const own = watchByName(f.name ?? '');
    if (on && f.program === 'stock') return { name: 'ram-cannot', known: !!own && !goesByOther(own, f.released) };
    // What JBM's menu can start, and JanusOS as it runs
    const starts = f.view?.screen === SCREEN.MENU && f.view.canBoot, janus = f.program === 'janus';
    if (on && load.shut) return { name: SHUT[load.shut.reason], ...of, janus, version: /(\d\S*)$/.exec(load.shut.version ?? '')?.[1], is: watchByKey(f.model) ? f.model : null, called: f.vendor?.name.trim() || null, ticked: w.ticked, starts };
    if (action || w.want) return w._doing(on) ?? { name: 'ram-load', ...of, ...ram.progress(w) };
    return !on && w.met ? w._lost(true) : { name: 'ram-connect' };
  },
};
