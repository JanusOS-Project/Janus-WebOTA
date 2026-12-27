# Publishing the page

The [workflow](../.github/workflows/pages.yml) tests every push and pull request. On `main` it also builds the site with
the packages of the public release and gives it out on GitHub Pages. The steps are in `.github/ci.sh`, which runs
on any machine.

## Set up once

1. Check the addresses in `page/links.js`. The page links to them, and `tools/fetch.mjs` takes the release from
   `FIRMWARE`.
2. In the repository's settings, under **Pages**, set **Source** to **GitHub Actions**.
3. Under **Environments**, `github-pages`, allow `main` only.
4. Under **Actions**, **General**, set the workflow permissions to read only. The workflow asks for what its last job
   needs. There are no secrets.

The page is at `<address>/page/`. The address itself leads there.

GitHub Pages cannot send headers of its own, so the Content-Security-Policy is in `page/index.html`. A host that
can should also send `frame-ancestors 'none'`, which has no effect there.

## A new release of JanusOS

1. Wait until the release is public with its `SHA256SUMS`.
2. Edit `release.json`: the version, the date, the watches it is for and what is new, with the same number of
   lines in both languages. Keep a line short; the page shows all of them.
3. Push it to `main`. The site job stops if a file is missing, does not match its sum, or is another program,
   another version or for another watch than its name says. The page that is out stays as it is then.

## Run it here

Make a site from a directory with a release's files, and look at it:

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

`tools/firmware.mjs DIR --version 0.0.1-1a2b3c4` lists the packages of a build. Every program in them must have that
version. Then `node tools/serve.mjs` serves this directory with them.

## Pinned actions

Each action is pinned to a commit with its version beside it. To update one, look the commit up at the
action's own repository, change both, and run `act.sh`.
