# How the page works, and why

The page installs JanusOS on a watch over Web Bluetooth. A mistake here can leave a watch that nobody can
open, so the parts that talk to the watch are kept apart from the parts that people see.

| Where | What | May use |
| --- | --- | --- |
| `lib/` | The protocol, the session, the order of an install, the rules, the list of packages | The language only |
| `page/flow.js` | Which screen comes next, and what is done without a press | `lib/` |
| `page/view.js`, `draw.js`, `texts/` | What a screen looks like, in two languages | The flow's names and values |
| `page/app.js`, `dom.js`, `store.js`, `back.js` | The browser | Everything |
| `tools/` | The list of packages and the site, from the releases' files | Node |

There is no build step and no dependency. The site is the files of this repository and `firmware/`.

## Where the code comes from

The modules in `lib/` that talk to the watch, and the order of an install, were taken from the web page in
JanusOS (`tools/webota` there), which had been used on real watches. `test/original/` is that page as it
was. `test/install.test.mjs` drives both at the same made-up watch, with a fault at each message, and
compares every byte sent and its order. A change to `install.js`, `sender.js` or `remote.js` that this
test reports is a change of behavior: do not make it in passing.

One difference is there on purpose, and the test counts it by itself. When JBM gives a package up in the middle, it
answers each packet that was still on its way with "not expected now" (`DFU_ERR_UNEXPECT_STATE`). If the next package
begins within those 20 ms or so, the original takes such an answer for the one to its own first message and fails. The
sender here leaves it aside while it waits for the answers to `FILE_INIT` and `INIT_EXT`: the new package has not sent a
packet yet, so it can only belong to the one before. The time limit goes on meanwhile, and any other answer still fails.

The page leaves out most of what the original has for developers: turning the watch off, the log, the command
line, the partitions and the power diary. It does load a program into RAM ([below](#a-program-for-the-watchs-ram)).
It restores the watch's own system in one case only ([below](#a-watch-the-page-does-not-know)). It also does not ask
the empty command the original sends to a JanusOS to see if it has a command line.

## Nothing is written while something is unknown

`lib/rules.js` answers two questions before every write. `actionWhy()` says what the watch can do
now. `missing()` says what is not known for sure, and an unknown value counts as missing:

- the partition table is one that there can be: the watch's own firmware's, or JBM's ([below](#whose-slots-the-watch-runs));
- the model that the watch itself reports is the one picked;
- the session is sealed, or the program is one from before it;
- JanusOS goes through a JBM that has the session, if that JBM can be had ([below](#a-boot-manager-from-before-the-session)),
  and that is no older than its release says it needs;
- JBM's own update is newer than the JBM on the watch;
- the package matches the SHA-256 of the list, or the user picked it as a file;
- the package names this watch, and its program is linked for the watch. For a watch that the page does not know, it names
  one with [the JBM that goes there](#two-boot-managers);
- the user has agreed, as long as the watch has its own system;
- the watch is on its charger with at least 50%.

Putting the watch's own system back needs only the table and the session. JBM checks the two tables and the
system itself, writes one table, and says why if it does not.

The watch's own firmware reports neither charge nor charger. There, the user's agreement stands for both. What
is written then goes to the firmware's second slot, which it checks before it starts it. JBM asks for the
charge again before the first step that cannot be undone. JanusOS does not report them either: from there the
watch only restarts into JBM, and is asked there.

## Whose slots the watch runs

The watch sends its partition table with what it is: the one the boot loader goes by, not the one at 0x0, which stays the
one of the watch's own firmware. A JBM from before 0.0.1 wrote its slots into both, at other places than the ones of now,
and sends the one at 0x0. They stay there, and every later JBM works there as in its own. So for the page such a watch is
one that is taken over, as any other. A later JBM does so only if the table at 0x0 runs slot A. The watch does not send which
one runs, so the page cannot tell beforehand: that JBM then says that it does not know the watch, and nothing more is written.
It does not count itself as confirmed either, so the next restart brings back the one from before.

`lib/watches.js` compares two slots with the table, by place and size. The place alone would not do: the first slot of the
watch's own firmware begins at the same one as JBM's, and is longer.

| Slot A, slot B | What the page takes the watch for |
| --- | --- |
| 0x2c0000 and 0x4c0000, 2 MB each | taken over |
| 0xa40000 and 0xc40000, 2 MB each | taken over, by a JBM from before 0.0.1 |
| One of these four without the other of its pair, one of each pair, a pair the wrong way round, or a slot of another size | unknown |
| 0x2c0000 and longer than 2 MB, with none of JBM's as slot B | its own firmware's |
| Anything else, or no table | not taken over, unless JBM says on its screen that it is |

JBM writes its two slots at once, so nobody can say how a watch came to an unknown table, or what a write to it would go
over. Nothing is written there, on no way of the page and with no file. The page says so as soon as such a watch is
connected, and has the code for those who are asked for help. A backup and a program in RAM write nothing, and go on as on
any watch. On a watch that JBM does not know, any table may be the one it came with, and none counts as unknown.

On a watch that is not taken over a first install needs the user's agreement, and JBM looks at the tables itself before it
writes.

## Updates of JBM and of JanusOS

The page compares the two programs one by one, and names each that has a newer version, with the version on the watch, the new
one and its changes. JBM is updated along whenever there is a newer one, not only where a JanusOS needs it: it is the only way
back from a JanusOS that does not start. One press does all of it, JBM first.

- **Its name.** For the user JBM is "the boot manager", 引导器 in Chinese, as in the phone app. Where a screen says what it is, its whole
  name stands there too, as the browser's list has it, and the sentence is the app's. It has no other name.
- **What is known.** A JanusOS with version 7 of `DEVICE_INFO_RSP` says which JBM is beside it (`f.jbm`). An older one does not, and
  only JBM itself can: the watch has to restart into it. Until then the page says that it does not know. It never says that
  everything is the newest then. It says that JanusOS is, and has a button to look at JBM: the watch restarts into JBM, is updated
  there if there is a newer one, and starts JanusOS again.
- **The question is asked again in JBM.** On the way to a JanusOS the page restarts the watch into JBM and has `install` refused
  there if JBM is older than it should be (`jbm-behind`), before anything is sent. Then it goes on with JBM's update.
- **The watch tries the new JBM** and then starts JanusOS by itself. The page may meet the new JBM before that. It sends nothing then,
  and waits up to 30 seconds for JanusOS, or 10 where there is none that starts.
- **An update that did not take looks the same**: JBM from before starts the same JanusOS. So the version of JBM is looked at again
  after each update, by the word of a JanusOS that says it, else in JBM. If it is the old one, the page says so (`jbm-stayed`) and
  sends the new one once more only by a press. If the old one is good enough for the JanusOS that is wanted, the user can go
  on with it by another press. Where all of the update had gone out and the link was lost over the watch's last answer, it
  counts as sent.
- **Not along** with a JanusOS from a file of the user's own, nor where JanusOS is not on the watch yet: then JBM is updated only if
  JanusOS needs it. A pre-release of JBM is never offered by itself.
- **Before the takeover** JBM takes no update of its own. If the JanusOS needs a newer one, the page says so and offers to put the
  original system back. The next first install then begins with the newest JBM.
- **A reload while JBM alone is looked at** leaves the watch in JBM with a JanusOS that is whole. The page remembers that, says that it was
  stopped, and offers to go on or to start JanusOS.

## A boot manager from before the session

A JBM from before the session does not know the places and the rules of the one a release has. On a watch that is taken over
the page therefore updates it first, with the release's own package, and then installs JanusOS through the new one. The
session tells the two apart. The version does not: a test build from before has the number of the release.

- **It is updated as any other** ([above](#updates-of-jbm-and-of-janusos)), and counts as older than all of them, whatever its number.
  There is no going on with it: JanusOS does not go through it.
- **The new JBM may be at another address**, and a program from before the session cannot say so. If JBM is not back 30
  seconds after a restart, the page asks for it to be picked, and goes on looking for it where it was. Then there is a number to
  compare, as the new JBM has the session.
- **A reload forgets how far it was.** What the watch runs then says it, and nothing is written until somebody presses.
- **Before the takeover** JBM takes no update of its own. There JanusOS goes through the JBM that is there.

## The number

`lib/session.js` follows JanusOS's `docs/architecture/link-session.md` and was written from that document and
its vectors alone. What the document leaves to the client:

- There is one key. It is kept in IndexedDB as a `CryptoKey` that cannot be read out, for as long as the watch
  says, and for ten minutes at most. While the connection lasts, the page writes down every 20 seconds that it
  does, because a closed browser says nothing.
- A watch that is busy with another question for up to 35 seconds is waited for. If it says more, the page
  shows how long and does not ask by itself.
- Once a number was shown, the page never asks again without a press, whatever happened to the connection.
- After a reload the page only resumes. If the key is gone, it says so and waits for a press.
- Older firmware without the session is used as before, and the screen says so. JanusOS alone does not go through a
  [JBM without it](#a-boot-manager-from-before-the-session).
- Where JBM and JanusOS have two addresses, the user has ten minutes to pick the watch again.
- After a crash or a power cut the watch has no key, and JBM may be at its second address although JanusOS did not say
  so. The user picks the watch and compares a number once more, and the page goes on. So it never promises beforehand
  that there is no number to compare. JanusOS is always at the first address: the page remembers it until the user
  lets the watch go.

## What the page does by itself

The user says once what they want. The flow keeps that until the watch has it:

- **A lost link** is connected again and the package is sent from its start. When that has failed more than
  five times in a row, the page stops and says so. While the watch still has its own firmware, the user picks
  it again. After 60 seconds without a link the screen opens its help and makes "Choose the watch again" its main
  button: JBM may be at an address that the page does not know.
- **Too little charge, no charger or an unknown charge** shows a screen that goes on by itself.
- **The watch's own firmware refuses for its battery** with a number of its own, 79, and does not say with it how much
  there is or has to be. So the page says to charge it, and tries again only by a press.
- **A reload** connects again, but nothing is written until somebody presses: the person at the page may be
  another one, or may have reloaded to stop it.
- **A screen that somebody else opened on the watch** is left alone for five seconds. The page never answers a question
  about the watch's own system, except where the user has just pressed the page's own button for it
  ([below](#a-watch-the-page-does-not-know)).
- **At the end** the page disconnects, so that the phone can connect.

JBM is updated only on the way that the user has begun by a press, and once for each press
([above](#updates-of-jbm-and-of-janusos)).

## Back to the start

"Start" above the title is on every screen of a way, at the same place. The page's name in the header and the
browser's own back do the same: `page/back.js` gives a way one entry in the browser's history, and takes it off when
the way ends.

- **Not while something is on its way.** While the page sends to the watch or reads from it, the link is off and back
  changes nothing. A restart that belongs to an install counts, because the wait for it has a limit.
- **Always while something is waited for** that may never come: a lost link, the battery, the network, the user.
  Nobody has to stay on such a screen. `running()` in `page/flow.js` decides this from what the link and the action
  do, not from the name of the screen.
- **After it nothing goes on.** The watch is let go, a connect under way is undone, a number that the watch shows is
  cancelled, and an action that waited for the watch to come back ends (`disconnect()` in `lib/connect.js` and
  `lib/install.js`). For the watch this is a lost link. The next time, the way begins from what the watch runs then.

Above every bar a notice says what would stop it: closing the page, sleep, or on a phone the screen going off. A phone
is known by its touch screen (`pointer: coarse`), not by the width of the window. The attribute `data-device`, `phone`
or `desk`, on the page's root element overrides that, for a page that shows this one in a frame.

## Which watches

The page knows three watches: the HK10 Pro Max, the Pro Max+ and the ULTRA3. It offers those that the releases in the list
have packages for. Each release names its watches, and `tools/firmware.mjs` stops if a file for one of them is missing. For
a watch without a release the start screen says that there is no JanusOS yet and its buttons are off. A file of the user's
own for that watch opens them again. The ULTRA3 has a button there as well that changes to "Another model", which
[is open to it until then](#a-watch-the-page-does-not-know).

A watch that turns out to be the other model gets nothing. If there are packages for it, one press changes to it.

A JanusOS on the watch that is newer than the one offered counts as the newest, as long as the user chose no other. A build that is no release
(`0.0.1-1a2b3c4`) counts as older than the release of its number.

## Two boot managers

The ULTRA3 has another screen than the two Pro Max, so it has a JanusOS and a JBM of its own. The two Pro Max share one JBM,
which finds out at run time on which of them it is. It runs on an ULTRA3 too, but with the screen dark: it calls the model
`unknown` there and installs nothing. Nobody has tried the one of the ULTRA3 on a Pro Max.

`lib/watches.js` says which JBM a watch has (`jbm`), and no JBM may go to a watch of the other kind. Three things are held
against that, and each closes the write by itself:

- what the package says: its model has to be the watch picked (`package-model`);
- what the watch says: its own firmware by its Bluetooth name, JBM and JanusOS by the model they report (`named-other`,
  `model-other`);
- what is not known: no word from the package or from the watch is no permission (`package-model-missing`, `model-missing`).

A watch picked as "Another model" gets the JBM of the two Pro Max, as it did when there was only one. So the owner of an ULTRA3
may have that one on the watch, from a backup, when the first release for it comes. That JBM takes nothing that is made for the
ULTRA3, and the right one cannot replace it from there. Only the watch's own firmware takes a JBM, so that has to go back first.

- **How it is known**: the model is `unknown`, and the name that JBM read in the watch's own firmware is the ULTRA3's. The reason is
  `jbm-foreign`. JBM does not say it itself, and the right one answers the same where it cannot write the flash. So the page
  does not take it for the wrong one where it has just sent it, and offers the backup then, as for a chip it does not know.
- **What the page does**: it says that the boot manager is for other watches, and that the original system goes back first. Nothing is
  sent until the user presses that button. When the original system is there, by its name or by the user's word, the first
  install begins at its first screen, and the user agrees to it as anybody does.
- **If it cannot go back**, the page says why, as on [the way of a watch it does not know](#a-watch-the-page-does-not-know).
- **Its screen is dark**, so the page draws it dark. At the number it also says how to let the page in with the two keys, which
  needs no screen. It says that for an ULTRA3 as long as it has not sent the right one itself.

## Which release

JBM and JanusOS are released each by itself and have numbers of their own. `firmware/index.json` lists the releases of
each, the newest first by number: a mended older version may come out after a newer one. 0.0.1 was released with both in
one and is in both lists. The release of a JanusOS says in `needs` which JBM is the lowest it may go through; 0.0.1 says
nothing of that. `releaseFor()` in `lib/manifest.js` says which release a package is taken from:

- **JanusOS** is from the version the user chose. If they did not choose, it is the newest one for their watch that is no
  pre-release. If there are pre-releases only, it is the newest of them.
- **JBM is always its newest release for the watch that is no pre-release**, whichever JanusOS was chosen. If a
  JanusOS does not start, JBM is the only way back, so the watch gets the one with every fix, and never one
  that still has to be tried. Only if there is no such release, it is the newest pre-release.
- **A JanusOS says which JBM it needs at least** (`needs`), and does not go through an older one. If the JBM that the page has
  is too old for a JanusOS, that JanusOS is not among the versions to choose: nothing here could install it. The tools that
  make the list do not stop at this. If it is the newest one, the page says at the choice that it is there and why it cannot
  be installed yet, and offers the newest that can be, not called "newest". If there is no other, the start screen says so.

A watch is offered here if there is a release of both for it.

The page has one part for the choice of a JanusOS, "Version": on the start screen, on the news of an update, and where an update
finds no newer JanusOS. It lists the versions for the picked watch, says which is the newest and which still has to be tried,
and shows what is new in the picked one. The part is there even if there is a single version. If the user took a file of
their own, the line about that file stands in its place.

- The choice belongs to the watch: another model chooses anew. A reload keeps the choice, a new visit does not.
- **Newer than on the watch**: offered, as if it were the newest.
- **The same**: nothing to do. The part then has the watch's own version picked, also if no release has it. A list
  tells the page only that the pick has changed, so otherwise the one that it already shows could not be taken.
- **Older than on the watch**: offered only if the user chose it. The page then says that it is older and that some
  settings may have to be made again. If nobody chose, there is nothing to do. JBM is the newest one with an older JanusOS too.
- From the press on "Update" on, the version stays.

The list is refused as a whole if one release in it is not in order, if two of one program have the same version, or if a
file is not in a directory beside the list. A watch in it that this page does not know is left out, so an older page or app
goes on with a newer list.

The phone app reads the same list from the page's address. So keys are only ever added to it, and `watches` gives each watch
the name that it calls itself. `app` is the newest phone app that is no pre-release. Where it is missing nothing is known of
the app, and nobody may say then that it is up to date.

`firmware/releases.json` is the list from before, with the releases of both programs in one alone. It stays for a page that
is still open or in a browser's cache, and nothing is added to it.

A browser cannot fetch a release from GitHub: the API may be read from another site, but the download ends at an address
that does not allow it. So the workflow copies the files into the site, and the page talks to its own address only.

## A watch the page does not know

The start screen has one more choice, "Another model". There is no JanusOS for such a watch, and the page does not promise
one. It puts JBM on the watch and backs up its flash, because that is where support for a watch begins. Then the user
decides what stays: the original system or JBM.

- **In the library** this watch is `OTHER` in `lib/watches.js`, not an entry of `WATCHES`. Code that goes over the list
  never offers it an install. `lib/rules.js` leaves it `send-jbm`, `backup`, `load-ram`, `restore`, `reboot` and
  `to-menu`, and closes everything else with `other-watch`, whatever package there is and whatever the watch turns out to
  be. A program in RAM writes nothing to the flash.
- **It gets the JBM of the Pro Max.** That one finds out at run time on which watch it is, and installs nothing on one it
  does not know. It is in the list's packages for the Pro Max and for the Pro Max+, and either is the right one. The JBM of
  the ULTRA3 never goes there, not as a file of the user's own either. The watch must run its own firmware, and its name
  must not be that of a watch the page knows. A name that does not begin with `Janus` is the watch's own firmware; no name
  is unknown.
- **The ULTRA3 counts as one the page does not know, as long as the list has no release for it.** The page may know a watch
  before there is anything to install on it, and until then a backup and programs in RAM are all there is for its owner.
  `goesByOther()` in `lib/watches.js` is that rule. It needs the list (`installer.released()`): as long as nobody has read
  it, nothing is sent. With the first release the rule ends by itself, and "Another model" refuses the ULTRA3 by its name, as it
  always refused the two Pro Max.
- **The page cannot see the chip beforehand.** The package is for the SF32LB52. The screen says so before the user agrees,
  and that nobody has tried it on such a watch.
- **Nothing goes back by itself.** After the backup, or after Stop, the page waits for one of two presses: "Put the original
  system back" or "Keep the boot manager". Neither button stands out. Only the first one has the page answer JBM's
  question.
- **JBM goes back by itself only if no page was ever let in**, or if it does not come up at all: after three starts of ten
  minutes, about half an hour. The page says that only where the watch was sent JBM and never showed up. Once a
  page was let in, JBM stays until somebody puts the original system back.
- **If it cannot be put back**, the page shows the watch's own words. Refused, JBM is at its menu, and the user can try
  again. Failed half way, JBM takes only the restart; the page then connects to what comes up. On a flash that JBM only
  reads, its next start does the work, and its menu says why if that failed.
- **The page does not always see the original system come up.** It is another Bluetooth device, which the browser may not
  know. Then the user is asked whether they see it.
- **What the user can tell us** is a text to copy, or to begin an issue with: the names and versions, the chip's ID and
  size, the partitions, and the reason if something failed. It holds nothing that belongs to this one watch, and the
  page sends it nowhere. The backup file does hold the serial number, the Bluetooth address and personal data, so the
  page asks the user not to publish it.

A known watch can take the same way. If JBM finds a flash chip in it that it only reads, there is nothing to install, and
the page offers the backup and the original system instead. Which model was picked stays, so the file has its name.

If the watch turns out to be the one or the other after all, nothing is sent, and one press changes the choice. What the
user had agreed to does not count for the other way.

## Files of the user's own

The start screen has a fold for developers with two entries. "Install from a file" takes a package in place of the
page's own. The steps and the checks are the same, except that nobody vouches for its sum. It brings no update of JBM along, except
where [the one on the watch is from before the session](#a-boot-manager-from-before-the-session): that one is the release's.

JBM has two packages, and neither can be made of the other: the watch's own firmware takes `-install.zip`, and a JBM that runs takes
`-update.zip`. A file of the second takes the place of the release's JBM in [an update](#updates-of-jbm-and-of-janusos), with all
that holds for that one. It is used or it is said why not, and is never left aside in silence:

- **The package for the other case**: which one it has to be, by the end of its name.
- **No newer than the JBM on the watch**: nothing is sent. The [library](library.md) lets a user's own file replace a newer one or an equal
  one, and the page does not.
- **Newer, and still older than the JanusOS to be installed needs**: nothing is sent either (`jbm-behind`).
- **Before the takeover**: a JBM takes no other then.

A file that is damaged by the zip's own sums, is no package of ours or is for another watch is refused as it is picked.

For another model only a package of JBM can be used. The other entry is for a program that runs from RAM. A file picked
in the wrong one of the two is refused with what it is, and one press takes it to the other.

A firmware package is signed with a key that is public. The signature does not say who made it. For the page's own packages the
SHA-256 in the list does, and the list comes from the same place as the page.

## A program for the watch's RAM

This way (`page/ram.js`) is for somebody who tries a program, or brings JanusOS to a new watch. The user picks a file,
connects the watch, and JBM loads the program into RAM and starts it. The next restart brings back what is installed.
The page writes nothing to the flash on this way, and the tests check that for every fault. The program itself can do
anything while it runs, and the page says so where the file is picked.

- **A JanusOS that is made to be installed** can be packed for RAM too. It saves settings and may confirm a slot, as
  `leavesFlash()` says ([library](library.md#a-program-in-ram)). The page warns of that where the file is picked, and takes
  it all the same. On this file's screens no sentence says that what is installed stays as it is: in `page/texts/` such a
  text has a second one, its name with `.changes`, which `view.js` takes for this file wherever it asks for the first.
- **It goes by the watch that is there**, not by the model picked on the start screen, and needs no release for it. The
  file is kept apart from the one to be installed, so the choice of a version has nothing to do with it.
- **JBM does the work.** JanusOS is restarted into JBM first. If the watch still has its own system, or a JBM built
  without this, the page says that, and in the first case how the watch gets a JBM. If JanusOS had to restart for that
  answer, one press starts it again.
- **Whether the program fits** is what the package says against what the watch says. If both name the same known watch, it
  goes on. If they name two different known ones, it is refused. In every other case the user has to tick that the
  program was made for this watch. That holds for this watch only: picked again by hand, it may be another one, and the
  page asks anew.
- **No charger and no charge is asked for**, because nothing is written that must not be cut short.
- **Stop** goes back to the file. JBM is at its menu then, and the link stays.
- **A reload** forgets the file. The page connects again, but sends nothing until there is a file and a press.
- **The end does not wait for the program.** A JanusOS in RAM has a new Bluetooth address at each start, which no browser
  can find by itself, and another program may have no Bluetooth at all. So the page says what was started and that the
  watch shows whether it runs.
- **"Check it from here" is an offer.** The user picks the watch once more, and it proves by its key that it is the one.
  If it does, the page shows what runs and lets the watch go. If it cannot, the page says that it may be another
  watch, asks for no number and keeps the key, so the next pick may be the right one. The offer goes when the key is
  too old, and is not there for a program that is neither JanusOS nor JBM.

## Security of the page

- The Content-Security-Policy allows scripts, styles, fonts and requests from the page's own address only, and no
  inline code. Trusted Types are required and none are defined, so nothing can write HTML.
- `page/dom.js` makes elements and text nodes. No text is ever taken for markup.
- Nothing is sent anywhere but to the watch. There are no cookies and no statistics. The browser keeps the model, the
  language, the device's handle and the key.
- What the watch sends is data to be shown. Its own words for a reason that the page does not know are shown
  as they are, as text.

## Looks and words

Screens are named in `page/view.js` (`SCREENS`). Every screen fits 390 pixels, both languages, light and dark.
`test/chrome/page.mjs` goes through all of them and leaves a picture of each in `out/page/`.

The texts are in `page/texts/en.js` and `zh.js` under the same names. A test fails if one is missing, unused
or has other values than its counterpart. JBM's reasons in English are translated by `lib/watch-words.js` where
known. `.github/ci.sh words` reads JBM's source in a checkout of JanusOS, and that of each release there is a tag of, and fails for
a sentence that is not there. No sentence is ever taken out: a watch keeps the JBM that says it. A reason's code always stands on the screen, for whoever is asked for help.

The Chinese font is large and is loaded only when the page is in Chinese. That is why the word 中文 in the
English page's header is in the system's font.
