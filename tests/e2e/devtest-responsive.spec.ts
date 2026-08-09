import { test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * devtest-responsive — ¿se sale algo de la pantalla en móvil?
 *
 * El desborde horizontal es el fallo responsive que más se cuela: no rompe
 * nada, no sale en consola y ningún test unitario lo ve — pero en el móvil del
 * entrenador aparece una barra de scroll lateral y media tabla fuera de campo.
 *
 * Mide dos cosas por ruta, a 390px (iPhone 14) y 768px (tablet):
 *   - desborde del documento (`scrollWidth > clientWidth`),
 *   - qué elementos concretos se salen (los 5 peores, con su selector), para
 *     que el arreglo sea quirúrgico y no "a ver si con overflow-hidden cuela".
 *
 * Correr:  npx playwright test tests/e2e/devtest-responsive.spec.ts --project=chromium
 */

const ROUTES = [
  "/dashboard",
  "/athletes",
  "/library",
  "/periodization",
  "/periodization/nueva",
  "/chat",
  "/agentes",
  "/metodologias",
  "/knowledge",
  "/mensajes",
  "/sessions/new",
  "/perfil",
  "/settings",
  "/usage",
];

const VIEWPORTS = [
  { name: "móvil-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
];

interface Overflow {
  viewport: string;
  route: string;
  docScrollWidth: number;
  viewportWidth: number;
  worst: Array<{ tag: string; cls: string; width: number; right: number }>;
}

test.describe("@devtest @auth-required desborde horizontal", () => {
  test("ninguna ruta debe salirse de la pantalla", async ({ page }) => {
    test.setTimeout(10 * 60_000);
    const overflows: Overflow[] = [];

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ROUTES) {
        try {
          await page.goto(route, {
            waitUntil: "domcontentloaded",
            timeout: 90_000,
          });
          await page.waitForTimeout(2_000);
        } catch {
          continue; // la ruta ya se reporta en devtest-crawl
        }

        const result = await page.evaluate(() => {
          const doc = document.documentElement;
          const vw = doc.clientWidth;
          const worst: Array<{
            tag: string;
            cls: string;
            width: number;
            right: number;
          }> = [];

          if (doc.scrollWidth > vw + 1) {
            for (const el of Array.from(document.body.querySelectorAll("*"))) {
              const r = el.getBoundingClientRect();
              // Se sale por la derecha y es visible (ignora los ocultos).
              if (r.right > vw + 1 && r.width > 0 && r.height > 0) {
                worst.push({
                  tag: el.tagName.toLowerCase(),
                  cls: (el.className?.toString() ?? "").slice(0, 90),
                  width: Math.round(r.width),
                  right: Math.round(r.right),
                });
              }
            }
          }
          worst.sort((a, b) => b.right - a.right);
          return {
            docScrollWidth: doc.scrollWidth,
            viewportWidth: vw,
            worst: worst.slice(0, 5),
          };
        });

        if (result.docScrollWidth > result.viewportWidth + 1) {
          overflows.push({ viewport: vp.name, route, ...result });
        }
      }
    }

    const out =
      process.env["DEVTEST_OUT"] ??
      path.resolve(process.cwd(), ".qa-shots", "devtest-responsive.json");
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, JSON.stringify(overflows, null, 2), "utf8");

    console.log(`\n=== DESBORDES: ${overflows.length} ===`);
    for (const o of overflows) {
      console.log(
        `  ${o.viewport} ${o.route}: ${o.docScrollWidth}px en ${o.viewportWidth}px`,
      );
      for (const w of o.worst.slice(0, 2)) {
        console.log(`      <${w.tag}> w=${w.width} right=${w.right} .${w.cls}`);
      }
    }
    console.log(`Informe: ${out}\n`);
  });
});
