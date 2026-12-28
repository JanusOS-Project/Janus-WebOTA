// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A program loaded into the watch's RAM by lib/host.js, in recordings as scenarios.mjs has them: all that goes over
 * the air from the first connection to the last, sealed, the host-*.rec of rec/. A phone's app that carries the
 * library makes them again in its own engine: so there is nothing here but the language, the cryptography is given, and
 * time is made up. The key, all that is random and each answer's time are the same at each run.
 *
 * What is said to the host is held against what it has to be on the way, and a scenario that went otherwise throws.
 */
import { main } from '../lib/host.js';
import { ERR, MSG, PACKET_HEAD, fragments, message, parseMessage, put16 } from '../lib/protocol.js';
import { ANSWER, SCREEN } from '../lib/remote.js';
import { Frames, Opener, Sealer, keyId, proof } from '../lib/session.js';
import { asciiBytes } from '../lib/text.js';
import { ModelLink, REC, deviceInfoMessage, viewMessage } from './model.mjs';
import { packageOf } from './scenarios.mjs';
import { writeZip } from './zip.mjs';

const MODEL = 'hk10promaxplus';
const HMAC = { name: 'HMAC', hash: 'SHA-256', length: 256 };
const PROGRAMS = { janus: 'JanusOS', jbm: 'Janus Boot Manager' };
// How long a connection takes to be there, and the watch to restart
const CONNECT_MS = 400, RESTART_MS = 1500, DELAY_MS = 5;

// The program of the recording "ram", with a name in it
function program(model) {
  const { ctrl, images: [{ body }] } = packageOf('ram');
  body.set(asciiBytes('JanusOS 0.9.5\0'), PACKET_HEAD + 1024);
  return writeZip({ 'ota/ctrl_packet.bin': ctrl, 'ota/ram.bin': body, 'ota/ota.ini': asciiBytes(model ? `[janus]\nmodel=${model}\n` : '') });
}

// All that happens, one after the other, in the same order each time: nothing before all that the library had to do is done
class World {
  constructor(crypto) {
    Object.assign(this, { now: 0, tasks: [], count: 0, held: new Set(), busy: false });
    let n = 0;
    this.crypto = {
      getRandomValues: (b) => { for (let i = 0; i < b.length; i++) b[i] = (++n * 29) & 0xff; return b; },
      subtle: new Proxy(crypto.subtle, { get: (t, k) => (...a) => this.hold(t[k](...a)) }),
    };
  }

  hold(p) {
    const q = p.finally(() => { this.held.delete(q); this.busy = true; });
    this.held.add(q);
    return q;
  }

  at(ms, fn) {
    const task = { at: this.now + ms, n: ++this.count, fn };
    this.tasks.push(task);
    return task;
  }

  drop(task) { this.tasks = this.tasks.filter((x) => x !== task); }

  // Until nothing has happened for some turns of the engine's own queue
  async idle() {
    for (let n = 0; n < 100; n++) {
      if (this.held.size || this.busy) n = 0;
      this.busy = false;
      if (this.held.size) await Promise.allSettled([...this.held]);
      await null;
    }
  }

  // The next thing to come; false if there is none
  next() {
    const [task] = this.tasks.sort((a, b) => a.at - b.at || a.n - b.n);
    if (!task) return false;
    this.drop(task);
    this.now = Math.max(this.now, task.at);
    task.fn();
    return true;
  }
}

/*
 * A watch as the phone meets it: one of its programs, which knows K or does not. What it takes is ModelLink's, which
 * writes it all down; records is where, one for all the watches of a scenario
 */
class Watch extends ModelLink {
  constructor(world, records, { runs = 'jbm', version = '0.9.0', inRam = false, model = MODEL, key = null, refuses = null }) {
    super(244);
    Object.assign(this, { world, records, runs, version, inRam, model, key, refuses, up: null, there: true, screen: SCREEN.MENU, seq: 1, nonce: 0, done: Promise.resolve() });
  }

  get name() { return PROGRAMS[this.runs]; }

  // A connection: l gets the frames, and is told when it goes
  open(l) {
    Object.assign(this, { up: l, frames: new Frames(), opener: null, sealer: null });
  }

  take(bytes) {
    this.records.push([REC.WRITE, bytes.slice()]);
    const l = this.up, m = this.frames.push(bytes);
    if (m) this.done = this.world.hold(this.done.then(() => this._take(l, m)));
  }

  async _take(l, { category, bytes }) {
    const msg = category === 2 ? await this.opener.open(bytes) : bytes;
    const { id, body } = parseMessage(msg);
    const sealed = category === 2, out = id === MSG.RESUME ? [await this._resume(body)] : sealed || id === MSG.DEVICE_INFO ? this._answer({ id, body }) : [];
    for (const a of out) await this._send(l, a.msg ?? message(a.id, a.body), sealed);
  }

  async _send(l, msg, sealed = true) {
    const bytes = sealed ? await this.sealer.seal(msg) : msg;
    this.world.at(DELAY_MS, () => {
      if (this.up !== l) return;
      this.records.push([REC.EXPECT_MSG, bytes]);
      for (const f of fragments(bytes, 244, sealed ? 2 : 1)) l.bytes(f);
    });
  }

  // As docs/architecture/link-session.md of JanusOS has it
  async _resume(b) {
    const { world: { crypto }, key } = this, na = b.slice(9, 25), nb = new Uint8Array(16).fill(++this.nonce);
    const no = new Uint8Array(4);
    put16(no, 0, ERR.NOT_TRUSTED);
    no[2] = 1;
    if (!key || (await keyId(crypto, key)).some((x, i) => x !== b[1 + i])) return { id: MSG.RESUME_REPLY, body: no };
    const mac = async (to, use) => crypto.subtle.importKey('raw', new Uint8Array(await crypto.subtle.sign('HMAC', key, Uint8Array.of(...asciiBytes(to), ...na, ...nb))),
      'AES-GCM', false, [use]);
    this.opener = new Opener(crypto, await mac('to watch', 'decrypt'));
    this.sealer = new Sealer(crypto, await mac('to client', 'encrypt'));
    return { id: MSG.RESUME_REPLY, body: Uint8Array.of(0, 0, 1, 0, ...nb, ...await proof(crypto, key, na, nb)) };
  }

  _answer({ id, body }) {
    const { runs } = this, later = (fn) => this.world.at(100, fn);
    const code = (rsp, c, len = 2) => { const b = new Uint8Array(len); put16(b, 0, c); return [{ id: rsp, body: b }]; };
    switch (id) {
    case MSG.DEVICE_INFO: return [{ msg: this._info() }];
    case MSG.VIEW_GET: return [{ msg: this._view() }];
    case MSG.REBOOT:
      later(() => this.restart('jbm'));
      return code(MSG.REBOOT_RSP, ERR.NONE);
    case MSG.INIT_EXT: return this.refuses ? code(MSG.INIT_EXT_RSP, this.refuses, 12) : super._answer({ id, body });
    case MSG.ANSWER:
      if (body[0] === ANSWER.BOOT) later(() => this.restart('janus'));
      else later(() => { this.seq++; this._send(this.up, this._view()); });
      return code(MSG.ANSWER_RSP, ERR.NONE);
    case MSG.TRANSMISSION_END:
      later(() => this.restart('janus', '0.9.5', true));
      return super._answer({ id, body });
    default: return runs === 'jbm' ? super._answer({ id, body }) : [];
    }
  }

  // The link gone with it. What is installed is 0.9.0
  restart(runs, version = '0.9.0', inRam = false) {
    this.close();
    Object.assign(this, { runs, version, inRam, there: false });
    this.world.at(RESTART_MS, () => { this.there = true; });
  }

  close() {
    const l = this.up;
    if (!l) return;
    this.up = null;
    this.disconnect();
    l.gone();
  }

  _info() {
    const m = deviceInfoMessage(true, this.runs === 'janus'), text = (at, n, t) => { m.fill(0, 4 + at, 4 + at + n); m.set(asciiBytes(t), 4 + at); };
    text(4, 24, this.model);
    text(28, 32, `${this.name} ${this.version}`);
    text(349, 48, `${this.name} ${this.version}`);
    // The session, and where a phone has a key it keeps, JBM at an address of its own
    m[4 + 348] = 4 | 8 | (this.runs === 'jbm' ? 1 : 0);
    return m;
  }

  _view() { return viewMessage({ seq: this.seq, screen: this.screen, battery: 80, flags: 0x4b, percent: 0, done: 0, total: 0, why: '' }); }
}

/*
 * One scenario: watches, ours first, then those near by, which are met before it once it is only known by its name; o, what
 * main() is told besides K; stopAt, the percent at which the user stops. says is all that has to be said, in short.
 */
async function play(crypto, { watches: [ours, ...near], model = MODEL, o = {}, stopAt = 101, says }) {
  const world = new World(crypto), records = [], said = [], events = [];
  const raw = Uint8Array.from({ length: 32 }, (_, i) => (i * 11 + 5) & 0xff);
  const key = await crypto.subtle.importKey('raw', raw, HMAC, false, ['sign']);
  const w = new Watch(world, records, { key, ...ours }), all = [...near.map((x) => new Watch(world, records, x)), w];
  let waiter = null, met = null, looking = null, over = false;
  const happened = (e) => { events.push(e); };
  const connect = (wanted) => {
    looking = world.at(CONNECT_MS, () => {
      const by = all.filter((x) => x.there && x.runs === wanted), one = wanted ? by.find((x) => x !== met) ?? by[0] : w;
      if (!one) return connect(wanted);
      looking = null;
      met = one;
      const l = { bytes: (f) => { if (one.up === l) happened({ t: 'bytes', b: f }); }, gone: () => happened({ t: 'gone' }) };
      one.open(l);
      return happened({ t: 'up', name: one.name, mtu: 244 });
    });
  };
  const timers = new Map(), did = (fn) => (...a) => { world.busy = true; return fn(...a); };
  const host = {
    now: () => world.now,
    timer: did((id, ms) => { timers.set(id, world.at(ms, () => happened({ t: 'timer', id }))); }),
    clear: did((id) => world.drop(timers.get(id))),
    next: did(() => new Promise((r) => { waiter = r; })),
    send: did((bytes) => { met.take(new Uint8Array(bytes)); }),
    disconnect: did(() => { if (looking) world.drop(looking); looking = null; met?.close(); }),
    reconnect: did(connect),
    inflate: () => { throw new Error('nothing is deflated here'); },
    crypto: world.crypto,
    say: did((e) => {
      said.push(e);
      if (e.what === 'send' && e.percent >= stopAt && !events.some((x) => x.t === 'stop')) {
        stopAt = 101;
        happened({ t: 'stop' });
      }
    }),
  };
  connect(null);
  let failed = null;
  main(host, program(model), { action: 'load-ram', key: { key, seconds: 600 }, ...o }).then(() => { over = true; }, (e) => { failed = e; });
  for (let ended = false; !over;) {
    await world.idle();
    if (failed) throw failed;
    if (said.at(-1)?.t === 'result' && !events.length && !ended) {
      ended = true;
      happened({ t: 'end' });
    }
    if (events.length && waiter) {
      const r = waiter;
      waiter = null;
      r(events.shift());
    } else if (!over && !world.next()) throw new Error(`nothing more happens: ${short(said)}`);
  }
  const was = short(said);
  if (was !== says) throw new Error(`"${was}" was said, and not "${says}"`);
  return w.recording();
}

// What was said, one word each, without what follows on itself, and the end
function short(said) {
  const words = said.map((e) => (e.t === 'progress' ? e.what : e.t)), { ok, why, now, version } = said.at(-1) ?? {};
  return `${words.filter((x, i) => x !== words[i - 1]).join(' ')}: ${ok ? 'ok' : why?.reason}, ${now} ${version}`;
}

/**
 * All of them, as scenarios() gives its own.
 *
 * @param crypto  Web Crypto, as far as the library uses it (docs/library.md)
 */
export async function hostScenarios(crypto = globalThis.crypto) {
  const janus = { runs: 'janus' }, out = {}, went = 'connect restart prepare send start result: ok, janus 0.9.5';
  const all = {
    // JanusOS restarts into JBM, which takes the program and begins it
    'host-from-janus': { watches: [janus], says: went },
    'host-from-jbm': { watches: [{}], says: went.replace(' restart', '') },
    // A watch the library does not know, a package that does not say what it is for, and a user who knows
    'host-unknown': { watches: [{ model: 'unknown' }], model: '', o: { agreed: true }, says: went.replace(' restart', '') },
    // Half of it there: JBM back at its menu, then the package given up, then JanusOS again
    'host-stopped': { watches: [janus], stopAt: 40, says: 'connect restart prepare send return result: stopped, janus 0.9.0' },
    // JBM does not take it
    'host-refused': { watches: [{ ...janus, refuses: ERR.FW_INVALID }], says: 'connect restart prepare return result: package-refused, janus 0.9.0' },
    // Another watch near by runs the same version and answers first: it does not know K, which stays for ours
    'host-another': { watches: [janus, { runs: 'janus', version: '0.9.5' }], says: went },
  };
  for (const [name, o] of Object.entries(all)) out[name] = await play(crypto, o);
  return out;
}
