#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
#
# Usage: .github/ci.sh test|page|site
#
# What each job of the workflow runs (.github/workflows/pages.yml), the same on a machine of one's
# own. test: the library, the page's flow and the tools, in node; JOBS files at once, 2 by default.
# page: the page itself in a headless Chrome at the made-up watch, then the demo of it (test/demo/), left
# out where there is no Chrome.
# site: out/site, the page with the packages of the releases, from $JANUS_RELEASE, a directory with one
# release's files or with a directory for each, or without one from where they are public.

set -euo pipefail

cd "$(dirname "$0")/.."

case ${1:-} in
test)
	node --test --test-concurrency="${JOBS:-2}" 'test/*.test.mjs' 'test/demo/*.test.mjs' ;;
page)
	if ! command -v "${CHROME:-google-chrome-stable}" > /dev/null; then
		echo "ci.sh: no Chrome here: the tests of the page and of its demo are left out"
		exit
	fi
	node test/chrome/page.mjs out/page
	node test/chrome/demo.mjs out/demo ;;
site)
	rm -rf out/release out/site
	node tools/fetch.mjs out/release ${JANUS_RELEASE:+"$JANUS_RELEASE"}
	node tools/firmware.mjs out/release
	node tools/site.mjs out/site ;;
*)
	sed -n '5s/^# //p' "$0" >&2
	exit 2 ;;
esac
