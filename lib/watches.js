// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The watches the page knows. The user picks one; what the watch itself says is then checked against
 * it, by name only: its Bluetooth name on the watch's own firmware, and, from JBM, its take on the
 * model (DEVICE_INFO, dfu/info.c; jbm/watch/model.c), which goes by the watch's own firmware's name
 * of the model, "unknown" for any watch it does not know. Offsets are from the NAND's start, as its
 * boot table, the ftab, has them less 0x62000000.
 *
 * The Pro Max, the Pro Max+ and the ULTRA3 are the ones known. To any other goes JBM at most, for a backup, with
 * the watch's own firmware put back after it: the user picks OTHER for that.
 *
 * There are two JBMs, for two screens: one is the Pro Max's and the Pro Max+'s, the other the ULTRA3's alone. On an
 * ULTRA3 the first one is dark, does not know the watch and installs nothing. Which is whose is jbm below, and rules.js
 * lets none go to a watch it is not for.
 */
import { DfuError, Endpoint, ERR, MSG, u16, u32 } from './protocol.js';

// The table's code slots once JBM has taken the watch over: its own two, of 2 MB each
// (boards/hk/hk10promax/hk10promax-layout.dtsi). The first begins where the slot of the watch's own firmware
// does, which is longer
const SLOT = 0x200000;
const slots = (a, b) => [{ ftab: 4, base: a, size: SLOT }, { ftab: 8, base: b, size: SLOT }];
export const TAKEN_OVER = slots(0x2c0000, 0x4c0000);

// Where a JBM from before 0.0.1 put them. They stay there, and every later one works there as in its own
export const OLD_PLACES = slots(0xa40000, 0xc40000);
const PLACES = [TAKEN_OVER, OLD_PLACES];

export const WATCHES = [
  {
    key: 'hk10promax',
    name: 'HK10 Pro Max',
    jbm: 'promax',
    // The watch's own firmware's name, with its space at the end
    ble: ['HK10 PRO MAX '],
  },
  {
    key: 'hk10promaxplus',
    name: 'HK10 Pro Max+',
    jbm: 'promax',
    // The watch's own firmware's name, with its space at the end where it pads one
    ble: ['HK10 PRO MAX+'],
  },
  {
    key: 'hk10ultra3',
    name: 'HK10 ULTRA3',
    jbm: 'ultra3',
    ble: ['HK10 ULTRA3'],
  },
];

// A watch the page does not know, as somebody has picked it. None of WATCHES, so that nobody who goes
// over those has an install for it; what may be done to it is in rules.js. Its JBM is the Pro Max's, as it was before
// there was a second one
export const OTHER = { key: 'other', jbm: 'promax', ble: [] };

export function watchByKey(key) {
  return WATCHES.find((w) => w.key === key) || null;
}

// The watch whose original Bluetooth name this is, or null. Chrome on Linux has BlueZ's name,
// trailing spaces taken off ("HK10 PRO MAX" on a Pro Max): compared without them
export function watchByName(name) {
  const bare = name.trimEnd();
  return WATCHES.find((w) => w.ble.some((n) => n.trimEnd() === bare)) || null;
}

/*
 * Whether one of WATCHES may go by OTHER: true, false, or null while nobody can say. A watch is known here before there
 * is a release for it, and until then OTHER is all there is for it: a backup, and programs in its RAM. So one with a JBM
 * of its own goes by that as long as the list (manifest.js) has nothing for it, and no longer. released: the keys of
 * those it has something for, undefined while it was not read. One that has OTHER's JBM never does
 */
export const goesByOther = (watch, released) => (watch.jbm === OTHER.jbm ? false : released ? !released.includes(watch.key) : null);

// Whether a Bluetooth name is that of a watch's own firmware, whichever watch it is: any but JBM's and
// JanusOS's, "Janus Boot Manager" and "JanusOS". No name tells nothing
export function ownFirmware(name) {
  return !!name?.trim() && !name.startsWith('Janus');
}

/*
 * The partitions of an ftab, the SiFli SDK's struct sec_configuration (boot/include/boot/ftab.h):
 * its magic, then 16 entries of base, size, XIP base and flags. Only the ones on
 * the NAND, with their offset in it; null if the bytes are not a table.
 */
export function parseFtab(b) {
  if (b.length < 4 + 16 * 16 || u32(b, 0) !== 0x53454346) return null;
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const base = u32(b, 4 + 16 * i), size = u32(b, 8 + 16 * i);
    if (base >= 0x62000000 && base < 0x6a000000) parts[i] = { base: base - 0x62000000, size };
  }
  return parts;
}

/*
 * What the watch says against the picked one, for sure: reasons (reasons.js), none if nothing.
 * Each of the facts may be missing: that nothing speaks against a watch is not yet that it is the
 * one picked (rules.js).
 *
 * A JBM that is for other watches does not say so, it calls the model unknown. But it has read the name of the watch's
 * own firmware (vendor): where that is one with a JBM of its own, it is not this one that runs (jbm-foreign). The
 * right one calls a watch unknown as well if it cannot write its flash, so whoever has just sent it knows better.
 *
 * @param watch  one of WATCHES; or OTHER, against which only one of WATCHES speaks that does not go by it (goesByOther)
 * @param facts  name: its Bluetooth name, checked only if its own firmware's; model: JBM's take, and vendor: what it
 *               read of the watch's own firmware, from askDevice(); released, as goesByOther() has it
 */
export function checkWatch(watch, facts) {
  const bad = [], fits = (is) => is === watch || (is && watch === OTHER && goesByOther(is, facts.released) !== false);

  if (facts.name !== undefined && facts.name !== null) {
    const other = watchByName(facts.name);
    if (fits(other)) {
      // as it should be
    } else if (other) {
      bad.push({ reason: 'named-other', called: facts.name, model: other.key });
    } else if (watch !== OTHER && ownFirmware(facts.name)) {
      // Not JBM's: another watch's own firmware, which the page has nothing for
      bad.push({ reason: 'named-unknown', called: facts.name });
    }
  }
  if (facts.model) {
    const says = watchByKey(facts.model), read = says ? null : watchByName(facts.vendor?.name ?? '');
    // A watch whose own JBM this is not
    const on = read && read.jbm !== OTHER.jbm ? read : null, other = says ?? on;
    if (on && on === watch) {
      bad.push({ reason: 'jbm-foreign', called: facts.vendor.name });
    } else if (fits(other)) {
      // as it should be
    } else if (other) {
      bad.push({ reason: 'model-other', model: other.key });
    } else if (watch !== OTHER) {
      bad.push({ reason: 'model-unknown', model: facts.model });
    }
  }
  return bad;
}

/*
 * Whether the program that answers is the one in the package file, by the name and version each says: f.version and
 * f.info as askDevice() has them. Before version 6 of its answer they are cut
 */
export function answersAs(f, file) {
  const says = `${file.program === 'jbm' ? 'Janus Boot Manager' : 'JanusOS'} ${file.version}`;
  return !!file.version && f.version === ((f.info ?? 0) < 6 ? says.slice(0, 31) : says);
}

// Whether an ftab's bytes, of the table the boot loader goes by, are of a watch JBM has taken over: both its slots in
// it, by place and size, the two of now or the two of before 0.0.1
export function takenOver(ftab) {
  const parts = parseFtab(ftab);
  return !!parts && PLACES.some((two) => two.every((p) => parts[p.ftab]?.base === p.base && parts[p.ftab].size === p.size));
}

/*
 * Whether they are of no watch there can be: a slot where one of JBM's begins, and yet not both of a pair, each in its
 * entry and 2 MB long. JBM writes its two at once, so nobody can say what lies there. The watch's own firmware's first
 * slot begins at one of these places too, and is longer
 */
export function strangeTable(ftab) {
  const parts = parseFtab(ftab);
  if (!parts || takenOver(ftab)) return false;
  const stock = parts[4]?.base === TAKEN_OVER[0].base && parts[4].size > SLOT;
  return [4, 8].some((i) => PLACES.flat().some((p) => parts[i]?.base === p.base) && !(i === 4 && stock));
}

const text = (b) => String.fromCharCode(...b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));

/*
 * Ask JBM or JanusOS what the watch is, telling it the model picked (key, '' for
 * none): { model, version, nandId, ftab, janus, info, nand, ramLoad, gate, moves, vendor, parts, jbm }, ftab the table
 * the boot loader goes by, empty if the program has none to say, janus true if JanusOS
 * answered, info the message's version, 2 from a program that takes /sys in pages
 * (dfu/info.c), nand the chip's { pageSize, spareSize, pagesPerBlock, blocks } as its
 * driver reads them, null from JanusOS, a JBM without the chip, or one older than
 * version 4; vendor what JBM read of the watch's own firmware, { name, typeId, version },
 * null if nothing or older than version 6, and parts its partition table, [{ name, base, size
 * }], empty if not read; jbm the version of the JBM beside the JanusOS that answers, alone ("0.0.2"), null if it
 * is not known to it or it is older than version 7. Or null if it does not say (not ready after tries asks, or no answer:
 * the watch's own firmware, or a JBM older than the message).
 */
export async function askDevice(link, key, opts = {}) {
  const ep = new Endpoint(link, { timeoutMs: opts.timeoutMs ?? 3000, log: opts.log });
  const body = new Uint8Array(1 + key.length);
  body[0] = key.length;
  for (let i = 0; i < key.length; i++) body[1 + i] = key.charCodeAt(i);
  for (let n = opts.tries ?? 3; n > 0; n--) {
    let r;
    try {
      r = await ep.request(MSG.DEVICE_INFO, body, MSG.DEVICE_INFO_RSP);
    } catch (e) {
      if (e instanceof DfuError) return null;
      throw e;
    }
    const b = r.body;
    if (u16(b, 0) === ERR.NONE) {
      const idLen = b[60], ftabLen = u16(b, 70), info = u16(b, 2);
      // The chip's geometry from version 4, none where the program does not read the chip
      const nand = info >= 4 && b.length >= 348 && u32(b, 344) !== 0 ? {
        pageSize: u32(b, 332), spareSize: u32(b, 336), pagesPerBlock: u32(b, 340), blocks: u32(b, 344),
      } : null;
      // What the program takes, from version 5: bit 0 a program to load into RAM
      const flags = info >= 5 && b.length >= 349 ? b[348] : 0;
      // From version 6 the whole version, and what JBM read of the watch's own firmware
      const v6 = info >= 6 && b.length >= 962;
      const vendor = v6 && b[397] ? {
        name: text(b.subarray(397, 429)), typeId: u32(b, 429), version: text(b.subarray(433, 449)),
      } : null;
      // From version 7 the JBM beside JanusOS. Of itself JBM leaves it empty
      const jbm = info >= 7 && b.length >= 1010 ? text(b.subarray(962, 1010)) || null : null;
      const parts = [];
      for (let i = 0; v6 && i < Math.min(b[449], 16); i++) {
        const at = 450 + 32 * i;
        parts.push({ name: text(b.subarray(at, at + 24)), base: u32(b, at + 24), size: u32(b, at + 28) });
      }
      return {
        model: text(b.subarray(4, 28)), version: text(v6 ? b.subarray(349, 397) : b.subarray(28, 60)), info,
        nandId: b.slice(61, 61 + idLen), ftab: b.slice(72, 72 + ftabLen),
        // The program answering: JBM, or JanusOS (dfu/info.c)
        janus: b[69] === 1, nand, ramLoad: !!(flags & 1), resources: !!(flags & 2),
        // It takes nothing without the session (session.js); JBM and JanusOS are two Bluetooth devices
        gate: !!(flags & 4), moves: !!(flags & 8), vendor, parts, jbm,
      };
    }
    await new Promise((res) => link.clock.setTimeout(res, opts.pollMs ?? 500));
  }
  return null;
}
