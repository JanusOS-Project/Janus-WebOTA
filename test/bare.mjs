// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The library's modules in a world with the language and nothing else, as the Android app's engine
 * is: no timers, no TextDecoder, no DOM, no node. Needs node --experimental-vm-modules, so
 * bare.test.mjs runs it as a program of its own: run by itself, it installs the package of the
 * recording "good" and says whether each byte sent was the recording's.
 */
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export const LIB = new URL('../lib/', import.meta.url);

// Every module of lib/, by its name without .js, evaluated in one empty context
export async function bareLibrary() {
  const context = vm.createContext(vm.constants.DONT_CONTEXTIFY);
  // V8 itself puts this one into every context
  vm.runInContext('delete globalThis.console', context);
  const modules = {};
  const load = (name) => (modules[name] ??= new vm.SourceTextModule(readFileSync(new URL(name, LIB), 'utf8'), { context, identifier: name }));
  const link = (spec, from) => {
    if (!spec.startsWith('./')) throw new Error(`${from.identifier} imports ${spec}`);
    return load(spec.slice(2));
  };
  for (const f of readdirSync(LIB)) {
    const m = load(f);
    if (m.status === 'unlinked') await m.link(link);
    await m.evaluate();
  }
  return Object.fromEntries(Object.entries(modules).map(([f, m]) => [f.replace(/\.js$/, ''), m.namespace]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { ModelLink } = await import('./model.mjs');
  const { packageOf, recording } = await import('./scenarios.mjs');
  const lib = await bareLibrary();
  const l = new ModelLink(244);
  await new lib.sender.DfuSender(l).install(packageOf('good'));
  const same = Buffer.compare(Buffer.from(l.recording()), Buffer.from(recording('good'))) === 0;
  console.log(same ? 'the same bytes' : 'other bytes');
}
