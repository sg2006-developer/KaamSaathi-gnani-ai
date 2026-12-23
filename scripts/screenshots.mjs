// Capture README screenshots with headless Chrome.
// Usage: start the app in demo mode (npm run demo), then: CHROME_PATH=/usr/bin/google-chrome npm run screenshots
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome' });

async function shoot(name, viewport, steps = async () => {}, opts = {}) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: opts.scale || 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  await page.addInitScript(() => { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#jobList li');
  await steps(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !!opts.fullPage });
  console.log(`saved ${OUT}/${name}.png`);
  await page.close();
}

const typeNote = async (page) => {
  await page.fill('#note', 'Parso shaam 6 baje Kavita ji ke ghar washing machine repair, 900 rupaye baaki hai.');
  await page.click('#extractButton');
  await page.waitForSelector('#draftForm:not([hidden])');
};

await shoot('desktop', { width: 1280, height: 860 }, typeNote, { fullPage: true });
await shoot('mobile', { width: 390, height: 844 }, async () => {}, { mobile: true, scale: 2 });
await shoot('mobile-confirm', { width: 390, height: 844 }, async (page) => {
  await page.click('#sampleButton');
  await page.waitForSelector('#draftForm:not([hidden])');
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('#draftForm').scrollIntoView());
}, { mobile: true, scale: 2 });
await shoot('mobile-jobs', { width: 390, height: 844 }, async (page) => {
  await page.locator('.jobs').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('.jobs').scrollIntoView());
}, { mobile: true, scale: 2 });

await browser.close();
