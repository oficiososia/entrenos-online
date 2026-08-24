/**
 * EL DELTA: qué se mueve al repartir la RAMPA entre las zonas que atraviesa y
 * al hacer que el DESCANSO SIN MEDIDA rompa la continuidad (decisiones suyas,
 * 2026-08-24).
 *
 * Compara, entreno a entreno sobre el catálogo entero, las columnas
 * PERSISTIDAS (`workouts.zone_amount/recovery_amount/pieces/continuity/
 * density/hardness`, calculadas con la vara vieja) contra un recálculo fresco
 * con la vara nueva — el mismo método de `scripts/verify-hardness-metrics.ts`.
 *
 * Y mira aguas abajo: si cambia el ORDEN de los peldaños dentro de la celda,
 * cambia lo que `select-rung-by-hardness` elige para la semana.
 *
 * SOLO LECTURA, paginado con `.range()`. No escribe nada.
 *
 *   npx dotenvx run -f .env.local --quiet -- \
 *     npx tsx --tsconfig scripts/eval/tsconfig.v2.json \
 *     scripts/eval/_rampa-y-descanso-abierto-delta.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

/**
 * LA LECTURA VIEJA, simulada exactamente: antes del 2026-08-24 una `ramp` era
 * un paso MUDO (no lleva `target.zone`, así que heredaba la zona de la celda o
 * caía a recuperación) y un `rest` sin medida se DESCARTABA. Convertir las
 * rampas en intervalos mudos de la misma dosis y borrar los descansos abiertos
 * reproduce ese comportamiento al pie de la letra — y así el delta que sale es
 * SOLO el de estos dos cambios, sin mezclarlo con el backfill que ya estaba
 * pendiente de `ZONA_AJENA_MINIMA_DE_TRABAJO` (2026-08-22, 81 filas).
 */
function lecturaVieja(st: WorkoutStructure): WorkoutStructure {
  const convertir = (ss: readonly Step[]): Step[] => {
    const out: Step[] = [];
    for (const s of ss) {
      if (s.type === "rest" && (s.duration_s ?? 0) <= 0 && (s.distance_m ?? 0) <= 0) continue;
      if (s.type === "ramp") {
        const mudo: Step = { type: "interval" };
        if (s.duration_s !== undefined) mudo.duration_s = s.duration_s;
        if (s.distance_m !== undefined) mudo.distance_m = s.distance_m;
        out.push(mudo);
        continue;
      }
      out.push(s.children ? { ...s, children: convertir(s.children) } : s);
    }
    return out;
  };
  return { ...st, steps: convertir(st.steps ?? []) };
}

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

interface Fila {
  id: number;
  block_id: number;
  description: string;
  structure: unknown;
  variation_index: number | null;
  zone_amount: number | null;
  recovery_amount: number | null;
  pieces: number | null;
  continuity: number | null;
  density: number | null;
  hardness: number | null;
}

async function leerTodo(): Promise<Fila[]> {
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, block_id, description, structure, variation_index, zone_amount, recovery_amount, pieces, continuity, density, hardness",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

const casi = (a: number | null, b: number | null, eps = 1e-6) =>
  a === null || b === null ? a === b : Math.abs(a - b) <= eps;

async function main() {
  const filas = await leerTodo();
  const { data: bloques, error } = await db
    .from("workout_blocks")
    .select("id, zone_id, discipline_id, objective_id, level_id")
    .range(0, 4999);
  if (error) throw new Error(error.message);
  const { data: zonas } = await db.from("zones").select("id, code");
  const codigoZona = new Map((zonas ?? []).map((z) => [z.id, z.code as string]));
  const bloquePorId = new Map((bloques ?? []).map((b) => [b.id, b]));

  let medibles = 0;
  const cambia = { zona: 0, recuperacion: 0, piezas: 0, continuidad: 0, densidad: 0, dureza: 0 };
  const deltasDureza: number[] = [];
  const detalle: string[] = [];
  /** Peldaños por bloque, con la dureza vieja y la nueva, para el orden. */
  const porBloque = new Map<number, { id: number; vi: number; vieja: number; nueva: number }[]>();

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st) continue;
    const b = bloquePorId.get(f.block_id);
    const cellZone = b ? codigoZona.get(b.zone_id) : undefined;
    const opts = cellZone ? { cellZone } : undefined;
    const m = measureHardness(st, opts);
    const v = measureHardness(lecturaVieja(st), opts);
    if (!m.measurable && !v.measurable) continue;
    medibles++;

    const nuevo = {
      zona: m.zoneSeconds,
      recuperacion: m.recoverySeconds,
      piezas: m.pieces,
      continuidad: m.continuity,
      densidad: m.density,
      dureza: m.hardness,
    };
    // La vara VIEJA recalculada sobre la MISMA structure: aísla este cambio del
    // backfill de `ZONA_AJENA_MINIMA_DE_TRABAJO` que ya estaba sin aplicar.
    const viejo = {
      zona: v.measurable ? v.zoneSeconds : null,
      recuperacion: v.measurable ? v.recoverySeconds : null,
      piezas: v.measurable ? v.pieces : null,
      continuidad: v.measurable ? v.continuity : null,
      densidad: v.measurable ? v.density : null,
      dureza: v.measurable ? v.hardness : null,
    };
    let algo = false;
    for (const k of Object.keys(nuevo) as (keyof typeof nuevo)[]) {
      if (!casi(viejo[k], nuevo[k])) {
        cambia[k]++;
        algo = true;
      }
    }
    if (algo) {
      if (viejo.dureza !== null) deltasDureza.push(nuevo.dureza - viejo.dureza);
      const k = `d${b?.discipline_id} ${cellZone} o${b?.objective_id} N${b?.level_id}`;
      detalle.push(
        `  #${f.id} b${f.block_id} v${f.variation_index} [${k}] ${JSON.stringify(f.description).slice(0, 66)}\n` +
          `      zona ${viejo.zona}→${nuevo.zona}  desc ${viejo.recuperacion}→${nuevo.recuperacion}  ` +
          `piezas ${viejo.piezas}→${nuevo.piezas}  cont ${viejo.continuidad?.toFixed(3)}→${nuevo.continuidad.toFixed(3)}  ` +
          `dureza ${viejo.dureza?.toFixed(3)}→${nuevo.dureza.toFixed(3)}  (pTrabajo ${m.piezasDeTrabajo}, abiertos ${m.descansosAbiertos})`,
      );
    }
    const lista = porBloque.get(f.block_id) ?? [];
    lista.push({
      id: f.id,
      vi: f.variation_index ?? 0,
      vieja: viejo.dureza ?? 0,
      nueva: nuevo.dureza,
    });
    porBloque.set(f.block_id, lista);
  }

  console.log(`MEDIBLES: ${medibles} de ${filas.length}\n`);
  console.log(`FILAS CON LA COLUMNA CAMBIADA (vara vieja vs vara nueva, MISMA structure)`);
  for (const [k, v] of Object.entries(cambia)) {
    console.log(`  ${k.padEnd(14)} ${String(v).padStart(4)}  (${((v / medibles) * 100).toFixed(2)}%)`);
  }
  if (deltasDureza.length > 0) {
    const ord = [...deltasDureza].sort((a, b) => a - b);
    const mediana = ord[Math.floor(ord.length / 2)]!;
    console.log(
      `\n  Δdureza: min ${ord[0]!.toFixed(4)} · mediana ${mediana.toFixed(4)} · max ${ord[ord.length - 1]!.toFixed(4)}` +
        ` · suben ${deltasDureza.filter((d) => d > 0).length} · bajan ${deltasDureza.filter((d) => d < 0).length}`,
    );
  }

  // AGUAS ABAJO: `select-rung-by-hardness` ordena los peldaños de la celda por
  // dureza. Si el orden cambia, cambia lo que se elige para la semana.
  let escalerasReordenadas = 0;
  const reordenadas: string[] = [];
  for (const [blockId, lista] of porBloque) {
    if (lista.length < 2) continue;
    const orden = (clave: "vieja" | "nueva") =>
      [...lista].sort((a, b) => a[clave] - b[clave] || a.vi - b.vi).map((x) => x.id).join(",");
    if (orden("vieja") !== orden("nueva")) {
      escalerasReordenadas++;
      const b = bloquePorId.get(blockId);
      reordenadas.push(
        `  b${blockId} [d${b?.discipline_id} ${codigoZona.get(b?.zone_id ?? -1)} o${b?.objective_id} N${b?.level_id}] ${lista.length} peldaños`,
      );
    }
  }
  console.log(`\nESCALERAS REORDENADAS POR DUREZA: ${escalerasReordenadas} de ${porBloque.size}`);
  for (const r of reordenadas) console.log(r);

  // ── LA MINA: qué pasaría si el catálogo se RE-PARSEA ──────────────────────
  // Las `structure` guardadas todavía llevan el relleno `distance_m: 1` que un
  // parser antiguo metía donde hoy va un descanso ABIERTO (ver el caso `rest`
  // de `structure.ts`). Ese relleno CORTABA la racha por accidente, así que
  // sobre lo persistido el descanso abierto no cambia nada. Pero el parser de
  // hoy emite el descanso sin medida de verdad — y guardar desde la UI
  // re-parsea. Sin este arreglo, cada guardado aplanaba la continuidad.
  let reparseadosDistintos = 0;
  const minas: string[] = [];
  for (const f of filas) {
    const b = bloquePorId.get(f.block_id);
    const cellZone = b ? codigoZona.get(b.zone_id) : undefined;
    const opts = cellZone ? { cellZone } : undefined;
    const re = parseWorkoutDescription(f.description, disciplinaDe(b?.discipline_id));
    if (!re.structure) continue;
    const conArreglo = measureHardness(re.structure, opts);
    const sinArreglo = measureHardness(lecturaVieja(re.structure), opts);
    if (!conArreglo.measurable && !sinArreglo.measurable) continue;
    if (
      casi(sinArreglo.continuity, conArreglo.continuity) &&
      sinArreglo.pieces === conArreglo.pieces
    ) {
      continue;
    }
    reparseadosDistintos++;
    if (minas.length < 12) {
      minas.push(
        `  #${f.id} b${f.block_id} ${JSON.stringify(f.description).slice(0, 62)}\n` +
          `      SIN arreglo: piezas ${sinArreglo.pieces} cont ${sinArreglo.continuity.toFixed(3)}` +
          `   ·   CON arreglo: piezas ${conArreglo.pieces} cont ${conArreglo.continuity.toFixed(3)}` +
          `   ·   persistido hoy: piezas ${f.pieces} cont ${f.continuity?.toFixed(3)}`,
      );
    }
  }
  console.log(
    `\nSI EL CATÁLOGO SE RE-PARSEA (guardar desde la UI): ${reparseadosDistintos} filas cuya FORMA` +
      ` se aplanaba sin este arreglo`,
  );
  for (const m of minas) console.log(m);

  console.log(`\nDETALLE (${detalle.length} filas):`);
  for (const d of detalle) console.log(d);
}

/** id de disciplina → el nombre que espera el parser. */
function disciplinaDe(id: number | undefined): "natacion" | "ciclismo" | "carrera" | undefined {
  return id === 1 ? "natacion" : id === 2 ? "ciclismo" : id === 3 ? "carrera" : undefined;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
