// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * In place of JanusOS's power diary, which app.js imports and no install touches: a release of
 * JanusOS keeps none. Nothing asks for it here.
 */
export const TABLES = [];
export const askUsage = async () => null;
export const readUsage = async () => { throw new Error('no power diary here'); };
export const toCsv = () => '';
