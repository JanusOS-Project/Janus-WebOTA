# Publishing the page

The [workflow](../.github/workflows/pages.yml) tests every pull request and every push to `main` and to `dev/**`. On
`main` it also builds the site with the packages of the public releases and gives it out on GitHub Pages. [Once an
hour](#once-an-hour) it looks for a new release. The steps are in `.github/ci.sh`, which runs on any machine.

The tests are divided into parts that run at the same time, and the site is given out only if all of them pass. A push that
changes nothing but documents (`*.md`, `docs/`) starts no run, as nothing of them is on the page.

A branch `dev/...` is for work that is to be tried at GitHub before it is on `main`. A push to it runs the tests and the life
of a watch, and nothing else: no site is made, nothing is given out, and the run once an hour does not go by it.

## The life of a watch

The job `The life of a watch` has `lib/` install and update the real JBM and JanusOS in QEMU, one case of each kind.
Before that it checks that the page knows each sentence of JBM (`.github/ci.sh words`): without that command it fails.
The workflow for it is JanusOS's own, `e2e.yml`, and it takes the `main` of JanusOS. It runs for every push and pull
request that the tests run for, whatever was changed. It may take up to an hour, and the next run for `main` waits for
it.

- **A change that needs another branch of JanusOS**: press **Run workflow** for the branch here and type in the one there.
  A run for `main` takes JanusOS's `main` all the same, as it counts [for the site](#once-an-hour).
- **When it fails, the run fails, but the page does not wait for it.** If the tests passed, the commit is given out with its own
  push, and again with each push and each run by hand after it, until it is mended. The run once an hour does not count such
  a run: it never puts the commit on the page, and with the next release it puts the last one back for which all went well.
  Without a release it changes nothing, and the commit stays.

## Set up once

1. Check the addresses in `page/links.js`. The page links to them, `tools/fetch.mjs` takes the releases from `FIRMWARE` and
   the newest phone app from `APP`, and `tools/look.mjs` works out from `SOURCE` where the page is out.
2. In the repository's settings, under **Pages**, set **Source** to **GitHub Actions**.
3. Under **Environments**, `github-pages`, allow `main` only.
4. Under **Actions**, **General**, set the workflow permissions to read only. Two jobs ask for more: the look once an hour
   reads which runs went well, and the last job gives the page out. There are no secrets. The run's own token goes to
   GitHub's API with the requests for the lists of releases and of runs, which raises their limit, and nowhere else.

The page is at `<address>/page/`. The address itself leads there.

GitHub Pages cannot send headers of its own, so the Content-Security-Policy is in `page/index.html`. A host that
can should also send `frame-ancestors 'none'`, which has no effect there.

## A new release of JanusOS

Nothing has to be changed here. The next look, within about an hour, finds the release and puts it on the page. To have it
at once, open the workflow **Pages** under **Actions** and press **Run workflow**, which also runs all tests.

JBM and JanusOS are released each by itself. The tag says which it is, and the release says the rest in its `about.json`,
which JanusOS's own release makes:

| Tag | What | Its file | On the site |
| --- | --- | --- | --- |
| `jbm-v0.0.2` | JBM | `about.json` | `firmware/jbm-0.0.2/` |
| `janusos-v0.0.2` | JanusOS | `about.json` | `firmware/janusos-0.0.2/` |
| `v0.0.1` | both in one, as only 0.0.1 was | `release.json` | `firmware/0.0.1/` |

```json
{ "format": 2, "program": "janusos", "version": "0.0.2", "date": "2027-01-02", "watches": ["hk10promaxplus"],
  "needs": { "jbm": "0.0.1" },
  "changes": { "en": ["What is new, a short line each"], "zh": ["新内容，每条一短行"] } }
```

`needs` is the lowest JBM that this JanusOS may go through. JanusOS always has it, JBM never. The `release.json` of 0.0.1 is
of format 1, without `program` and `needs`. A key that is not known here changes nothing.

The site gets the 20 newest public releases of each program by number, and 0.0.1 for ever: `firmware/releases.json`, which
pages from before 0.0.2 read, has nothing else in it ([the lists](design.md#which-release)). It also gets the number of the
newest phone app, which the releases of Janus-App have.

- **Left out**, with a warning on the run's page: a release with another tag, without the file that belongs to its tag,
  with an `about.json` of a later format, or for no watch that this page knows.
- **The job stops**, and the page that is out stays as it is: a file is missing or does not match `SHA256SUMS`, the
  program or the version is not the tag's, `needs` is missing or is there for JBM, the two languages have not the same
  number of lines, a package is another program, another version or for another watch than its name says, or a program has
  two releases of one version. It also stops if no release is left, and if GitHub does not answer.
- **A pre-release** at GitHub is listed as one. The page does not offer it by itself as long as there is another release for
  the watch.

To take a bad release off the page, make it a draft or a pre-release at GitHub. The next look does the rest.

## The first release for a watch

Nothing has to be changed here for that either, if the page knows the watch (`WATCHES` in `lib/watches.js`). Its key is in
`watches` of the releases then, and its packages are among their files. An install takes both programs: as long as the list has
only one of them for the watch, the page says that there is no JanusOS for it yet.

The HK10 ULTRA3 (`hk10ultra3`) is such a watch: the page knows it, and nothing is released for it.

- **The page may be out first.** Without a release it installs nothing on an ULTRA3, and its owner loses nothing: [as "Another
  model"](design.md#a-watch-the-page-does-not-know) the watch can still be backed up, run a program from RAM, and go back.
- **Its JBM is not the one of the two Pro Max** ([why](design.md#two-boot-managers)). A release of JBM has a package of its own
  for it, built for it. The tools check that a package says it is for the ULTRA3. They cannot see whether the program
  in it is.
- **With the release** the page offers the install, and "Another model" is closed to an ULTRA3. Whoever has the JBM of the Pro Max on
  one is told to put the original system back first.
- **A page from before it knew the ULTRA3**, still open somewhere or in an older phone app, passes over the key in the
  list. It takes the watch for another model, as ever.

## Once an hour

The job `Look for a new release` answers two questions. No other job runs if there is nothing new.

- **Is there something new?** It works out the list (`index.json`) that the public releases would give and compares it with
  the one that is out. That covers the tags, the pre-release marks, what each release says of itself, the size and the sum
  of each package, and the newest phone app. It takes the sums from `SHA256SUMS` and fetches no package. If the list that
  is out cannot be read, the site is built. A release whose `NOTICE` alone was changed is not noticed: run the workflow by
  hand then.
- **Of which commit is the site made?** Such a run does not test anything, so it does not take the newest commit. It asks
  GitHub for the last run of a push to `main`, or of one started by hand there, that succeeded, and takes the commit of
  that run: all its tests and `The life of a watch` passed, and it was given out. A commit for which one of them failed
  never gets out this way, however many hours pass, and a commit that changes only documents does not matter. The runs
  once an hour do not count themselves.

All runs for `main` wait for each other in one queue (`queue: max`). So nothing is given out while a push is being tested, and
a push that waits is not thrown out by the look that comes after it, as GitHub does without the queue.

If a release is not in order, the run fails every hour, and the page stays as it is, until the release is mended or made a
draft. GitHub sends a mail about failed runs. It stops the hourly runs after 60 days without a commit in this repository
and sends a mail about that too; turn them on again on the workflow's page.

To ask the same questions on any machine, run `.github/ci.sh passed` and `.github/ci.sh changed`.

## Run it here

Make a site from a directory with a release's files, or with a directory for each release, and look at it. Nothing is
fetched then. An empty file `pre-release` beside a release's own makes it one that is still to be tried. A file `app.json` in
the directory, as `{ "version": "0.0.3", "date": "2027-01-04", "url": "https://..." }`, is the newest phone app; without it the
site says nothing of the app.

```sh
JANUS_RELEASE=/path/to/release .github/ci.sh site
node tools/serve.mjs 8080 out/site
```

Open <http://localhost:8080/>. Web Bluetooth works on `localhost` and on HTTPS addresses only.

The jobs `Tests` and `Site` also run in containers like GitHub's, with [act](https://nektosact.com) and Docker:

```sh
.github/act.sh /path/to/release
```

## Test files that are not a release

`tools/firmware.mjs DIR` lists the packages of a build whose `about.json` has the build's own version, as
`0.0.2-1a2b3c4`. Every program in them must have it too. Then `node tools/serve.mjs` serves this directory with them.

## Pinned actions

Each action is pinned to a commit with its version beside it. To update one, look the commit up at the
action's own repository, change both, and run `act.sh`.

JanusOS's `e2e.yml` is pinned in the same way, to a commit that is on JanusOS's `main` at GitHub. The cases and the tools are
those of the JanusOS that is tried, so this changes only with `e2e.yml` itself.
