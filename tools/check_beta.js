#!/usr/bin/env node
/* Opens the page under its live and its test addresses, with the real config.js, and looks at what it asks the internet for.
   Nothing leaves this computer: every request is answered or stopped here.
   Usage: node tools/check_beta.js [folder for screenshots]      needs Playwright
   Exit code 0 = passed, 1 = problems found. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.argv[2];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
const HARMLESS = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|wos-events-2931\.pages\.dev)$/; // letters, and the turtle's public calendar
const version = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/data-version="([\d.]+)"/)[1];
const problems = [];
let checks = 0;
const expect = (ok, what) => { checks += 1; if (!ok) problems.push(what); };

async function open(browser, host, phone, signedOut) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
  const outside = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.hostname !== host) { if (!HARMLESS.test(url.hostname)) outside.push(url.hostname); return route.abort(); }
    const file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)).replace(/\/$/, '/index.html'));
    return fs.existsSync(file) ? route.fulfill({ contentType: TYPES[path.extname(file)] || 'text/plain', body: fs.readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
  });
  /* As someone who has used the page before: a language, and a sign-in that must not be used on a test page */
  await context.addInitScript(out => { localStorage.setItem('wos_resource_event_stacker_lang_v1', 'en'); if (!out) localStorage.setItem('svs-tracker-session', 'a-token'); }, !!signedOut);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => problems.push(`${host}: ${e.message}`));
  await page.goto(`https://${host}/`);
  return { context, page, outside };
}

/* The demo is public, so its battle plan must stay invented: made-up alliances, and only heroes of the first generation */
{
  const { plan, byId } = require('../chat-format.js').buildDemoPlan();
  const first = ['natalia', 'molly', 'zinman', 'jeronimo', 'flint', 'philly', 'alonso', ''];
  expect([...byId.values()].every(m => /^(AAA|BBB|CCC|DDD)$/.test(m.tag)) && plan.groups.every(g => /^(AAA|BBB) /.test(g.name)), 'the sample battle plan names an alliance that is not made up');
  expect(plan.groups.every(g => [...g.leadHeroes, ...g.joinerHeroes, ...g.altHeroes].every(h => first.includes(h))), 'the sample battle plan has other heroes than those of the first generation');
  expect(Object.values(plan.brief).every(t => /sample/i.test(t)), 'the sample battle brief has other words than sample text');
  expect(plan.groups.every(g => [...g.leads, ...g.joiners].every(x => byId.has(x.id))), 'the sample battle plan has a player who is not listed');
}

(async () => {
  const browser = await chromium.launch();
  for (const host of ['beta.wos-svs-2931.pages.dev', '13ab51ec.wos-svs-2931.pages.dev']) {
    for (const phone of [true, false]) {
      const { context, page, outside } = await open(browser, host, phone);
      const where = `${host}, ${phone ? 'phone' : 'computer'}`;
      await page.waitForSelector('[data-act="demo"]');
      expect(await page.locator('.ver').innerText() === `BETA v${version}`, `${where}: the chip doesn't say BETA and the version`);
      expect(/^BETA\./.test(await page.locator('#main .note').first().innerText()), `${where}: no BETA note`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${where}: too wide`);
      expect(await page.locator('#main input, #main form').count() === 0, `${where}: the first page asks for an account`);
      expect(/Your real account doesn't work here/.test(await page.locator('#main').innerText()), `${where}: doesn't say that real accounts don't work`);
      await page.click('[data-act="door"][data-v="new"]');
      await page.waitForSelector('form[data-form="register"]');
      expect(/Practice only/.test(await page.locator('#main').innerText()) && await page.locator('form[data-form="login"]').count() === 0, `${where}: registering isn't marked as practice`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `beta-register-${phone ? 'phone' : 'computer'}.png`) });
      await page.click('[data-act="door"][data-v="in"]');
      await page.waitForSelector('[data-act="demo"]');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `beta-${phone ? 'phone' : 'computer'}.png`) });
      await page.click('[data-act="demo"][data-v="900000001"]');
      await page.waitForSelector('#nav button');
      /* Every page an admin has, and a save of the Rally Plan, which is what the real page keeps in Firebase */
      const views = await page.locator('#nav [data-act="view"]').evaluateAll(list => list.map(b => b.dataset.v));
      expect(views.includes('plan') && views.includes('roster'), `${where}: an admin lacks pages: ${views}`);
      for (const v of views) {
        await page.click(`#nav [data-v="${v}"]`);
        await page.waitForSelector(`#nav [data-v="${v}"][aria-current="page"]`);
        await page.waitForTimeout(150);
        expect(/^BETA\./.test(await page.locator('#main .note').first().innerText()), `${where}, ${v}: no BETA note`);
      }
      await page.click('#nav [data-v="plan"]');
      await page.click('[data-act="addGroup"]');
      await page.locator('[data-act="savePlan"]').first().click();
      await page.waitForFunction(() => !document.querySelector('[data-act="savePlan"]'));
      await page.locator('[data-act="togglePlanDemo"]').first().click();
      await page.waitForSelector('.rp-demo-bar');
      expect(/Made-up battle plan/.test(await page.locator('.rp-demo-bar').innerText()), `${where}: Demo Mode doesn't say that its plan is made up`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `beta-demo-plan-${phone ? 'phone' : 'computer'}.png`), fullPage: true });
      await page.locator('[data-act="togglePlanDemo"]').first().click();
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `beta-plan-${phone ? 'phone' : 'computer'}.png`) });
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await page.waitForTimeout(300);
      expect(!outside.length, `${where}: asked for ${[...new Set(outside)].join(', ')}`);
      expect(await page.evaluate(() => !window.FirebasePlan), `${where}: Firebase was loaded`);
      await context.close();
    }
  }
  /* The live addresses, and some that only look like a test page, keep the real backend */
  for (const host of ['wos-svs-2931.pages.dev', 'svs.oxpro.stream', 'beta-wos-svs-2931.pages.dev']) {
    const { context, page, outside } = await open(browser, host, false);
    await page.waitForFunction(() => document.querySelector('.ver').textContent);
    for (let n = 0; n < 50 && !outside.includes('script.google.com'); n += 1) await page.waitForTimeout(100);
    expect(outside.includes('script.google.com'), `${host}: the real Sheet isn't asked`);
    expect(await page.locator('.ver').innerText() === `v${version}`, `${host}: the chip is wrong`);
    expect(!/BETA\.|Demo\./.test(await page.locator('#main').innerText()), `${host}: says it is a test`);
    await context.close();
  }
  /* A live visitor who isn't signed in gets the sign-in form and none of the made-up players */
  {
    const { context, page } = await open(browser, 'wos-svs-2931.pages.dev', false, true);
    await page.waitForSelector('form[data-form="login"] [data-bind="pin"]');
    expect(await page.locator('[data-act="demo"]').count() === 0 && await page.locator('[data-act="door"]').count() === 2, 'the live sign-in has changed');
    await context.close();
  }
  await browser.close();
  console.log(problems.length ? problems.join('\n') : `Passed, ${checks} checks.`);
  process.exit(problems.length ? 1 : 0);
})();
