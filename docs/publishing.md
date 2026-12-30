# Publishing the page

The [workflow](../.github/workflows/pages.yml) tests every push and pull request. On `main` it also builds the site with
the packages of the public releases and gives it out on GitHub Pages. It does so once a day as well. The steps are in
`.github/ci.sh`, which runs on any machine.

The tests are divided into parts that run at the same time, and the site is given out only if all of them pass. A push that
changes nothing but documents (`*.md`, `docs/`) starts no run, as nothing of them is on the page.

## Set up once

1. Check the addresses in `page/links.js`. The page links to them, and `tools/fetch.mjs` takes the releases from
   `FIRMWARE`.
2. In the repository's settings, under **Pages**, set **Source** to **GitHub Actions**.
3. Under **Environments**, `github-pages`, allow `main` only.
4. Under **Actions**, **General**, set the workflow permissions to read only. The workflow asks for what its last job
   needs. There are no secrets. The run's own token goes to GitHub's API with the requests for the list of releases, which
   raises their limit, and nowhere else.

The page is at `<address>/page/`. The address itself leads there.

GitHub Pages cannot send headers of its own, so the Content-Security-Policy is in `page/index.html`. A host that
can should also send `frame-ancestors 'none'`, which has no effect there.

## A new release of JanusOS

Nothing has to be changed here. The next daily run finds the release. To have it at once, open the workflow **Pages** under
**Actions** and press **Run workflow**. GitHub stops the daily run after 60 days without a commit in this repository and
sends a mail about it; it is turned on again on the same page.

The site gets the 20 newest public releases by number. Each says what it is in its `release.json`, which JanusOS's own
release makes:

```json
{ "format": 1, "version": "0.0.1", "date": "2026-12-30", "watches": ["hk10promaxplus"],
  "changes": { "en": ["What is new, a short line each"], "zh": ["新内容，每条一短行"] } }
```

- **Left out**, with a line in the log: a release without a `release.json`, and one for no watch that this page knows.
- **The job stops**, and the page that is out stays as it is: a file is missing or does not match `SHA256SUMS`, the
  version is not the tag's, the two languages have not the same number of lines, or a package is another program,
  another version or for another watch than its name says. It also stops if no release is left.
- **A pre-release** at GitHub is listed as one. The page does not offer it by itself as long as there is another release for
  the watch.

To take a bad release off the page, make it a draft or a pre-release at GitHub and run the workflow.

## Run it here

Make a site from a directory with a release's files, or with a directory for each release, and look at it. Nothing is
fetched then. An empty file `pre-release` beside a release's own makes it one that is still to be tried.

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

`tools/firmware.mjs DIR` lists the packages of a build whose `release.json` has the build's own version, as
`0.0.1-1a2b3c4`. Every program in them must have it too. Then `node tools/serve.mjs` serves this directory with them.

## Pinned actions

Each action is pinned to a commit with its version beside it. To update one, look the commit up at the
action's own repository, change both, and run `act.sh`.
