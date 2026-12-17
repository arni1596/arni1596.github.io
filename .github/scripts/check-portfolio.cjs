const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run() {
  const browser = await chromium.launch({headless: true});
  try {
    for (const width of [390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const exceptions = [];
      page.on('pageerror', error => exceptions.push(error.message));
      for (const route of ['/', '/projects/bellhaven/']) {
        const response = await page.goto('http://127.0.0.1:8765' + route);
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
          for (const id of ['overdue','handoffs','priority','rework']) await page.locator('#'+id).fill('0');
          assert.equal(await page.locator('#score').textContent(), '0');
          assert.equal(await page.locator('#flag').textContent(), 'Stable');
          await page.locator('a.proof-cta').click();
          assert.match(page.url(), /\/projects\/bellhaven\/$/);
          await page.goto('http://127.0.0.1:8765/');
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
