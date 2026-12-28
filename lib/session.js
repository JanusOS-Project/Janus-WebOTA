// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The link's session, the client's side, as JanusOS's docs/architecture/link-session.md has it: the
 * beginning of each connection, before anything else goes over it. The watch's user compares one
 * number of six digits on both screens and allows this client; from then on every message is
 * encrypted. The same client is known again after a lost connection and after a restart, by a key K
 * both sides keep for ten minutes, without a question.
 *
 * It is a layer below everything else: open() takes a link and gives one of the same kind (protocol.js
 * Endpoint), whose messages are sealed on their way. Whoever sends an install over it does not
 * notice. A program from before the session gets its link back as it was, plain.
 *
 * The cryptography is Web Crypto's, wc below, given as crypto: { subtle, getRandomValues }.
 */
import { ERR, MSG, fragments, parseMessage, put16, put32, sendMessage, u16, u32 } from './protocol.js';
import { DfuError } from './reasons.js';
import { asciiBytes } from './text.js';

const PLAIN = 1, SEALED = 2;
const VERSION = 1;
// Who asks, for the words on the watch
export const WHO = { PAGE: 1, APP: 2 };

// What the beginning of a connection may fail with and go well the next time, nobody asked anything
export const PASSING = ['link-gone', 'no-answer', 'bad-answer', undefined];

// A message's most bytes, and what sealing adds: the number ahead, the tag behind
const MESSAGE_MAX = 4372;
const NUMBER = 8, TAG = 16;
const HEAD = 4;
// Sealed messages in a row not taken, after which the connection is ended
const BAD_MAX = 8;

// How long the watch has for an answer; past the seconds it gave its user, too
const ANSWER_MS = 10000;
// How long a PAIR is waited to be taken: a question open for somebody else, and the pause after it,
// are over by then. Any longer and the user is told
const BUSY_MAX_S = 35;
// Asked again so often while the program still starts, half a second apart
const STARTING_TRIES = 20;

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

// Alike, looked at to the end whatever is found on the way
function same(a, b) {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// ---- frames

// Puts what comes in frames back together, plain and sealed: push() gives { category, bytes }, or null
export class Frames {
  constructor() { this.open = null; }

  push(f) {
    const [category, flag] = f;
    if (f.length < 2 || (category !== PLAIN && category !== SEALED) || flag > 3) return null;
    if (flag === 0 || flag === 1) {
      // Another begins: what was not finished is dropped
      this.open = null;
      if (f.length < 4) return null;
      const len = u16(f, 2), most = category === PLAIN ? MESSAGE_MAX : MESSAGE_MAX + NUMBER + TAG;
      if (flag === 0) return f.length - 4 >= len ? { category, bytes: f.slice(4, 4 + len) } : null;
      if (len > most || f.length - 4 > len) return null;
      this.open = { category, bytes: new Uint8Array(len), have: 0 };
      return this._add(f.subarray(4), false);
    }
    if (this.open?.category !== category) {
      this.open = null;
      return null;
    }
    return this._add(f.subarray(2), flag === 3);
  }

  _add(bytes, last) {
    const o = this.open;
    if (o.have + bytes.length > o.bytes.length) {
      this.open = null;
      return null;
    }
    o.bytes.set(bytes, o.have);
    o.have += bytes.length;
    if (!last) return null;
    this.open = null;
    return o.have === o.bytes.length ? { category: o.category, bytes: o.bytes } : null;
  }
}

// ---- keys

const P256 = { name: 'ECDH', namedCurve: 'P-256' };
const HMAC = { name: 'HMAC', hash: 'SHA-256', length: 256 };

const sha256 = async (wc, ...parts) => new Uint8Array(await wc.subtle.digest('SHA-256', concat(...parts)));
const mac = async (wc, key, ...parts) => new Uint8Array(await wc.subtle.sign('HMAC', key, concat(...parts)));

// A public key that came, or null if it is none to be used: Web Crypto takes compressed points too, and
// checks that one is on the curve
export async function publicKey(wc, bytes) {
  if (bytes.length !== 65 || bytes[0] !== 4) return null;
  return wc.subtle.importKey('raw', bytes, P256, true, []).catch(() => null);
}

// What one pairing comes to: pair is PAIR's body, mine the client's private key, theirs publicKey()'s, B
// its bytes, na and nb the nonces
export async function pairing(wc, { pair, mine, theirs, B, na, nb }) {
  const z = await wc.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine, 256);
  const t = await sha256(wc, asciiBytes('janus link 1'), pair, B, na, nb);
  const digits = u32(await sha256(wc, asciiBytes('number'), t), 0) % 1000000;
  // Never readable by the page: every value from K is a signature with it
  const key = await wc.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: t, info: asciiBytes('janus link 1 key') },
    await wc.subtle.importKey('raw', z, 'HKDF', false, ['deriveKey']), HMAC, false, ['sign']);
  return { number: String(digits).padStart(6, '0'), key };
}

export const commitment = (wc, pair, B, nb) => sha256(wc, asciiBytes('commit'), pair, B, nb);
export const keyId = async (wc, key) => (await mac(wc, key, asciiBytes('id'))).slice(0, 8);
export const proof = (wc, key, na, nb) => mac(wc, key, asciiBytes('proof'), na, nb);

// The two keys of one connection, a direction each
export async function sendingKeys(wc, key, na, nb) {
  const one = async (to, use) => wc.subtle.importKey('raw', await mac(wc, key, asciiBytes(to), na, nb), 'AES-GCM', false, [use]);
  return { toWatch: await one('to watch', 'encrypt'), toClient: await one('to client', 'decrypt') };
}

// ---- sealed messages

const gcm = (number) => ({ name: 'AES-GCM', iv: concat(new Uint8Array(4), number), tagLength: 8 * TAG });

export class Sealer {
  constructor(wc, key, last = 0) {
    Object.assign(this, { crypto: wc, key, last });
  }

  // The number is taken at once: two begun one after the other go out in that order
  async seal(m) {
    const n = ++this.last, number = new Uint8Array(NUMBER);
    put32(number, 0, n % 2 ** 32);
    put32(number, 4, Math.floor(n / 2 ** 32));
    return concat(number, new Uint8Array(await this.crypto.subtle.encrypt(gcm(number), this.key, m)));
  }
}

export class Opener {
  constructor(wc, key) {
    Object.assign(this, { crypto: wc, key, last: 0, bad: 0 });
  }

  // Whether the connection is to be ended: too many in a row not taken
  get ends() { return this.bad >= BAD_MAX; }

  // The message sealed, or null if it is not taken. One after the other
  async open(s) {
    const m = await this._open(s);
    this.bad = m ? 0 : this.bad + 1;
    return m;
  }

  async _open(s) {
    if (s.length < NUMBER + HEAD + TAG) return null;
    const number = s.slice(0, NUMBER), n = u32(number, 0) + u32(number, 4) * 2 ** 32;
    if (n <= this.last) return null;
    try {
      const m = new Uint8Array(await this.crypto.subtle.decrypt(gcm(number), this.key, s.subarray(NUMBER)));
      this.last = n;
      return m;
    } catch {
      return null;
    }
  }
}

/*
 * A link whose messages are sealed, over the one it is given. To whoever uses it, it is one of
 * frames as long as any message, so that each comes to write() whole
 */
export class SealedLink {
  constructor(link, sealer, opener, log, onEnd) {
    Object.assign(this, { link, sealer, opener, log });
    this.sealed = true;
    this.mtu = MESSAGE_MAX + HEAD;
    this.onNotify = null;
    this.onDisconnect = null;
    this.frames = new Frames();
    this.tx = Promise.resolve();
    this.rx = Promise.resolve();
    link.onNotify = (f) => {
      const m = this.frames.push(f);
      // What comes plain is not the watch's
      if (m?.category === SEALED) this.take(m.bytes);
    };
    // After what came before it: the watch's last answer, as that to an install, may still be opened
    link.onDisconnect = () => {
      onEnd();
      this.rx = this.rx.then(() => this.onDisconnect?.());
    };
  }

  get clock() { return this.link.clock; }
  get device() { return this.link.device; }
  get name() { return this.link.name; }
  get connected() { return this.link.connected; }
  get live() { return this.link.live; }

  disconnect() { this.link.disconnect(); }

  write(frame) {
    const done = this.tx.catch(() => {}).then(async () => {
      for (const f of fragments(await this.sealer.seal(frame.subarray(4)), this.link.mtu, SEALED)) await this.link.write(f);
    });
    this.tx = done;
    return done;
  }

  // One sealed, in its turn
  take(bytes) {
    this.rx = this.rx.then(async () => {
      if (this.opener.ends) return;
      const m = await this.opener.open(bytes);
      // The session's own messages are over: one that comes again is nobody's answer
      if (m && u16(m, 0) >= MSG.PAIR && u16(m, 0) <= MSG.RESUME_REPLY) return;
      if (m) {
        const f = new Uint8Array(4 + m.length);
        f[0] = PLAIN;
        put16(f, 2, m.length);
        f.set(m, 4);
        this.onNotify?.(f);
      } else if (this.opener.ends) {
        this.log(20, 'seals-bad');
        this.disconnect();
      }
    });
  }
}

// ---- the beginning of a connection

export class Session {
  /**
   * @param link  the connection, just made: as Endpoint has it, and onDisconnect, connected, disconnect()
   * @param o     crypto; who (WHO); keys, where K is kept: load() gives { key, id } or null, save(key, id,
   *              seconds), drop(), each now or as a promise, and lasts() and ended() as a connection
   *              it is used for begins and ends (keep.js); log(level, what, more);
   *              onNumber(number, seconds), the six digits to show, for the user to allow on the
   *              watch within the seconds; onBusy(seconds), the watch cannot ask yet, waited for
   */
  constructor(link, o) {
    this.link = link;
    Object.assign(this, { crypto: o.crypto, who: o.who ?? WHO.PAGE, keys: o.keys, log: o.log ?? (() => {}),
      onNumber: o.onNumber ?? (() => {}), onBusy: o.onBusy ?? (() => {}) });
    this.frames = new Frames();
    this.queue = [];
    this.waiter = null;
    this.gone = false;
    // Whether a number was shown: whatever comes then, the watch is not to ask again by itself
    this.shown = false;
    // The flags of the plain DEVICE_INFO: what it says can be anybody's
    this.moves = false;
    link.onNotify = (f) => {
      const m = this.frames.push(f);
      if (!m) return;
      this.queue.push(m);
      this.waiter?.();
    };
    link.onDisconnect = () => {
      this.gone = true;
      this.waiter?.();
    };
  }

  /*
   * From a connection just made to one that can be used: the link to go on with, sealed, or the
   * same one, plain, with a program from before the session. Throws, the connection ended, if there
   * is none: number-refused and number-nobody, which are not to be asked again by itself; watch-busy, with the
   * seconds; in-between; session-version; no-answer, bad-answer and link-gone; number-needed, only
   * without ask, where nobody is there to look at a number.
   *
   * proves: the link may be to any watch, and only the one that has K is wanted. another-watch for all others, which are
   * asked nothing and take nothing away: K stays for the next one
   */
  async open({ ask = true, proves = false } = {}) {
    this.proves = proves;
    try {
      if (!await this.asked()) {
        if (proves) throw new DfuError('another-watch');
        this.log(15, 'not-sealed');
        this.link.onNotify = this.link.onDisconnect = null;
        return this.link;
      }
      const kept = await this.keys.load();
      const known = kept && await this.resume(kept);
      if (known) return known;
      if (proves) throw new DfuError('another-watch');
      if (!ask) throw new DfuError('number-needed');
      return await this.pair();
    } catch (e) {
      // Not if another connection to the same watch has begun meanwhile, which it would cut
      if (!this.gone && this.link.live) this.link.disconnect();
      throw this.cancelled ? new DfuError('stopped') : e;
    }
  }

  // Stopped by the user, as while the number is compared
  cancel() {
    this.cancelled = true;
    this.link.disconnect();
  }

  // ms gone by, or less if the link goes meanwhile, as it does when it is cancelled
  async _sleep(ms) {
    const { clock } = this.link;
    if (this.gone) return;
    await new Promise((r) => {
      const t = clock.setTimeout(r, ms);
      this.waiter = () => {
        if (!this.gone) return;
        clock.clearTimeout(t);
        r();
      };
    });
    this.waiter = null;
  }

  // The next thing that came and is taken by want(m), until the clock is at end; the others are dropped
  async _next(want, end) {
    const { clock } = this.link;
    for (;;) {
      while (this.queue.length) {
        const got = await want(this.queue.shift());
        if (got) return got;
      }
      if (this.gone) throw new DfuError('link-gone');
      const left = end - clock.now();
      if (left <= 0) throw new DfuError('no-answer');
      await new Promise((r) => {
        const t = clock.setTimeout(r, left);
        this.waiter = () => { clock.clearTimeout(t); r(); };
      });
      this.waiter = null;
    }
  }

  async _ask(id, body, answer) {
    if (this.gone) throw new DfuError('link-gone');
    await sendMessage(this.link, id, body);
    return this._next((m) => {
      const { id: got, body: b } = parseMessage(m.bytes);
      return m.category === PLAIN && got === answer && b.length >= 2 && b;
    }, this.link.clock.now() + ANSWER_MS);
  }

  // Whether the program has the session, by its DEVICE_INFO
  async asked() {
    for (let i = 0; i < STARTING_TRIES; i++) {
      const b = await this._ask(MSG.DEVICE_INFO, new Uint8Array(0), MSG.DEVICE_INFO_RSP);
      if (u16(b, 0) === ERR.NONE) {
        const flags = b.length >= 349 && u16(b, 2) >= 5 ? b[348] : 0;
        this.moves = !!(flags & 8);
        return !!(flags & 4);
      }
      await this._sleep(500);
    }
    throw new DfuError('no-answer');
  }

  // Known again by K: the sealed link, or null if the watch does not have K, which is then thrown away
  async resume({ key, id }) {
    const { crypto: wc } = this, na = wc.getRandomValues(new Uint8Array(16));
    const b = await this._ask(MSG.RESUME, concat(Uint8Array.of(VERSION), id, na), MSG.RESUME_REPLY);
    const code = u16(b, 0);
    if (code === ERR.NOT_TRUSTED) {
      this.log(5, 'key-unknown');
      if (!this.proves) await this.keys.drop();
      return null;
    }
    if (code !== ERR.NONE || b.length < 52) throw this._refused(code, b);
    const nb = b.slice(4, 20);
    // Not the watch K is for, whoever it is: K stays
    if (!same(await proof(wc, key, na, nb), b.subarray(20, 52))) throw new DfuError(this.proves ? 'another-watch' : 'in-between', { what: 'proof' });
    const k = await sendingKeys(wc, key, na, nb);
    this.log(5, 'resumed');
    return this._sealed(new Opener(wc, k.toClient), k.toWatch);
  }

  // Allowed anew, by the number on both screens
  async pair() {
    const { crypto: wc } = this, { clock } = this.link;
    const mine = await wc.subtle.generateKey(P256, false, ['deriveBits']);
    const body = concat(Uint8Array.of(VERSION, this.who), new Uint8Array(await wc.subtle.exportKey('raw', mine.publicKey)));
    let b;
    for (let waited = 0; ;) {
      b = await this._ask(MSG.PAIR, body, MSG.PAIR_REPLY);
      if (u16(b, 0) !== ERR.NOT_READY) break;
      const seconds = b.length >= 6 ? Math.max(1, u16(b, 4)) : 1;
      if ((waited += seconds) > BUSY_MAX_S) throw new DfuError('watch-busy', { seconds });
      this.onBusy(seconds);
      await this._sleep(seconds * 1000);
    }
    if (u16(b, 0) !== ERR.NONE || b.length < 103) throw this._refused(u16(b, 0), b);
    const B = b.slice(6, 71), theirs = await publicKey(wc, B);
    if (!theirs) throw new DfuError('in-between', { what: 'key' });

    const na = wc.getRandomValues(new Uint8Array(16));
    const n = await this._ask(MSG.PAIR_NONCE, na, MSG.PAIR_NUMBER);
    if (u16(n, 0) === ERR.NOT_READY) throw new DfuError('watch-busy', { seconds: 0 });
    if (u16(n, 0) !== ERR.NONE || n.length < 20) throw new DfuError('bad-answer', { id: MSG.PAIR_NUMBER, code: u16(n, 0) });
    const nb = n.slice(4, 20), seconds = u16(n, 2);
    const until = clock.now() + seconds * 1000 + ANSWER_MS;
    // The watch said what its nonce is before it had this side's: another one now, and somebody is
    // choosing the number
    if (!same(await commitment(wc, body, B, nb), b.subarray(71, 103))) throw new DfuError('in-between', { what: 'commitment' });
    const { number, key } = await pairing(wc, { pair: body, mine: mine.privateKey, theirs, B, na, nb });
    const k = await sendingKeys(wc, key, na, nb), opener = new Opener(wc, k.toClient);
    this.shown = true;
    this.onNumber(number, seconds);

    const s = await this._next(async (m) => {
      if (m.category !== SEALED) return null;
      const open = await opener.open(m.bytes);
      if (opener.ends) throw new DfuError('in-between', { what: 'seals' });
      if (!open) return null;
      const { id, body: r } = parseMessage(open);
      return id === MSG.SESSION && r.length >= 4 && r;
    }, until);
    const code = u16(s, 0);
    if (code === ERR.USER_REJECT) throw new DfuError('number-refused');
    if (code === ERR.NOBODY) throw new DfuError('number-nobody');
    if (code !== ERR.NONE) throw new DfuError('bad-answer', { id: MSG.SESSION, code });
    await this.keys.save(key, await keyId(wc, key), u16(s, 2));
    this.log(5, 'allowed');
    return this._sealed(opener, k.toWatch);
  }

  _refused(code, b) {
    // It speaks another version than this one, or takes the message for none of its own
    if (code === ERR.PARAMETER_INVALID) return new DfuError('session-version', { version: b[2] });
    return new DfuError('bad-answer', { code });
  }

  _sealed(opener, toWatch) {
    if (this.gone) throw new DfuError('link-gone');
    const l = new SealedLink(this.link, new Sealer(this.crypto, toWatch), opener, this.log, () => this.keys.ended());
    this.keys.lasts();
    // What came meanwhile, in its turn
    for (const m of this.queue.splice(0)) if (m.category === SEALED) l.take(m.bytes);
    return l;
  }
}
