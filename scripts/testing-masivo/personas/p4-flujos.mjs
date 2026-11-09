// Complejidad de flujos: toques, pantallas, "pantallazos de scroll" y ms hasta completar cada tarea. Escrituras abortadas.
import { chromium, nuevoContexto, ir, guardar, CAP, BASE } from "./lib.mjs";
const browser = await chromium.launch();
const ctx = await nuevoContexto(browser, { auth: process.env.AUTH || "atleta-prueba", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const R = [];
const cap = (n) => page.screenshot({ path: `${CAP}/per-flujo-${n}.png` }).catch(() => {});

// scroll del contenedor hasta que el locator sea visible; devuelve nº de "pantallas" desplazadas
async function alcanzar(loc) {
  await loc.first().waitFor({ timeout: 8000 }).catch(() => {}); const el = await loc.first().elementHandle({ timeout: 1000 }).catch(() => null);
  if (!el) return null;
  return await el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    let sc = e.parentElement; while (sc && !((getComputedStyle(sc).overflowY === "auto" || getComputedStyle(sc).overflowY === "scroll") && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    const top = r.top + (sc ? sc.scrollTop : scrollY);
    return Math.max(0, Math.round((top - 700) / 560));
  });
}

async function flujo(nombre, pasos, { desde = "/" } = {}) {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(nombre.slice(0, 2))) return;
  const t0 = Date.now();
  const f = { nombre, toques: 0, scrolls: 0, pantallas: 1, ms: 0, notas: [] };
  await ir(page, desde, 1200);
  const ini = Date.now();
  for (const p of pasos) {
    try {
      if (p.loc) {
        const loc = typeof p.loc === "function" ? p.loc(page) : page.locator(p.loc);
        const sc = await alcanzar(loc);
        if (sc == null) { f.notas.push(`NO ENCONTRADO: ${p.d}`); f.fallo = true; break; }
        f.scrolls += sc;
        const url0 = page.url();
        await loc.first().scrollIntoViewIfNeeded().catch(() => {});
        await loc.first().click({ timeout: 15000, force: !!p.force || !!process.env.FORCE });
        f.toques++;
        await page.waitForTimeout(p.espera ?? 1200);
        if (page.url() !== url0) f.pantallas++;
        else if (p.hoja) f.pantallas++;
        f.notas.push(`${p.d}`);
      } else if (p.scroll) { f.scrolls += p.scroll; f.notas.push(`scroll x${p.scroll}: ${p.d}`); }
      else if (p.fin) { f.notas.push(p.fin); }
    } catch (e) { f.notas.push(`ERROR ${p.d}: ${e.message.slice(0, 70)}`); f.fallo = true; break; }
  }
  f.ms = Date.now() - ini;
  await cap(nombre.replace(/\W+/g, "-").toLowerCase());
  R.push(f);
  console.log(f.nombre, "| toques", f.toques, "| scrolls", f.scrolls, "| pantallas", f.pantallas, "|", f.ms + "ms", f.fallo ? "FALLO" : "", "|", f.notas.join(" > "));
}
const rol = (r, n) => (p) => p.getByRole(r, { name: n });
const txt = (t) => (p) => p.getByText(t, { exact: false });

await flujo("01 ver entreno de hoy", [{ fin: "se ve al abrir" }]);
await flujo("02 marcar como me fue (RPE+sensacion+guardar)", [
  { loc: rol("button", /(Añadir|Editar) cómo fue/), d: "Añadir cómo fue", hoja: true },
  { loc: (p) => p.locator('input[type=radio]').nth(5), d: "RPE 5", force: true },
  { loc: (p) => p.getByRole("radio", { name: /Bien/ }).first(), d: "Sensación Bien", force: true },
  { loc: rol("button", /Guardar/), d: "Guardar (abortado)", espera: 800 },
]);
await flujo("03 marcar hecho segun el plan", [{ loc: rol("button", /Hecho según el plan/), d: "Hecho según el plan (abortado)" }]);
await flujo("04 ver mi semana", [{ loc: rol("link", /^Calendario$/), d: "pestaña Calendario" }]);
await flujo("05 ver el tiempo con hora recomendada", [{ loc: rol("link", /El tiempo: Ahora/), d: "píldora del tiempo" }]);
await flujo("06 avisar de una molestia (desde Hoy)", [{ loc: rol("button", /Tu lesión/), d: "Tu lesión", hoja: true }]);
await flujo("07 hablar con mi entrenador", [
  { loc: rol("link", /^Grupo$/), d: "pestaña Grupo" },
  { loc: rol("link", /^Entrenador$/), d: "conmutador Entrenador" },
  { loc: rol("textbox", /Mensaje para tu entrenador/), d: "foco en el mensaje" },
]);
await flujo("08 ver mi carga (CTL/ATL)", [{ loc: rol("link", /Analítica/), d: "pestaña Analítica" }]);
await flujo("09 ver mi carga desde Hoy (Ver la carga)", [{ loc: rol("link", /Ver la carga/), d: "Ver la carga (al final de Hoy)" }]);
await flujo("10 conectar el reloj", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("link", /Integraciones/), d: "Integraciones" },
]);
await flujo("11 mandar el entreno al reloj (Hoy)", [{ loc: rol("button", /al reloj/), d: "Enviar «Carrera» al reloj", hoja: true }]);
await flujo("12 cambiar mi disponibilidad", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("link", /Disponibilidad/), d: "Disponibilidad" },
  { loc: rol("button", /^miércoles/), d: "activar miércoles" },
]);
await flujo("13 apuntar una carrera", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("link", /Objetivos/), d: "Objetivos" },
  { loc: rol("button", /Añadir objetivo/), d: "Añadir objetivo", hoja: true },
]);
await flujo("14 entender mis zonas", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("link", /Zonas y umbrales/), d: "Zonas y umbrales" },
]);
await flujo("15 ver mi grupo", [{ loc: rol("link", /^Grupo$/), d: "pestaña Grupo" }]);
await flujo("16 instalar la app", [{ loc: rol("button", /Descargar app/), d: "Descargar app (final de Hoy)", hoja: true }]);
await flujo("17 activar avisos", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("button", /Activar avisos/), d: "Activar avisos (deshabilitado)", force: true },
]);
await flujo("18 descargar mis datos", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { fin: "Descargar mis datos = enlace GET a /api/mis-datos; no pulsado (descarga)" },
]);
await flujo("19 borrar mi cuenta", [
  { loc: rol("link", /Ajustes/), d: "pestaña Ajustes" },
  { loc: rol("link", /Borrar mi cuenta/), d: "Borrar mi cuenta" },
]);
await flujo("20 cerrar sesion y volver (login)", [{ loc: rol("link", /Ajustes/), d: "Ajustes" }]);
guardar("p4-flujos.json", { R, bloqueadas: ctx.bloqueadas });
console.log("\nESCRITURAS ABORTADAS:", ctx.bloqueadas.length, ctx.bloqueadas.slice(0, 6).map((u) => u.slice(0, 90)));
await browser.close();
