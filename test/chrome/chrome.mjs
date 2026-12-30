// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A headless Chrome with a profile of its own, and as much of the DevTools protocol as the page's
 * test needs, over node's own WebSocket.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startChrome(profile) {
  const child = spawn(process.env.CHROME ?? 'google-chrome-stable', ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    try {
      port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    } catch { /* not up yet */ }
  }
  if (!port) throw new Error('Chrome did not start');
  return { port, stop: () => new Promise((r) => { child.once('exit', r); child.kill(); }) };
}

export class Page {
  static async open(port) {
    const p = new Page();
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    p.ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((yes, no) => { p.ws.onopen = yes; p.ws.onerror = no; });
    p.count = 0;
    p.waits = new Map();
    p.handlers = [];
    p.ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (!m.id) return p.handlers.forEach((h) => h(m.method, m.params));
      const w = p.waits.get(m.id);
      p.waits.delete(m.id);
      if (m.error) w.no(new Error(`${w.method}: ${m.error.message}`));
      else w.yes(m.result);
    };
    // Chrome may close the connection before it answers, as to Page.close: nothing answers then any more
    p.ws.onclose = () => {
      for (const w of p.waits.values()) w.no(new Error(`${w.method}: the connection was closed`));
      p.waits.clear();
    };
    return p;
  }

  on(handler) { this.handlers.push(handler); }

  send(method, params = {}) {
    return new Promise((yes, no) => {
      if (this.ws.readyState !== WebSocket.OPEN) return no(new Error(`${method}: the connection was closed`));
      const id = ++this.count;
      this.waits.set(id, { yes, no, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async js(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  // Until the expression is true, at most ms
  async until(expression, ms, what = expression) {
    for (const end = Date.now() + ms; ;) {
      const v = await this.js(expression).catch(() => null);
      if (v) return v;
      if (Date.now() > end) throw new Error(`${what}: not in ${ms} ms`);
      await sleep(30);
    }
  }

  // A press where a finger or the mouse would: what lies on top there has to be it. Not before the fonts are there,
  // with which the text and all that is below it move
  async tap(selector) {
    const at = await this.until(`(() => {
      const e = document.querySelector(${JSON.stringify(selector)});
      if (!e || e.disabled) return null;
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return document.fonts.status === 'loaded' && top && (e.contains(top) || top.contains(e)) ? { x, y } : null;
    })()`, 10000, `${selector} to be pressed`);
    for (const type of ['mousePressed', 'mouseReleased']) await this.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    // Away, so that no picture has it over a button
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  }

  close() { this.ws.close(); }
}
