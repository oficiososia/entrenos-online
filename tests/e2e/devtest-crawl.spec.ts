import { test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

import {
  AUTH_SIGNAL_SELECTOR,
  waitForAuthVerdict,
} from "../helpers/session-probe";

/**
 * devtest-crawl — RECORRIDO DE SALUD de toda la app del coach.
 *
 * No prueba comportamiento: prueba que NADA GRITA. Recorre cada ruta con la
 * sesión pre-grabada y captura lo que un dev vería con las DevTools abiertas:
 *
 *   - `pageerror`  → excepciones no capturadas (lo más grave: algo se rompió),
 *   - `console`    → errores/avisos de React (hydration mismatch, keys, act…),
 *   - `response`   → peticiones ≥400 (RSC payloads, APIs, imágenes rotas).
 *
 * Escribe un informe JSON (`DEVTEST_OUT`, por defecto `.qa-shots/`) para poder
 * comparar entre iteraciones: la gracia es correrlo, arreglar, y volver a
 * correrlo hasta que el informe salga sin hallazgos.
 *
 * EL INFORME DICE CONTRA QUÉ CORRIÓ (2026-09-21). Antes era un array pelado:
 * `[]` cuando no había hallazgos, sin baseURL, sin rutas, sin si había sesión
 * — así que un 0 era indistinguible de «no se recorrió nada». Pasó de verdad:
 * con una cookie de dominio `localhost` contra producción, el crawl recorrió
 * las 22 rutas SIN AUTENTICAR (todas redirigen a /login, que carga bien y no
 * grita) y reportó 0. Ahora el informe es un objeto con `baseURL`,
 * `authenticated`, `authSignal`, `routesVisited` y `findings` — y si el crawl
 * no está autenticado, FALLA en vez de salir en verde: un cero sin sesión no
 * prueba nada.
 *
 * Las rutas dinámicas se resuelven en vivo (se scrapea el primer enlace real de
 * cada listado), así que el crawl sigue siendo válido aunque cambien los datos.
 *
 * Correr:  npx playwright test tests/e2e/devtest-crawl.spec.ts --project=chromium
 */

const STATIC_ROUTES = [
  "/dashboard",
  "/athletes",
  "/athletes?vista=temporada",
  "/library",
  "/library/new",
  "/agentes",
  "/metodologias",
  "/knowledge",
  "/knowledge/new",
  "/mensajes",
  "/sessions/new",
  "/perfil",
  "/settings",
  "/usage",
];

/** Ruido conocido que NO es un fallo de la app (extensiones, HMR de dev). */
const IGNORE = [
  /Download the React DevTools/i,
  /\[Fast Refresh\]/i,
  /react-devtools/i,
  /webpack-hmr|_next\/static\/webpack/i,
];

interface Finding {
  route: string;
  kind: "pageerror" | "console" | "http";
  detail: string;
}

/** Lo que se guarda en disco: el resultado Y las condiciones en que se obtuvo. */
interface Report {
  baseURL: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  /** ¿El crawl iba con sesión de coach? Sin esto, un 0 hallazgos no prueba nada. */
  authenticated: boolean;
  /** Qué señal positiva se vio (o por qué se concluyó que no había sesión). */
  authSignal: string | null;
  authDetail: string;
  routesVisited: string[];
  routeCount: number;
  findingCount: number;
  findings: Finding[];
}

test.describe("@devtest @auth-required crawl de salud", () => {
  test("recorre todas las rutas y recoge lo que grita", async ({ page, baseURL }) => {
    test.setTimeout(10 * 60_000); // el dev server compila bajo demanda

    const startedAt = new Date();
    const findings: Finding[] = [];
    const routesVisited: string[] = [];
    let current = "";

    page.on("pageerror", (err) => {
      const detail = `${err.name}: ${err.message}`;
      if (IGNORE.some((r) => r.test(detail))) return;
      findings.push({ route: current, kind: "pageerror", detail });
    });

    page.on("console", (msg) => {
      if (msg.type() !== "error" && msg.type() !== "warning") return;
      const detail = `[${msg.type()}] ${msg.text()}`;
      if (IGNORE.some((r) => r.test(detail))) return;
      findings.push({ route: current, kind: "console", detail });
    });

    page.on("response", (res) => {
      if (res.status() < 400) return;
      const url = res.url();
      if (IGNORE.some((r) => r.test(url))) return;
      findings.push({
        route: current,
        kind: "http",
        detail: `${res.status()} ${res.request().method()} ${url}`,
      });
    });

    /** Navega y deja respirar al cliente (hydration + fetches iniciales). */
    async function visit(route: string): Promise<void> {
      current = route;
      routesVisited.push(route);
      try {
        await page.goto(route, {
          waitUntil: "domcontentloaded",
          timeout: 90_000,
        });
        await page.waitForTimeout(3_000);
      } catch (e) {
        findings.push({
          route,
          kind: "pageerror",
          detail: `NAVEGACIÓN FALLÓ: ${(e as Error).message.split("\n")[0]}`,
        });
      }
    }

    // ── 0) ¿Este crawl va autenticado? ───────────────────────────────────
    // Se comprueba ANTES de recorrer nada y de forma afirmativa (la señal solo
    // existe dentro de app/(app)/layout.tsx). Sin sesión, las 22 rutas
    // redirigen a /login — que carga bien y no grita — y el informe sale en 0.
    current = "/dashboard";
    let authenticated = false;
    let authSignal: string | null = null;
    let authDetail = "";
    try {
      await page.goto("/dashboard", { waitUntil: "domcontentloaded", timeout: 90_000 });
      const verdict = await waitForAuthVerdict(page, 30_000);
      authenticated = verdict.status === "authenticated";
      authSignal = verdict.status === "authenticated" ? verdict.signal : null;
      authDetail =
        verdict.status === "authenticated"
          ? `señal vista en ${verdict.url}`
          : `${verdict.status}: ${verdict.reason} (URL: ${verdict.url})`;
    } catch (e) {
      authDetail = `no se pudo comprobar la sesión: ${(e as Error).message.split("\n")[0]}`;
    }
    console.log(
      `[devtest] baseURL=${baseURL} · autenticado=${authenticated}` +
        (authSignal ? ` (${authSignal})` : ` — ${authDetail}`),
    );

    for (const route of STATIC_ROUTES) await visit(route);

    // ── Rutas dinámicas: se resuelve el primer enlace real de cada listado ──
    async function firstHref(from: string, pattern: RegExp): Promise<string | null> {
      current = from;
      try {
        await page.goto(from, { waitUntil: "domcontentloaded", timeout: 90_000 });
        await page.waitForTimeout(2_000);
        const hrefs = await page.locator("a[href]").evaluateAll((els) =>
          els.map((e) => (e as HTMLAnchorElement).getAttribute("href") ?? ""),
        );
        return hrefs.find((h) => pattern.test(h)) ?? null;
      } catch {
        return null;
      }
    }

    const athlete = await firstHref("/athletes", /^\/athletes\/[0-9a-f-]{36}$/);
    if (athlete) {
      await visit(athlete);
      await visit(`${athlete}?tab=zones`); // tabs deep-link recién añadidos
      // Las pestañas de la ficha con ruta propia (24-oct-2026: «Análisis y
      // carga» se partió en PMC, Carga y Actividades).
      await visit(`${athlete}/pmc`);
      await visit(`${athlete}/carga`);
      await visit(`${athlete}/actividades`);
      // La temporada del atleta (mapa) y su Foto: desde el 15-oct-2026, el
      // sitio de sus planes (`/periodization` ya solo redirige aquí).
      await visit(`${athlete}/temporada`);
      await visit(`${athlete}/temporada?vista=foto`);
    }

    const doc = await firstHref("/knowledge", /^\/knowledge\/[0-9a-f-]{36}$/);
    if (doc) await visit(doc);

    // ── Informe ──────────────────────────────────────────────────────────
    const finishedAt = new Date();
    const report: Report = {
      baseURL: baseURL ?? process.env["E2E_BASE_URL"] ?? "(desconocido)",
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      authenticated,
      authSignal,
      authDetail,
      routesVisited,
      routeCount: routesVisited.length,
      findingCount: findings.length,
      findings,
    };

    const out =
      process.env["DEVTEST_OUT"] ??
      path.resolve(process.cwd(), ".qa-shots", "devtest-report.json");
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, JSON.stringify(report, null, 2), "utf8");

    const byRoute = new Map<string, number>();
    for (const f of findings) byRoute.set(f.route, (byRoute.get(f.route) ?? 0) + 1);
    console.log(
      `\n=== DEVTEST: ${findings.length} hallazgos en ${routesVisited.length} rutas ` +
        `· ${report.baseURL} · ${authenticated ? `autenticado (${authSignal})` : "SIN SESIÓN"} ===`,
    );
    for (const [route, n] of [...byRoute].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(n).padStart(3)}  ${route}`);
    }
    console.log(`Informe: ${out}\n`);

    // Un crawl sin sesión no mide la app del coach: recorre la pantalla de
    // login 22 veces. Se falla DESPUÉS de escribir el informe (para que quede
    // la constancia de contra qué corrió) y no antes.
    if (!authenticated) {
      throw new Error(
        `[devtest] ✗ EL CRAWL CORRIÓ SIN SESIÓN — sus ${findings.length} hallazgos no prueban nada.\n` +
          `  baseURL: ${report.baseURL}\n` +
          `  Señal buscada: ${AUTH_SIGNAL_SELECTOR}\n` +
          `  Detalle: ${authDetail}\n` +
          `  Sin sesión todas las rutas redirigen a /login, que carga bien y no grita.\n` +
          `  Acción: 'npx playwright test --project=setup' contra ESE baseURL.\n` +
          `  Informe (con las condiciones del run): ${out}`,
      );
    }
  });
});
