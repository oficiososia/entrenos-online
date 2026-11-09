// Abre Chromium CON VENTANA para que el dueño inicie sesión él mismo con Gonzalo.
// Guarda el storageState en entrenos-atleta/tests/.auth/gonzalo.json (carpeta ignorada por git).
// No escribe ni lee contraseñas. Uso: node login-gonzalo.mjs (desde entrenos-atleta, para resolver playwright)
import { createRequire } from "node:module";
const require = createRequire("C:/Users/migue/Desktop/entrenos-atleta/package.json");
const { chromium } = require("@playwright/test");
const OUT = "C:/Users/migue/Desktop/entrenos-atleta/tests/.auth/gonzalo.json";
const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 } });
const page = await ctx.newPage();
await page.goto("http://localhost:3000/");
console.log("ESPERANDO_LOGIN");
const t0 = Date.now();
let ok = false;
while (Date.now() - t0 < 45 * 60 * 1000) {
  await page.waitForTimeout(2000);
  const cookies = await ctx.cookies();
  const c = cookies.filter((x) => /auth-token/.test(x.name)).map((x) => x.value).join("");
  if (c && !/login|acceso|entrar/i.test(page.url())) { ok = true; break; }
}
if (ok) {
  await page.waitForTimeout(3000);
  await ctx.storageState({ path: OUT });
  console.log("GUARDADO", page.url());
} else console.log("TIMEOUT");
await browser.close();
