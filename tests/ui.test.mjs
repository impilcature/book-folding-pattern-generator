// A stub DOM workflow test exercises event handlers without claiming live browser rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('upload, auto-fit, generate and select physical PDF settings', async () => {
  const html = fs.readFileSync(new URL('../mmf.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
  const elements = new Map();
  const noOp = () => {};
  const context = {
    clearRect: noOp,
    fillRect: noOp,
    strokeRect: noOp,
    drawImage: noOp,
    getImageData: () => image,
  };
  const element = () => ({
    listeners: {},
    children: [],
    value: '',
    valueAsNumber: NaN,
    hidden: false,
    checked: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    append(children) {
      this.children.push(children);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    getContext: () => context,
    scrollIntoView: noOp,
    click: noOp,
  });
  for (const id of ids) elements.set(id, element());
  const el = (id) => elements.get(id);
  for (const [k, v] of Object.entries({
    pages: 400,
    firstPage: 1,
    reserveFront: 10,
    reserveBack: 10,
    pageHeight: 22,
    pageWidth: 15,
    top: 1.5,
    bottom: 1.5,
    threshold: 128,
    templateWidth: 15,
  }))
    el(k).valueAsNumber = v;
  el('mode').value = 'advanced';
  el('view').value = 'grouped';
  el('paperSize').value = 'letter';
  el('linePitch').value = '8';
  const image = { width: 6, height: 5, data: new Uint8ClampedArray(6 * 5 * 4) };
  ['######', '......', '######', '......', '######'].forEach((line, y) =>
    [...line].forEach((c, x) =>
      image.data.set(c === '#' ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * 6 + x) * 4),
    ),
  );
  globalThis.document = {
    getElementById: (id) => elements.get(id),
    createElement: element,
    createDocumentFragment: element,
  };
  const memory = new Map();
  globalThis.localStorage = { getItem: (k) => memory.get(k), setItem: (k, v) => memory.set(k, v) };
  globalThis.Image = class {
    naturalWidth = 6;
    naturalHeight = 5;
    async decode() {}
  };
  globalThis.confirm = () => true;
  globalThis.window = { print: noOp };
  await import('../src/mmf.js?dom-test');
  el('file').files = [new Blob(['fake image'])];
  await el('file').listeners.change();
  assert.match(el('summary').textContent, /180 \/ 180 available leaves/);
  assert.equal(el('templatePDF').disabled, false);
  assert.equal(el('csvExport').disabled, false);
  assert.match(el('templateStatus').textContent, /9 print sheets/);
  el('linePitch').value = '12';
  el('linePitch').listeners.change();
  assert.match(el('templateStatus').textContent, /14 print sheets/);
  el('settings').listeners.input({ target: { id: 'top' } });
  assert.equal(el('templatePDF').disabled, true);
  el('settings').listeners.submit({ preventDefault: noOp });
  assert.equal(el('templatePDF').disabled, false);
  el('pageHeight').valueAsNumber = 26;
  el('settings').listeners.submit({ preventDefault: noOp });
  assert.equal(el('templatePDF').disabled, true);
  assert.match(el('templateStatus').textContent, /taller paper/);
  el('paperSize').value = 'legal';
  el('paperSize').listeners.change();
  assert.equal(el('templatePDF').disabled, false);
});
