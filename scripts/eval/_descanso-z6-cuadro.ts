/**
 * EL CUADRO CASILLA POR CASILLA de natación · Z6 · mantenimiento · N10.
 *
 * Lo que la rejilla ESCRIBE hoy en cada casilla, al lado de lo que él escribe
 * en sus peldaños de ESA misma celda. Sin esto no hay diagnóstico de su queja
 * («que entienda también los descansos de nado para series de Z6»).
 *
 * Reproduce el camino de lectura EXACTO de la pantalla —`proponerMatrizCelda`
 * con el shim de service role— y pinta cada casilla con las MISMAS dos
 * funciones que pinta el panel (`notacionDeCasilla` + `notacionDeDescanso`), de
 * modo que lo que sale por aquí es literalmente lo que él ve.
 *
 * SOLO LECTURA. No escribe ni en la base ni en el catálogo.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_descanso-z6-cuadro.ts
 *
 * Opcional: `--zona Z4 --nivel 8 --objetivo mantenimiento` para mirar otra celda.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { anclasDeCelda, salidaSuyaDePieza, notacionDeTiempo } from "@/lib/library/anclas-de-celda";
import { ritmoDeZonaParaCelda } from "@/lib/library/ritmo-de-celda";
import {
  notacionDeCasilla,
  notacionDeDescanso,
  salidasDeCasilla,
  type MatrixRow,
} from "@/lib/workouts/cell-matrix";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const args = process.argv.slice(2);
const valor = (bandera: string, pordefecto: string): string => {
  const i = args.indexOf(bandera);
  return i >= 0 && args[i + 1] ? args[i + 1]! : pordefecto;
};
const ZONA = valor("--zona", "Z6");
const NIVEL = Number(valor("--nivel", "10"));
const OBJETIVO = valor("--objetivo", "mantenimiento");

function pad(s: string, n: number): string {
  const visible = [...s].length;
  return visible >= n ? s : s + " ".repeat(n - visible);
}

async function main() {
  /* ── La celda ────────────────────────────────────────────────────────── */
  const { data: bloque, error } = await db
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", "natacion")
    .eq("zones.code", ZONA)
    .eq("objectives.code", OBJETIVO)
    .eq("athlete_levels.n", NIVEL)
    .maybeSingle();
  if (error) throw new Error(`la consulta de la celda FALLÓ: ${error.message}`);
  if (!bloque) throw new Error(`no hay celda natacion·${ZONA}·${OBJETIVO}·N${NIVEL}`);
  const b = bloque as unknown as { id: number; discipline_id: number; level_id: number };

  const { data: filas, error: e2 } = await db
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });
  if (e2) throw new Error(`la consulta de los peldaños FALLÓ: ${e2.message}`);
  const peldanos = (filas ?? []).map((f) => ({
    id: f.id,
    texto: (f.description ?? "").trim(),
    structure: f.structure,
    indice: f.variation_index,
  }));
  if (peldanos.length === 0) throw new Error("la celda no tiene peldaños");

  const ritmoV = await ritmoDeZonaParaCelda(db, b, "natacion", ZONA, NIVEL);
  const ritmo = ritmoV?.valor ?? null;

  console.log(`\n${"═".repeat(96)}`);
  console.log(`  natación · ${ZONA} · ${OBJETIVO} · N${NIVEL}   (workout_blocks ${b.id})`);
  console.log(`  ritmo de la zona para el nivel: ${ritmo ? `${ritmo.toFixed(1)} s/100 m` : "SIN RITMO"}`);
  if (ritmoV) console.log(`  procedencia: ${ritmoV.procedencia}`);
  console.log(`${"═".repeat(96)}\n`);

  /* ── LO SUYO: la tabla pieza → salida, leída de sus peldaños ─────────── */
  const anclas = anclasDeCelda(peldanos, "natacion", ZONA, ritmo);
  console.log("SUS PELDAÑOS\n");
  for (const p of peldanos) console.log(`  #${p.indice}  ${p.texto}`);

  console.log("\nSU TABLA pieza → salida (leída de esos peldaños)\n");
  for (const s of anclas.salidaPorPieza) {
    const ratio = ritmo ? (s.salida * 100) / (s.pieza * ritmo) - 1 : NaN;
    console.log(
      `  ${pad(`${s.pieza} m`, 8)} → ${pad(notacionDeTiempo(s.salida), 8)} ` +
        `(${Math.round(s.cuota * 100)}% de ${s.apariciones} apariciones)   ` +
        `ratio de descanso implícito = ${ratio.toFixed(3)}`,
    );
  }
  console.log(
    `\n  R= entre bloques: ${anclas.recuperaciones.map((r) => `${r.cantidad}${r.unidad} (${r.veces}×)`).join(" · ") || "—"}` +
      `   ·   va en: ${anclas.descansoEntreBloques}`,
  );

  /* ── LA REJILLA DE HOY, por el camino de la pantalla ─────────────────── */
  const semilla = peldanos[0]!;
  const vista = await proponerMatrizCelda({ workout_id: semilla.id });
  if (!vista.ok) throw new Error(`la rejilla no se ha podido leer: ${vista.error}`);
  if (!vista.data.matriz.medible) throw new Error(`no medible: ${vista.data.matriz.motivo}`);
  const m = vista.data.matriz;

  console.log(`\n${"─".repeat(96)}`);
  console.log(`LA REJILLA DE HOY — ${m.esqueleto.rows.length} filas × ${m.esqueleto.volumes.length} columnas`);
  console.log(`columnas de volumen: ${m.esqueleto.volumes.join(" · ")} m`);
  console.log(`${"─".repeat(96)}\n`);

  // La columna donde viven sus peldaños: la del volumen que más repiten.
  const cuenta = new Map<number, number>();
  for (const f of anclas.formas) cuenta.set(f.volumen, (cuenta.get(f.volumen) ?? 0) + 1);
  const volumenSuyo = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? m.esqueleto.volumes[0]!;
  const colSuya = m.esqueleto.volumes.findIndex((v) => v === volumenSuyo);

  console.log(
    `columna donde viven sus peldaños: ${volumenSuyo} m ` +
      `(columna ${colSuya + 1} de ${m.esqueleto.volumes.length})\n`,
  );

  /* ── EL CUADRO: casilla por casilla, en la columna suya ──────────────── */
  console.log(
    `${pad("fila", 6)}${pad("cont.", 9)}${pad("r.rel", 8)}${pad("como", 9)}` +
      `${pad("LA CASILLA (lo que él ve)", 46)}SU SALIDA para esas piezas`,
  );
  console.log("─".repeat(96));

  let discrepan = 0;
  let comparables = 0;
  let marcadas = 0;
  let cambiadas = 0;
  const detalle: Array<{ fila: number; casilla: string; nuestra: number[]; suya: Array<number | null> }> = [];

  m.esqueleto.rows.forEach((row: MatrixRow, i: number) => {
    const cell = row.cells[colSuya];
    if (!cell) {
      const h = m.huecos.find((x) => x.fila === i + 1 && x.col === colSuya + 1);
      const que =
        h?.motivo.clase === "repetida"
          ? `(RETIRADA: se pintaba igual que la fila ${h.motivo.mismaQue?.fila})`
          : `(no cabe: ${h?.texto ?? "sin motivo"})`;
      console.log(`${pad(String(i + 1), 6)}${pad(row.rasgos.continuidad.toFixed(4), 9)}${pad("", 17)}${que}`);
      return;
    }
    const notacion = notacionDeCasilla(cell, ZONA, "m");
    const descanso = notacionDeDescanso(cell, row.rasgos, "m") ?? "—";
    const piezas = [cell.piece, ...(cell.segunda ? [cell.segunda.piece] : [])];
    // Lo que la casilla PINTA, no una segunda deduccion paralela: es el numero
    // que el ve. Al lado, lo que se habria deducido SIN su tabla.
    const nuestras = [...(cell.salidas ?? [])];
    const suyasMarcadas = [...(cell.salidasSuyas ?? [])];
    const sinTabla = (salidasDeCasilla(cell, row.rasgos, ritmo) ?? []).map((x) => x.segundos);
    const suyas = piezas.map((p) => salidaSuyaDePieza(anclas, p)?.salida ?? null);

    const suyaTxt = suyas
      .map((s, k) => (s === null ? `${piezas[k]}m: —` : `${piezas[k]}m: C/${notacionDeTiempo(s)}`))
      .join("  ");

    console.log(
      `${pad(String(i + 1), 6)}${pad(row.rasgos.continuidad.toFixed(4), 9)}` +
        `${pad(row.rasgos.descansoRelativo.toFixed(3), 8)}${pad(row.rasgos.descansoComo ?? "trabajo", 9)}` +
        `${pad(`${notacion}  ${descanso}`, 46)}${suyaTxt}`,
    );

    // ¿Coinciden donde se pueden comparar?
    nuestras.forEach((n, k) => {
      const s = suyas[k];
      if (s === null || s === undefined) return;
      comparables++;
      if (n !== s) discrepan++;
      if (suyasMarcadas[k] === true) marcadas++;
      if (sinTabla[k] !== undefined && sinTabla[k] !== n) cambiadas++;
    });
    detalle.push({ fila: i + 1, casilla: `${notacion}  ${descanso}`, nuestra: nuestras, suya: suyas });
  });

  console.log("─".repeat(96));
  console.log(
    `\nSALIDAS COMPARABLES (la pieza esta en su vocabulario de esta celda): ${comparables}` +
      `   \u00b7   DISCREPAN de la suya: ${discrepan} ` +
      `(${comparables ? Math.round((discrepan / comparables) * 100) : 0}%)`,
  );
  console.log(
    `escritas con SU numero (sin el \u2248): ${marcadas}` +
      `   \u00b7   cambiadas respecto a lo que se deducia sin su tabla: ${cambiadas}\n`,
  );

  for (const d of detalle) {
    const pares = d.nuestra
      .map((n, k) => {
        const s = d.suya[k];
        if (s === null || s === undefined) return null;
        if (n === s) return null;
        return `escribe C/≈${notacionDeTiempo(n)} donde él escribe C/${notacionDeTiempo(s)}`;
      })
      .filter((x): x is string => x !== null);
    if (pares.length > 0) console.log(`  fila ${d.fila}  ${pad(d.casilla, 44)} → ${pares.join(" · ")}`);
  }

  /* ── EL CUADRO ENTERO, todas las columnas ────────────────────────────── */
  console.log(`\n${"─".repeat(96)}`);
  console.log("LA REJILLA ENTERA (todas las columnas)");
  console.log(`${"─".repeat(96)}\n`);
  const anchos = m.esqueleto.volumes.map(() => 34);
  console.log(
    pad("fila", 6) + m.esqueleto.volumes.map((v, k) => pad(`${v} m`, anchos[k]!)).join(""),
  );
  m.esqueleto.rows.forEach((row: MatrixRow, i: number) => {
    const celdas = row.cells.map((cell, k) => {
      if (!cell) return pad("—", anchos[k]!);
      const txt = `${notacionDeCasilla(cell, ZONA, "m")} ${notacionDeDescanso(cell, row.rasgos, "m") ?? ""}`;
      return pad(txt, anchos[k]!);
    });
    console.log(pad(String(i + 1), 6) + celdas.join(""));
  });

  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
