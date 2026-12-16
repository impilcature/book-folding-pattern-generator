import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const base = server.resolvedUrls.local[0];
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  page.on('requestfailed', (r) => errors.push(r.url()));
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('http') && !url.startsWith(base)) {
      errors.push(url);
    }
  });
  await mkdir('.artifacts', { recursive: true });
  await page.goto(base);
  await page.click('a[href="./mmf.html"]');
  await page.waitForSelector('footer');
  const asset = () => page.locator('script[type=module]').first().getAttribute('src');
  const script = await asset();
  assert.match(script, /mmf-[\w-]+\.js$/);
  await page.reload();
  assert.equal(await asset(), script);
  assert.match(await page.innerText('footer'), /v0\.4\.1/);
  const generate = () => page.click('button[type=submit]');
  const upload = async (file) => {
    await page.setInputFiles('#file', file);
    await page.waitForSelector('#templatePDF:enabled');
    console.log(await page.innerText('#summary'));
  };
  await upload('tests/sample-silhouette.png');
  await generate();
  assert.match(await page.innerText('#templateStatus'), /9 print sheets/);
  const canvas = () => page.locator('#preview').evaluate((c) => c.toDataURL());

  for (const [id, ext] of [
    ['csvExport', 'csv'],
    ['svgExport', 'svg'],
    ['templatePDF', 'pdf'],
  ]) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]);
    await download.saveAs('.artifacts/sample.' + ext);
  }
  assert.match(await readFile('.artifacts/sample.svg', 'utf8'), /width="150mm" height="220mm"/);
  await page.fill('#pages', '300');
  assert.ok(await page.isDisabled('#templatePDF'));
  await generate();
  assert.match(await page.innerText('#summary'), /\/ 130 available leaves/);
  await page.fill('#pageHeight', '26');
  await generate();
  assert.match(await page.innerText('#templateStatus'), /taller paper/);
  assert.ok(await page.isDisabled('#templatePDF'));
  await page.selectOption('#paperSize', 'legal');
  await page.selectOption('#linePitch', '12');
  assert.ok(await page.isEnabled('#templatePDF'));
  await page.goto(base + 'mmf.html');
  await upload({
    name: 'bars.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M0 0H100V20H0Z M0 80H100V100H0Z"/></svg>',
    ),
  });
  assert.match(await page.innerText('#summary'), /90 image slices/);
  const bars = await canvas();
  await page.selectOption('#view', 'leaves');
  assert.ok((await canvas()) !== bars);
  async function book(file, name) {
    await page.goto(base + 'mmf.html');
    await upload(file);
    for (const [id, value] of Object.entries({
      pages: 816,
      firstPage: 5,
      pageHeight: 23,
      pageWidth: 15,
      reserveFront: 10,
      reserveBack: 10,
      top: 1,
      bottom: 1.5,
    }))
      await page.fill('#' + id, String(value));
    await generate();
    console.log(await page.innerText('#summary'), await page.innerText('#templateStatus'));
    assert.match(await page.innerText('#summary'), /388 available leaves.*20.5 cm/);
    assert.match(await page.innerText('#templateStatus'), /Compact layout/);
    for (const [id, ext] of [
      ['csvExport', 'csv'],
      ['templatePDF', 'pdf'],
    ]) {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]);
      await download.saveAs('.artifacts/' + name + '.' + ext);
    }
  }
  await book('tests/sample-silhouette.png', 'compact');
  if (process.env.PRIVATE_IMAGE) {
    await book(process.env.PRIVATE_IMAGE, 'private');
    console.log(await page.innerText('#warnings'));
    assert.ok(await page.isEnabled('#templatePDF'));
    await page
      .locator('#preview')
      .screenshot({ path: process.env.PRIVATE_PREVIEW || '.artifacts/private.png' });
  }
  assert.deepEqual(errors, []);
  console.log('Browser workflow passed', script);
} finally {
  await browser?.close();
  await server.close();
}
