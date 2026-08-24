/**
 * LA PASADA EN SECO, EN LA TERMINAL. Solo lectura: no escribe una sola fila.
 *
 * Corre el MISMO núcleo puro que la pantalla (`parseTrainingPeaksPaste` +
 * `planificarImportacion`) sobre un CSV o un ZIP de "Export Data" de
 * TrainingPeaks, y cuenta lo que pasaría: cuántos entran nuevos, cuántos
 * pisan, cuántos son idénticos a lo guardado y cuántos no tienen sitio.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx \
 *     --tsconfig scripts/eval/tsconfig.v2.json \
 *     scripts/eval/_tp-pasada-en-seco.ts <fichero.csv|.zip>
 *
 * Sirve para dos cosas: comprobar un export suyo antes de tocar la pantalla, y
 * como prueba de que el camino de importación no inventa nada — sobre la celda
 * de `ciclismo · Z6 · desarrollo_activar`, que ya está entera en la base, la
 * respuesta correcta es «idénticos: 70, pisan: 0».
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";
import { leerCsvDelZip } from "@/lib/workouts/tp-zip";
import {
  describirHuecos,
  planificarImportacion,
  type CasillaGuardada,
} from "@/lib/workouts/tp-import-plan";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function leerFichero(ruta: string): Promise<string> {
  const bytes = fs.readFileSync(ruta);
  if (path.extname(ruta).toLowerCase() === ".zip") {
    const { nombre, texto } = await leerCsvDelZip(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    console.log(`(del ZIP se ha sacado «${nombre}»)`);
    return texto;
  }
  return bytes.toString("utf8").replace(/^﻿/, "");
}

/** Lo guardado de una celda. Sin filtro de dueño: ver la acción del servidor. */
async function casillasDeCelda(d: string, z: string, o: string): Promise<CasillaGuardada[]> {
  const out: CasillaGuardada[] = [];
  const TAM = 500;
  for (let desde = 0; ; desde += TAM) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(variation_index, description)",
      )
      .eq("disciplines.code", d)
      .eq("zones.code", z)
      .eq("objectives.code", o)
      .order("level_id", { ascending: true })
      .range(desde, desde + TAM - 1);
    if (error) throw new Error(`leyendo ${d}·${z}·${o}: ${error.message}`);
    const filas = (data ?? []) as unknown as Array<{
      level_id: number;
      workouts: Array<{ variation_index: number | null; description: string | null }> | null;
    }>;
    for (const b of filas)
      for (const w of b.workouts ?? [])
        if (w.variation_index !== null && w.description !== null)
          out.push({
            disciplineCode: d,
            zoneCode: z,
            objectiveCode: o,
            level: b.level_id,
            peldano: w.variation_index,
            description: w.description,
          });
    if (filas.length < TAM) break;
  }
  return out;
}

async function main() {
  const ruta = process.argv[2];
  if (!ruta) {
    console.error("Falta el fichero: _tp-pasada-en-seco.ts <fichero.csv|.zip> [sufijo=objetivo ...]");
    process.exit(1);
  }
  // Sufijos decididos a mano, para probar: `D.MA=desarrollo_habilidad`, o
  // `=mantenimiento` para los títulos que no traen sufijo ninguno.
  const sufijos: Record<string, string> = {};
  for (const arg of process.argv.slice(3)) {
    const i = arg.indexOf("=");
    // `i >= 0`, no `i > 0`: la clave vacía es un sufijo válido — son los 21
    // títulos suyos que traen coordenada pero no dicen el objetivo (`5N.1-Z8`).
    if (i >= 0) sufijos[arg.slice(0, i)] = arg.slice(i + 1);
  }

  const texto = await leerFichero(ruta);
  const leido = parseTrainingPeaksPaste(texto);
  console.log(`\nleídos: ${leido.workouts.length}   ·   descartados por el lector: ${leido.skipped.length}`);

  // Primera pasada en vacío: sirve para saber qué celdas hay que leer de la base.
  const enVacio = planificarImportacion(leido.workouts, [], sufijos);
  const guardado: CasillaGuardada[] = [];
  for (const c of enVacio.celdas)
    guardado.push(...(await casillasDeCelda(c.disciplineCode, c.zoneCode, c.objectiveCode)));

  const plan = planificarImportacion(leido.workouts, guardado, sufijos);
  const t = plan.totales;

  console.log("\n╭─ LA PASADA EN SECO ─────────────────────────────────────────");
  console.log(`│  entran nuevos ......... ${t.nuevas}`);
  console.log(`│  PISAN algo guardado ... ${t.pisan}`);
  console.log(`│  idénticos (no hacen nada) ${t.identicas}`);
  console.log(`│  chocan entre sí ....... ${t.chocan}`);
  console.log(`│  sin sitio ............. ${t.sinSitio}`);
  console.log(`│  notación ilegible ..... ${t.notacionIlegible}  (se guardaría el texto igual)`);
  console.log("╰──────────────────────────────────────────────────────────────");

  for (const c of plan.celdas) {
    console.log(`\n${c.disciplineCode} · ${c.zoneCode} · ${c.objectiveCode}`);
    console.log(
      `   nuevas ${c.nuevas} · pisan ${c.pisan} · idénticas ${c.identicas} · chocan ${c.chocan}` +
        ` · quedarían vacías ${c.huecos.length} de 100`,
    );
    if (c.huecos.length > 0) console.log(`   faltan: ${describirHuecos(c.huecos)}`);
    for (const f of c.filas.filter((x) => x.estado === "pisa").slice(0, 5)) {
      console.log(`   PISA  N${f.level} peldaño ${f.peldano}  (${f.title})`);
      console.log(`      lo guardado : ${JSON.stringify(f.textoGuardado)}`);
      console.log(`      lo que entra: ${JSON.stringify(f.texto)}`);
    }
  }

  if (plan.sufijosPendientes.length > 0) {
    console.log("\nSUFIJOS DE OBJETIVO SIN CONFIRMAR — no se adivinan, se preguntan:");
    for (const s of plan.sufijosPendientes)
      console.log(`   «${s.suffix}» en ${s.n} ${s.n === 1 ? "entreno" : "entrenos"}  (p. ej. ${s.ejemplo})`);
  }
  if (plan.sinSitio.length > 0) {
    console.log(`\nSIN SITIO (${plan.sinSitio.length}):`);
    for (const f of plan.sinSitio.slice(0, 8)) console.log(`   «${f.title}» — ${f.falta.join("; ")}`);
    if (plan.sinSitio.length > 8) console.log(`   … y ${plan.sinSitio.length - 8} más`);
  }
  console.log("");
}

void main();
