<p align="center">
  <img src="docs/images/icon.png" width="108" alt="">
</p>

<h1 align="center">Janus-WebOTA</h1>

<p align="center">
  The web page that installs, updates and repairs
  <a href="https://github.com/JanusOS-Project/JanusOS">JanusOS</a> on a smartwatch, over Bluetooth.
</p>

<p align="center">
  <a href="https://github.com/JanusOS-Project/Janus-WebOTA/actions/workflows/pages.yml"><img src="https://github.com/JanusOS-Project/Janus-WebOTA/actions/workflows/pages.yml/badge.svg?branch=main" alt="Pages"></a>
  <a href="https://github.com/JanusOS-Project/JanusOS/releases/latest"><img src="https://img.shields.io/github/v/release/JanusOS-Project/JanusOS?label=JanusOS" alt="Latest release of JanusOS"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-blue" alt="License: GPL-3.0-only"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://janusos-project.github.io/Janus-WebOTA/"><b>Open the page</b></a> ·
  <a href="#try-it-without-a-watch">Try it without a watch</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="https://github.com/JanusOS-Project/JanusOS/blob/main/docs/known-issues.md">Known issues</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/page-en-dark.png">
    <img src="docs/images/page-en-light.png" width="880" alt="The page during a first install: its steps on the left, a six digit number in the middle, and on the right the watch, which shows the same number and asks whether to allow the connection">
  </picture>
</p>

You open the page in Chrome or Edge, pick your watch, and follow the steps. Nothing has to be installed on the computer or
the phone, and the watch stays closed.

> [!WARNING]
> **There is no way back to the watch's own firmware without opening the watch.** The first install erases that firmware
> and its data. Read [what to know before](#before-you-install).

## Features

- **First install, update and repair** in one place. Whether a watch with JanusOS needs an update or a repair, the page
  finds out by itself.
- **Nobody connects without you.** The page and the watch show the same six digits, and everything after your yes is
  [encrypted](docs/design.md#the-number).
- **Goes on after a break.** If the connection is lost, the page connects again and sends the package from its start.
- **Careful before each write.** Nothing is written while something about the watch or the package is
  [not known for sure](docs/design.md#nothing-is-written-while-something-is-unknown).
- **A backup first**, if you want one, saved on your own computer or phone.
- **Private.** What is read from the watch stays in your browser. There is no account, and nothing is collected.
- **Made to be read.** Plain HTML, CSS and JavaScript, with no dependencies and no build step.
- **English and Chinese**, on a computer and on a phone, light and dark.

## Watches

| Watch | State |
| --- | --- |
| HK10 Pro Max+ | **Supported** |
| HK10 Pro Max | The page knows it, but JanusOS has no release for it yet |
| HK10 ULTRA3 | The page knows it, but JanusOS has no release for it yet. Until then the page can [back its system up](docs/design.md#a-watch-the-page-does-not-know) |
| Another watch with an SF32LB52 chip | No JanusOS yet. The page can [back its system up](docs/design.md#a-watch-the-page-does-not-know), which is where support for a watch begins |

The Bluetooth name of the watch tells which HK10 it is: the Pro Max+ has a plus sign at its end.

## Install JanusOS

You need the watch, its charger, and Chrome or Edge on a computer or an Android phone. Browsers on an iPhone or an iPad
have no Web Bluetooth.

1. Put the watch on its charger, with at least 50% battery, and disconnect it from your phone.
2. Open **[janusos-project.github.io/Janus-WebOTA](https://janusos-project.github.io/Janus-WebOTA/)** and follow the
   steps. It takes about 10 minutes without a backup.
3. When both show a number, allow the connection on the watch only if the numbers are the same.

To update later, open the same page. It shows what is new in JanusOS and in the watch's boot manager (Janus Boot Manager),
and updates both with one press. If JanusOS does not start, hold the crown and the lower key to open the boot manager on
the watch, and choose **Update or repair** on the page.

### Before you install

- **A backup can only be put back by wire**, with the watch open. It takes more than half an hour to make.
- **Leave the watch on its charger and the page open** until it is done.
- **JanusOS is young** and does less than the firmware it replaces. Its
  [known issues](https://github.com/JanusOS-Project/JanusOS/blob/main/docs/known-issues.md) say what is missing.
- **There is no warranty.** You do this at your own risk.

On a watch that JanusOS does not support, nothing is erased: after the backup you decide whether its own system goes back.

## Try it without a watch

The demo is the same page at a made-up watch, with a panel beside it that can lose the connection, empty the battery and
more:

```sh
git clone https://github.com/JanusOS-Project/Janus-WebOTA.git
cd Janus-WebOTA
python3 -m http.server 8000
```

Then open <http://localhost:8000/test/demo/>.

To run the real page on your own computer, with the public releases of JanusOS, you need Node 26 or newer:

```sh
.github/ci.sh site                  # fetches the releases and puts the site together
node tools/serve.mjs 8080 out/site
```

Then open <http://localhost:8080/>.

## How it works

The watch runs one of two programs: **JanusOS**, or its boot manager, **Janus Boot Manager** (JBM). On a first install the
page sends JBM first. From then on JBM takes each JanusOS in, checks it and starts it. That is why a watch can be repaired
even if JanusOS does not start.

- **The library knows the watch, the page knows the user.** [`lib/`](lib/) speaks the protocol and keeps the rules. It
  uses nothing of the browser, so [Janus-App](https://github.com/JanusOS-Project/Janus-App) runs the same files.
- **One flow decides which screen comes next**, and the screens only show it.
- **The page talks to its own address only.** The firmware lies beside it, and each package is held against its SHA-256
  before it is sent.
- **Every message can fail.** The [tests](AGENTS.md#test) break the connection at each of them and look at what the
  watch is left with.

| Directory | What is in it |
| --- | --- |
| [`lib/`](lib/) | The protocol, the encrypted session, the order of an install and the rules |
| [`page/`](page/) | The page: its flow, its screens and its texts in two languages |
| [`tools/`](tools/) | Fetching the releases, checking them and putting the site together |
| [`test/`](test/) | The made-up watch, the tests and the [demo](test/demo/) |
| [`docs/`](docs/) | Why it is the way it is |

## Documentation

| You want to | Read |
| --- | --- |
| Know how the page works, and why | [How the page works](docs/design.md) |
| Install JanusOS from an app of your own | [Using the library](docs/library.md) |
| Give the page out yourself | [Publishing the page](docs/publishing.md) |
| Change something | [Working on the page](AGENTS.md) |

## Contributing

Bug reports, translations, code and news of other watches are welcome.

- Say what happened in an [issue](https://github.com/JanusOS-Project/Janus-WebOTA/issues), with the code that the page
  shows and the version at its foot.
- Do you have another watch with an SF32LB52 chip? Back its system up with the page. At the end the page has a text to
  begin an issue with. Never attach the backup itself: it holds personal data.
- Before a pull request, read the [rules](AGENTS.md) and run the tests:

  ```sh
  .github/ci.sh test    # the library, the flow and the tools
  .github/ci.sh page    # every screen, in a headless Chrome
  .github/ci.sh demo    # the demo, in Chrome too
  ```

- Sign off your commits with `git commit -s`.

## The Janus projects

| Project | What it is |
| --- | --- |
| [JanusOS](https://github.com/JanusOS-Project/JanusOS) | The system of the watch, and its boot manager |
| [Janus-App](https://github.com/JanusOS-Project/Janus-App) | The Android app |
| **Janus-WebOTA** | The web page that installs, updates and repairs a watch |

## License

Janus-WebOTA is free software under the [GPL-3.0-only](LICENSE). The fonts in [`page/fonts/`](page/fonts/) keep their own
licenses, which lie beside them.
