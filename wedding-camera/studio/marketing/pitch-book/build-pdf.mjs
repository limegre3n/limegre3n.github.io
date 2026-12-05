// Prints the pitch book and the leave-behind to PDF with Playwright (Chromium).
// Run inside wedding-camera/:  node studio/marketing/pitch-book/build-pdf.mjs
// Needs the project's dev dependencies (npm install) and, once per PC, `npx playwright install chromium`.
// Real images dropped into assets/ with the file names shown in the placeholders are picked up automatically.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('@playwright/test')); }

const here = path.dirname(fileURLToPath(import.meta.url));
const jobs = [
  { html: 'pitch-book.html', pdf: 'pitch-book.pdf' },
  { html: 'leave-behind.html', pdf: 'leave-behind.pdf' },
];

const browser = await chromium.launch();
try {
  for (const job of jobs) {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(here, job.html)).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500); // let asset images swap in
    await page.pdf({ path: path.join(here, job.pdf), preferCSSPageSize: true, printBackground: true });
    await page.close();
    console.log('wrote', job.pdf);
  }
} finally {
  await browser.close();
}
