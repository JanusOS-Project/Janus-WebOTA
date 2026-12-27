// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page's texts, a file for each language (texts/), and how they are written: {name} is a value
 * put in, **text** stands out, [[text]] stays on one line, and a line break is one.
 */
import en from './texts/en.js';
import zh from './texts/zh.js';

export const LANGUAGES = { zh: { tag: 'zh-CN', name: '中文' }, en: { tag: 'en', name: 'English' } };

const TEXTS = { en, zh };

// The language to begin with: what was picked before, or the browser's first that there is one of
export function firstLanguage(kept, wanted = []) {
  if (Object.hasOwn(LANGUAGES, kept ?? '')) return kept;
  for (const w of wanted) for (const l of Object.keys(LANGUAGES)) if (w.toLowerCase().split('-')[0] === l) return l;
  return 'en';
}

/*
 * t(name, values) of a language: the text as parts, strings and { b, nb } of parts, a line break as
 * { br: true }; t.plain() is the same without them, for an attribute. A name there is none of is an
 * error, not a blank
 */
export function texts(lang) {
  const all = TEXTS[lang];
  const raw = (name, values = {}) => {
    if (!Object.hasOwn(all, name)) throw new Error(`no text ${name} in ${lang}`);
    return all[name].replace(/\{(\w+)\}/g, (_, k) => {
      if (values[k] === undefined) throw new Error(`the text ${name} needs ${k}`);
      return values[k];
    });
  };
  const t = (name, values) => parts(raw(name, values));
  t.plain = (name, values) => raw(name, values).replace(/\*\*|\[\[|\]\]/g, '').replace(/\n/g, ' ');
  t.has = (name) => Object.hasOwn(all, name);
  t.lang = lang;
  return t;
}

function parts(s) {
  const out = [];
  for (const m of s.matchAll(/\*\*(.+?)\*\*|\[\[(.+?)\]\]|(\n)|((?:(?!\*\*|\[\[|\n)[^])+)/g)) {
    if (m[1] !== undefined) out.push({ b: parts(m[1]) });
    else if (m[2] !== undefined) out.push({ nb: parts(m[2]) });
    else if (m[3]) out.push({ br: true });
    else out.push(m[4]);
  }
  return out;
}
