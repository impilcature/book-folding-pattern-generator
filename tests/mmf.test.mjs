import assert from 'node:assert/strict';
import test from 'node:test';
import { generateMMF, printableLayout, makeTemplatePDF } from '../src/mmf.js';
const cfg = {
  pages: 12,
  firstPage: 1,
  reserveFront: 1,
  reserveBack: 1,
  pageHeight: 22,
  pageWidth: 15,
  top: 1,
  bottom: 1,
  threshold: 128,
  invert: false,
  mode: 'strict',
};
function image(lines) {
  const height = lines.length,
    width = lines[0].length,
    data = new Uint8ClampedArray(width * height * 4);
  lines.forEach((line, y) =>
    [...line].forEach((v, x) => {
      const i = (y * width + x) * 4;
      data.set(v === '#' ? [0, 0, 0, 255] : v === 'T' ? [0, 0, 0, 0] : [255, 255, 255, 255], i);
    }),
  );
  return { data, width, height };
}
test('rectangular image fits leaf count and exact usable height', () => {
  const r = generateMMF(image(['......', '.####.', '.####.', '......']), cfg);
  assert.equal(r.count, 4);
  assert.equal(r.folds, 4);
  assert.deepEqual(
    r.rows.map((x) => x.page),
    [3, 5, 7, 9],
  );
  assert.deepEqual(
    r.rows.map((x) => [x.mark1, x.mark2]),
    Array(4).fill([1, 21]),
  );
  assert.equal(r.canExport, true);
});
test('separated segments rejected in strict mode, explicitly approximated in envelope', () => {
  const src = image(['####', '....', '####']);
  const r = generateMMF(src, cfg);
  assert.equal(r.multiple, 4);
  assert.equal(r.canExport, false);
  assert.equal(r.rows[0].mark1, null);
  const a = generateMMF(src, { ...cfg, mode: 'envelope' });
  assert.equal(a.canExport, true);
  assert.equal(a.rows[0].mark2, 21);
});
test('blank columns preserve page positions', () => {
  const r = generateMMF(image(['#..#', '#..#']), cfg);
  assert.equal(r.blank, 2);
  assert.equal(r.rows[1].page, 5);
  assert.equal(r.rows[1].mark1, null);
});
test('invalid reserves, even start, no foreground, invalid dimensions rejected', () => {
  assert.throws(() => generateMMF(image(['#']), { ...cfg, reserveFront: 6 }));
  assert.throws(() => generateMMF(image(['#']), { ...cfg, firstPage: 2 }));
  assert.throws(() => generateMMF(image(['...']), cfg));
  assert.throws(() => generateMMF(image(['#']), { ...cfg, top: 21, bottom: 2 }));
});
test('transparent pixels are background even when inverted', () => {
  const r = generateMMF(image(['TTT', 'T.T', 'TTT']), { ...cfg, invert: true });
  assert.equal(r.sourceWidth, 1);
  assert.equal(r.sourceHeight, 1);
});
test('odd count leaves final unpaired side unused', () => {
  const r = generateMMF(image(['#']), { ...cfg, pages: 13, firstPage: 11 });
  assert.equal(r.ignoredSide, 1);
  assert.equal(r.rows[0].page, 13);
  assert.equal(r.rows.at(-1).page, 19);
});
test('measurements do not exceed selected margins', () => {
  const r = generateMMF(image(['##', '#.']), { ...cfg, top: 1.04, bottom: 1.04 });
  for (const x of r.rows)
    if (x.mark1 !== null) {
      assert.ok(x.mark1 >= 1.04);
      assert.ok(x.mark2 <= 20.96);
      assert.ok(x.mark1 < x.mark2);
    }
});
test('sub-mm detail blocks export', () => {
  const lines = Array.from({ length: 2048 }, (_, i) => (i === 0 ? '##' : '.#'));
  const r = generateMMF(image(lines), cfg);
  assert.ok(r.tiny > 0);
  assert.equal(r.canExport, false);
});
test('advanced assigns separated intervals to consecutive physical leaves', () => {
  const r = generateMMF(image(['####', '....', '####']), { ...cfg, mode: 'advanced' });
  assert.equal(r.count, 4);
  assert.equal(r.sampled, 2);
  assert.equal(r.used, 4);
  assert.equal(r.folds, 4);
  assert.equal(r.originalSlicePages, 20);
  assert.equal(r.canExport, true);
  assert.deepEqual(
    r.rows.map((x) => x.column),
    [1, 1, 2, 2],
  );
  assert.deepEqual(
    r.rows.map((x) => x.page),
    [3, 5, 7, 9],
  );
  assert.ok(r.rows[0].mark2 < r.rows[1].mark1);
  assert.ok(r.rows[2].mark2 < r.rows[3].mark1);
});
test('advanced spare leaves are centered and no physical page is overbooked', () => {
  const r = generateMMF(image(['######', '......', '######', '......', '######']), {
    ...cfg,
    pages: 14,
    mode: 'advanced',
  });
  assert.equal(r.count, 5);
  assert.equal(r.used, 3);
  assert.equal(r.spare, 2);
  assert.equal(r.actualFront, 2);
  assert.equal(r.actualBack, 2);
  assert.deepEqual(
    r.rows.map((x) => x.page),
    [5, 7, 9],
  );
});
test('advanced enlarges collapsed thin strokes to 1 mm and flags them', () => {
  const lines = Array.from({ length: 2048 }, (_, i) => (i === 0 ? '##' : '.#'));
  const r = generateMMF(image(lines), { ...cfg, mode: 'advanced' });
  assert.ok(r.expanded > 0);
  assert.equal(r.canExport, true);
  assert.ok(r.rows.every((x) => x.mark1 === null || x.mark2 > x.mark1));
});
test('advanced does not duplicate physical leaves even for intricate variable columns', () => {
  const r = generateMMF(image(['####.###', '..#..#..', '####.###', '.#...##.', '####.###']), {
    ...cfg,
    pages: 400,
    reserveFront: 10,
    reserveBack: 10,
    mode: 'advanced',
  });
  assert.ok(r.canExport);
  assert.ok(r.used <= 180);
  assert.equal(r.rows.length, r.used);
  assert.equal(new Set(r.rows.map((x) => x.page)).size, r.used);
  assert.ok(r.rows[0].page >= 21);
  assert.ok(r.rows.at(-1).page <= 379);
});
test('US Letter template dimensions and 50 mm calibration are physical and exact', () => {
  const l = printableLayout(22, 'letter', 8);
  assert.equal(l.width, 612);
  assert.equal(l.height, 792);
  assert.ok(Math.abs(((l.top - l.bottom) * 25.4) / 72 - 220) < 1e-8);
  assert.ok(Math.abs((l.calibration * 25.4) / 72 - 50) < 1e-8);
  assert.equal(l.capacity, 20);
});
test('oversized book rejected for Letter, Legal and A4 can accommodate larger sizes', () => {
  assert.throws(() => printableLayout(26, 'letter', 8), /Choose a taller paper size/);
  assert.doesNotThrow(() => printableLayout(26, 'legal', 8));
  assert.doesNotThrow(() => printableLayout(26, 'a4', 8));
  assert.throws(() => printableLayout(22, 'letter', 1));
});
test('PDF is created with exact printing sizes and page count', () => {
  const result = {
    canExport: true,
    rows: Array.from({ length: 180 }, (_, i) => ({
      page: 21 + 2 * i,
      index: i + 1,
      mark1: i === 3 ? null : 4.5,
      mark2: i === 3 ? null : 17.2,
    })),
  };
  const bytes = makeTemplatePDF(result, { pageHeight: 22 }, { paper: 'letter', pitchMm: 8 });
  const pdf = new TextDecoder().decode(bytes);
  assert.match(pdf, /%PDF-1\.4/);
  assert.match(pdf, /\/PrintScaling \/None/);
  assert.match(pdf, /\/Count 9\b/);
  assert.match(pdf, /\(SKIP\)/);
  assert.throws(() => makeTemplatePDF({ canExport: false, rows: [] }, { pageHeight: 22 }));
});

test('paper advice only lists sheets that can fit the book', () => {
  assert.throws(() => printableLayout(27, 'letter'), /US Legal[)]/);
  assert.throws(() => printableLayout(33, 'legal'), /No supported paper fits/);
});

test('Letter automatically fits 23 cm without changing mark scale or horizontal pitch', () => {
  assert.equal(printableLayout(22.5).compact, false);
  for (const pitch of [8, 10, 12]) {
    for (const cm of [22.6, 23, 25]) {
      const l = printableLayout(cm, 'letter', pitch);
      assert.ok(l.compact);
      assert.ok(Math.abs(((l.top - l.bottom) * 25.4) / 72 - cm * 10) < 1e-7);
      assert.equal(l.capacity, printableLayout(22, 'letter', pitch).capacity);
    }
  }
  assert.throws(() => printableLayout(25.1, 'letter'), /taller paper/);
});
