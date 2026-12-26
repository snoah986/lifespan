#!/usr/bin/env node
/**
 * Photographs every page of saved lives and lists what looks wrong. Development only; needs Playwright, which is not
 * one of this project's packages. Start the game first (`npm run dev`), then:
 *   node tools/screens.mjs <folder of .json saves> <output folder> [http://localhost:5173] [name,name]
 * Writes <life>--<page>[--<tab>].png and problems-<life>.json.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const [saves, out, url = 'http://localhost:5173', only] = process.argv.slice(2);
if (!saves || !out) { console.error('Use: node tools/screens.mjs <saves folder> <output folder> [address] [names]'); process.exit(1); }
let chromium;
for (const from of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* try the next place */ } }
if (!chromium) { console.error('Playwright is not installed on this computer, so no pictures can be taken.'); process.exit(1); }
mkdirSync(out, { recursive: true });
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Runs in the page. */
function inspect() {
  const found = [];
  const add = (kind, el, text) => { const t = (text ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 90); if (found.filter((f) => f.kind === kind).length < 12 && !found.some((f) => f.kind === kind && f.text === t)) found.push({ kind, text: t, where: String(el.className?.baseVal ?? el.className ?? el.tagName).slice(0, 60) }); };
  const seen = (el) => { const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && el.checkVisibility() && Number(c.opacity) > 0.05 && !el.closest('[aria-hidden="true"], .sr-only, .visually-hidden'); };
  const root = document.querySelector('#root') ?? document.body;
  if (document.documentElement.scrollWidth > innerWidth + 2) found.push({ kind: 'sideways-scroll', text: `${document.documentElement.scrollWidth}px wide`, where: 'page' });
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  // Painted and read back, because colours arrive as rgb, oklch or color-mix.
  const rgb = (s) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = s; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const behind = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.backgroundImage !== 'none') return null; const b = rgb(c.backgroundColor); if (b[3] > 0.95) return b.slice(0, 3); if (b[3] > 0.05) return null; } return null; };
  for (const el of root.querySelectorAll('*')) {
    if (!seen(el)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const c = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (own) {
      if (/\b(undefined|NaN|null|\[object)\b|\{\{|\b[a-z]+_[a-z_]+\b/.test(own)) add('code-words', el, own);
      if (/\b(\w{3,}) \1\b/i.test(own) || / ,|\.\.(?!\.)|\( \)|\s\.(\s|$)/.test(own)) add('text-slip', el, own);
      if (parseFloat(c.fontSize) < 11) add('tiny-text', el, `${c.fontSize}: ${own}`);
      if (el.scrollWidth > el.clientWidth + 2 && c.overflowX === 'hidden' && el.clientWidth > 0) add('cut-off', el, own);
      if (r.right > innerWidth + 2 || r.left < -2) { let e = el, scrolls = false; while ((e = e.parentElement)) if (/auto|scroll|hidden/.test(getComputedStyle(e).overflowX)) scrolls = true; if (!scrolls) add('off-the-side', el, own); }
      const bg = behind(el), fg = rgb(c.color);
      if (bg && fg.length >= 3 && (fg[3] ?? 1) > 0.95) { const a = lum(fg.slice(0, 3)), b = lum(bg); const k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < 3.5 && !el.closest('[disabled]')) add('hard-to-read', el, `${k.toFixed(1)}: ${own}`); }
    }
    if (el.matches('button, a[href], input, select') && !el.disabled) {
      if (!(el.textContent.trim() || el.getAttribute('aria-label') || el.title || el.labels?.length)) add('no-name-button', el, el.outerHTML.slice(0, 80));
      if (el.tabIndex < 0 && el.getAttribute('role') !== 'tab') add('keyboard-cannot-reach', el);
      if (r.height < 22 && el.tagName === 'BUTTON') add('small-button', el, `${Math.round(r.height)}px: ${el.textContent}`);
    }
  }
  // Two pieces of text sitting on top of each other.
  const texts = [...root.querySelectorAll('p,h1,h2,h3,h4,li>span,strong,small,button,dt,dd')].filter((e) => seen(e) && e.children.length === 0 && e.textContent.trim()).slice(0, 400).map((e) => ({ e, r: e.getBoundingClientRect() }));
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i].r, b = texts[j].r; const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 6 && h > 6 && getComputedStyle(texts[i].e).position !== 'sticky' && !texts[i].e.closest('nav,[class*=toast]')) add('overlap', texts[i].e, `“${texts[i].e.textContent.trim().slice(0, 40)}” over “${texts[j].e.textContent.trim().slice(0, 40)}”`); }
  const main = document.querySelector('main') ?? root;
  if (main.innerText.trim().length < 60) found.push({ kind: 'nearly-empty', text: main.innerText.trim(), where: 'main' });
  return found;
}

const browser = await chromium.launch();
for (const file of readdirSync(saves).filter((f) => f.endsWith('.json') && !f.startsWith('problems') && (!only || only.split(',').includes(basename(f, '.json'))))) {
  const life = basename(file, '.json');
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const report = []; let now = 'start';
  page.on('pageerror', (e) => report.push({ page: now, kind: 'crash', text: e.message.slice(0, 160), where: '' }));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) report.push({ page: now, kind: 'console-error', text: m.text().slice(0, 160), where: '' }); });
  await page.addInitScript((j) => { localStorage.setItem('lifespan-save:shot', j); localStorage.setItem('lifespan-save:shot:modified', '1'); }, readFileSync(join(saves, file), 'utf8'));
  await page.goto(url);
  await page.getByRole('button', { name: /continue|load/i }).first().click({ timeout: 25000 });
  await page.locator('.rail').waitFor({ timeout: 25000 });
  await page.waitForTimeout(1200);
  const snap = async (name) => {
    now = name; await page.waitForTimeout(450);
    for (let i = 0; i < 4 && await page.locator('.decision').count(); i++) { await page.locator('.decision button:not([disabled])').last().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400); }
    // Pages scroll inside a frame, so the window grows to fit the longest one.
    const tall = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('main, main *, .rail ~ *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight > 500).map((e) => e.scrollHeight - e.clientHeight)));
    if (tall > 4) { await page.setViewportSize({ width: 1920, height: Math.min(5200, 1080 + tall) }); await page.waitForTimeout(150); }
    await page.screenshot({ path: join(out, `${life}--${name}.png`) });
    report.push(...(await page.evaluate(inspect)).map((f) => ({ page: name, ...f })));
    if (tall > 4) await page.setViewportSize({ width: 1920, height: 1080 });
  };
  const heads = page.locator('.rail-section-head');
  for (let i = 0; i < await heads.count(); i++) {
    const label = slug((await heads.nth(i).getAttribute('aria-label')) ?? `section-${i}`);
    await heads.nth(i).click({ timeout: 4000 }).catch(() => report.push({ page: label, kind: 'cannot-open', text: '', where: '' }));
    await page.waitForTimeout(250);
    // Some pages take the whole screen and carry their own row of pages, so the row is looked up afresh each time.
    const row = async () => page.locator(await page.locator('.takeover-pages button').count() ? '.takeover-pages button' : '.rail-section.open .rail-pages button');
    const clean = (x) => x.replace(/\s*\d+\+?$/, '').trim();
    const names = (await (await row()).allInnerTexts()).map(clean);
    if (!names.length) { await snap(label); continue; }
    for (const title of names) {
      const name = slug(title);
      const links = await row();
      const at = (await links.allInnerTexts()).map(clean).indexOf(title);
      if (at < 0) { report.push({ page: name, kind: 'cannot-open', text: '', where: '' }); continue; }
      await links.nth(at).click({ timeout: 4000, force: true }).catch(() => report.push({ page: name, kind: 'cannot-open', text: '', where: '' }));
      await snap(name);
      const tabs = page.locator('main [role=tab]');
      for (let t = 1; t < Math.min(8, await tabs.count()); t++) {
        const tab = tabs.nth(t); const tabName = slug((await tab.innerText().catch(() => '')).slice(0, 24));
        if (!tabName || (await tab.getAttribute('aria-selected')) === 'true') continue;
        await tab.click({ timeout: 1500 }).catch(() => {});
        await snap(`${name}--${tabName}`);
      }
    }
  }
  writeFileSync(join(out, `problems-${life}.json`), JSON.stringify(report, null, 1));
  console.log(life, report.length, 'findings');
  await page.close();
}
await browser.close();
