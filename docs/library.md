# Using the library

`lib/` installs, updates and repairs JanusOS over a Bluetooth link. The page uses it in a browser. A
phone app can run the same files, unchanged, in a script engine such as QuickJS.

The modules need the language and nothing else: no DOM, no timers, no `TextDecoder`, no `fetch`, no
storage. What they need of the world is given to them. `test/bare.test.mjs` loads every module in an
empty context and sends a package from it; keep it passing.

## What is given from outside

| Name | What | In the page | In an app |
| --- | --- | --- | --- |
| `clock` | `{ now(), setTimeout(fn, ms), clearTimeout(t) }`, `now()` in ms | the browser's | timers of the host |
| `crypto` | `{ subtle, getRandomValues }`, as in Web Crypto | `globalThis.crypto` | the host's, see below |
| `inflate` | `inflate(bytes)`: raw deflate undone, a `Uint8Array` or a promise of one | `DecompressionStream` | the host's |
| `store` | `{ get(), set(v), delete() }`, promises, one object | IndexedDB | the app's own place |
| the link | one connection to the watch, see below | `lib/ble.js` | the app's GATT |

`now()` has to be the time of day where a key is kept over a restart of the app: `lib/keep.js` holds its
age against it.

## A link

```js
{
  mtu,                    // the bytes one write takes: the MTU less 3
  name,                   // the watch's Bluetooth name
  connected,              // whether it is up
  live,                   // false once another link to the same watch has taken its place
  clock,
  write(bytes),           // one write without response; a promise, resolved once it is taken
  disconnect(),
  onNotify, onDisconnect, // set by the library: onNotify(bytes), onDisconnect()
}
```

The service and the characteristic are `UUID` in `lib/ble.js`. Notifications must be on before the link
is used. A write may resolve as soon as the radio has queued it. It must reject once the link is gone,
and `onDisconnect` must be called for every link that goes, also after `disconnect()`.

## In order

1. **Read the package.** `readReleases(text)` gives the releases of `releases.json`, the newest first. A watch that your copy
   of `lib/watches.js` does not know is left out, and so is a release for such watches alone: a newer list does not stop an
   older app.
   `releasesWith(releases, model, 'janus')` are the ones to choose from.
   `releaseFor(releases, model, kind, version)` is the one to take a package from: `version` is what the user chose for
   JanusOS, or null. Ask it for JBM too and do not take JBM from the chosen release yourself ([why](design.md#which-release)).
   `pathOf(release, model, kind)` is where the file is, from where the list is. Then `openPackage(release, model, kind,
   bytes, { crypto, inflate })` checks the size and the SHA-256 of the list, and that the package is what it is listed
   as. The object it returns has `checked: true`. Never set `checked` anywhere else, except for a file that
   the user picked themselves. An app that also checks a signature does so before this.
2. **Connect**, and open the session: `new Session(link, { crypto, who: WHO.APP, keys: new Keeper(store,
   clock), onNumber(digits, seconds) }).open()`. It gives the link to go on with. Skip it for the watch's
   own firmware (`ownFirmware(name)`), which has no session. `onNumber` shows the six digits; the user
   allows the connection on the watch. The reasons in step 5 say what must not be tried again without the user.
   A phone that has the key already is not asked again.
3. **Give the link to the installer**: `await installer.take(link)`. It asks the watch what it is and
   fills in `installer.f`, the facts (`lib/rules.js` lists them). `onChange()` is called at each change.
4. **Ask, then act.** `installer.why(action, file, agreed)` is null if the action can begin.
   `await installer.run(action, { file, agreed })` does it and returns null, or `{ name, failed, why, lost }`
   if it did not get to its end. `run()` throws the reason, and sends nothing, if `why()` has one.
   `installer.progress()` tells how far it is, `installer.stop()` ends it.
5. **Show reasons, not messages.** Every error is a `DfuError` with a `reason` from `REASONS`
   (`lib/reasons.js`) and the values that belong to it. The library has no text for users. Each program
   translates the reasons; `page/troubles.js` is one way to group them.

An app that updates JanusOS needs one action, `update`: it restarts the watch into JBM, waits for it,
and installs. After it, wait until the watch is back as JanusOS and compare `installer.f.version`.
`agreed` is for a first install only and stays false.

A watch that is not in the list is `watch: OTHER.key` (`lib/watches.js`). It takes `send-jbm`, `backup`, `restore`, `reboot` and
`to-menu`, nothing else. `restore` puts the watch's own firmware back from JBM's menu, on any watch that is not taken over;
it ends when the watch restarts. Call it only where the user has just asked for it.

```js
const installer = new Installer({ clock, watch: 'hk10promaxplus', onChange, reconnect });
```

## Connecting again

An update restarts the watch twice, so the link goes twice. The installer then calls `reconnect(link)`,
and `installer.expect` says what for: `{ what, program, until }`. Connect to the watch, open the session,
and call `installer.take()` with the new link, as long as `installer.expect` is still the same object and
`until` has not passed. Leave it as it is: `take()` sets it to null once the watch has said what it is. If the
link goes before that, `reconnect(link)` is called again with the same `expect`. `Connector.again()` in
`lib/connect.js` does this for a browser; an app writes its own, because Web Bluetooth's device handles exist
only there.

With `f.moves` set, JBM and JanusOS advertise from two addresses. The app must scan for the other name
instead of using the address it has. The key stays good for both. After a crash or a power cut there is no key, and JBM
may be at its second address although `f.moves` was not set. If the watch does not come back in the middle of an install, look for
JBM's name too. JanusOS never changes its address.

One rule decides whether an attempt may be repeated by itself: never after a number was shown. Refused,
nobody answered, cancelled, the link lost meanwhile: the user presses again.

## In an engine without promises of its own time

An engine such as QuickJS runs a script until nothing is left to do; the timers and the radio belong to
the host. One queue of events keeps the order certain and lets tests use a virtual clock. The entry for
that, `lib/host.js`, is not written yet. It is meant to look like this:

```js
/*
 * host:
 *   send(bytes)         one write; a promise, resolved once the queue of the radio has room
 *   next()              a promise of the next event:
 *                         { t: 'up', name, mtu }   connected
 *                         { t: 'bytes', b }        a notification
 *                         { t: 'gone' }            the link went
 *                         { t: 'stop' }            the user pressed stop
 *                         { t: 'timer', id }
 *   now()               the time, in ms
 *   timer(id, ms)       next() gives { t: 'timer', id } after ms; clear(id) takes it back
 *   reconnect(program)  the watch restarts into program: connect again
 *   inflate(bytes)      raw deflate undone
 *   crypto              below
 *   say(event)          progress, a number to show, a result: plain data
 */
export async function main(host, bytes, options) { /* the loop over next() */ }
```

- `clock` is made of `now`, `timer` and `clear`. The loop calls the function a timer was set with.
- The link is an object whose `write` is `host.send`. The loop calls `onNotify` for `bytes`, and
  `onDisconnect` for `gone`.
- `Installer.reconnect` calls `host.reconnect(installer.expect.program)`. The next `up` makes a new link.
- `stop` calls `installer.stop()`. The watch is sent back to its menu first, then the package is given up:
  the order matters, so the host must not simply drop the link.

Leave `connect.js` and `ble.js` out of the app; no other module imports them, except that `connect.js`
imports `ble.js`.

`crypto` may be a small object of the host. The library calls, and nothing else:

| Call | With |
| --- | --- |
| `getRandomValues(array)` | 16 bytes |
| `subtle.digest` | SHA-256 |
| `subtle.generateKey`, `exportKey('raw')`, `importKey('raw')`, `deriveBits` | ECDH, P-256 |
| `subtle.importKey('raw')`, `deriveKey` | HKDF with SHA-256, to an HMAC key |
| `subtle.sign` | HMAC with SHA-256 |
| `subtle.importKey('raw')`, `encrypt`, `decrypt` | AES-GCM, 256 bits, a nonce of 12 bytes, a tag of 16 |

The key that is kept, K, is only passed back to `subtle`. A handle is enough for it, and the secret can stay
in the host's key store. The keys of a single connection do pass through the script.

## Copying the files

Copy the `.js` files as they are, with the commit they came from and their SHA-256, and check the sums in
the app's own build. Do not bundle or minify them. A change belongs here first, where
`test/install.test.mjs` compares it with JanusOS's own page message by message.
