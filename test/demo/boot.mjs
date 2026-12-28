// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The first module of the demo's page, before the page's own: the browser it is to find is the demo's around
 * it (demo.mjs). Opened by itself, without one, it goes there.
 */
if (parent.demo) parent.demo.furnish(window);
else location.replace(new URL('.', import.meta.url));
