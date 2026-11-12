/**
 * VÍDEO DEMO FINAL de Nexo (app del atleta) para compartir con el grupo. Móvil vertical, SOLO LECTURA.
 *
 *   cd C:/Users/migue/Desktop/entrenos-atleta   (con el dev en http://localhost:3000)
 *   node C:/Users/migue/Desktop/entrenos-online/scripts/demo-video/grabar-demo-final.mjs <storageState.json> <carpetaSalida> [seccion1,seccion2…]
 *   node C:/Users/migue/Desktop/entrenos-online/scripts/demo-video/convertir.mjs <carpetaSalida> <salida.mp4>
 *
 * Diferencias con `grabar-demo.mjs`: UN solo contexto (el token de refresco rota; el calentamiento
 * del dev se graba y se recorta con offset.txt), guion de 9 secciones (Hoy · sesión · calendario ·
 * analítica · grupo · chat del grupo · entrenador · ajustes · cierre) y toques que no esperan
 * navegación cuando abren una hoja. Toda petición no-GET se aborta; nada se guarda ni se envía.
 */
import fs from "node:fs";
import { chromium, Demo, INIT, sleep } from "./lib.mjs";

const [state, out, soloArg] = process.argv.slice(2);
const solo = soloArg ? soloArg.split(",") : null;
fs.mkdirSync(out, { recursive: true });
const HOY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
const MANANA = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(Date.now() + 86400000));

/** Toque que no espera cambio de URL (abre hojas, pestañas, acordeones). */
class DemoFinal extends Demo {
  /** Como `Demo.ir`, pero el corte empieza ANTES del goto (si no, se ve el documento en blanco y el esqueleto). */
  /** Navega tocando un enlace visible a esa URL (navegación del cliente, con congelado); si no hay, `irGoto`. */
  async ir(url, esperaMs = 1800) {
    const href = new URL(url, "http://localhost:3000");
    const rel = href.pathname + href.search;
    if (new URL(this.page.url()).pathname + new URL(this.page.url()).search === rel) return this.irGoto(url, esperaMs);
    const link = this.page.locator(`a[href="${rel}"]:visible`).last();
    if (await link.count()) { const ok = await this.toca(link, { espera: Math.max(600, esperaMs - 800) }); if (ok) return; }
    return this.irGoto(url, esperaMs);
  }
  async irGoto(url, esperaMs = 1800) {
    const a0 = (Date.now() - this.base) / 1000;
    const href = new URL(url, "http://localhost:3000").href;
    for (let intento = 0; intento < 14; intento++) {
      for (let i = 0; i < 3; i++) {
        try { await this.page.goto(href, { waitUntil: "load", timeout: 60000 }); break; } catch (e) { console.log("  (reintento goto)", url); if (i === 2) throw e; }
      }
      await this.listo();
      await sleep(2000);
      const mal = await this.page.evaluate(() => /No se pudo(ieron)? (cargar|leer)|Prueba a recargar/i.test(document.body.innerText));
      if (!mal || intento === 13) break;
      console.log("  (error de carga en el dev, recargo)", url);
      await sleep(8000);
    }
    this.corta(Math.max(0, a0 - 0.05), (Date.now() - this.base) / 1000 - 1.6, 1.0);
    await sleep(Math.max(0, esperaMs - 1500));
  }
  /** Como `Demo.toca`, pero corta la carga desde 0,35 s tras el toque (el esqueleto de Next sale enseguida). */
  async toca(loc, { espera = 1500, scrollear = true } = {}) {
    const h = loc.first();
    try {
      await h.waitFor({ state: "visible", timeout: 4000 });
      if (scrollear) {
        const box0 = await h.boundingBox(); const vh = this.page.viewportSize().height;
        if (box0 && (box0.y < 90 || box0.y + box0.height > vh - 110)) await this.mostrar(loc, 0.45);
      }
      const box = await h.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await this.mueveCursor(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.add("press"));
      await sleep(160);
      await this.page.evaluate(([x, y]) => { const r = document.createElement("div"); r.className = "__ripple"; r.style.left = x + "px"; r.style.top = y + "px"; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700); }, [x, y]);
      // Congela la pantalla actual encima (sin puntero ni rótulo): mientras carga se ve lo de antes, nunca un esqueleto.
      await this.page.evaluate(() => { for (const id of ["__cur", "__rot"]) { const e = document.getElementById(id); if (e) e.style.visibility = "hidden"; } });
      const png = (await this.page.screenshot({ type: "jpeg", quality: 92 })).toString("base64");
      await this.page.evaluate(() => { for (const id of ["__cur", "__rot"]) { const e = document.getElementById(id); if (e) e.style.visibility = ""; } });
      await this.page.evaluate((src) => { const i = document.createElement("img"); i.id = "__freeze"; i.src = "data:image/jpeg;base64," + src; i.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483640;pointer-events:none;transition:opacity .35s ease"; document.documentElement.appendChild(i); }, png);
      const a1 = (Date.now() - this.base) / 1000;
      const url0 = this.page.url();
      await this.page.mouse.click(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.remove("press"));
      await this.page.waitForURL((u) => u.href !== url0, { timeout: 6000 }).catch(() => {});
      await sleep(500);
      await this.listo();
      await this.page.waitForFunction(() => !document.querySelector('.esqueleto, [aria-busy="true"]'), null, { timeout: 25000 }).catch(() => {});
      await sleep(700);
      this.corta(a1 + 0.4, (Date.now() - this.base) / 1000 - 0.1, 1.0);
      await this.page.evaluate(() => { const i = document.getElementById("__freeze"); if (i) { i.style.opacity = "0"; setTimeout(() => i.remove(), 400); } });
      await sleep(espera);
      return true;
    } catch (e) { console.log("  (no se pudo tocar:", String(e).split("\n")[0], ")"); return false; }
  }
  async pulsa(loc, espera = 1400) {
    const h = loc.first();
    try {
      await h.waitFor({ state: "visible", timeout: 5000 });
      const box0 = await h.boundingBox(); const vh = this.page.viewportSize().height;
      if (box0 && (box0.y < 90 || box0.y + box0.height > vh - 120)) await this.mostrar(loc, 0.45);
      const box = await h.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await this.mueveCursor(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.add("press"));
      await sleep(160);
      await this.page.evaluate(([x, y]) => { const r = document.createElement("div"); r.className = "__ripple"; r.style.left = x + "px"; r.style.top = y + "px"; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700); }, [x, y]);
      await this.page.mouse.click(x, y);
      await this.page.evaluate(() => document.getElementById("__cur")?.classList.remove("press"));
      await sleep(espera);
      return true;
    } catch (e) { console.log("  (no se pudo pulsar:", String(e).split("\n")[0], ")"); return false; }
  }
  async senala(loc, ms = 1200) {
    const b = await loc.first().boundingBox().catch(() => null);
    if (b) await this.mueveCursor(b.x + b.width / 2, b.y + b.height / 2);
    await sleep(ms);
  }
  /** Cursor fuera del contenido (abajo a la derecha, sobre nada que se pulse). */
  async aparta() { await this.mueveCursor(370, 600); }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({
  storageState: state,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  locale: "es-ES",
  timezoneId: "Europe/Madrid",
  permissions: [],
  recordVideo: { dir: out, size: { width: 780, height: 1688 } },
});
await ctx.addInitScript(INIT);
// Sin barras de scroll visibles en la grabación (CSS inyectado; el repo no se toca).
await ctx.addInitScript(() => {
  const add = () => { if (document.getElementById("__noscroll")) return; const s = document.createElement("style"); s.id = "__noscroll"; s.textContent = "*::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}*{scrollbar-width:none!important}"; document.documentElement?.appendChild(s); };
  try { add(); } catch {}
  document.addEventListener("DOMContentLoaded", add);
});
const bloqueadas = [];
await ctx.route("http://localhost:3000/**", (route) => {
  const r = route.request();
  if (r.method() !== "GET" && r.method() !== "HEAD") {
    bloqueadas.push(`${r.method()} ${r.url()}`);
    console.log("  [bloqueado]", r.method(), r.url());
    return route.abort();
  }
  return route.continue();
});
// Tampoco a Supabase directo desde el navegador (escrituras del cliente).
await ctx.route(/supabase\.co\/(rest|storage|functions)\//, (route) => {
  const m = route.request().method();
  if (m !== "GET" && m !== "HEAD" && m !== "OPTIONS") { bloqueadas.push(`${m} ${route.request().url()}`); console.log("  [bloqueado sb]", m, route.request().url()); return route.abort(); }
  return route.continue();
});

const recStart = Date.now();
const page = await ctx.newPage();
const d = new DemoFinal(page);
d.base = recStart;
const T0 = Date.now();
const shot = async (n) => { try { await page.screenshot({ path: `${out}/chk-${n}.png` }); } catch {} };
const quiero = (s) => !solo || solo.includes(s);
const L = (t) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s] ${t}`);
const cerrarHoja = async () => {
  const ok = page.getByRole("dialog").getByRole("button", { name: /^(Entendido|Cerrar|Cancelar)$/ });
  if (await ok.count()) await d.pulsa(ok, 900); else { await page.keyboard.press("Escape"); await sleep(900); }
};

try {
  // ── 0. CALENTAMIENTO (se graba pero se recorta: offset.txt) ───────────────
  L("calentamiento");
  for (const u of ["/", "/?day=" + MANANA, "/calendario", "/calendario?vista=mes", "/calendario/dia/" + HOY, "/calendario/dia/" + MANANA, "/actividades", "/analitica", "/grupo", "/grupo/chat", "/coach", "/ajustes", "/zonas", "/objetivos", "/ajustes/disponibilidad", "/donde-entrenar", "/ajustes/tiempo", "/integraciones", "/ajustes/privacidad", "/ajustes/mejora", "/privacidad", "/terminos"]) {
    await page.goto("http://localhost:3000" + u, { waitUntil: "load", timeout: 120000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  }

  // ── 1. HOY ────────────────────────────────────────────────────────────────
  if (quiero("hoy")) {
    L("hoy");
    await d.ir("/", 2500);
    fs.writeFileSync(`${out}/offset.txt`, String(Math.max(0, (Date.now() - recStart) / 1000 - 3.2).toFixed(1)));
    await d.rotulo("Hoy: tu entreno del día", 2600);
    await d.senala(page.getByRole("link", { name: "Ver la sesión" }), 900);
    // Tira de días
    await d.rotulo("Toca un día y ves lo que toca", 1000);
    await d.toca(page.getByRole("link", { name: /^Vie 13/ }), { espera: 1800 });
    await d.toca(page.getByRole("link", { name: /hoy, / }), { espera: 1200 });
    // El tiempo
    const tiempo = page.getByText("El tiempo", { exact: true }).first();
    await d.mostrar(tiempo, 0.18);
    await d.rotulo("El tiempo por horas, junto a tu entreno", 1600);
    await d.pulsa(page.getByRole("button", { name: "Ver horas siguientes" }), 1600);
    await d.aparta();
    // Me duele algo
    const duele = page.getByRole("link", { name: /Me duele algo/ });
    if (await duele.count()) {
      await d.mostrar(duele, 0.5);
      await d.rotulo("¿Te duele algo? Avisa a tu entrenador", 600);
      await d.senala(duele, 2000);
    }
    // La semana con su selector
    const tabs = page.getByRole("tab", { name: "Distancia" });
    await d.mostrar(tabs, 0.3);
    await d.rotulo("Tu semana: en tiempo, distancia o carga", 1200);
    await d.pulsa(page.getByRole("tab", { name: "Distancia" }), 1500);
    await d.pulsa(page.getByRole("tab", { name: "TSS" }), 1500);
    await d.pulsa(page.getByRole("tab", { name: "Tiempo" }), 1200);
    await shot("hoy-semana");
    await d.aparta();
    await d.arriba(1400); await d.lee(500);
  }

  // ── 2. LA SESIÓN POR DENTRO + «Cómo te ha ido» ────────────────────────────
  if (quiero("sesion")) {
    L("sesion");
    if (new URL(page.url()).pathname !== "/") await d.ir("/", 2000);
    await d.rotulo("Después, cuenta cómo te ha ido", 800);
    await d.pulsa(page.getByRole("button", { name: /(Añadir|Editar) cómo fue/ }), 1200);
    await d.rotulo("Esfuerzo, sensaciones y una nota", 2600, true);
    await shot("feedback");
    await d.rotulo("Aquí no guardamos nada: cancelar", 900, true);
    await cerrarHoja();
    await d.quitaRotulo();
    await d.rotulo("Un toque y ves la sesión por dentro", 1000);
    await d.toca(page.getByRole("link", { name: "Ver la sesión" }), { espera: 1600 });
    await d.rotulo("La sesión, paso a paso", 2400);
    await d.scroll(300, 1500); await d.lee(1500);
    await shot("sesion");
    await d.arriba(1000);
  }

  // ── 3. CALENDARIO ─────────────────────────────────────────────────────────
  if (quiero("calendario")) {
    L("calendario");
    await d.ir("/calendario", 2000);
    await d.rotulo("Calendario: tu semana, día a día", 2400);
    await d.scroll(420, 1800); await d.lee(1500);
    await d.arriba(1100);
    await d.rotulo("O el mes entero de un vistazo", 800);
    await d.toca(page.getByRole("link", { name: "Mes", exact: true }), { espera: 2200 });
    await shot("mes");
    await d.toca(page.getByRole("link", { name: "Semana", exact: true }), { espera: 1200 });
    await d.rotulo("Toca un día para verlo entero", 800);
    await d.toca(page.getByRole("link", { name: new RegExp("^Vie(rnes)? 13 de noviembre") }).last(), { espera: 1600 });
    const acor = page.locator("button[aria-expanded]:visible").filter({ hasText: /Ver la sesión|Plegar la sesión/ });
    const n = await acor.count();
    if (n > 1) {
      await d.rotulo("Varias sesiones: se despliegan una a una", 1200);
      await d.pulsa(acor.nth(1), 2000);
      await shot("acordeon");
      await d.scroll(200, 1200); await d.lee(900);
      await d.arriba(900);
      await d.pulsa(page.locator("button[aria-expanded]:visible").filter({ hasText: /Ver la sesión/ }).first(), 1800);
    }
  }

  // ── 4. ANALÍTICA ──────────────────────────────────────────────────────────
  if (quiero("analitica")) {
    L("analitica");
    await d.ir("/actividades", 1800);
    const carga = page.getByRole("button", { name: "¿Qué es Tu forma?" });
    await d.mostrar(carga, 0.25);
    await d.rotulo("Tu carga y tu forma, semana a semana", 2400);
    await d.pulsa(carga, 900);
    await d.rotulo("El «?» explica cada palabra", 2400, true);
    await shot("glosario");
    await cerrarHoja();
    await d.quitaRotulo();
    await d.ir("/analitica", 2000);
    await d.rotulo("Analítica: totales por deporte", 2200);
    const zonas = page.getByRole("button", { name: "¿Qué es Zonas Z1–Z8?" });
    await d.mostrar(zonas, 0.15);
    await d.rotulo("Cuánto tiempo pasas en cada zona", 2000);
    await d.pulsa(page.getByRole("link", { name: "30 d", exact: true }), 1200);
    await d.scroll(320, 1600); await d.lee(1000);
    const marcas = page.getByText(/Tus mejores marcas/i).first();
    await d.mostrar(marcas, 0.15);
    await d.rotulo("Y tus mejores marcas", 2400);
    await d.lee(600);
    await shot("marcas");
    await d.quitaRotulo();
  }

  // ── 5. GRUPO ──────────────────────────────────────────────────────────────
  if (quiero("grupo")) {
    L("grupo");
    await d.ir("/grupo", 2000);
    await d.rotulo("Grupo: entrenas acompañado", 2200);
    await d.rotulo("La meta común de la semana", 1800);
    const metas = page.getByText(/Metas de noviembre/i).first();
    await d.mostrar(metas, 0.15);
    await d.rotulo("Las metas del mes, por deporte", 1400);
    const hist = page.locator('button[aria-label$="Ver los últimos meses"]');
    if (await hist.count()) {
      await d.pulsa(hist.first(), 900);
      await d.rotulo("Y cómo fueron los últimos meses", 2400, true);
      await shot("historial");
      await cerrarHoja();
      await d.quitaRotulo();
    }
    const rk = page.locator("#grupo-rankings");
    await d.mostrar(rk, 0.2);
    await d.rotulo("Rankings de la semana", 1200);
    const sig = page.getByRole("button", { name: "Ver más rankings" });
    await d.pulsa(sig, 1500);
    await d.pulsa(sig, 1500);
    await shot("rankings");
    await d.pulsa(sig, 1300);
    const ahora = page.getByText(/Ahora en el grupo/i).first();
    await d.mostrar(ahora, 0.2);
    await d.rotulo("Lo último que hace tu grupo", 2200);
    await d.scroll(350, 1600); await d.lee(1000);
    const vit = page.locator("#grupo-insignias");
    if (await vit.count()) {
      await d.mostrar(vit, 0.15);
      await d.rotulo("Tu vitrina de insignias", 2200);
      await d.scroll(320, 1500); await d.lee(1000);
      const prox = page.getByRole("button", { name: /^Primeros 42,2 km corriendo|^100 sesiones hechas/ }).first();
      if (await prox.count()) {
        await d.rotulo("Cada insignia te dice cuánto falta", 600);
        await d.pulsa(prox, 900);
        await d.rotulo("Cada insignia te dice cuánto falta", 2200, true);
        await shot("insignia");
        await cerrarHoja();
      }
      await d.quitaRotulo();
    }
  }

  // ── 6. CHAT DEL GRUPO ─────────────────────────────────────────────────────
  if (quiero("chat")) {
    L("chat");
    await d.quitaRotulo();
    await d.ir("/grupo/chat", 1600);
    await d.rotulo("Chat del grupo: todos y tu entrenador", 2400, true);
    const campo = page.getByRole("textbox", { name: /Mensaje para/ });
    if (await campo.count()) {
      await d.pulsa(campo, 500);
      await page.keyboard.type("¿Quién se apunta al rodaje del sábado?", { delay: 55 });
      await d.rotulo("Escribes y lo ve todo el grupo", 2400, true);
      await shot("chat");
      await d.quitaRotulo();
      // borra el ejemplo (no se envía nada)
      await page.keyboard.press("Control+A"); await page.keyboard.press("Backspace");
      await page.locator("body").evaluate((b) => document.activeElement?.blur());
      await sleep(700);
    }
  }

  // ── 7. CHAT CON EL ENTRENADOR ─────────────────────────────────────────────
  if (quiero("coach")) {
    L("coach");
    if (!/\/grupo/.test(page.url())) await d.ir("/grupo/chat", 1500);
    await d.toca(page.getByRole("link", { name: "Entrenador", exact: true }), { espera: 1400 });
    await d.rotulo("Y a solas con tu entrenador", 2400, true);
    await d.senala(page.getByRole("button", { name: "Grabar un audio" }), 300);
    await d.rotulo("Texto, fotos o audios", 2200, true);
    await shot("coach");
    await d.aparta();
  }

  // ── 8. AJUSTES ────────────────────────────────────────────────────────────
  if (quiero("ajustes")) {
    L("ajustes");
    await d.ir("/ajustes", 2000);
    await d.rotulo("Ajustes: la app a tu medida", 2200);
    const volver = async () => {
      await d.arriba(700);
      await d.toca(page.locator('a[href="/ajustes"]:visible').first(), { espera: 500, scrollear: false });
    };
    const fila = async (re, rot, scrolls = 1, extra) => {
      const ok = await d.toca(page.locator("a:visible").filter({ hasText: re }), { espera: 300 });
      if (!ok) return;
      await d.rotulo(rot, 1800);
      if (extra) await extra();
      for (let i = 0; i < scrolls; i++) { await d.scroll(320, 1500); await d.lee(1300); }
      await d.quitaRotulo();
      await d.arriba(800);
      await volver();
    };
    await fila(/^Zonas y umbrales/, "Tus zonas, con tus ritmos y vatios", 1, async () => {
      await d.pulsa(page.getByRole("tab", { name: "Ciclismo" }).or(page.getByRole("button", { name: "Ciclismo", exact: true })), 1400);
    });
    await fila(/^Objetivos/, "Tus carreras objetivo", 0);
    await fila(/^Disponibilidad/, "Cuándo y con qué puedes entrenar", 0);
    await fila(/^Dónde entrenar/, "Dónde entrenar: rutas y piscinas", 0);
    await fila(/^Tus sitios para el tiempo/, "Tus sitios para ver el tiempo", 0);
    await fila(/^Integraciones/, "Tu reloj, conectado", 0);
    await fila(/^Privacidad y consentimientos/, "Tus permisos: los das y los quitas", 1);
    {
      const ok = await d.toca(page.locator("a:visible").filter({ hasText: /^Mandar una mejora/ }), { espera: 300 });
      if (ok) {
        await d.rotulo("¿Un fallo o una idea? Cuéntalo", 1800);
        await d.pulsa(page.getByRole("tab", { name: "Idea" }), 900);
        const ta = page.locator("textarea:visible").first();
        if (await ta.count()) {
          await d.pulsa(ta, 400);
          await page.keyboard.type("Me gustaría ver mis marcas por temporada.", { delay: 55 }); // ejemplo: NO se envía
          await d.lee(1800);
          await shot("mejora");
        }
        await d.quitaRotulo();
        await page.locator("body").evaluate(() => document.activeElement?.blur());
        await volver();
      }
    }
    const legal = page.locator("a:visible").filter({ hasText: /^Política de privacidad/ });
    await d.mostrar(legal, 0.5);
    await d.rotulo("Y los textos legales, siempre a mano", 600);
    await d.senala(legal, 900);
    await d.senala(page.locator("a:visible").filter({ hasText: /^Términos de uso/ }), 1500);
    await d.quitaRotulo();
  }

  // ── 9. CIERRE ─────────────────────────────────────────────────────────────
  if (quiero("cierre")) {
    L("cierre");
    await d.ir("/", 2000);
    await d.aparta();
    await d.rotulo("Nexo: tu entreno, tu grupo y tu entrenador", 3400);
    await d.quitaRotulo(); await sleep(1000);
  }
} finally {
  fs.writeFileSync(`${out}/cortes.json`, JSON.stringify(d.cortes));
  fs.writeFileSync(`${out}/bloqueadas.txt`, bloqueadas.join("\n"));
  const vid = page.video();
  await ctx.storageState({ path: state }); // el token de refresco rota: se devuelve a la sesión guardada
  await ctx.close();
  console.log("VIDEO", await vid?.path());
  await browser.close();
}
