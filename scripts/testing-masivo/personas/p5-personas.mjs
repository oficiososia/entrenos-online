// Marcos (teclado), recién llegado (tutorial), Juan (lesión), hojas de Hoy. Escrituras abortadas.
import { chromium, nuevoContexto, ir, guardar, CAP } from "./lib.mjs";
const browser = await chromium.launch();
const out = {};
const nom = (e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 45);

// ---- Marcos: solo teclado
{
  const ctx = await nuevoContexto(browser, { auth: process.env.AUTH || "atleta-prueba", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const M = {};
  for (const ruta of ["/", "/calendario/dia/2026-11-09", "/ajustes", "/grupo"]) {
    await ir(page, ruta, 1500);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const seq = [];
    for (let i = 0; i < 70; i++) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        const s = getComputedStyle(e);
        const nombre = (e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 45);
        const vis = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
        return { n: `${e.tagName.toLowerCase()}${e.type ? "[" + e.type + "]" : ""} ${nombre}`, vis };
      });
      seq.push(f);
      if (i === 0 && ruta === "/") await page.screenshot({ path: `${CAP}/per-marcos-foco-1.png` });
    }
    M[ruta] = seq;
    const idx = (re) => seq.findIndex((s) => s && re.test(s.n));
    console.log("\nMARCOS", ruta, "| 1º:", seq[0]?.n, "| tabs a 'Hecho'", idx(/Hecho según/) + 1, "| a 'Guardar'", idx(/Guardar/) + 1, "| a tabbar 'Calendario'", idx(/^a Calendario$/) + 1, "| sin foco visible:", seq.filter((s) => s && !s.vis).length, "/", seq.length);
    console.log(seq.slice(0, 24).map((s, i) => `${i + 1}:${s ? s.n + (s.vis ? "" : " (sin anillo)") : "∅"}`).join("\n"));
  }
  // árbol aria de Hoy
  await ir(page, "/", 1500);
  const snap = await page.locator("body").ariaSnapshot().catch((e) => "ERR " + e.message);
  M.ariaHoy = snap.split("\n").slice(0, 90).join("\n");
  console.log("\nARIA HOY (90 líneas)\n" + M.ariaHoy);
  out.marcos = M;
  await ctx.close();
}

// ---- Recién llegado: tutorial en un dispositivo sin localStorage
{
  const ctx = await nuevoContexto(browser, { auth: process.env.AUTH || "atleta-prueba", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, sinLocal: true });
  const page = await ctx.newPage();
  await ir(page, "/", 2500);
  await page.screenshot({ path: `${CAP}/per-nuevo-01-primera.png` });
  const pasos = [];
  for (let i = 0; i < 16; i++) {
    const t = await page.evaluate(() => { const d = document.querySelector('[role=dialog],[data-tour-globo],[aria-modal]'); return d ? d.innerText.replace(/\s+/g, " ").slice(0, 220) : null; });
    pasos.push(t);
    if (i < 3 || i === 8) await page.screenshot({ path: `${CAP}/per-nuevo-paso-${i + 2}.png` });
    const sig = page.getByRole("button", { name: /Siguiente|Continuar|Entendido|Empezar|Vale/ }).first();
    if (!(await sig.count())) break;
    await sig.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1300);
  }
  console.log("\nTUTORIAL pasos:", pasos.filter(Boolean).length); console.log(pasos.map((p, i) => `${i + 1}: ${p}`).join("\n"));
  out.tutorial = pasos;
  await ctx.close();
}

// ---- Juan y hojas de Hoy
{
  const ctx = await nuevoContexto(browser, { auth: process.env.AUTH || "atleta-prueba", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const hojas = [["Tu lesión", /Tu lesión/, "juan-lesion"], ["Añadir cómo fue", /Añadir cómo fue/, "hoja-comofue"], ["Enviar al reloj", /Enviar «Carrera» al reloj/, "hoja-reloj"], ["Mandar al reloj", /Mandar al reloj/, "hoja-mandar"], ["Descargar app", /Descargar app/, "hoja-instalar"], ["Avisos", /Avisos/, "hoja-avisos"]];
  out.hojas = {};
  for (const [n, re, f] of hojas) {
    await ir(page, "/", 2500);
    await page.evaluate(() => { localStorage.setItem("entrenos:tutorial-visto:v2", "1"); });
    const b = page.getByRole("button", { name: re }).first();
    await b.scrollIntoViewIfNeeded().catch(() => {});
    await b.click({ timeout: 5000, force: true }).catch((e) => console.log("no click", n));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${CAP}/per-${f}.png` });
    const t = await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); return d ? d.innerText.replace(/\s+/g, " ").slice(0, 700) : "(sin diálogo)"; });
    out.hojas[n] = t; console.log("\nHOJA", n, "→", t);
  }
  // pantallas de Pablo / escéptico: texto de analítica y actividad
  for (const r of ["/analitica", "/actividades"]) {
    await ir(page, r, 2000);
    const t = await page.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 1500));
    console.log("\nTEXTO", r, "→", t);
  }
  await ir(page, "/actividades", 1500);
  const a = page.locator('a[href^="/actividades/"]').first();
  if (await a.count()) { await a.click(); await page.waitForTimeout(6000); await page.screenshot({ path: `${CAP}/per-pablo-actividad.png` }); console.log("\nACTIVIDAD:", (await page.evaluate(() => document.body.innerText.replace(/\n+/g, " | "))).slice(0, 900)); }
  await ctx.close();
}
guardar("p5-personas.json", out);
await browser.close();
