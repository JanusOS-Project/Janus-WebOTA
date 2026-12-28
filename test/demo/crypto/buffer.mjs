// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * node's Buffer where the made-up watch looks for it. Imported before it.
 */
import { Buffer } from './node.mjs';

globalThis.Buffer ??= Buffer;
