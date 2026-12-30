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
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let port = null, said = '', gone = false;
  child.stderr.on('data', (d) => { said = `${said}${d}`.slice(-2000); });
  child.once('exit', () => { gone = true; });
  child.once('error', (e) => { gone = true; said += e.message; });
  // The first start on a machine just made, as GitHub's are, took more than 10 s
  for (const end = Date.now() + 60000; !port && !gone && Date.now() < end;) {
    await sleep(100);
    try {
      port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    } catch { /* not up yet */ }
  }
  if (!port) {
    child.kill();
    throw new Error(`Chrome did not start${gone ? '' : ' within a minute'}:\n${said}`);
  }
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

  // A press where a finger or the mouse would: what lies on top there has to be it
  async tap(selector) {
    await this.strike(`() => {
      const e = document.querySelector(${JSON.stringify(selector)});
      if (!e || e.disabled) return null;
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect();
      return { e, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }`, selector);
    // Away, so that no picture has it over a button
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  }

  /*
   * One press. find, a function's text: { e, x, y }, the element and its middle in its own document, null while it is not
   * to be pressed; dx, dy, where that document begins in the window. Not before the fonts are there, with which the text
   * moves. What is around it can move it between the look and the press all the same: a press that went beside it is made
   * again, as anybody would. One that went to something else there is to press is an error, and so is one that the
   * element had, where it was, and that was no click.
   */
  async strike(find, what) {
    for (let i = 0; i < 5; i++) {
      const at = await this.until(`(() => {
        const found = (${find})();
        if (!found) return null;
        const { e, x, y, dx = 0, dy = 0 } = found, d = e.ownerDocument, top = d.elementFromPoint(x, y), was = e.getBoundingClientRect();
        if (d.fonts.status !== 'loaded' || !top || !(e.contains(top) || top.contains(e))) return null;
        window.struck?.off.abort();
        const off = new AbortController(), struck = window.struck = { off, down: null, click: null };
        struck.still = () => { const r = e.getBoundingClientRect(); return e.isConnected && Math.abs(r.x - was.x) < 1 && Math.abs(r.y - was.y) < 1; };
        for (const [type, name] of [['mousedown', 'down'], ['click', 'click']]) {
          d.addEventListener(type, ({ target: t }) => {
            const other = t.closest?.('button, a, summary, label, input, select');
            struck[name] = t === top || e.contains(t) ? 'it' : other ? other.outerHTML.slice(0, 120) : 'beside';
          }, { capture: true, once: true, signal: off.signal });
        }
        return { x: x + dx, y: y + dy };
      })()`, 10000, `${what} to be pressed`);
      for (const type of ['mousePressed', 'mouseReleased']) await this.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
      // Gone with the page, if that is what the press did
      const had = await this.js('window.struck && { down: struck.down, click: struck.click, still: struck.still() }').catch(() => null);
      if (!had || had.click === 'it') return;
      if (had.click && had.click !== 'beside') throw new Error(`${what}: the press went to ${had.click}`);
      if (had.down === 'it' && had.still) throw new Error(`${what}: pressed, but no click`);
      console.log(`    ${what} moved as it was pressed: once more`);
    }
    throw new Error(`${what}: does not stay where it is`);
  }

  close() { this.ws.close(); }
}
