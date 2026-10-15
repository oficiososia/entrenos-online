/**
 * TEMPORAL — la rampa tipográfica, mirada en pantalla. BORRAR al terminar.
 *
 * Su queja (2026-08-17): «letras no legibles, tamaños, y mucha info». Esto no
 * afirma nada sobre el diseño: MIDE el `font-size` computado de cada nodo con
 * texto y lista lo que baje de 12 px, que es el suelo de la rampa. Además saca
 * capturas para mirarlas.
 *
 * No escribe NADA: solo navega y lee. El servidor tiene que estar ya en el 3000.
 *
 *   npx playwright test tests/e2e/tmp-tipografia.spec.ts --project=chromium --no-deps
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), ".qa-shots", "tipografia");
const LONG = 180_000;

test.setTimeout(900_000);
test.use({ navigationTimeout: LONG, actionTimeout: 30_000 });

function out(name: string): string {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  return path.join(OUT_DIR, `${name}.png`);
}

/**
 * Todo nodo con texto visible, con su tamaño real y su par color/fondo.
 * El fondo se busca subiendo por los ancestros hasta encontrar uno no
 * transparente: `bg-muted/20` sobre `card` es el par que de verdad se ve.
 */
async function medir(page: Page) {
  return page.evaluate(() => {
    /**
     * `getComputedStyle` devuelve `lab()` / `oklab()` en este proyecto (los
     * tokens son oklch), y parsear esos números como si fueran RGB da ratios
     * inventados. El canvas hace la conversión de verdad: se pinta el color y
     * se lee el píxel compuesto en sRGB. Es el método que ya usó la auditoría
     * de contraste de `globals.css`.
     */
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    const cache = new Map<string, [number, number, number, number]>();
    function aSRGB(css: string, fondo: [number, number, number]): [number, number, number, number] {
      const clave = `${css}|${fondo.join(",")}`;
      const hit = cache.get(clave);
      if (hit) return hit;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = `rgb(${fondo[0]} ${fondo[1]} ${fondo[2]})`;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = css; // si el color no es válido, conserva el anterior
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const px: [number, number, number, number] = [d[0]!, d[1]!, d[2]!, d[3]!];
      cache.set(clave, px);
      return px;
    }

    const filas: Array<{
      px: number;
      color: string;
      fondo: string;
      rgbColor: [number, number, number, number];
      rgbFondo: [number, number, number, number];
      texto: string;
      clases: string;
    }> = [];
    const it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const vistos = new Set<Element>();
    let n: Node | null;
    while ((n = it.nextNode())) {
      const txt = (n.nodeValue ?? "").trim();
      if (!txt) continue;
      const el = n.parentElement;
      if (!el || vistos.has(el)) continue;
      vistos.add(el);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      // El fondo REAL: se apilan todas las capas semitransparentes desde la
      // raíz hasta el nodo. Un `bg-muted/20` dentro de una tarjeta no se ve
      // sobre `muted`, se ve sobre lo que haya compuesto debajo.
      const capas: string[] = [];
      let p: Element | null = el;
      while (p) {
        const b = getComputedStyle(p).backgroundColor;
        if (b && b !== "rgba(0, 0, 0, 0)" && b !== "transparent") capas.unshift(b);
        p = p.parentElement;
      }
      let fondo: [number, number, number] = [255, 255, 255];
      for (const capa of capas) {
        const c = aSRGB(capa, fondo);
        fondo = [c[0], c[1], c[2]];
      }
      const rgbColor = aSRGB(cs.color, fondo);
      filas.push({
        px: parseFloat(cs.fontSize),
        color: cs.color,
        fondo: `rgb(${fondo.join(", ")})`,
        rgbColor,
        rgbFondo: [fondo[0], fondo[1], fondo[2], 255],
        texto: txt.slice(0, 60),
        clases: el.className?.toString?.().slice(0, 90) ?? "",
      });
    }
    return filas;
  });
}

/** El dev server compila bajo demanda y a veces aborta la primera navegación. */
async function ir(page: Page, ruta: string) {
  for (let intento = 1; intento <= 4; intento++) {
    const ok = await page
      .goto(ruta, { waitUntil: "domcontentloaded", timeout: LONG })
      .then(() => true)
      .catch(() => false);
    if (ok) {
      await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
      return;
    }
    await page.waitForTimeout(4_000);
  }
  throw new Error(`no se pudo abrir ${ruta}`);
}

/** sRGB ya compuesto → luminancia relativa WCAG. */
function lum(px: readonly number[]): number {
  const [r, g, b] = [0, 1, 2].map((i) => {
    const s = (px[i] ?? 0) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(color: readonly number[], fondo: readonly number[]): number {
  const c = lum(color);
  const f = lum(fondo);
  const [hi, lo] = c > f ? [c, f] : [f, c];
  return (hi + 0.05) / (lo + 0.05);
}

async function informe(page: Page, nombre: string) {
  await page.waitForTimeout(4_000);
  const filas = await medir(page);
  const cuenta = new Map<number, number>();
  for (const f of filas) cuenta.set(f.px, (cuenta.get(f.px) ?? 0) + 1);
  const escala = [...cuenta.entries()].sort((a, b) => a[0] - b[0]);
  const pequenos = filas.filter((f) => f.px < 12);

  // CONTRASTE: AA pide 4,5:1 para texto normal. Todo lo de la rampa está por
  // debajo de 18px, así que no hay excepción de «texto grande» que valga.
  const flojos = new Map<string, { r: number; texto: string; clases: string }>();
  for (const f of filas) {
    // Los iconos y glifos decorativos no son texto: WCAG les pide 3:1, no 4,5.
    // Aquí solo se juzga TEXTO, así que se descartan los nodos de 1-2 glifos
    // sin letras (·, ▼, ①) para no llenar el informe de falsos positivos.
    if (!/[a-záéíóúñ0-9]/i.test(f.texto)) continue;
    const r = ratio(f.rgbColor, f.rgbFondo);
    if (r >= 4.5) continue;
    const clave = `rgb(${f.rgbColor.slice(0, 3).join(",")}) sobre ${f.fondo}`;
    if (!flojos.has(clave)) flojos.set(clave, { r, texto: f.texto, clases: f.clases });
  }

  console.log(`\n===== ${nombre} =====`);
  console.log("  tamaños en pantalla:", escala.map(([p, c]) => `${p}px×${c}`).join("  "));
  console.log(`  nodos por debajo de 12px: ${pequenos.length}`);
  for (const f of pequenos.slice(0, 25)) {
    console.log(`    ${f.px}px  "${f.texto}"  [${f.clases}]`);
  }
  console.log(`  pares color/fondo por debajo de 4,5:1: ${flojos.size}`);
  for (const [par, v] of [...flojos.entries()].sort((a, b) => a[1].r - b[1].r).slice(0, 10)) {
    console.log(`    ${v.r.toFixed(2)}:1  ${par}  "${v.texto}"  [${v.clases.slice(0, 60)}]`);
  }
  await page.screenshot({ path: out(nombre), fullPage: true });
  return { escala, pequenos, flojos };
}

test.describe("@auth-required rampa tipográfica", () => {
  test("las pantallas que él mira", async ({ page }) => {
    const resumen: string[] = [];

    // 1. La biblioteca
    await ir(page, "/library");
    expect(page.url(), "sesión caducada: rehaz tests/.auth/coach.json").not.toContain("/login");
    const r1 = await informe(page, "01-library");
    resumen.push(`/library → ${r1.pequenos.length} nodos <12px · ${r1.flojos.size} pares flojos`);

    // 2. La celda que él nombró
    await ir(page, "/library/celda/natacion/Z4/desarrollo_habilidad");
    const r2 = await informe(page, "02-celda-natacion-Z4");
    resumen.push(`/library/celda/… → ${r2.pequenos.length} nodos <12px · ${r2.flojos.size} pares flojos`);

    // 3 y 4. Los dos bloques, con la rejilla de la celda ABIERTA (es donde
    // vivían los 10px: la tabla, la leyenda y los avisos por casilla).
    for (const id of [512, 21]) {
      await ir(page, `/library/blocks/${id}`);
      await page.waitForTimeout(3_000);
      const abridor = page
        .getByRole("button", { name: /rejilla|matriz|celda/i })
        .first();
      if (await abridor.isVisible().catch(() => false)) {
        await abridor.click().catch(() => {});
        await page.waitForTimeout(4_000);
      }
      const r = await informe(page, `0${id === 512 ? 3 : 4}-bloque-${id}`);
      resumen.push(`/library/blocks/${id} → ${r.pequenos.length} nodos <12px · ${r.flojos.size} pares flojos`);

      // La rejilla vive por debajo del pliegue Y dentro de un contenedor con
      // scroll propio, así que `fullPage` no la alcanza: hay que llevarla a la
      // vista y retratarla aparte. Es LA pantalla de su queja.
      const rejilla = page.getByRole("heading", { name: /rejilla de la celda/i }).first();
      if (await rejilla.isVisible().catch(() => false)) {
        await rejilla.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(3_000);
        await page.screenshot({ path: out(`0${id === 512 ? 3 : 4}-bloque-${id}-rejilla`) });
      }
    }

    // 5. La temporada del equipo (lo que era «Periodización», 15-oct-2026)
    await ir(page, "/athletes?vista=temporada");
    const r5 = await informe(page, "05-temporada-del-equipo");
    resumen.push(`/athletes?vista=temporada → ${r5.pequenos.length} nodos <12px · ${r5.flojos.size} pares flojos`);

    console.log("\n===== RESUMEN =====");
    for (const l of resumen) console.log("  " + l);
  });
});
