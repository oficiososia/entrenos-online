/**
 * GENERA la migración PROPUESTA (no la aplica) que pone al día las columnas de
 * dureza afectadas por el reparto de la RAMPA entre las zonas que atraviesa.
 *
 * Lee la base con la MISMA función que usa la app (`measureHardness` con la
 * `cellZone` del bloque), compara contra lo persistido y escribe los `update`
 * uno a uno, idempotentes, con su vuelta atrás. SOLO LECTURA sobre la base.
 *
 *   npx dotenvx run -f .env.local --quiet -- \
 *     npx tsx --tsconfig scripts/eval/tsconfig.v2.json \
 *     scripts/eval/_rampa-migracion.ts > supabase/migrations/PROPUESTA_NO_APLICADA_dureza_rampa_por_zonas.sql
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness } from "@/lib/workouts/hardness";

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
  longest_bout: number | null;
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
        "id, block_id, description, structure, variation_index, zone_amount, recovery_amount, longest_bout, pieces, continuity, density, hardness",
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

/** ¿Lleva la estructura una rampa que cruza zona, o un descanso sin medida? */
function tocadaPorEsteCambio(steps: readonly Step[]): boolean {
  return steps.some((s) => {
    if (s.type === "ramp" && s.ramp_from?.zone && s.ramp_to?.zone) {
      if (s.ramp_from.zone !== s.ramp_to.zone) return true;
    }
    if (s.type === "rest" && (s.duration_s ?? 0) <= 0 && (s.distance_m ?? 0) <= 0) return true;
    return s.children ? tocadaPorEsteCambio(s.children) : false;
  });
}

const nulo = (v: number | null) => (v === null ? "null" : String(v));
const casi = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= 1e-9;

async function main() {
  const filas = await leerTodo();
  const { data: bloques } = await db
    .from("workout_blocks")
    .select("id, zone_id, discipline_id, objective_id, level_id")
    .range(0, 4999);
  const { data: zonas } = await db.from("zones").select("id, code");
  const { data: discs } = await db.from("disciplines").select("id, code");
  const { data: objs } = await db.from("objectives").select("id, code");
  const codigoZona = new Map((zonas ?? []).map((z) => [z.id, z.code as string]));
  const codigoDisc = new Map((discs ?? []).map((d) => [d.id, d.code as string]));
  const codigoObj = new Map((objs ?? []).map((o) => [o.id, o.code as string]));
  const bloquePorId = new Map((bloques ?? []).map((b) => [b.id, b]));

  const updates: string[] = [];
  const vuelta: string[] = [];
  const coordenadas = new Set<string>();

  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st) continue;
    const b = bloquePorId.get(f.block_id);
    const cellZone = b ? codigoZona.get(b.zone_id) : undefined;
    const m = measureHardness(st, cellZone ? { cellZone } : undefined);
    if (!m.measurable) continue;
    // SOLO las filas que ESTE cambio mueve: las que llevan una rampa que cruza
    // zona o un descanso sin medida. Filtrar por "el número salió distinto"
    // arrastraría las 81 filas de la OTRA propuesta pendiente (el tercer cubo,
    // 2026-08-22), que no le tocan a ésta.
    if (!tocadaPorEsteCambio(st.steps ?? [])) continue;
    if (casi(f.zone_amount, m.zoneSeconds) && casi(f.recovery_amount, m.recoverySeconds)) continue;
    // Si además se moviera la FORMA, la fila estaría afectada por otra cosa:
    // fuera, para que esta migración no se lleve por delante nada que no sea suyo.
    if (f.pieces !== m.pieces || !casi(f.continuity, m.continuity)) continue;

    const coord = `${codigoDisc.get(b?.discipline_id ?? -1)}·${cellZone}·${codigoObj.get(b?.objective_id ?? -1)}·N${b?.level_id}`;
    coordenadas.add(coord);
    const texto = f.description.replace(/\s+/g, " ").slice(0, 68);
    updates.push(
      `-- ${coord.padEnd(42)} zona ${nulo(f.zone_amount)}→${m.zoneSeconds} · recup ${nulo(f.recovery_amount)}→${m.recoverySeconds}  «${texto}»\n` +
        `update public.workouts set zone_amount = ${m.zoneSeconds}, recovery_amount = ${m.recoverySeconds}, ` +
        `longest_bout = ${m.longestBoutSeconds}, density = ${m.density}, hardness = ${m.hardness}, metrics_computed_at = now()\n` +
        `  where id = ${f.id} and (abs(coalesce(zone_amount, -1) - ${m.zoneSeconds}) > 1e-6 ` +
        `or abs(coalesce(recovery_amount, -1) - ${m.recoverySeconds}) > 1e-6);`,
    );
    vuelta.push(
      `update public.workouts set zone_amount = ${nulo(f.zone_amount)}, recovery_amount = ${nulo(f.recovery_amount)}, ` +
        `longest_bout = ${nulo(f.longest_bout)}, density = ${nulo(f.density)}, hardness = ${nulo(f.hardness)} where id = ${f.id};`,
    );
  }

  console.log(CABECERA(updates.length, coordenadas));
  console.log("begin;\n");
  for (const u of updates) console.log(u);
  console.log("\ncommit;\n");
  console.log("/*");
  console.log("-- §6  VUELTA ATRÁS — restaura los valores leídos de la base el " + hoy());
  console.log("begin;");
  for (const v of vuelta) console.log(v);
  console.log("commit;");
  console.log("*/");
}

const hoy = () => new Date().toISOString().slice(0, 10);

const CABECERA = (n: number, coords: Set<string>) => `-- ===========================================================================
-- RECÁLCULO de las columnas de dureza afectadas por EL REPARTO DE LA RAMPA
-- entre las zonas que atraviesa (\`RAMPA_REPARTO_UNIFORME\`,
-- lib/workouts/hardness.ts, decisión suya del 2026-08-24)
--
-- ESTADO: **NO APLICADA**. El prefijo PROPUESTA_NO_APLICADA_ es a propósito.
-- ===========================================================================
--
-- ---------------------------------------------------------------------------
-- §0  Por qué esto es una lista de \`update\` y no una consulta
-- ---------------------------------------------------------------------------
-- La fórmula de la dureza vive en TypeScript, no en SQL: recorre el árbol de
-- \`workouts.structure\`, aplica repeticiones y hereda la zona de la celda.
-- Postgres no puede reproducir eso, así que la alternativa honesta es enumerar
-- las filas con su valor nuevo. Los valores salen de
-- \`scripts/eval/_rampa-migracion.ts\`, que los recalcula LEYENDO la base con la
-- misma función que usa la app.
--
-- ALTERNATIVA, probablemente mejor: \`npx tsx scripts/backfill-hardness-metrics.ts\`
-- recalcula TODO el catálogo con la fórmula viva y no puede quedarse obsoleto.
-- Esta migración existe para poder VER exactamente qué cambia antes de decidir,
-- y para poder deshacerlo (§4).
--
-- OJO: hay OTRA propuesta sin aplicar sobre las mismas columnas
-- (\`PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql\`, 2026-08-22, el
-- tercer cubo). Diez filas salen en las dos. Si se aplican las dos, la buena es
-- el backfill completo; aplicar estos \`update\` a mano DESPUÉS de aquéllos deja
-- los valores correctos, pero al revés no.
--
-- ---------------------------------------------------------------------------
-- §1  Qué cambia, medido (\`scripts/eval/_rampa-y-descanso-abierto-delta.ts\`)
-- ---------------------------------------------------------------------------
--   filas de \`workouts\` tocadas ........... ${n}
--   coordenadas afectadas ................. ${coords.size}  (${[...coords].sort().join(" · ")})
--
-- Lo que NO se mueve en ninguna fila del catálogo: \`pieces\`, \`continuity\`,
-- \`measure_unit\` y \`hardness\`. La rampa se parte en tramos CONTIGUOS, así que
-- la forma del entreno no cambia; y en estas filas la densidad ya era no fiable
-- (el relleno \`distance_m: 1\` de un parser antiguo), así que la dureza se
-- apoyaba solo en la continuidad — que tampoco se mueve.
--   ESCALERAS REORDENADAS POR DUREZA: 0 de 475. \`select-rung-by-hardness\`
--   elige EXACTAMENTE el mismo peldaño en las 475 celdas, antes y después.
--
-- ---------------------------------------------------------------------------
-- §2  Qué se corrige, en sus palabras
-- ---------------------------------------------------------------------------
-- «solo el tramo final que llega a Z6». Un \`8’ puerto progresivos PZ3 a PZ6\`
-- pasaba por Z3, Z4, Z5 y Z6 y contaba los 480 s ENTEROS como Z6, porque una
-- \`ramp\` no lleva \`target.zone\` y este módulo la trataba como paso mudo que
-- hereda la zona de la celda. Ahora cada zona cruzada se lleva su parte:
-- 480/4 = 120 s de Z6.
--
-- ---------------------------------------------------------------------------
-- §3  LO QUE ESTO NO ARREGLA  ⚠️ y conviene mirar antes de aplicar
-- ---------------------------------------------------------------------------
-- Con el volumen en zona partido, dentro de la celda \`ciclismo·Z6·D.MA\` los
-- peldaños de rampa dejan de tener el mismo \`zone_amount\` que los de serie.
-- El eje de COLUMNA de la rejilla (\`lib/library/matriz-celda.ts\`) es el volumen
-- en zona, así que esos peldaños se mueven de columna. Es la consecuencia
-- correcta de la decisión —antes estaban en una columna que no les tocaba—
-- pero hay que MIRAR la rejilla de esa celda después de aplicar.
--
-- ---------------------------------------------------------------------------
-- §4  Cómo deshacerlo
-- ---------------------------------------------------------------------------
-- El bloque \`§6 VUELTA ATRÁS\` del final restaura los valores que están HOY en
-- la base (leídos el ${hoy()}). Está comentado; para deshacer, descoméntalo
-- y ejecútalo solo a él.
--
-- ---------------------------------------------------------------------------
-- §5  EL RECÁLCULO  (idempotente: cada \`update\` solo toca su fila si todavía
--     NO tiene el valor nuevo, con tolerancia de coma flotante)
-- ---------------------------------------------------------------------------
`;

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
