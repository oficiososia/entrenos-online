// Capturas "largas": detecta el contenedor con scroll y alarga el viewport para ver la pantalla entera.
import { chromium, nuevoContexto, ir, guardar, RUTAS, slug, CAP } from "./lib.mjs";
const browser = await chromium.launch();
const ctx = await nuevoContexto(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const info = {};
for (const r of RUTAS.filter((x) => !x.includes("privacidad"))) {
  await ir(page, r, 1500);
  const h = await page.evaluate(() => {
    let mx = 0;
    document.querySelectorAll("*").forEach((e) => { const s = getComputedStyle(e); if ((s.overflowY === "auto" || s.overflowY === "scroll") && e.scrollHeight > e.clientHeight) mx = Math.max(mx, e.scrollHeight); });
    return Math.max(mx, document.documentElement.scrollHeight);
  });
  const H = Math.min(Math.max(h + 140, 844), 6000);
  await page.setViewportSize({ width: 390, height: H });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${CAP}/per-largo-${slug(r)}.png` });
  info[r] = { alto: h };
  console.log(r, h);
  await page.setViewportSize({ width: 390, height: 844 });
}
guardar("p2-largas.json", info);
await browser.close();
