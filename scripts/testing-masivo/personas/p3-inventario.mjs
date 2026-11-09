// Lista los controles interactivos visibles de rutas clave (para planificar flujos).
import { chromium, nuevoContexto, ir } from "./lib.mjs";
const rutas = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await nuevoContexto(browser, { auth: process.env.AUTH || "atleta-prueba", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
for (const r of rutas) {
  await ir(page, r, 1500);
  const l = await page.evaluate(() => [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=switch]")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }).map((e) => `${e.tagName.toLowerCase()}${e.getAttribute("href") ? "→" + e.getAttribute("href") : ""} [${(e.getAttribute("aria-label") || e.innerText || e.value || "").trim().replace(/\s+/g, " ").slice(0, 45)}]${e.disabled ? " (disabled)" : ""}`));
  console.log("\n### " + r + "\n" + l.join("\n"));
}
await browser.close();
