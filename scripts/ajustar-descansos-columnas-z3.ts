/**
 * Normaliza los DESCANSOS de los peldaños sembrados en las dos columnas
 * carrera Z3 (activar y mantenimiento) acoplándolos al TAMAÑO de la pieza,
 * con la curva descanso-vs-pieza de los moldes bendecidos del coach.
 *
 * Por qué (revisión 2026-08-05, P1-5 del juez, orden del coach "dale caña"):
 * los descansos se calcaron POR POSICIÓN del molde, así que en niveles bajos
 * quedan desacoplados en ambos sentidos — b11 v1 da 20" tras piezas de 200 m
 * (el doble del ratio del molde) y b9 v1 da 25" tras 900 m de tempo ("no es
 * un descanso, es pararse a atarse el cordón"). La regla del juez: acople por
 * tamaño, como hace la propia b18.
 *
 * Curvas (material del coach, leído de la BD):
 *   activar (b8):        800→25" · 1000→30" · 1500→35" · 2000→40" · 2500→45" · 3000→50" · 4000→60"
 *   mantenimiento (b18): 500→20" · 600→25" · 750→30" · 900→35" · 1000→40" · 1500→60" · 1800→70" · 3000→100" · 4500→140"
 * Interpolación lineal; por debajo del primer punto, proporcional con suelo
 * de 10"; por encima del último, tope. Redondeo a 5".
 *
 * EXENTOS: fotos del coach (source NULL) · remates de trozos (≤2 piezas de
 * ≥2000 m: "10000+9000", "2x4500" — su macro-descanso es firma de columna) ·
 * los moldes b8/b18 enteros.
 *
 * GARANTÍA: en celdas de metros con descansos en tiempo la dureza es
 * continuidad pura (los descansos no puntúan densidad por unidades cruzadas),
 * así que este ajuste NO mueve métricas — se verifica tras aplicar.
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/ajustar-descansos-columnas-z3.ts          # dry-run
 *   npx dotenvx run -f .env.local -- npx tsx scripts/ajustar-descansos-columnas-z3.ts --apply
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const APPLY = process.argv.includes("--apply");

// Bloques sembrados hoy (los moldes b8/b18 y los N10 b10/b20 NO están).
const BLOQUES_ACTIVAR = [1, 2, 3, 4, 5, 6, 7, 9];
const BLOQUES_MANT = [11, 12, 13, 14, 15, 16, 17, 19];

const CURVA_ACTIVAR: Array<[number, number]> = [
  [800, 25], [1000, 30], [1500, 35], [2000, 40], [2500, 45], [3000, 50], [4000, 60],
];
const CURVA_MANT: Array<[number, number]> = [
  [500, 20], [600, 25], [750, 30], [900, 35], [1000, 40], [1500, 60], [1800, 70], [3000, 100], [4500, 140],
];

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

function descansoObjetivo(pieza: number, curva: Array<[number, number]>): number {
  const [p0, r0] = curva[0]!;
  const [pn, rn] = curva[curva.length - 1]!;
  let bruto: number;
  if (pieza <= p0) bruto = Math.max(10, (pieza * r0) / p0);
  else if (pieza >= pn) bruto = rn;
  else {
    let i = 0;
    while (curva[i + 1]![0] < pieza) i++;
    const [pa, ra] = curva[i]!;
    const [pb, rb] = curva[i + 1]!;
    bruto = ra + ((pieza - pa) * (rb - ra)) / (pb - pa);
  }
  return Math.max(10, Math.round(bruto / 5) * 5);
}

function formatearDescanso(seg: number): string {
  if (seg < 60) return `${seg}"`;
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return s === 0 ? `${m}’` : `${m}’${s}"`;
}

function parsearDescansoActual(token: string): number | null {
  // token tipo: 25" · 1' · 1'10" · 1'40"
  const m = token.match(/^(?:(\d+)[’'])?(?:(\d+)")?$/);
  if (!m || (!m[1] && !m[2])) return null;
  return (Number(m[1] ?? 0)) * 60 + Number(m[2] ?? 0);
}

interface Cambio {
  id: number;
  block_id: number;
  v: number;
  antes: string;
  despues: string;
  pieza: number;
  r_antes: number;
  r_despues: number;
}

async function main() {
  const db = sb();
  console.log("=".repeat(74));
  console.log(`AJUSTE DE DESCANSOS columnas Z3 — modo: ${APPLY ? "APPLY" : "DRY RUN (no escribe)"}`);
  console.log("=".repeat(74));

  const { data: rows, error } = await db
    .from("workouts")
    .select("id, block_id, variation_index, description, source, hardness")
    .in("block_id", [...BLOQUES_ACTIVAR, ...BLOQUES_MANT])
    .not("variation_index", "is", null)
    .order("block_id")
    .order("variation_index");
  if (error) throw new Error(error.message);

  const cambios: Cambio[] = [];
  let exentosFoto = 0;
  let exentosRemate = 0;
  let sinPatron = 0;
  let yaBien = 0;

  for (const w of rows ?? []) {
    if (w.source == null) {
      exentosFoto++;
      continue; // foto del coach, intocable
    }
    const desc = (w.description ?? "").trim();
    // Serie principal: "NxPPPZ3 r=RESTZ1" (con cola "+CCCZ3" opcional detrás).
    const serie = desc.match(/^(\d+)x(\d+)Z3 r=([^Z]+)Z1(.*)$/);
    if (!serie) {
      // Remates "A+BZ3 r=..." (dos trozos): exentos por firma de columna.
      if (/^\d{4,5}\+\d{4,5}Z3 /.test(desc) || /^\d+x\d{4}Z3 r=/.test(desc) === false) {
        exentosRemate++;
        continue;
      }
      sinPatron++;
      continue;
    }
    const reps = Number(serie[1]);
    const pieza = Number(serie[2]);
    const restToken = serie[3]!.trim();
    const resto = serie[4] ?? "";
    // Remate en dos trozos grandes escrito como serie (2x4500): exento.
    if (reps <= 2 && pieza >= 2000) {
      exentosRemate++;
      continue;
    }
    const rActual = parsearDescansoActual(restToken);
    if (rActual == null) {
      sinPatron++;
      continue;
    }
    const curva = BLOQUES_ACTIVAR.includes(w.block_id) ? CURVA_ACTIVAR : CURVA_MANT;
    const rObjetivo = descansoObjetivo(pieza, curva);
    if (rObjetivo === rActual) {
      yaBien++;
      continue;
    }
    const despues = `${reps}x${pieza}Z3 r=${formatearDescanso(rObjetivo)}Z1${resto}`;
    cambios.push({
      id: w.id,
      block_id: w.block_id,
      v: w.variation_index!,
      antes: desc,
      despues,
      pieza,
      r_antes: rActual,
      r_despues: rObjetivo,
    });
  }

  console.log(
    `Filas: ${rows?.length ?? 0} · a cambiar: ${cambios.length} · ya acopladas: ${yaBien}` +
      ` · exentas foto: ${exentosFoto} · exentas remate: ${exentosRemate} · sin patrón: ${sinPatron}`,
  );
  const subidas = cambios.filter((c) => c.r_despues > c.r_antes).length;
  console.log(`Recortes: ${cambios.length - subidas} · Alargues: ${subidas}`);
  for (const c of cambios) {
    console.log(
      `  b${c.block_id} v${c.v}: ${c.antes}  →  ${c.despues}  [pieza ${c.pieza}: ${c.r_antes}"→${c.r_despues}"]`,
    );
  }

  // Referencias del juez: deben salir en la lista con el sentido esperado.
  const refCorte = cambios.find((c) => c.block_id === 11 && c.v === 1 && c.r_despues < c.r_antes);
  const refAlargue = cambios.find((c) => c.block_id === 9 && c.v === 1 && c.r_despues > c.r_antes);
  console.log(`  referencia b11 v1 (recorte esperado): ${refCorte ? `✓ ${refCorte.r_antes}"→${refCorte.r_despues}"` : "✗"}`);
  console.log(`  referencia b9 v1 (alargue esperado): ${refAlargue ? `✓ ${refAlargue.r_antes}"→${refAlargue.r_despues}"` : "✗"}`);
  if (!refCorte || !refAlargue) {
    console.error("Referencias del juez no cuadran — NO se aplica.");
    process.exit(1);
  }

  if (!APPLY) {
    console.log("\nDRY RUN — nada escrito. Relanza con --apply.");
    return;
  }

  const backupDir = join(homedir(), "entrenos-backups");
  mkdirSync(backupDir, { recursive: true });
  const backupPath = join(backupDir, `descansos-z3.${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
  writeFileSync(backupPath, cambios.map((c) => JSON.stringify(c)).join("\n") + "\n", "utf8");
  console.log(`\nBackup: ${backupPath}`);

  let escritos = 0;
  for (const c of cambios) {
    const { error: upErr } = await db
      .from("workouts")
      .update({ description: c.despues })
      .eq("id", c.id);
    if (upErr) console.error(`  #${c.id} FALLÓ: ${upErr.message}`);
    else escritos++;
  }
  console.log(`Escritos: ${escritos}/${cambios.length}`);
  console.log("Ahora: reparse + backfill de métricas + verificar que la dureza NO se movió.");
}

main().catch((e) => {
  console.error("FALLÓ:", e instanceof Error ? e.message : e);
  process.exit(1);
});
