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

1. **Read the package.** `readIndex(text)` gives what is in the list, `firmware/index.json`: `{ jbm, janusos, app }`, the
   releases of each program, the newest first, and the newest phone app. `app` is null where nothing is known of it, which
   is not "up to date". A watch that your copy of `lib/watches.js` does not know is left out, and so is a release for such
   watches alone: a newer list does not stop an older app.
   `releasesWith(index, model, 'janus')` are the ones to choose from.
   `releaseFor(index, model, kind, version)` is the one to take a package from: `version` is what the user chose for
   JanusOS, or null. Ask it for JBM too and do not take JBM by the chosen number yourself ([why](design.md#which-release)).
   `needsJbm(release)` is the lowest JBM that a JanusOS may go through, or null where the release does not say it.
   `pathOf(release, model, kind)` is where the file is, from where the list is. Then `openPackage(release, model, kind,
   bytes, { crypto, inflate })` checks the size and the SHA-256 of the list, and that the package is what it is listed
   as. The object it returns has `checked: true`. Never set `checked` anywhere else, except for a file that
   the user picked themselves. An app that also checks a signature does so before this.
   `readReleases(text)` reads the older list, `firmware/releases.json`, which has the releases with both programs in one
   alone. It gives an array, which the same functions take.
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

`installer.f.jbm` is the version of the JBM beside the JanusOS that answers, without a name before it ("0.0.2"), or null: a JanusOS from
before version 7 of `DEVICE_INFO_RSP` does not say it. In JBM its version is in `f.version`. `jbmOf(f)` (`lib/rules.js`) reads
either. Compare it and JanusOS's with `newer()` and `atLeast()` there, and tell nobody that a program is up to date whose version is null.

A package can carry two marks for the rules:

- `needs`, the lowest JBM that JanusOS may go through. Take it from `needsJbm()` of the release, or set a higher one to have JBM
  updated along. A package without it goes through any.
- `own`, a file that the user picked. It may replace a newer JBM or an equal one, which `self-update` refuses otherwise with `jbm-newest`, or
  with `jbm-unknown` where one of the two versions cannot be read. Read such a file with `readPackage(bytes, inflate, true)`: nothing else
  has checked its bytes, and it then throws `zip-broken` for a damaged one.

If JBM is older than `needs`, or from before the session, `update` ends with `jbm-behind`, at JBM's menu and with nothing sent: JBM has to
be updated first. That is `self-update` with the list's package of the kind `jbm`. After it the watch tries the new JBM and starts
JanusOS by itself. Send nothing until it has, and then look which JBM is there: in `f.jbm`, else by `update`, which asks JBM again. If it is
the one from before, the watch has gone back to it: say so, and try it again only if the user asks for it. If JBM was from before the
session, the new one may be at another address (`f.moves` was not set), and shows a number. `lib/host.js` does not do any of this: its
`update` gives `jbm-behind` as the result, with the watch back in JanusOS.

There are two JBMs: one for the HK10 Pro Max and the Pro Max+, one for the HK10 ULTRA3. `jbm` of each of `WATCHES` says whose is
whose. The rules let neither go to a watch of the other kind, and need no help for it: give the package as `openPackage()` returned
it, and the reasons are `package-model`, `named-other` and `model-other`.

A watch that is not in the list is `watch: OTHER.key` (`lib/watches.js`). It takes `send-jbm`, `backup`, `load-ram`, `restore`,
`reboot` and `to-menu`, nothing else. The JBM for it is the one of the HK10 Pro Max, so take the package of a watch whose `jbm` is
`OTHER.jbm`. The ULTRA3 may be picked so as well, as long as nothing is released for it. Say what there is with
`installer.released(keys)` once the list is read: the keys of the watches that have both programs in it. Before that, `send-jbm` ends with
`model-missing` on an ULTRA3, and with `named-other` once it is among them.

An ULTRA3 may have the JBM of the HK10 Pro Max on it. With `watch: 'hk10ultra3'` the first reason in `f.bad` is `jbm-foreign` then, and
everything that writes is closed with it. `restore` is open: ask the user for it, and send the right JBM when the watch is back in
its own firmware (`f.program` is `'stock'`). Do not say so right after you have sent the right JBM yourself: it gives the same answer on
a flash that it cannot write, and then there is only the backup.

`restore` puts the watch's own firmware back from JBM's menu, on any watch that is not taken over; it ends when the watch
restarts. Call it only where the user has just asked for it.

Whose slots the watch runs is in `f.takenOver` and `f.strangeTable`. Both come from the partition table that JBM and JanusOS send with
what they are ([which tables there are](design.md#whose-slots-the-watch-runs)). `f.strangeTable` is true for one that no watch can have.
Nothing is ever written to such a watch: the reason is `table-unknown` for `install`, `update` and `restore`, whatever the file and
`agreed` (`not-taken-over` for `self-update`). `backup` and `load-ram` are open. The user can only ask for help: show the reason and its
`version`.

```js
const installer = new Installer({ clock, watch: 'hk10promaxplus', onChange, reconnect });
```

## A program in RAM

`load-ram` has JBM take a program into the watch's RAM and start it. JBM writes nothing to the flash, and the next restart
brings back what is installed. So it needs no charger, no battery and no watch that the library knows. It begins at JBM's menu,
or in JanusOS, which restarts into JBM first. The package is of kind `ram`, picked by the user, and JBM has to be one that
loads programs (`f.ramLoad`, else `no-ram-load`).

What the program itself does while it runs is another matter. `leavesFlash({ program, version })` (`lib/kind.js`) says what the
file tells of that:

| `leavesFlash()` | |
| --- | --- |
| `true` | a JanusOS built for RAM, or one that records: its version has `+ram` or `+record` in it |
| `false` | any other JanusOS. It is made to be installed, and from RAM it does the same as there: it mounts `/user`, saves settings and may confirm a slot |
| `null` | not known: a boot manager, a program of somebody's own, or no version |

For `false`, warn before it is loaded, and say nowhere that what is installed stays as it is. It is no reason to refuse it.

The program has to be made for the watch. A package for one known model is refused on another (`package-model`). Where the watch
is not known, or the package names no known model, the reason is `fit-unknown` until `agreed` is true: ask the user whether the
program was made for this watch, and set it from their answer alone.

`run('load-ram')` ends when JBM has begun the program and is gone. It does not wait for the program, because nobody can say
where that is to be found: a JanusOS in RAM has a new Bluetooth address at each start, and a program of somebody's own
may have no Bluetooth at all. From then on, until the next action or `disconnect()`, `installer.asksOnly` is true, and a new
link may be to any watch near by that runs the same:

- Open the session with `open({ ask: false, proves: true })`. Only the watch that has the key gets through. All others are
  `another-watch`. The key stays, so try the next one.
- `take()` then asks the program what it is and nothing else. `answersAs(f, file)` (`lib/watches.js`) says whether it is the
  one from the package.
- Without a key, or with a program from before the session, nothing can be proven. Say that it was started, not that it runs.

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
JBM's name too. An installed JanusOS never changes its address; one in RAM has a new one at each start.

An installer waits ten minutes for a user who has to pick the watch again. Give it `picks: false` where the app finds the
watch by itself: 90 seconds are enough then.

One rule decides whether an attempt may be repeated by itself: never after a number was shown. Refused,
nobody answered, cancelled, the link lost meanwhile: the user presses again. Before a number, the reasons in `PASSING`
(`lib/session.js`) may go well the next time.

## In an engine with a host around it

An engine such as QuickJS runs a script until nothing is left to do; the timers and the radio belong to
the host. `lib/host.js` is the entry for that: one action from its first connection to its end, with all of the above in it. One
queue of events keeps the order certain and lets tests use a virtual clock. `test/phone.mjs` is a host, for the tests.

`read(host, bytes)` says what a package file is, before there is a watch: `{ kind, version, program, model, leavesFlash }`,
or it throws why it is none. It uses `host.inflate` alone. `leavesFlash` is explained in [A program in RAM](#a-program-in-ram).

`main(host, bytes, options)` does one action, and returns after the host's event `end`. It never throws because of the watch
or the file: that is in its result.

| Option | |
| --- | --- |
| `action` | `'load-ram'`, or `'update'`: JanusOS from JanusOS, and also from JBM's menu, where an update before was cut short |
| `key` | `{ key, seconds }`: the key a paired phone has with this watch, and for how long it is good. The watch asks nobody then |
| `agreed` | for `load-ram`: the user has said that the program was made for this watch |
| `release`, `kind` | the list's release that the file belongs to, and what it has to be, `'janus'` if left out. Without `release` the file is one that the user picked |
| `watch` | for `update`: the model to update, a key of `lib/watches.js`. Left out, the one the package is for |

The host has:

| Name | |
| --- | --- |
| `next()` | a promise of the next event, below |
| `send(bytes)` | one write; a promise, resolved once the radio's queue has room. It may stay open when the link goes |
| `disconnect()` | ends the connection, or the search for one. `gone` follows if there was a connection |
| `reconnect(program)` | look for the watch in `program`, `'janus'`, `'jbm'` or `'stock'`, and connect. It replaces a search under way |
| `now()`, `timer(id, ms)`, `clear(id)` | the time in ms, and an event `timer` after `ms`; `clear` takes it back |
| `inflate(bytes)`, `crypto` | as above |
| `store` | as above, optional: where the key is kept. Without it, for as long as `main()` runs |
| `say(event)` | what to show, below. Plain data |

The events of `next()`:

| Event | |
| --- | --- |
| `{ t: 'up', name, mtu }` | connected, notifications on. The host makes the first connection by itself |
| `{ t: 'bytes', b }`, or the `Uint8Array` alone | a notification |
| `{ t: 'gone' }` | the link went, also after `disconnect()` |
| `{ t: 'timer', id }` | |
| `{ t: 'stop' }` | the user pressed stop. The watch is sent back first: do not drop the link |
| `{ t: 'end' }` | the last one, after `result`. Nothing is asked of the host after it |

What `say()` gets:

| Event | |
| --- | --- |
| `{ t: 'progress', what, percent, stoppable }` | `what` is `connect`, `restart` (into JBM), `prepare`, `send` (with `percent`), `check` (of an install), `start` (of a program in RAM) or `return` (to where the watch was) |
| `{ t: 'number', digits, seconds }` | show the six digits; the user allows the connection on the watch |
| `{ t: 'busy', seconds }` | the watch cannot ask yet. It is waited for |
| `{ t: 'result', ok, why, begun, now, version }` | the end, once |

In the result `why` is a reason with its values, or null. `begun` is whether anything was done with the watch at all. `now` is the
program that the watch is in, `'janus'`, `'jbm'` or `'stock'`, and `version` that program's. Each is null where it is not known: the
library does not guess. After a stop, a refusal or a failure the watch is brought back to where it was: out of JBM, and into JanusOS if that ran
before. Nobody is asked for a number for that. A failed action is never repeated: that needs a press.

**After `load-ram`** the program is at an address that nobody knows, and `reconnect(program)` means: look for the service and
the name. The library has each one it gets prove by the key that it is this watch. If it does not, `reconnect()` is called again: offer
another one of that name, and the same one again only if there is no other. This goes on for 90 seconds. The results:

| `ok`, `why` | |
| --- | --- |
| `ok` | it runs, proven by the key, and `version` is its own |
| `ok`, `now` null | the program has no name of ours. It was sent whole and started, and is not looked for |
| `ram-silent` | sent whole and started, and nothing has proven to be this watch: no key, none that has it, or the user stopped the search |
| `other-version` | this watch, by the key, but it runs something else: the program did not start |

Leave `connect.js` and `ble.js` out of the app; no other module imports them, except that `connect.js`
imports `ble.js`.

The recordings `test/rec/host-*.rec` are `load-ram` as it goes over the air, sealed. `hostScenarios(crypto)` in
`test/host-scenarios.mjs` makes them again with the app's own `crypto`, in the app's own engine, and throws if anything is said
that should not be. It needs `clock.mjs`, `model.mjs`, `scenarios.mjs` and `zip.mjs` beside it, and nothing of Node but `readFileSync`.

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
