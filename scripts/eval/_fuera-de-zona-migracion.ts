/**
 * GENERA la migración `PROPUESTA_NO_APLICADA_*` que recalcula las columnas
 * persistidas de dureza afectadas por `ZONA_AJENA_MINIMA_DE_TRABAJO`.
 *
 * NO ESCRIBE EN LA BASE. Solo lee y emite un `.sql` a stdout/fichero: la
 * fórmula vive en TypeScript, así que un `UPDATE` genérico no puede
 * recalcularla — hay que enumerar las filas con su valor nuevo y su valor
 * viejo (para poder deshacerlo).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_fuera-de-zona-migracion.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, ZONA_AJENA_MINIMA_DE_TRABAJO } from "@/lib/workouts/hardness";
import { computeLadderMechanic } from "@/lib/workouts/hardness-metrics";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;
const SALIDA = resolve(
  process.cwd(),
  "supabase/migrations/PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql",
);

interface Fila {
  id: number;
  block_id: number | null;
  variation_index: number | null;
  description: string | null;
  structure: unknown;
  recovery_amount: number | string | null;
  density: number | string | null;
  hardness: number | string | null;
}

const num = (x: number | string | null): number | null =>
  x === null ? null : typeof x === "number" ? x : Number(x);

const sql = (x: number | null): string => (x === null ? "null" : String(x));

async function main() {
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("id, block_id, variation_index, description, structure, recovery_amount, density, hardness")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }

  const bloques = new Map<
    number,
    { zona: string; coord: string; span: number | null; mech: string | null }
  >();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, hardness_span, progression_mechanic, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => String((r[k] as never as Record<string, unknown>)[f]);
      bloques.set(r["id"] as never as number, {
        zona: g("zones", "code"),
        coord: `${g("disciplines", "code")}·${g("zones", "code")}·${g("objectives", "code")}·N${g("athlete_levels", "n")}`,
        span: num(r["hardness_span"] as never as number | string | null),
        mech: (r["progression_mechanic"] as never as string | null) ?? null,
      });
    }
    if (!data || data.length < PAGINA) break;
  }

  const L: string[] = [];
  const V: string[] = []; // la vuelta atrás
  let n = 0;
  const coords = new Set<string>();

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st?.steps?.length) continue;
    const b = f.block_id != null ? bloques.get(f.block_id) : undefined;
    const base = b ? { cellZone: b.zona } : {};
    const viejo = measureHardness(st, { ...base, zonaAjenaMinimaDeTrabajo: Infinity });
    const nuevo = measureHardness(st, base);
    if (!viejo.measurable) continue;
    if (
      Math.abs(viejo.recoverySeconds - nuevo.recoverySeconds) < 1e-9 &&
      Math.abs(viejo.density - nuevo.density) < 1e-12 &&
      Math.abs(viejo.hardness - nuevo.hardness) < 1e-12
    )
      continue;
    n++;
    coords.add(b?.coord ?? "(sin bloque)");
    const desc = (f.description ?? "").trim().replace(/\s+/g, " ").slice(0, 70);
    L.push(
      `-- ${(b?.coord ?? "(sin bloque)").padEnd(38)} recup ${Math.round(viejo.recoverySeconds)}→${Math.round(nuevo.recoverySeconds)} · dureza ${viejo.hardness.toFixed(4)}→${nuevo.hardness.toFixed(4)}  «${desc}»`,
    );
    L.push(
      `update public.workouts set recovery_amount = ${sql(nuevo.recoverySeconds)}, density = ${sql(nuevo.density)}, hardness = ${sql(nuevo.hardness)}, metrics_computed_at = now()`,
    );
    // Idempotente CON TOLERANCIA: un float de JS que pasa por `numeric` y
    // vuelve puede diferir en el último bit sin ser otro número (la misma
    // razón por la que `workoutHardnessPatchesEqual` compara con epsilon). Con
    // `is distinct from` a secas el segundo pase reescribiría las mismas filas;
    // así, la segunda ejecución no toca nada. Se mira la RECUPERACIÓN además de
    // la dureza: hay filas cuya dureza no se mueve (densidad no fiable) y cuya
    // recuperación sí — si solo se guardara por dureza, no se arreglarían.
    L.push(
      `  where id = ${f.id} and (abs(coalesce(recovery_amount, -1) - ${sql(nuevo.recoverySeconds)}) > 1e-6 or abs(coalesce(hardness, -1) - ${sql(nuevo.hardness)}) > 1e-9);`,
    );
    // La vuelta atrás restaura lo que hay HOY en la base, no lo recalculado:
    // si las dos cosas divergen es que la columna estaba obsoleta, y deshacer
    // significa dejarla como estaba, obsoleta incluida.
    V.push(
      `update public.workouts set recovery_amount = ${sql(num(f.recovery_amount))}, density = ${sql(num(f.density))}, hardness = ${sql(num(f.hardness))}, metrics_computed_at = now() where id = ${f.id};`,
    );
  }

  // Las escaleras: `hardness_span` y `progression_mechanic`
  const porBloque = new Map<number, Fila[]>();
  for (const f of filas) {
    if (f.block_id == null || f.variation_index == null) continue;
    if (!porBloque.has(f.block_id)) porBloque.set(f.block_id, []);
    porBloque.get(f.block_id)!.push(f);
  }
  const B: string[] = [];
  const BV: string[] = [];
  let nb = 0;
  for (const [block, rows0] of porBloque) {
    const rows = [...rows0].sort((a, b) => (a.variation_index ?? 0) - (b.variation_index ?? 0));
    const b = bloques.get(block);
    const base = b ? { cellZone: b.zona } : {};
    const lA = computeLadderMechanic(
      rows.map((r) =>
        measureHardness(r.structure as WorkoutStructure | null, { ...base, zonaAjenaMinimaDeTrabajo: Infinity }),
      ),
    );
    const lB = computeLadderMechanic(
      rows.map((r) => measureHardness(r.structure as WorkoutStructure | null, base)),
    );
    const igual =
      (lA?.mechanic ?? null) === (lB?.mechanic ?? null) &&
      Math.abs((lA?.hardnessSpan ?? 0) - (lB?.hardnessSpan ?? 0)) < 1e-12;
    if (igual) continue;
    nb++;
    B.push(`-- ${(b?.coord ?? "?").padEnd(38)} span ${lA?.hardnessSpan?.toFixed(6)} → ${lB?.hardnessSpan?.toFixed(6)}`);
    B.push(
      `update public.workout_blocks set hardness_span = ${sql(lB?.hardnessSpan ?? null)}, progression_mechanic = ${lB ? `'${lB.mechanic}'` : "null"} where id = ${block};`,
    );
    BV.push(
      `update public.workout_blocks set hardness_span = ${sql(b?.span ?? null)}, progression_mechanic = ${b?.mech ? `'${b.mech}'` : "null"} where id = ${block};`,
    );
  }

  const out = `-- ===========================================================================
-- RECÁLCULO de las columnas de dureza afectadas por el TERCER CUBO
-- (\`ZONA_AJENA_MINIMA_DE_TRABAJO\`, lib/workouts/hardness.ts, 2026-08-22)
--
-- ESTADO: **NO APLICADA**. El prefijo PROPUESTA_NO_APLICADA_ es a propósito.
-- Toca ${n} filas de \`workouts\` y ${nb} de \`workout_blocks\`, y una de ellas
-- (bloque 83) MUEVE LA ELECCIÓN DEL PLAN en una dirección que hay que decidir
-- antes de aplicar. Lee el §3 entero.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §0  Por qué esto es una lista de \`update\` y no una consulta
-- ---------------------------------------------------------------------------
-- La fórmula de la dureza vive en TypeScript (\`lib/workouts/hardness.ts\`), no
-- en SQL: recorre el árbol de \`workouts.structure\`, aplica las repeticiones,
-- hereda la zona de la celda y despeja el descanso que esconde una salida
-- \`C/…\` con el ritmo del nivel. Postgres no puede reproducir eso, así que la
-- alternativa honesta es enumerar las filas con su valor nuevo.
--
-- Los valores de abajo salen de \`scripts/eval/_fuera-de-zona-migracion.ts\`,
-- que los recalcula LEYENDO la base con la misma función que usa la app. Si
-- \`structure\` cambia entre hoy y el día que se aplique esto, hay que volver a
-- generarlo — el guard de \`scripts/verify-hardness-metrics.ts\` lo detectaría.
--
-- ALTERNATIVA, y probablemente la mejor: \`npx tsx scripts/backfill-hardness-metrics.ts\`
-- recalcula TODO el catálogo con la fórmula viva y no puede quedarse obsoleto.
-- Esta migración existe para que se pueda VER exactamente qué cambia antes de
-- decidir, y para poder deshacerlo (§4).
--
-- ---------------------------------------------------------------------------
-- §1  Qué cambia, medido
-- ---------------------------------------------------------------------------
--   filas de \`workouts\` tocadas .......... ${n}  (de 3.409 medibles, ${((n / 3409) * 100).toFixed(2)}%)
--   coordenadas afectadas ................ ${coords.size}
--   escaleras con \`hardness_span\` nuevo ... ${nb}
--
-- Lo que NO se toca, en ninguna fila del catálogo: \`zone_amount\`, \`pieces\`,
-- \`longest_bout\`, \`continuity\` y \`measure_unit\`. El tramo de zona ajena sigue
-- CORTANDO la racha exactamente como antes, así que la forma del entreno no se
-- mueve — verificado sobre las 3.409 filas medibles con
-- \`scripts/eval/_fuera-de-zona-delta.ts\` (0 filas con la forma cambiada).
--
-- \`density\` solo puede SUBIR (sale recuperación del denominador) y \`hardness\`
-- con ella. Mediana +0,0152 · máximo +0,2775.
--
-- ---------------------------------------------------------------------------
-- §2  Lo que este recálculo SÍ mejora, contra su propio orden
-- ---------------------------------------------------------------------------
-- Correlación de Spearman entre la dureza y el orden que él dio a sus 326
-- escaleras de >=8 peldaños (\`scripts/eval/_fuera-de-zona-orden.ts\`):
--
--                        vara vieja   vara nueva
--   todas las escaleras     0,6281      0,6316
--   solo las 29 tocadas     0,3759      0,4153
--   escalera a escalera:  mejora 10 · empeora 1 · igual 315
--   escaleras perfectas (rho=1):  38 → 38  (no se rompe ninguna)
--
-- ---------------------------------------------------------------------------
-- §3  LA QUE EMPEORA, y por qué NO es culpa de este cambio  ⚠️ DECISIÓN SUYA
-- ---------------------------------------------------------------------------
-- Bloque 83 — ciclismo·Z5·desarrollo_habilidad·N10. Sus tres peldaños
-- \`Puerto 4km sensacion PZ4/Z5 últimos 300m/600m/1000m PZ6\`.
--
--   orden por dureza, vara vieja: #8 #4 #5 #9 #10 | #1(0,722) #2(0,745) #3(0,775) | #6 #7
--   orden por dureza, vara nueva: #8 #4 #5 #9 #10 | #6 #7 | #1 #2 #3 (los tres 1,000)
--
-- Los tres pasan de estar repartidos a EMPATAR en lo más duro de la celda, y
-- \`hardness_span\` pasa de −0,2225 a −0,5000. Eso importa porque
-- \`select-rung-by-hardness.ts\` RESERVA el peldaño más duro para el pico con
-- cupo (\`topRungPhases\`/\`maxTopRungUses\`): el pico de esa celda cambiaría de
-- entreno.
--
-- LA CAUSA NO ES EL TERCER CUBO. Es que esos tres se miden contra **Z6**
-- cuando la celda es **Z5**: \`inferTargetZone\` coge la zona más ALTA presente,
-- y ahí los 300 m finales de PZ6 le ganan a los 3.700 m de puerto a PZ4/PZ5.
-- La vara vieja los ordenaba "bien" por casualidad — metía los 3.700 m de
-- puerto en la RECUPERACIÓN, y como el trozo de Z6 crece de peldaño a peldaño,
-- esa recuperación falsa encogía y la densidad subía. Correlaba con su orden
-- midiendo otra cosa.
--
-- Y es exactamente la regla que **él derogó el 2026-08-13**: la zona titular es
-- la dominante POR DOSIS PONDERADA, no la más alta ("no es lo mismo 5 minutos
-- de Z4 que de Z6"). Esa decisión sigue sin implementar, bloqueada a que él
-- fije la tabla de pesos (\`ECO_ZONE_VALUE\`, lib/planning/zone-distribution.ts).
--
-- Tres salidas, y la elección es suya:
--   (a) aplicar tal cual y aceptar que el pico de esa celda son los tres puertos;
--   (b) dejar el bloque 83 fuera de este recálculo (borrar sus 3 \`update\` y su
--       fila de \`workout_blocks\`) hasta que la zona titular esté resuelta;
--   (c) resolver antes la zona titular ponderada, que arregla la causa.
--
-- ---------------------------------------------------------------------------
-- §4  Cómo deshacerlo
-- ---------------------------------------------------------------------------
-- El bloque \`§6 VUELTA ATRÁS\` de este mismo fichero restaura los valores que
-- están HOY en la base (leídos el ${new Date().toISOString().slice(0, 10)}). Está comentado; para
-- deshacer, descoméntalo y ejecútalo solo a él.
--
-- ---------------------------------------------------------------------------
-- §5  EL RECÁLCULO  (idempotente: cada \`update\` solo toca su fila si todavía
--     NO tiene el valor nuevo, con tolerancia de coma flotante)
-- ---------------------------------------------------------------------------

begin;

${L.join("\n")}

-- --- escaleras: hardness_span y progression_mechanic ---
${B.join("\n")}

commit;

-- ---------------------------------------------------------------------------
-- §6  VUELTA ATRÁS  (descomentar para deshacer)
-- ---------------------------------------------------------------------------
/*
begin;
${V.join("\n")}
${BV.join("\n")}
commit;
*/
`;

  writeFileSync(SALIDA, out, "utf8");
  console.log(`escrito: ${SALIDA}`);
  console.log(`  workouts tocados: ${n}`);
  console.log(`  workout_blocks tocados: ${nb}`);
  console.log(`  coordenadas: ${coords.size}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
