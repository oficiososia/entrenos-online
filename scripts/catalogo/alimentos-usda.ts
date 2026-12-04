/**
 * scripts/catalogo/alimentos-usda.ts — CARGA los alimentos de referencia (el
 * subconjunto de USDA FoodData Central que es fuente de hidratos) en la tabla
 * `alimentos_de_referencia` (migración 53, PLAN-INTEGRACION-PABLO §2.1 y A1).
 *
 * LA PIEZA QUE CONVIERTE: `lib/preparacion-carrera/bibliotecas/alimentos-desde-csv.ts`
 * (pura, probada). Aquí solo hay leer, comparar con lo que ya hay y escribir.
 *
 * Fichero (por defecto, el del repo; `--csv=` cambia la ruta):
 *   docs/specs/nutricion/datos/usda-hidratos-2026-12.csv — CC0 (USDA FoodData
 *   Central): fdc_id, conjunto, nombre, hidratos DISPONIBLES por 100 g, marca
 *   de fibra alta, unidad y ración. Sin kcal, proteína, grasa ni sodio. Las
 *   CIFRAS son siempre las oficiales (nunca las de la compilación de Pablo).
 *   Los nombres en español salen del glosario propio o, con `--traducciones`,
 *   de la tabla de Pablo (cotitular: trabajo del propio equipo, sin licencia
 *   aparte), `docs/specs/nutricion/datos/traducciones-usda-es.csv`, por fdc_id.
 *
 * REGENERAR EL FICHERO desde las descargas OFICIALES (no están en el repo:
 * fdc.nal.usda.gov/download-datasets, SR Legacy 2018-04 y Foundation Foods
 * 2026-04-30, descomprimidas en una carpeta fuera del repo):
 *   npm run catalogo:alimentos-usda -- --desde-usda=<carpeta con las dos carpetas descomprimidas> [--consultado=AAAA-MM-DD]
 * Aplica el filtro de §2.2 (categoría de hidratos, hidratos disponibles =
 * carbohidrato por diferencia − fibra ≥ 5 g, fibra medida; los fdc_id de
 * raciones-de-hidratos.json entran siempre), escribe el CSV y cuenta lo
 * descartado con su motivo. No toca la base.
 *
 * NOMBRES (opción `--traducciones[=ruta]`, por defecto la tabla del repo):
 *   - con `--desde-usda`, al regenerar manda su nombre y, si falta, el glosario;
 *   - sin `--desde-usda`, REESCRIBE solo `nombre_es` del CSV versionado (las
 *     cifras no se tocan: ya vienen de los ficheros oficiales) y termina; luego
 *     se pasa la pasada en seco / `--apply` como siempre.
 *
 * IDEMPOTENTE: `upsert` por `fdc_id`. Una fila igual no se toca; una que
 * cambia se actualiza con lo del fichero. No borra nada.
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como los demás scripts del catálogo.
 *
 * USO (por defecto NO escribe: lee, compara y enseña nuevas / iguales / cambian):
 *   npm run catalogo:alimentos-usda
 *   npm run catalogo:alimentos-usda -- --sin-base       (solo valida el fichero)
 *   npm run catalogo:alimentos-usda -- --apply          (escribe; revisa antes la pasada en seco)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import {
  COLUMNAS_CSV,
  csvDeFilas,
  filasDesdeCsv,
  filasDesdeUsda,
  palabrasSinTraducir,
  traduccionesDesdeCsv,
  type ConjuntoUsda,
  type FilaDeAlimento,
} from "@/lib/preparacion-carrera/bibliotecas/alimentos-desde-csv";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const SIN_BASE = process.argv.includes("--sin-base");
const TRADUCCIONES = process.argv.some((a) => a === "--traducciones" || a.startsWith("--traducciones="))
  ? path.resolve(arg("traducciones") ?? path.join(process.cwd(), "docs/specs/nutricion/datos/traducciones-usda-es.csv"))
  : null;
const F_CSV = path.resolve(arg("csv") ?? path.join(process.cwd(), "docs/specs/nutricion/datos/usda-hidratos-2026-12.csv"));
const TABLA = "alimentos_de_referencia";
const LOTE = 500;

const columnasQueCambian = (nueva: FilaDeAlimento, vieja: Record<string, unknown>): string[] =>
  COLUMNAS_CSV.filter((c) => {
    let b = vieja[c];
    if (typeof nueva[c] === "number" && typeof b === "string") b = Number(b);
    if (c === "consultado" && typeof b === "string") b = b.slice(0, 10);
    return nueva[c] !== (b ?? null);
  });

function contar(motivos: readonly string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const x of motivos) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** Regenera el CSV versionado desde las descargas oficiales de USDA (dos carpetas descomprimidas dentro de `dir`). */
function regenerar(dir: string): void {
  const consultado = arg("consultado") ?? new Date().toISOString().slice(0, 10);
  // Solo LEE las raciones de ejemplo: sus fdc_id entran siempre (la leche tiene 4,89 g y no tiene fibra medida).
  const raciones = JSON.parse(readFileSync(path.resolve(process.cwd(), "lib/preparacion-carrera/raciones-de-hidratos.json"), "utf8")) as {
    alimentos: Array<{ usda: { fdc_id: number } }>;
  };
  const imprescindibles = new Set(raciones.alimentos.map((a) => a.usda.fdc_id));
  const carpetas: Array<[ConjuntoUsda, string]> = [
    ["SR Legacy 2018-04", "FoodData_Central_sr_legacy_food_csv_2018-04"],
    ["Foundation 2026-04-30", "FoodData_Central_foundation_food_csv_2026-04-30"],
  ];
  const traducciones = TRADUCCIONES ? traduccionesDesdeCsv(readFileSync(TRADUCCIONES, "utf8")) : new Map<number, string>();
  if (TRADUCCIONES) console.log(`· traducciones: ${traducciones.size} nombres de ${path.relative(process.cwd(), TRADUCCIONES)}`);
  const filas: FilaDeAlimento[] = [];
  const motivos: string[] = [];
  for (const [conjunto, carpeta] of carpetas) {
    const leer = (f: string) => readFileSync(path.resolve(dir, carpeta, f), "utf8");
    const r = filasDesdeUsda(
      { conjunto, food: leer("food.csv"), foodNutrient: leer("food_nutrient.csv"), foodPortion: leer("food_portion.csv"), measureUnit: leer("measure_unit.csv") },
      consultado,
      imprescindibles,
      traducciones,
    );
    console.log(`· ${conjunto}: ${r.vistos} alimentos · quedan ${r.filas.length} · descartados ${r.descartadas.length}`);
    filas.push(...r.filas);
    motivos.push(...r.descartadas.map((d) => d.motivo));
  }
  for (const [motivo, n] of contar(motivos)) console.log(`    ${String(n).padStart(5)}  ${motivo}`);
  console.log(`  por categoría: ${contar(filas.map((f) => f.categoria)).map(([c, n]) => `${c} ${n}`).join(" · ")}`);
  const sin = palabrasSinTraducir(filas.filter((f) => !traducciones.has(f.fdc_id)).map((f) => f.nombre_en));
  console.log(`  palabras que el glosario no conoce (solo en los nombres sin traducción de la tabla): ${sin.size} (las 15 más usadas: ${[...sin].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([w, n]) => `${w} ${n}`).join(", ")})`);
  const faltan = [...imprescindibles].filter((id) => !filas.some((f) => f.fdc_id === id));
  if (faltan.length > 0) throw new Error(`Faltan alimentos de raciones-de-hidratos.json: ${faltan.join(", ")}`);
  writeFileSync(F_CSV, csvDeFilas(filas), "utf8");
  console.log(`\nEscrito ${path.relative(process.cwd(), F_CSV)} (${filas.length} filas).`);
}

/** Reescribe solo `nombre_es` del CSV versionado con la tabla de traducciones; las cifras no se tocan. */
function renombrar(): void {
  const { filas, errores } = filasDesdeCsv(readFileSync(F_CSV, "utf8"));
  if (errores.length > 0) throw new Error(`El CSV no es válido: ${errores[0]}`);
  const traducciones = traduccionesDesdeCsv(readFileSync(TRADUCCIONES!, "utf8"));
  let cambian = 0;
  const nuevas = filas.map((f) => {
    const n = traducciones.get(f.fdc_id);
    if (n === undefined || n === f.nombre_es) return f;
    cambian++;
    return { ...f, nombre_es: n };
  });
  const sin = nuevas.filter((f) => !traducciones.has(f.fdc_id));
  const palabras = palabrasSinTraducir(sin.map((f) => f.nombre_en));
  console.log(`· traducciones: ${traducciones.size} nombres · cubren ${nuevas.length - sin.length} de ${nuevas.length} alimentos · cambian ${cambian} · sin traducción de la tabla (queda el glosario): ${sin.length}`);
  console.log(`  palabras que el glosario no conoce en esos ${sin.length}: ${palabras.size}`);
  writeFileSync(F_CSV, csvDeFilas(nuevas), "utf8");
  console.log(`Escrito ${path.relative(process.cwd(), F_CSV)} (${nuevas.length} filas; solo nombre_es).`);
}

async function main(): Promise<void> {
  const desdeUsda = arg("desde-usda");
  if (desdeUsda) {
    regenerar(desdeUsda);
    return;
  }
  if (TRADUCCIONES) {
    renombrar();
    return;
  }

  const { filas, errores } = filasDesdeCsv(readFileSync(F_CSV, "utf8"));
  if (errores.length > 0) {
    for (const e of errores.slice(0, 30)) console.error(`✗ ${e}`);
    console.error(`\n${errores.length} error(es): no se importa nada. Arregla el fichero y vuelve a pasarlo.`);
    process.exit(1);
  }
  const porCategoria = contar(filas.map((f) => f.categoria));
  console.log(`· ${path.basename(F_CSV)}: ${filas.length} alimentos (${porCategoria.map(([c, n]) => `${c} ${n}`).join(" · ")})`);
  if (SIN_BASE) {
    console.log("\n(--sin-base: no se ha mirado la base)");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  // PostgREST corta en 1.000 filas: se lee por páginas.
  const existentes = new Map<number, Record<string, unknown>>();
  let tablaExiste = true;
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await sb.from(TABLA).select("*").order("fdc_id").range(desde, desde + 999);
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        tablaExiste = false;
        break;
      }
      throw new Error(`No se ha podido leer ${TABLA}: ${error.code} ${error.message}`);
    }
    for (const f of data ?? []) existentes.set(Number(f.fdc_id), f as Record<string, unknown>);
    if ((data ?? []).length < 1000) break;
  }
  if (!tablaExiste) {
    console.log(`\n! La tabla ${TABLA} aún no existe (migración 53 sin aplicar): las ${filas.length} filas serían NUEVAS.`);
    if (APPLY) throw new Error("No se puede escribir sin la migración 53 (alimentos_de_referencia).");
  }

  const nuevas: FilaDeAlimento[] = [];
  const cambian: Array<{ fila: FilaDeAlimento; columnas: string[] }> = [];
  let iguales = 0;
  for (const f of filas) {
    const e = existentes.get(f.fdc_id);
    if (!e) nuevas.push(f);
    else {
      const columnas = columnasQueCambian(f, e);
      if (columnas.length > 0) cambian.push({ fila: f, columnas });
      else iguales++;
    }
  }
  console.log(`\nAlimentos: ${nuevas.length} nuevos · ${cambian.length} cambian · ${iguales} iguales · 0 descartados al importar (el filtro ya se aplicó al generar el fichero)`);
  for (const x of cambian.slice(0, 25)) console.log(`  ~ ${x.fila.fdc_id} ${x.fila.nombre_es}: ${x.columnas.join(", ")}`);
  if (cambian.length > 25) console.log(`  … y ${cambian.length - 25} más`);
  const enBaseNoEnFichero = [...existentes.keys()].filter((id) => !filas.some((f) => f.fdc_id === id));
  if (enBaseNoEnFichero.length > 0) console.log(`  ! ${enBaseNoEnFichero.length} filas de la base no están en el fichero (no se tocan: este importador no borra)`);

  if (!APPLY) {
    console.log(`\nEN SECO: no se ha escrito nada. Para escribir: -- --apply`);
    return;
  }
  const escribir = [...nuevas, ...cambian.map((x) => x.fila)];
  for (let i = 0; i < escribir.length; i += LOTE) {
    const r = await sb.from(TABLA).upsert(escribir.slice(i, i + LOTE), { onConflict: "fdc_id" });
    if (r.error) throw new Error(`Falló el alta de alimentos (lote desde ${i}): ${r.error.code} ${r.error.message}`);
  }
  console.log(`\nEscritos ${escribir.length} alimentos (${nuevas.length} nuevos, ${cambian.length} actualizados).`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
