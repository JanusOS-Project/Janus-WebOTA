#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
#
# Usage: .github/ci.sh test|page|demo [PART] | words | site | passed | changed
#
# What each job of the workflow runs (.github/workflows/pages.yml), the same on a machine of one's
# own. test: the library, the page's flow and the tools, in node; JOBS files at once, 2 by default.
# page: the page itself in a headless Chrome at the made-up watch. demo: the demo of it (test/demo/), in Chrome
# too. Both are left out where there is no Chrome.
# PART, as 2/4: the second of four parts of it, each for a machine of its own; all of it without.
# words: each sentence of JBM against the page's table of them, from the checkout of JanusOS in $JANUS_OS, with its
# tags for the releases. No job here is for it alone: JanusOS's e2e.yml runs it, before the cases of quick.
# site: out/site, the page with the packages of the releases, from $JANUS_RELEASE, a directory with one
# release's files or with a directory for each, or without one from where they are public.
# passed, changed: what the run once an hour asks, of which commit the site is to be made and whether there is
# something new for it (tools/look.mjs).

set -euo pipefail

cd "$(dirname "$0")/.."

export PART=${2:-1/1}
if [[ ! $PART =~ ^([1-9][0-9]*)/([1-9][0-9]*)$ ]] || ((BASH_REMATCH[1] > BASH_REMATCH[2])); then
	echo "ci.sh: $PART is no part, as 2/4 is" >&2
	exit 2
fi
at=${BASH_REMATCH[1]} of=${BASH_REMATCH[2]}

case ${1:-} in
test)
	# The longest one is in each part, and divides itself (test/part.mjs)
	files=(test/flow-faults.test.mjs)
	n=0
	for f in test/*.test.mjs test/demo/*.test.mjs; do
		[[ $f != "${files[0]}" ]] || continue
		if ((n % of == at - 1)); then files+=("$f"); fi
		n=$((n + 1))
	done
	node --test --test-concurrency="${JOBS:-2}" "${files[@]}" ;;
page | demo)
	if ! command -v "${CHROME:-google-chrome-stable}" > /dev/null; then
		echo "ci.sh: no Chrome here: the test of the $1 is left out"
		exit
	fi
	node "test/chrome/$1.mjs" "out/$1" ;;
words)
	: "${JANUS_OS:?is not set: a checkout of JanusOS}"
	export JANUS_OS
	node --test test/jbm-words.test.mjs ;;
site)
	rm -rf out/release out/site
	node tools/fetch.mjs out/release ${JANUS_RELEASE:+"$JANUS_RELEASE"}
	node tools/firmware.mjs out/release
	node tools/site.mjs out/site ;;
passed | changed)
	node tools/look.mjs "$1" ;;
*)
	sed -n '5s/^# //p' "$0" >&2
	exit 2 ;;
esac
