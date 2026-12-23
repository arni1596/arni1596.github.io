const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.PORTFOLIO_CHECK_URL || 'http://127.0.0.1:8765';

async function run() {
  const browser = await chromium.launch({headless: true, channel: process.env.PORTFOLIO_BROWSER_CHANNEL || undefined});
  try {
    for (const width of [390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const exceptions = [];
      page.on('pageerror', error => exceptions.push(error.message));
      for (const route of ['/', '/projects/bellhaven/']) {
        const response = await page.goto(base + route);
        assert.equal(response.status(), 200);
        await page.evaluate(() => document.fonts.ready);
        await page.locator('main').waitFor();
        const state = await page.evaluate(async () => {
          for (const image of document.images) image.loading = 'eager';
          await Promise.all([...document.images].map(i => i.decode().catch(() => null)));
          return {
            width: innerWidth,
            scroll: document.documentElement.scrollWidth,
            missing: [...document.images].filter(i => !i.naturalWidth).map(i => i.src),
            duplicateIds: [...document.querySelectorAll('[id]')].map(e => e.id).filter((id,i,a) => a.indexOf(id) !== i)
          };
        });
        assert.ok(state.scroll <= state.width, `Horizontal page overflow at ${width}px on ${route}: ${state.scroll}`);
        assert.deepEqual(state.missing, [], 'Broken content images');
        assert.deepEqual(state.duplicateIds, [], 'Duplicate ID');
        if (route === '/') {
          assert.equal(await page.locator('#case-studies article').count(), 4);
          await page.keyboard.press('Tab');
          assert.equal(await page.locator(':focus').innerText(), 'Skip to content');
          await page.keyboard.press('Enter');
          assert.equal(new URL(page.url()).hash, '#main');
          await page.getByRole('link', {name: 'Projects', exact: true}).click();
          assert.equal(new URL(page.url()).hash, '#case-studies');
          await page.locator('.project-archive summary').click();
          for (const id of ['overdue','handoffs','priority','rework']) await page.locator('#'+id).fill('0');
          assert.equal(await page.locator('#score').textContent(), '0');
          assert.equal(await page.locator('#flag').textContent(), 'Stable');
          await page.locator('.project-archive summary').click();
          const internalLinks = await page.locator('a[href^="/"]').evaluateAll(links => [...new Set(links.map(link => link.href))]);
          for (const href of internalLinks) {
            const linkResponse = await page.request.get(href, {timeout: 7000});
            assert.ok(linkResponse.ok(), href);
          }
          await page.screenshot({path:'qa-artifacts/home-'+width+'.png',fullPage:true});
          await page.locator('#case-studies').waitFor();
          await page.locator('#case-studies').screenshot({path:'qa-artifacts/proof-'+width+'.png'});
        } else {
          await page.screenshot({path:'qa-artifacts/bellhaven-'+width+'.png',fullPage:true});
        }
        assert.deepEqual(exceptions, [], 'Uncaught page errors');
        console.log(`PASS: ${width}px ${route}`);
      }
      await page.close();
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
