import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startBrowserTestServer} from '../../browserTestServer.mjs';
import {createSelectionBackend} from '../../conversationSelectionFixture.mjs';

const {chromium} = createRequire(import.meta.url)('../../testing/playwright.cjs');
const shots = process.env.OPENBEAR_SCREENSHOT_DIR;

test('composer stays free of the usage strip on desktop and both phone orientations', {skip: !chromium, timeout: 120000}, async t => {
  const fixture = await startBrowserTestServer(t, {name:'desktop-usage', plugins:[], entries:['/src/main.js','/src/App.vue']});
  const browser = await chromium.launch({executablePath:process.env.OPENBEAR_CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  t.after(async () => { try { await browser.close(); } finally { await fixture.close(); } });
  for (const width of [1480, 390, 844]) await t.test(`${width}px`, async t => {
    const touch = width !== 1480, backend = createSelectionBackend(), errors = [];
    const page = await browser.newPage({viewport:{width,height:width === 844 ? 390 : 844}, hasTouch:touch, isMobile:touch, reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    t.after(async () => {
      if (shots && !t.passed) await page.screenshot({path:`${shots}/usage-${width}-failed.png`});
      await page.close();
    });
    await page.addInitScript(() => localStorage.setItem('openbear.notifications.prompt.v1','dismissed'));
    await page.route('**/api/**', route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      const result = backend.handle({path, query:Object.fromEntries(url.searchParams), body:req.postDataJSON()});
      if (path === '/api/conversations/manual/state') Object.assign(result.json, {
        contextUsage:{known:true, tokens:46000, compactionCount:3}, timelineTotalDurationMs:12164123,
        usage:{input_tokens:2900000, cache_read_tokens:72096000, cache_write_tokens:104000,
          output_tokens:400201, cost_usd:3.45678},
      });
      return route.fulfill(result);
    });
    await page.routeWebSocket('**/api/**', backend.socket);
    await page.goto(fixture.base + '/chat?id=manual', {timeout:30000});
    const composer = page.locator('.composer-shell:not(.is-compact)');
    const editor = composer.locator('.reference-editor-content');
    await editor.waitFor({timeout:30000});
    const check = async () => {
      assert.equal(await composer.locator('.composer-usage-summary, .composer-totals, .context-inline-percent').count(), 0);
      assert.ok(await editor.isVisible());
      assert.ok(await composer.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    };
    await check();
    if (touch) await editor.tap(); else await editor.click();
    await check();
    assert.deepEqual(errors, []);
  });
});
