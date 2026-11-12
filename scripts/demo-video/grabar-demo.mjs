/**
 * Graba el vídeo demo de Nexo (app del atleta) en móvil vertical, SOLO LECTURA.
 *
 *   cd C:/Users/migue/Desktop/entrenos-atleta   (con el dev en http://localhost:3000)
 *   node C:/Users/migue/Desktop/entrenos-online/scripts/demo-video/grabar-demo.mjs <storageState.json> <carpetaSalida> [seccion1,seccion2…]
 *
 * Garantías de solo lectura: cualquier petición NO-GET a localhost se aborta (así ni un toque
 * perdido guarda, aplaude ni envía); nunca se toca «Marcar hecho», «Saltar», aplausos, comentarios,
 * enviar, buscadores con IA. El rótulo y el puntero se inyectan en el navegador (no se toca el repo).
 * Luego: `convertir.sh` pasa el webm a MP4 H.264 1080p.
 */
import fs from "node:fs";
import { chromium, Demo, INIT, sleep } from "./lib.mjs";

const [state, out, soloArg] = process.argv.slice(2);
const solo = soloArg ? soloArg.split(",") : null;
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
// Calentamiento SIN grabar: el dev compila cada ruta la primera vez (lento y con pantallas de carga).
{
  const w = await browser.newContext({ storageState: state, viewport: { width: 390, height: 844 } });
  const wp = await w.newPage();
  await w.route("http://localhost:3000/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  for (const u of ["/", "/calendario", "/calendario?vista=mes", "/analitica", "/analitica?range=90&metric=hr&sport=all", "/grupo", "/coach", "/ajustes", "/zonas", "/objetivos", "/ajustes/disponibilidad", "/donde-entrenar", "/ajustes/tiempo", "/integraciones", "/ajustes/mejora", "/calendario/dia/" + new Date().toISOString().slice(0, 10)]) {
    await wp.goto("http://localhost:3000" + u, { waitUntil: "load" }).catch(() => {});
    await wp.waitForLoadState("networkidle", { timeout: 25000 }).catch(() => {});
  }
  await w.storageState({ path: state }); // el token de refresco rota: se devuelve a la sesión guardada
  await w.close();
}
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
await ctx.route("http://localhost:3000/**", (route) => {
  const r = route.request();
  if (r.method() !== "GET" && r.method() !== "HEAD") {
    console.log("  [bloqueado]", r.method(), r.url());
    return route.abort();
  }
  return route.continue();
});
let recStart = Date.now();
const page = await ctx.newPage();
recStart = Date.now();
const d = new Demo(page);
d.base = recStart;
const T0 = Date.now();
const shot = async (n) => { try { await page.screenshot({ path: `${out}/chk-${n}.png` }); } catch {} };
const quiero = (s) => !solo || solo.includes(s);
const L = (t) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s] ${t}`);

// ── 1. HOY ──────────────────────────────────────────────────────────────────
if (quiero("hoy")) {
  L("hoy");
  await d.ir("/", 2500);
  fs.writeFileSync(`${out}/offset.txt`, String(Math.max(0, (Date.now() - recStart) / 1000 - 3.2).toFixed(1)));
  await d.rotulo("Hoy: tu entreno y el tiempo, en el mismo sitio", 2600);
  await d.scroll(300, 1500); await d.lee(1600);
  await d.rotulo("La previsión por horas, junto a tu sesión", 2200);
  await d.scroll(320, 1500); await d.lee(1700);
  const duele = page.getByText("Me duele algo", { exact: true });
  if (await duele.count()) {
    await d.mostrar(duele, 0.5);
    await d.rotulo("¿Algo te molesta? Cuéntalo desde aquí", 1400);
    const bx = await duele.first().boundingBox();
    if (bx) await d.mueveCursor(bx.x + bx.width / 2, bx.y + bx.height / 2); // solo se señala, sin tocar
    await d.lee(1800);
  }
  await d.rotulo("Tu semana: tiempo, distancia y carga", 2000);
  await d.scroll(360, 1500); await d.lee(1500);
  const forma = page.getByRole("button", { name: /¿Qué es Tu forma\?/ });
  if (await forma.count()) {
    await d.mostrar(forma, 0.4);
    await d.rotulo("El «?» te explica cada sigla", 1200);
    await d.toca(forma, { espera: 600 });
    await d.rotulo("El «?» te explica cada sigla", 2200, true);
    await shot("glosario");
    await page.keyboard.press("Escape");
    await sleep(1000);
  }
  await shot("hoy-abajo");
  await d.arriba(1300); await d.lee(800);
  const editarHoy = page.getByRole("button", { name: /(Editar|Añadir) cómo fue/ }).first();
  if (await editarHoy.count()) {
    await d.mostrar(editarHoy, 0.5);
    await d.rotulo("Cuenta cómo fue: esfuerzo, sensación, dolor y nota", 1500);
    await d.toca(editarHoy, { espera: 700 });
    await d.rotulo("Sin guardar nada: solo lo enseñamos", 2800, true);
    await shot("feedback");
    await page.keyboard.press("Escape"); // cierra SIN guardar
    await sleep(1200);
    await d.arriba(1000);
  }
  await d.rotulo("Un toque y ves la sesión entera", 1200);
  await d.toca(page.getByRole("link", { name: "Ver la sesión" }), { espera: 2400 });
}

// ── 3. LA SESIÓN POR DENTRO (se llega desde «Ver la sesión») ────────────────
if (quiero("sesion")) {
  L("sesion");
  if (!/calendario\/dia\//.test(page.url())) await d.ir("/calendario/dia/" + new Date().toISOString().slice(0, 10), 2200);
  const reloj = page.getByText(/Según tu reloj/).first();
  if (await reloj.count()) {
    await d.mostrar(reloj, 0.4);
    await d.rotulo("Lo hecho, «según tu reloj»", 2400);
    await d.arriba(900);
  }
  const acor = page.locator("button[aria-expanded][aria-controls]:visible");
  if ((await acor.count()) > 1) {
    await d.rotulo("Varias sesiones el mismo día: se despliegan una a una", 1200);
    await d.toca(acor.nth(1), { espera: 2000 });
    await d.arriba(900);
    await d.toca(acor.nth(1), { espera: 900 });
  }
  await d.rotulo("La sesión por dentro: pasos y zonas con tus ritmos", 2600);
  await d.scroll(330, 1600); await d.lee(1600);
  await d.scroll(330, 1600); await d.lee(1400);
  await shot("sesion-abajo");
  await d.arriba(1300);
  const editar = page.getByRole("button", { name: /(Editar|Añadir) cómo fue/ });
  if (await editar.count()) {
    await d.rotulo("Después, cuenta cómo fue", 900);
    await d.toca(editar, { espera: 1800 });
    await d.rotulo("Esfuerzo, sensación, dolor y una nota", 2800);
    await shot("feedback");
    await d.lee(1600);
    await page.keyboard.press("Escape"); // cierra SIN guardar
    await sleep(1200);
  }
}

// ── 2. CALENDARIO ───────────────────────────────────────────────────────────
if (quiero("calendario")) {
  L("calendario");
  await d.ir("/calendario", 2200);
  await d.rotulo("Calendario: tu semana, día a día", 2400);
  await d.scroll(320, 1500); await d.lee(1500);
  await d.scroll(320, 1500); await d.lee(1200);
  await d.arriba(1200);
  await d.rotulo("O el mes entero de un vistazo", 900);
  await d.toca(page.getByLabel("Vista del calendario").getByText("Mes", { exact: true }), { espera: 2200 });
  await d.scroll(300, 1500); await d.lee(1600);
  await shot("mes");
  await d.arriba(1000);
  await d.toca(page.getByLabel("Vista del calendario").getByText("Semana", { exact: true }), { espera: 1600 });
}

// ── 4. ANALÍTICA ────────────────────────────────────────────────────────────
if (quiero("analitica")) {
  L("analitica");
  await d.ir("/analitica", 2800);
  await d.rotulo("Analítica: cómo llegas y cómo vienes", 2600);
  await d.scroll(340, 1600); await d.lee(1800);
  await d.rotulo("Carga y forma, con métricas gratuitas", 2200);
  await d.scroll(340, 1600); await d.lee(1800);
  await d.rotulo("Tiempo en zonas y tus marcas", 2200);
  await shot("analitica-abajo");
  await d.arriba(1500);
}

// ── 5. GRUPO ────────────────────────────────────────────────────────────────
if (quiero("grupo")) {
  L("grupo");
  await d.ir("/grupo", 2200);
  await d.rotulo("Grupo: entrenas acompañado", 2400);
  await d.scroll(380, 1600); await d.lee(1500);
  await d.rotulo("Meta común, metas del mes y rankings", 2200);
  await d.scroll(420, 1600); await d.lee(1200);
  const hist = page.locator('button[aria-label$="Ver los últimos meses"]');
  if (await hist.count()) {
    await d.mostrar(hist.first(), 0.45);
    await d.rotulo("Toca una meta y ves sus últimos 6 meses", 1300);
    await d.toca(hist.first(), { espera: 600 });
    await d.rotulo("Su historial de los últimos 6 meses", 2600, true);
    await shot("historial");
    await page.keyboard.press("Escape");
    await sleep(1000);
  }
  await d.rotulo("Lo último del grupo, con sus aplausos", 2000);
  await d.scroll(420, 1600); await d.lee(1500);
  const vit = page.locator("#grupo-insignias");
  if (await vit.count()) {
    await d.mostrar(vit, 0.2); // baja hasta la vitrina, con scroll suave
    await d.scroll(10, 300);
    await d.rotulo("Tu vitrina de insignias y las próximas", 2400);
    await d.scroll(300, 1500); await d.lee(1400);
    const prox = page.getByRole("button", { name: /Meta del mes · Total|Meta del mes · Natación|Récord del grupo ·/ }).last();
    if (await prox.count()) {
      await d.rotulo("Y las próximas: meta del mes, récord del grupo…", 1500);
      await d.toca(prox, { espera: 600 });
      await d.rotulo("Cada insignia te dice qué falta", 2400, true);
      await shot("proxima");
      await page.keyboard.press("Escape");
      await sleep(900);
    }
    await shot("grupo-vitrina");
  }
}

// ── 6. COACH ────────────────────────────────────────────────────────────────
if (quiero("coach")) {
  L("coach");
  await d.ir("/grupo", 1800);
  await d.rotulo("Y siempre a mano, tu entrenador", 1200);
  await d.toca(page.getByRole("link", { name: "Entrenador" }), { espera: 2600 });
  await d.rotulo("Chat directo con tu entrenador", 2800);
  await shot("coach");
  await d.lee(1200);
}

// ── 7. AJUSTES ──────────────────────────────────────────────────────────────
if (quiero("ajustes")) {
  L("ajustes");
  await d.ir("/ajustes", 2200);
  await d.rotulo("Ajustes: la app a tu medida", 2400);
  await d.scroll(330, 1500); await d.lee(1200);
  await d.arriba(1000);
  const volver = async () => {
    const a3 = (Date.now() - d.base) / 1000;
    await page.goBack();
    await page.waitForURL((u) => u.pathname === "/ajustes", { timeout: 20000 }).catch(() => {});
    await d.listo();
    d.corta(a3 + 0.3, (Date.now() - d.base) / 1000 - 0.2, 2.0);
    await sleep(700);
  };
  const fila = async (re, rot, scrolls = 1) => {
    const ok = await d.toca(page.locator("a:visible").filter({ hasText: re }), { espera: 300 });
    const a2 = (Date.now() - d.base) / 1000;
    if (!ok) return;
    await page.waitForURL((u) => u.pathname !== "/ajustes", { timeout: 20000 }).catch(() => {});
    await d.listo();
    d.corta(a2 + 0.5, (Date.now() - d.base) / 1000 - 0.2, 2.0);
    await sleep(500);
    await d.rotulo(rot, 1800);
    for (let i = 0; i < scrolls; i++) { await d.scroll(330, 1500); await d.lee(1500); }
    await d.arriba(900);
    await volver();
  };
  await fila(/^Zonas y umbrales/, "Tus zonas y umbrales", 1);
  await fila(/^Objetivos/, "Tus objetivos y carreras", 1);
  await fila(/^Disponibilidad/, "Cuándo puedes entrenar", 1);
  await fila(/^Dónde entrenar/, "Dónde entrenar: rutas, tramos y piscinas", 1);
  await fila(/^Tus sitios para el tiempo/, "Tus sitios para la previsión del tiempo", 1);
  await fila(/^Integraciones/, "Conecta tu reloj o intervals.icu", 1);
  {
    const ok = await d.toca(page.locator("a:visible").filter({ hasText: /^Mandar una mejora/ }), { espera: 300 });
    if (ok) {
      await page.waitForURL((u) => u.pathname !== "/ajustes", { timeout: 20000 }).catch(() => {});
      await d.listo();
      await d.rotulo("¿Un fallo o una idea? Mándala desde aquí", 2200);
      const ta = page.locator("textarea:visible").first();
      if (await ta.count()) {
        await d.toca(ta, { espera: 500 });
        await page.keyboard.type("Estaría bien poder ver mis marcas por temporada.", { delay: 55 }); // ejemplo: NO se envía
        await d.lee(1800);
        await shot("mejora");
      }
      await volver();
    }
  }
  // Descargar app y tutorial (hojas; se cierran sin hacer nada)
  await d.scroll(400, 1400); await d.lee(600);
  const desc = page.getByRole("button", { name: /Descargar app/ });
  if (await desc.count()) {
    await d.toca(desc, { espera: 1600 });
    await d.rotulo("Instálala como app en tu móvil", 2600);
    await page.keyboard.press("Escape"); await sleep(1000);
  }
  const tut = page.getByRole("button", { name: /Ver el tutorial/ });
  if (await tut.count()) {
    await d.toca(tut, { espera: 1800 });
    await d.rotulo("Y si dudas, el tutorial te lo enseña", 2600, true);
    await shot("tutorial");
    const saltar = page.getByRole("button", { name: /^Saltar$/ });
    if (await saltar.count()) await d.toca(saltar, { espera: 900, scrollear: false });
    else await page.keyboard.press("Escape");
    await sleep(800);
  }
}

// ── 8. CIERRE ───────────────────────────────────────────────────────────────
if (quiero("cierre")) {
  L("cierre");
  await d.ir("/", 2200);
  await d.rotulo("Nexo: todo tu entrenamiento, en el bolsillo", 3200);
  await d.quitaRotulo(); await sleep(900);
}

fs.writeFileSync(`${out}/cortes.json`, JSON.stringify(d.cortes));
const vid = page.video();
await ctx.storageState({ path: state });
await ctx.close();
console.log("VIDEO", await vid.path());
await browser.close();
