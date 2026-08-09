import { test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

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
 * correrlo hasta que el informe salga vacío.
 *
 * Las rutas dinámicas se resuelven en vivo (se scrapea el primer enlace real de
 * cada listado), así que el crawl sigue siendo válido aunque cambien los datos.
 *
 * Correr:  npx playwright test tests/e2e/devtest-crawl.spec.ts --project=chromium
 */

const STATIC_ROUTES = [
  "/dashboard",
  "/athletes",
  "/library",
  "/library/new",
  "/periodization",
  "/periodization/nueva",
  "/periodization/comparar",
  "/chat",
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

test.describe("@devtest @auth-required crawl de salud", () => {
  test("recorre todas las rutas y recoge lo que grita", async ({ page }) => {
    test.setTimeout(10 * 60_000); // el dev server compila bajo demanda

    const findings: Finding[] = [];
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
      await visit(`${athlete}/analysis`);
    }

    const plan = await firstHref("/periodization", /^\/periodization\/[0-9a-f-]{36}$/);
    if (plan) {
      await visit(plan);
      await visit(`${plan}/objetivos`);
    }

    const thread = await firstHref("/chat", /^\/chat\/[0-9a-f-]{36}$/);
    if (thread) await visit(thread);

    const doc = await firstHref("/knowledge", /^\/knowledge\/[0-9a-f-]{36}$/);
    if (doc) await visit(doc);

    // ── Informe ──────────────────────────────────────────────────────────
    const out =
      process.env["DEVTEST_OUT"] ??
      path.resolve(process.cwd(), ".qa-shots", "devtest-report.json");
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, JSON.stringify(findings, null, 2), "utf8");

    const byRoute = new Map<string, number>();
    for (const f of findings) byRoute.set(f.route, (byRoute.get(f.route) ?? 0) + 1);
    console.log(`\n=== DEVTEST: ${findings.length} hallazgos ===`);
    for (const [route, n] of [...byRoute].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(n).padStart(3)}  ${route}`);
    }
    console.log(`Informe: ${out}\n`);
  });
});
