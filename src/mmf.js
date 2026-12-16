/* Original book-fit/MMF extension for private self-hosting. */
export function generateMMF({ data, width, height }, cfg) {
  const {
    pages,
    firstPage,
    reserveFront,
    reserveBack,
    pageHeight,
    top,
    bottom,
    threshold,
    invert,
    mode,
    pageWidth,
  } = cfg;
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const finite = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
  if (
    !integer(pages, 2, 4000) ||
    !integer(firstPage, 1, 99999) ||
    firstPage % 2 !== 1 ||
    !integer(reserveFront, 0, 1999) ||
    !integer(reserveBack, 0, 1999)
  )
    throw Error(
      'Enter 2–4000 numbered page sides, an odd first page, and whole reserved leaf counts.',
    );
  if (
    !finite(pageHeight, 1, 100) ||
    !finite(pageWidth, 1, 100) ||
    !finite(top, 0, pageHeight) ||
    !finite(bottom, 0, pageHeight) ||
    pageHeight - top - bottom < 0.2 - 1e-9
  )
    throw Error('Enter valid page dimensions and leave at least 0.2 cm between margins.');
  if (!integer(threshold, 0, 255) || !['strict', 'envelope', 'advanced'].includes(mode))
    throw Error('Invalid image options.');
  const leaves = Math.floor(pages / 2),
    count = leaves - reserveFront - reserveBack;
  if (count < 1) throw Error('Reserve fewer leaves so the book has room for at least one fold.');
  if (!integer(width, 1, 2048) || !integer(height, 1, 2048) || data.length !== width * height * 4)
    throw Error('Invalid source image.');
  const dark = new Uint8Array(width * height);
  let x0 = width,
    x1 = -1,
    y0 = height,
    y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // Fully transparent pixels are always background, partially transparent pixels composite onto white.
      const alpha = data[i + 3] / 255;
      const lum =
        (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * alpha +
        255 * (1 - alpha);
      if (alpha > 0 && (invert ? lum > threshold : lum <= threshold)) {
        dark[y * width + x] = 1;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  if (x1 < 0)
    throw Error('No foreground detected. Use a high-contrast image or change the threshold.');
  const spanX = x1 - x0 + 1,
    spanY = y1 - y0 + 1,
    usableHeight = pageHeight - top - bottom;
  const toCm = (y) => top + ((y - y0) * usableHeight) / spanY;
  // Round inward to the selected margins, to the nearest 1 mm where possible.
  const low = Math.ceil((top - 1e-8) * 10) / 10,
    high = Math.floor((pageHeight - bottom + 1e-8) * 10) / 10;
  const round = (y) => Math.max(low, Math.min(high, Math.round(toCm(y) * 10) / 10));
  const columns = Array.from({ length: spanX }, (_, col) => {
    const segments = [];
    let start = -1;
    const x = x0 + col;
    for (let y = y0; y <= y1 + 1; y++) {
      const foreground = y <= y1 && dark[y * width + x];
      if (foreground && start < 0) start = y;
      if (!foreground && start >= 0) {
        segments.push([start, y]);
        start = -1;
      }
    }
    return segments;
  });
  const sample = (i, n) => columns[Math.min(spanX - 1, Math.floor(((i + 0.5) * spanX) / n))];
  const originalSliceCost = Array.from({ length: count }, (_, i) =>
    Math.max(1, sample(i, count).length),
  ).reduce((a, b) => a + b, 0);
  let sampled = count,
    used = count;
  // Search every feasible horizontal resolution from largest to smallest; costs are not necessarily monotonic.
  if (mode === 'advanced') {
    sampled = 0;
    for (let n = count; n >= 1; n--) {
      let cost = 0,
        foreground = 0;
      for (let i = 0; i < n; i++) {
        const segments = sample(i, n);
        cost += Math.max(1, segments.length);
        foreground += segments.length;
        if (cost > count) break;
      }
      if (cost <= count && foreground > 0) {
        sampled = n;
        used = cost;
        break;
      }
    }
    if (!sampled)
      throw Error(
        'Not enough usable leaves to represent any sampled foreground. Increase the page budget.',
      );
  }
  const spare = count - used,
    actualFront = reserveFront + Math.floor(spare / 2),
    actualBack = reserveBack + Math.ceil(spare / 2);
  let multiple = 0,
    blank = 0,
    tiny = 0,
    folds = 0,
    widthWarnings = 0,
    expanded = 0,
    maxSegments = 0;
  const rows = [];
  function append(raw, group, part, total, kind) {
    const i = rows.length,
      page = firstPage + 2 * (actualFront + i),
      leaf = actualFront + i + 1;
    const row = {
      index: i + 1,
      leaf,
      page,
      column: group + 1,
      part,
      total,
      segments: raw.map(([a, b]) => [toCm(a), toCm(b)]),
      mark1: null,
      mark2: null,
      status: '',
    };
    if (!raw.length) {
      blank++;
      row.status = 'Blank column — leave unfolded; review effect';
    } else if (kind === 'reject') {
      row.status = 'Multiple separated segments — unsupported';
    } else {
      let a = round(raw[0][0]),
        b = round(raw.at(-1)[1]),
        enlarged = false;
      if (b <= a && mode === 'advanced' && high - low >= 0.099999) {
        // Preserve a visible mark pair at the minimum ruler precision; at most one 1 mm increment.
        if (a + 0.1 <= high + 1e-8) b = Math.round((a + 0.1) * 10) / 10;
        else a = Math.round((b - 0.1) * 10) / 10;
        enlarged = true;
        expanded++;
      }
      if (b <= a) {
        tiny++;
        row.status = 'Too thin at 1 mm precision — unsupported';
      } else {
        row.mark1 = a;
        row.mark2 = b;
        folds++;
        const wide = a > pageWidth + 1e-8 || pageHeight - b > pageWidth + 1e-8;
        if (wide) widthWarnings++;
        row.status =
          (kind === 'envelope'
            ? 'Outer silhouette (gaps filled)'
            : mode === 'advanced' && total > 1
              ? 'Fold · segment ' + part + '/' + total
              : 'Fold') +
          (enlarged ? ' — rounded up to 1 mm' : '') +
          (wide ? ' — long corner, trial fold advised' : '');
      }
    }
    rows.push(row);
  }
  for (let i = 0; i < sampled; i++) {
    const segments = sample(i, sampled);
    maxSegments = Math.max(maxSegments, segments.length);
    if (segments.length > 1) multiple++;
    if (mode === 'advanced' && segments.length) {
      segments.forEach((segment, j) => append([segment], i, j + 1, segments.length, 'fold'));
    } else {
      append(
        segments,
        i,
        1,
        segments.length,
        segments.length > 1 ? (mode === 'strict' ? 'reject' : 'envelope') : 'fold',
      );
    }
  }
  return {
    rows,
    count,
    used,
    sampled,
    spare,
    actualFront,
    actualBack,
    originalSlicePages: 2 * (originalSliceCost + reserveFront + reserveBack),
    leaves,
    folds,
    multiple,
    blank,
    tiny,
    expanded,
    maxSegments,
    widthWarnings,
    ignoredSide: pages % 2,
    sourceWidth: spanX,
    sourceHeight: spanY,
    usableHeight,
    canExport: folds > 0 && tiny === 0 && (mode !== 'strict' || multiple === 0),
  };
}

const PT_CM = 72 / 2.54;
const PAPERS = { letter: [612, 792], legal: [612, 1008], a4: [21 * PT_CM, 29.7 * PT_CM] };
export function printableLayout(pageHeight, paper = 'letter', pitchMm = 8) {
  if (
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0 ||
    !Object.hasOwn(PAPERS, paper) ||
    ![8, 10, 12].includes(pitchMm)
  )
    throw Error('Invalid print dimensions or paper choice.');
  const [width, height] = PAPERS[paper];
  // PDF points reserved outside the full-height book guides.
  const regular = { header: 90, footer: 62 };
  const tight = { header: 46, footer: 37 };
  const available = (h, layout) => h - layout.header - layout.footer;
  const book = pageHeight * PT_CM;
  const compact = book > available(height, regular) + 1e-7;
  const top = height - (compact ? tight : regular).header;
  const bottom = top - book;
  const maxHeight = available(height, tight) / PT_CM;
  if (book > available(height, tight) + 1e-7) {
    const fits = Object.entries(PAPERS)
      .filter(([, [, height]]) => available(height, tight) >= book - 1e-7)
      .map(([name]) => (name === 'legal' ? 'US Legal' : 'A4'));
    const advice = fits.length
      ? 'Choose a taller paper size (' + fits.join(' or ') + ').'
      : 'No supported paper fits this book.';
    throw Error(
      'Page height ' +
        pageHeight.toFixed(1) +
        ' cm exceeds the ' +
        (Math.floor(maxHeight * 10) / 10).toFixed(1) +
        ' cm template area. ' +
        advice +
        ' No scaling is applied.',
    );
  }
  const left = 44,
    right = width - 52,
    pitch = (pitchMm * PT_CM) / 10,
    capacity = Math.floor((right - left - 41) / pitch);
  return {
    width,
    height,
    top,
    bottom,
    left,
    right,
    pitch,
    capacity,
    calibration: 5 * PT_CM,
    maxHeight,
    compact,
  };
}
// Minimal vector PDF writer. All coordinates and offsets use PDF points; all stream text is ASCII.
export function makeTemplatePDF(result, cfg, { paper = 'letter', pitchMm = 8 } = {}) {
  if (!result?.canExport || !result.rows?.length)
    throw Error('Generate a valid folding pattern first.');
  const l = printableLayout(cfg.pageHeight, paper, pitchMm),
    sheets = Math.ceil(result.rows.length / l.capacity);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  const pageIds = [];
  const num = (n) => Number(n.toFixed(5)).toString();
  const esc = (t) =>
    String(t)
      .replace(/[^\x20-\x7e]/g, '?')
      .replace(/[()\\]/g, '\\$&');
  for (let sheet = 0; sheet < sheets; sheet++) {
    const chunk = result.rows.slice(sheet * l.capacity, (sheet + 1) * l.capacity),
      ops = [];
    const line = (x1, y1, x2, y2, weight = 0.5, gray = 0, dash = false) =>
      ops.push(
        `${num(gray)} G ${num(weight)} w ${dash ? '[2 3] 0 d' : '[] 0 d'} ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`,
      );
    const text = (x, y, t, size = 9, bold = false, align = 'left') => {
      const w = String(t).length * size * (bold ? 0.55 : 0.51);
      const at = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      ops.push(
        `0 g BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf 1 0 0 1 ${num(at)} ${num(y)} Tm (${esc(t)}) Tj ET`,
      );
    };
    const rect = (x, y, w, h) =>
      ops.push(`0 G .55 w [] 0 d ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`);
    if (l.compact) {
      text(l.left, l.height - 25, 'BOOKFOLD | No-cut MMF', 9, true);
      text(
        l.left + 135,
        l.height - 25,
        cfg.pageHeight.toFixed(1) +
          ' cm   |   Odd pages ' +
          chunk[0].page +
          ' - ' +
          chunk.at(-1).page +
          '   |   Align TOP with page top',
        8,
      );
      text(l.width - 44, l.height - 25, 'Sheet ' + (sheet + 1) + ' / ' + sheets, 9, true, 'right');
      text(l.left, l.top + 6, 'Odd page', 7.5, true);
    } else {
      text(l.left, l.height - 38, 'BOOKFOLD | No-cut MMF line template', 14, true);
      text(l.width - 44, l.height - 38, `Sheet ${sheet + 1} / ${sheets}`, 10, true, 'right');
      text(
        l.left,
        l.height - 53,
        `Page height: ${cfg.pageHeight.toFixed(1)} cm   |   Odd pages ${chunk[0].page} - ${chunk.at(-1).page}   |   Pattern leaves ${chunk[0].index} - ${chunk.at(-1).index}`,
        9,
      );
      text(
        l.left,
        l.height - 67,
        'Align the TOP rule with the top of the book page. Align one numbered line at a time.',
        8.5,
      );
      text(l.left, l.height - 80, 'Odd page', 7.5, true);
    }
    const gridX = l.left + 41;
    // The first 41 pt is reserved for the alignment label; capacity accounts for this below.
    const actualCapacity = Math.floor((l.right - gridX) / l.pitch);
    // If a row set cannot fit, the chosen layout must have reserved label space already.
    if (chunk.length > actualCapacity) throw Error('Print template column layout overflow.');
    const endX = gridX + chunk.length * l.pitch;
    line(l.left, l.top, endX, l.top, 0.75, 0);
    line(l.left, l.bottom, endX, l.bottom, 0.65, 0.2);
    text(l.left, l.top - 11, 'TOP', 7, true);
    text(l.left, l.bottom + 4, 'BOTTOM', 7, true);
    chunk.forEach((row, j) => {
      const x = gridX + (j + 0.5) * l.pitch;
      const page = Number(row.page);
      if (!Number.isInteger(page) || page < 1 || page % 2 !== 1)
        throw Error('Invalid odd page in folding plan.');
      text(
        x,
        l.top + 6,
        String(page),
        Math.min(8.5, (l.pitch - 2) / (String(page).length * 0.56)),
        true,
        'center',
      );
      line(x, l.bottom, x, l.top, 0.55, 0.63, true);
      if (row.mark1 === null && row.mark2 === null) {
        text(x, (l.top + l.bottom) / 2, 'SKIP', 6.8, true, 'center');
      } else {
        if (
          ![row.mark1, row.mark2].every(Number.isFinite) ||
          row.mark1 < 0 ||
          row.mark2 <= row.mark1 ||
          row.mark2 > cfg.pageHeight + 1e-7
        )
          throw Error('Invalid fold marks.');
        const y1 = l.top - row.mark1 * PT_CM,
          y2 = l.top - row.mark2 * PT_CM;
        line(x, y1, x, y2, 1.8, 0);
        line(x - 3, y1, x + 3, y1, 1.0, 0);
        line(x - 3, y2, x + 3, y2, 1.0, 0);
      }
      rect(x - 3, l.bottom - 13, 6, 6);
    });
    // Independent 50 mm calibration rulers in both axes.
    const cx = l.left,
      cy = l.compact ? 18.5 : 43;
    line(cx, cy, cx + l.calibration, cy, 0.9, 0);
    for (let i = 0; i <= 5; i++) {
      const x = cx + i * PT_CM;
      line(x, cy - 3, x, cy + 3, 0.65, 0);
    }
    if (l.compact) {
      text(cx - 10, cy - 2, '0', 7);
      text(cx + l.calibration + 5, cy - 2, '50 mm', 7);
      text(
        cx + 180,
        cy - 2,
        'Actual Size / 100% | Check both 50 mm rulers | Mark endpoints | SKIP = no marks',
        8,
        true,
      );
    } else {
      text(cx, 30, '0', 7);
      text(cx + l.calibration, 30, '50 mm', 7, false, 'right');
    }
    const vx = l.width - 36,
      vy = l.top - 8;
    line(vx, vy, vx, vy - l.calibration, 0.9, 0);
    for (let i = 0; i <= 5; i++) line(vx - 3, vy - i * PT_CM, vx + 3, vy - i * PT_CM, 0.65, 0);
    text(vx, vy + 5, '50 mm', 7, false, 'center');
    if (!l.compact) {
      text(
        l.left + 165,
        44,
        'Print at 100% / Actual Size. Verify both rulers measure 50 mm.',
        8.2,
        true,
      );
      text(
        l.left + 165,
        31,
        'Mark both black endpoints, fold corners, check the box. SKIP = no marks.',
        7.6,
      );
    }
    const stream = ops.join('\n') + '\n',
      pageId = objects.length + 1,
      contentId = pageId + 1;
    pageIds.push(pageId);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(l.width)} ${num(l.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((n) => n + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

function init() {
  const $ = (id) => document.getElementById(id);
  const form = $('settings'),
    canvas = $('preview'),
    ctx = canvas.getContext('2d');
  const fields = [
    'pages',
    'firstPage',
    'reserveFront',
    'reserveBack',
    'pageHeight',
    'pageWidth',
    'top',
    'bottom',
    'threshold',
    'templateWidth',
  ];
  let image = null,
    result = null,
    cfg = null,
    loadId = 0;
  const get = () => Object.fromEntries(fields.map((k) => [k, $(k).valueAsNumber]));
  function safeText(el, text) {
    el.textContent = text;
  }
  function clear(message) {
    result = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    $('rows').replaceChildren();
    safeText($('summary'), message);
    safeText($('warnings'), '');
    safeText($('printMeta'), '');
    $('svgExport').disabled = true;
    $('csvExport').disabled = true;
    $('print').disabled = true;
    $('templatePDF').disabled = true;
    safeText($('templateStatus'), 'Generate a valid pattern to prepare print sheets.');
  }
  function update() {
    if (!image) {
      clear('Choose a high-contrast silhouette to generate a pattern.');
      return;
    }
    try {
      cfg = { ...get(), invert: $('invert').checked, mode: $('mode').value };
      if (!Number.isFinite(cfg.templateWidth) || cfg.templateWidth < 1 || cfg.templateWidth > 100)
        throw Error('Template width must be 1–100 cm.');
      result = generateMMF(image, cfg);
      render();
    } catch (e) {
      console.error('BookFold generation failed:', e);
      clear(e.message || 'Pattern generation failed.');
    }
  }
  function drawPreview() {
    if (!result) return;
    const r = result,
      grouped = $('view').value === 'grouped';
    const w = (canvas.width = 1200),
      h = (canvas.height = 650),
      step = w / (grouped ? r.sampled : r.used);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, (cfg.top / cfg.pageHeight) * h);
    ctx.fillRect(
      0,
      ((cfg.pageHeight - cfg.bottom) / cfg.pageHeight) * h,
      w,
      (cfg.bottom / cfg.pageHeight) * h,
    );
    r.rows.forEach((row, i) => {
      const x = (grouped ? row.column - 1 : i) * step;
      if (row.mark1 !== null) {
        ctx.fillStyle = row.segments.length > 1 ? '#957231' : '#234b61';
        ctx.fillRect(
          x,
          (row.mark1 / cfg.pageHeight) * h,
          Math.max(0.5, step * 0.88),
          ((row.mark2 - row.mark1) / cfg.pageHeight) * h,
        );
      } else if (row.segments.length) {
        ctx.fillStyle = '#c44930';
        row.segments.forEach(([a, b]) =>
          ctx.fillRect(
            x,
            (a / cfg.pageHeight) * h,
            Math.max(0.5, step * 0.88),
            ((b - a) / cfg.pageHeight) * h,
          ),
        );
      }
    });
  }
  $('view').addEventListener('change', drawPreview);
  function render() {
    const r = result;
    safeText(
      $('summary'),
      r.used +
        ' / ' +
        r.count +
        ' available leaves · ' +
        r.folds +
        ' folds · ' +
        r.sampled +
        ' image slices · ' +
        r.usableHeight.toFixed(1) +
        ' cm design height',
    );
    const warnings = [];
    if (r.ignoredSide) warnings.push('The final unpaired numbered side is excluded.');
    if (r.multiple)
      warnings.push(
        cfg.mode === 'advanced'
          ? r.multiple + ' slices use consecutive leaves for separate strokes (no cuts).'
          : r.multiple +
              ' columns have separated segments. ' +
              (cfg.mode === 'strict'
                ? 'Select advanced no-cut MMF or explicitly allow outer-silhouette approximation.'
                : 'Outer silhouette fills the white gaps between segments.'),
      );
    if (cfg.mode === 'advanced' && r.sampled < r.count)
      warnings.push(
        'At ' +
          r.count +
          ' image slices this design needs ' +
          r.originalSlicePages +
          ' numbered pages including the selected reserves. Auto-fit uses ' +
          r.sampled +
          ' slices with this book; small horizontal details may be lost.',
      );
    if (cfg.mode === 'advanced' && r.sampled === r.count && r.sampled < r.sourceWidth)
      warnings.push(
        'Image sampled at ' + r.sampled + ' slices; fine horizontal details may be lost.',
      );
    if (cfg.mode === 'advanced' && r.maxSegments > 3)
      warnings.push(
        'Some slices need ' +
          r.maxSegments +
          ' consecutive leaves; closely spaced strokes may look sparse. Trial a small section first.',
      );
    if (r.expanded)
      warnings.push(r.expanded + ' very thin strokes enlarged to the minimum 1 mm mark spacing.');
    if (r.spare)
      warnings.push(r.spare + ' spare leaves split between the starting and ending reserves.');
    if (r.blank)
      warnings.push(
        r.blank +
          ' blank columns have no marks. Leaving those leaves unfolded may protrude; trial the separator handling before committing.',
      );
    if (r.tiny)
      warnings.push(
        r.tiny +
          ' columns are too thin at 1 mm precision. Increase design height or use a bolder image.',
      );
    if (r.widthWarnings)
      warnings.push(
        r.widthWarnings +
          ' folds may reach the spine because a corner distance exceeds page width. Try them on a spare leaf.',
      );
    if (r.sourceWidth < r.sampled)
      warnings.push(
        'Some source columns are repeated because the design has fewer pixels than leaves.',
      );
    if (!r.canExport) warnings.push('Exports are disabled until unsupported columns are resolved.');
    safeText($('warnings'), warnings.join(' '));
    drawPreview();
    const frag = document.createDocumentFragment();
    for (const row of r.rows) {
      const tr = document.createElement('tr');
      [
        row.index,
        row.column,
        row.leaf,
        row.page,
        row.mark1 === null ? '—' : row.mark1.toFixed(1),
        row.mark2 === null ? '—' : row.mark2.toFixed(1),
        row.status,
      ].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(td);
      });
      if (row.mark1 === null && row.segments.length) tr.className = 'unsupported';
      frag.append(tr);
    }
    $('rows').replaceChildren(frag);
    safeText(
      $('printMeta'),
      `Page ${cfg.pageHeight} × ${cfg.pageWidth} cm · ${cfg.pages} numbered sides · first odd page ${cfg.firstPage} · unused front/back leaves ${r.actualFront}/${r.actualBack} · ${r.used} pattern leaves · ${r.sampled} sampled image slices · marks measured from top in cm`,
    );
    $('csvExport').disabled = !r.canExport;
    $('svgExport').disabled = !r.canExport;
    $('print').disabled = !r.canExport;
    updatePrintSettings();
  }
  const printOptions = () => ({
    paper: $('paperSize').value,
    pitchMm: Number($('linePitch').value),
  });
  function updatePrintSettings() {
    $('templatePDF').disabled = true;
    if (!result?.canExport) {
      safeText($('templateStatus'), 'Generate a valid pattern to prepare print sheets.');
      return;
    }
    try {
      const o = printOptions(),
        l = printableLayout(cfg.pageHeight, o.paper, o.pitchMm);
      const pages = Math.ceil(result.rows.length / l.capacity);
      safeText(
        $('templateStatus'),
        pages +
          ' print sheet' +
          (pages === 1 ? '' : 's') +
          ' · up to ' +
          l.capacity +
          ' leaves per sheet · ' +
          cfg.pageHeight.toFixed(1) +
          ' cm actual page height.' +
          (l.compact ? ' Compact layout at 100% scale.' : ''),
      );
      $('templatePDF').disabled = false;
    } catch (e) {
      safeText($('templateStatus'), e.message);
    }
  }
  $('paperSize').addEventListener('change', updatePrintSettings);
  $('linePitch').addEventListener('change', updatePrintSettings);
  $('templatePDF').addEventListener('click', () => {
    if (!result?.canExport) return;
    try {
      download(
        makeTemplatePDF(result, cfg, printOptions()),
        'application/pdf',
        'bookfold-mmf-actual-size-template.pdf',
      );
    } catch (e) {
      console.error('PDF generation failed:', e);
      safeText($('templateStatus'), e.message);
    }
  });
  $('file').addEventListener('change', async () => {
    const id = ++loadId,
      file = $('file').files[0];
    image = null;
    clear('Loading selected image…');
    if (!file) {
      clear('Choose a high-contrast silhouette.');
      return;
    }
    let url;
    try {
      url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (id !== loadId) return;
      const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const cctx = c.getContext('2d', { willReadFrequently: true });
      cctx.drawImage(img, 0, 0, c.width, c.height);
      image = cctx.getImageData(0, 0, c.width, c.height);
      update();
    } catch (e) {
      if (id === loadId) clear('Unable to read that image. Try a PNG or JPG.');
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  });
  // Invalidate a previously generated table as soon as any control changes, then calculate on request.
  form.addEventListener('input', (e) => {
    if (e.target.id !== 'file' && image)
      clear('Settings changed. Select Generate pattern to refresh the preview and measurements.');
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    update();
  });
  form.addEventListener(
    'invalid',
    (e) =>
      safeText(
        $('summary'),
        'Check the highlighted setting: ' +
          (e.target.closest('label')?.textContent.trim() || e.target.id) +
          '.',
      ),
    true,
  );
  function download(data, type, name) {
    const url = URL.createObjectURL(new Blob([data], { type })),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('csvExport').addEventListener('click', () => {
    if (!result?.canExport) return;
    const csv = [
      [
        'Pattern leaf',
        'Image slice',
        'Book leaf',
        'Odd page',
        'First mark from top (cm)',
        'Second mark from top (cm)',
        'Status',
      ],
      ...result.rows.map((r) => [
        r.index,
        r.column,
        r.leaf,
        r.page,
        r.mark1 === null ? '' : r.mark1.toFixed(1),
        r.mark2 === null ? '' : r.mark2.toFixed(1),
        r.status,
      ]),
    ]
      .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
    download(csv, 'text/csv;charset=utf-8', 'bookfold-mmf-measurements.csv');
  });
  $('svgExport').addEventListener('click', () => {
    if (!result?.canExport) return;
    const w = cfg.templateWidth * 10,
      h = cfg.pageHeight * 10,
      step = w / result.used;
    const rects = result.rows
      .filter((r) => r.mark1 !== null)
      .map(
        (r) =>
          `<rect x="${(r.index - 1) * step}" y="${r.mark1 * 10}" width="${step * 0.88}" height="${(r.mark2 - r.mark1) * 10}" fill="#111"/>`,
      )
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><title>MMF graphical fold map — ${cfg.pageHeight} cm page height; ${cfg.templateWidth} cm template width</title><rect width="${w}" height="${h}" fill="white"/>${rects}</svg>`;
    download(svg, 'image/svg+xml', 'bookfold-mmf-actual-size.svg');
  });
  $('print').addEventListener('click', () => {
    if (result?.canExport) window.print();
  });
  clear('Choose a high-contrast silhouette to generate a pattern.');
}
if (typeof document !== 'undefined') init();
