// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The browser's own windows, imitated over the page: the chooser of a Bluetooth device, the picker of a file to
 * save and that of a file to open. One press goes on: what there is to be picked is picked already, and a file to
 * open by the press on it.
 */
import { h, patch } from '../../page/dom.js';
import { ICONS } from '../../page/draw.js';

const button = (kind, answer, text, off = false) => h(`button.${kind}`, { type: 'button', 'data-answer': answer, disabled: off }, text);

const KINDS = {
  chooser: (t, names) => [h('h2', {}, t('chooser', { host: location.hostname })),
    h('div.list', {}, names.map((n) => h('button.row', { type: 'button', 'data-answer': 'yes' }, ICONS.watch, h('span', {}, n))), !names.length && h('p.none', {}, t('chooser.none'))),
    h('div.end', {}, h('span', {}, t('chooser.scan')), button('no', 'no', t('cancel')), button('yes', 'yes', t('chooser.pair'), !names.length))],
  save: (t, [name]) => [h('h2', {}, t('save')), h('p.file', {}, name), h('p', {}, t('save.what')), h('div.end', {}, h('span'), button('no', 'no', t('cancel')), button('yes', 'yes', t('save.yes')))],
  // files: [name in the demo, name of the file]
  pick: (t, files) => [h('h2', {}, t('pick')),
    h('div.list', {}, files.map(([key, name]) => h('button.row.file-row', { type: 'button', 'data-answer': key }, ICONS.disk, h('span', {}, name, h('small', {}, t(`file.${key}`)))))),
    h('div.end', {}, h('span', {}, t('pick.what')), button('no', 'no', t('cancel')))],
};

export class Dialogs {
  // place: the element over the page
  constructor(place) {
    Object.assign(this, { place, open: null });
    place.addEventListener('click', (e) => {
      const { answer } = e.target.closest('[data-answer]')?.dataset ?? {};
      if (answer) this.close(answer === 'no' ? null : answer);
      // Beside the window, as beside the browser's own: it goes, nothing picked
      else if (e.target === place) this.close();
    });
    place.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
  }

  // A window of a kind; names() what is in it now. A promise of what was picked: 'yes', or which file; null for nothing
  ask(kind, names) {
    this.close();
    return new Promise((answered) => { this.open = { kind, names, answered, shown: false }; });
  }

  close(answer = null) {
    const { open } = this;
    this.open = null;
    this.place.hidden = true;
    open?.answered(answer);
  }

  draw(t) {
    const { open, place } = this;
    if (!open) return;
    place.hidden = false;
    patch(place, [h('div.window', { role: 'dialog', 'aria-label': t(open.kind, { host: location.hostname }), 'data-key': open.kind }, KINDS[open.kind](t, open.names()), h('small', {}, t('imitated')))]);
    if (!open.shown) (place.querySelector('.yes') ?? place.querySelector('.row')).focus();
    open.shown = true;
  }
}
