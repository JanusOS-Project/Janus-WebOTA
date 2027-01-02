#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
#
# Usage: .github/act.sh RELEASE [WORK] [act's options]
#
# Runs the workflow's jobs Tests and Site on this machine with act (https://nektosact.com) and docker,
# in containers of Ubuntu 24.04 as GitHub's, for the tree as it is. Nothing is given out, and the life of
# a watch is not tried: those jobs are not run. RELEASE is a directory with the files of a release, as
# JanusOS's out/release/dist, or with a directory for each of several, in place of the public ones. WORK, out/act by default, keeps what is
# fetched from one run to the next.
# CPUS, 4 by default as GitHub's machines have, are for each job.

set -euo pipefail

tree=$(cd "$(dirname "$0")/.." && pwd)
release=$(cd "${1:?usage: act.sh RELEASE [WORK] [act options]}" && pwd)
shift
work=$tree/out/act
if [[ -n ${1:-} && $1 != -* ]]; then
	work=$1
	shift
fi
mkdir -p "$work"
work=$(cd "$work" && pwd)

# act does not know the queue, and stops at what it does not know. For one run it is nothing
sed '/^  queue: max$/d' "$tree/.github/workflows/pages.yml" > "$work/pages.yml"

# As by hand, which makes the site of whatever branch this is. A network of its own, no way to the machine's docker, and no image pulled in passing
exec act workflow_dispatch -C "$tree" -W "$work/pages.yml" -j site \
	-P ubuntu-24.04=ghcr.io/catthehacker/ubuntu:act-24.04 --pull=false --rm \
	--network bridge --container-daemon-socket - \
	--container-options "--cpus ${CPUS:-4} -v $release:/release:ro,z" --env JANUS_RELEASE=/release \
	--use-new-action-cache --action-cache-path "$work/actions" \
	--cache-server-path "$work/cache" "$@"
