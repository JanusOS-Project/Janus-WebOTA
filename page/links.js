// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Where the projects are, in one place: the page links there, and tools/fetch.mjs takes the releases
 * from FIRMWARE.
 */
const HOST = 'https://github.com/JanusOS-Project';

export const FIRMWARE = `${HOST}/JanusOS`;
export const APP = `${HOST}/Janus-App`;
export const SOURCE = `${HOST}/Janus-WebOTA`;

// A new issue at the firmware's project, for a watch it does not know
export const ISSUE = `${FIRMWARE}/issues/new`;

// The newest phone app, to be downloaded
export const APP_RELEASE = `${APP}/releases/latest`;
