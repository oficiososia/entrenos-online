// Barrido de todas las rutas con un perfil (base|se|maria|ana [deficiencia]): capturas, métricas y axe.
import { chromium, nuevoContexto, ir, medir, axe, guardar, RUTAS, slug, CAP, JERGA } from "./lib.mjs";
const perfil = process.argv[2] || "base";
const def = process.argv[3] || "deuteranopia";
const P = {
  base: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
  se: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  maria: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, css: "html{font-size:200% !important}" },
  mariaHC: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, forcedColors: "active", css: "html{font-size:200% !important}" },
  ana: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce", visionDeficiency: def },
}[perfil];
const browser = await chromium.launch();
const { css, visionDeficiency, ...ctxOpts } = P;
const ctx = await nuevoContexto(browser, { ...ctxOpts, auth: "atleta-prueba" });
const page = await ctx.newPage();
if (visionDeficiency) { const c = await ctx.newCDPSession(page); await c.send("Emulation.setEmulatedVisionDeficiency", { type: visionDeficiency }); }
const res = {};
const tag = perfil === "ana" ? `ana-${def}` : perfil;
for (const r of RUTAS) {
  const nav = await ir(page, r, 1200);
  if (css) { await page.addStyleTag({ content: css }); await page.waitForTimeout(400); }
  const m = await medir(page);
  const ax = perfil === "base" || perfil === "se" ? await axe(page) : [];
  m.jerga = JERGA.filter((j) => m.texto.includes(j));
  await page.screenshot({ path: `${CAP}/per-${tag}-${slug(r)}.png`, fullPage: true }).catch(() => {});
  res[r] = { nav, m, ax };
  console.log(r, nav.status, nav.url, `${nav.ms}ms`, "peq", m.nPeq, "mini", m.nMini, "axe", ax.map((a) => a.id + ":" + a.n).join(","), "scrollW", m.scrollW, m.innerW);
}
guardar(`p1-${tag}.json`, { res, bloqueadas: ctx.bloqueadas });
await browser.close();
