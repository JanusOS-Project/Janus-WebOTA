// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page as plain objects, h(tag, attributes, ...children), and patch() that makes what is shown
 * the same: only what differs is touched, so that the focus, an opened fold and a running
 * animation outlive a percent. Text is always text: nothing is ever read as HTML, and styles are set one
 * by one, as the page's Content-Security-Policy allows no other.
 */
const SVG = 'http://www.w3.org/2000/svg';

/*
 * tag: 'div', 'p.lead.small' with its classes. Attributes: true for one without a value, null and
 * false for none; style is an object; data-key, what is made anew where another one stood. Children:
 * strings, numbers, objects, lists of them; null and false are left out
 */
export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const { style = null, class: more, ...rest } = attrs ?? {};
  const all = [...classes, more].filter(Boolean).join(' ');
  if (all) rest.class = all;
  return { name, attrs: rest, style, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== '').map((c) => (typeof c === 'object' ? c : String(c))) };
}

// The parts of a text (texts.js) as children
export const spans = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.br ? h('br') : p.b ? h('b', {}, spans(p.b)) : h('span.nb', {}, spans(p.nb))));

// What the user changed, theirs to keep: a fold opened, a field. data-open opens one that is there already, and
// closes it as it goes; in between it is the user's too
const OWN = ['open', 'checked'];

function make(v, svg) {
  if (typeof v === 'string') return document.createTextNode(v);
  const inside = v.name === 'svg' || (svg && v.name !== 'div');
  const e = inside ? document.createElementNS(SVG, v.name) : document.createElement(v.name);
  for (const k of OWN) if (v.attrs[k]) e[k] = true;
  update(e, v);
  return e;
}

function update(e, v) {
  for (const { name } of [...e.attributes]) {
    if (name !== 'style' && !OWN.includes(name) && (v.attrs[name] === undefined || v.attrs[name] === null || v.attrs[name] === false)) {
      e.removeAttribute(name);
      if (name === 'data-open') e.open = false;
    }
  }
  for (const [k, x] of Object.entries(v.attrs)) {
    if (OWN.includes(k) || x === null || x === undefined || x === false) continue;
    const s = x === true ? '' : String(x);
    if (e.getAttribute(k) !== s) {
      e.setAttribute(k, s);
      if (k === 'data-open') e.open = true;
    }
  }
  const s = JSON.stringify(v.style);
  if (e.styled !== s) {
    e.styled = s;
    e.style.cssText = '';
    for (const [k, x] of Object.entries(v.style ?? {})) e.style.setProperty(k, x);
  }
  patch(e, v.children);
  // Which of its options, once they are there: the flow's word, which has the user's by now
  if (v.name === 'select' && e.value !== v.attrs.value) e.value = v.attrs.value;
}

const same = (e, v) => (typeof v === 'string' ? e.nodeType === 3 : e.nodeType === 1 && e.localName === v.name && e.getAttribute('data-key') === (v.attrs['data-key'] ?? null));

// The children of e made the ones of the list
export function patch(e, children) {
  const svg = e.namespaceURI === SVG;
  children.forEach((v, i) => {
    const c = e.childNodes[i];
    if (!c) e.append(make(v, svg));
    else if (!same(c, v)) c.replaceWith(make(v, svg));
    else if (typeof v === 'string') { if (c.data !== v) c.data = v; } else update(c, v);
  });
  while (e.childNodes.length > children.length) e.lastChild.remove();
}
