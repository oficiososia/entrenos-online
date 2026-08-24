/**
 * ¿HAY HOY ALGUNA FORMA DE SABER QUÉ CASILLAS HA TOCADO? SOLO LECTURA.
 *
 * Se afirma que no la hay. Antes de diseñar encima de esa afirmación, se
 * comprueba: `workout_assignments.workout_id` apunta a `workouts`, o sea que
 * SÍ queda constancia de qué peldaño entró en un plan. La pregunta real es
 * cuánta cobertura da eso, y si llega a la rejilla.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-huella-uso.ts
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await f(i, i + 999);
    if (error) throw error;
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

async function main() {
  const { count: cAsig, error: eAsig } = await db.from("workout_assignments").select("*", { count: "exact", head: true });
  if (eAsig) { console.log(`workout_assignments: ERROR ${eAsig.message}`); return; }
  console.log(`workout_assignments: ${cAsig} filas`);

  const asigs = await pagina<{ id: string; workout_id: number | null; status: string; scheduled_date: string; custom_description: string | null }>(
    (a, b) => db.from("workout_assignments").select("id,workout_id,status,scheduled_date,custom_description").order("id").range(a, b));
  if (asigs.length !== cAsig) throw new Error(`PAGINACIÓN CORTADA ${asigs.length}/${cAsig}`);

  const conWorkout = asigs.filter((a) => a.workout_id != null);
  console.log(`  con workout_id (apuntan a un peldaño del catálogo): ${conWorkout.length} (${pc(conWorkout.length, asigs.length)})`);
  console.log(`  solo texto libre (custom_description):              ${asigs.length - conWorkout.length} (${pc(asigs.length - conWorkout.length, asigs.length)})`);
  const est = new Map<string, number>();
  for (const a of asigs) est.set(a.status, (est.get(a.status) ?? 0) + 1);
  console.log(`  por estado: ${[...est].map(([k, v]) => `${k}=${v}`).join(" · ")}`);

  const blocks = await pagina<{ id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }>(
    (a, b) => db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b));
  const ws = await pagina<{ id: number; block_id: number; variation_index: number | null }>(
    (a, b) => db.from("workouts").select("id,block_id,variation_index").order("id").range(a, b));
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (ws.length !== cW) throw new Error(`PAGINACIÓN CORTADA workouts ${ws.length}/${cW}`);
  const WM = new Map(ws.map((w) => [w.id, w]));

  const peldanosUsados = new Set(conWorkout.map((a) => a.workout_id!));
  const bloquesUsados = new Set([...peldanosUsados].map((id) => WM.get(id)?.block_id).filter((x): x is number => x != null));
  console.log(`\n=== COBERTURA SOBRE EL CATÁLOGO ===`);
  console.log(`  peldaños distintos usados alguna vez en un plan: ${peldanosUsados.size} de ${ws.length} (${pc(peldanosUsados.size, ws.length)})`);
  console.log(`  casillas-nivel con al menos un peldaño usado:    ${bloquesUsados.size} de ${blocks.length} (${pc(bloquesUsados.size, blocks.length)})`);

  // ¿Y las progresiones ya declaradas? progression_rules / progression_semantics
  const bs = await pagina<{ id: number; progression_rules: unknown; progression_semantics: unknown; progression_mechanic: string | null; progression_rules_accepted_at: string | null }>(
    (a, b) => db.from("workout_blocks").select("id,progression_rules,progression_semantics,progression_mechanic,progression_rules_accepted_at").order("id").range(a, b));
  console.log(`\n=== LO QUE YA HAY DECLARADO SOBRE PROGRESIÓN, POR CASILLA-NIVEL ===`);
  console.log(`  progression_rules no nulo:            ${bs.filter((x) => x.progression_rules != null).length} de ${bs.length}`);
  console.log(`  progression_rules_accepted_at:        ${bs.filter((x) => x.progression_rules_accepted_at != null).length}`);
  console.log(`  progression_mechanic no nulo:         ${bs.filter((x) => x.progression_mechanic != null).length}`);
  console.log(`  progression_semantics no nulo:        ${bs.filter((x) => x.progression_semantics != null).length}`);

  // Tablas candidatas a "huella" que puedan existir sin estar en migrations.
  for (const t of ["workout_week_steps", "workout_sessions", "block_usage", "casilla_usos", "progresiones", "progression_paths"]) {
    const { count, error } = await db.from(t).select("*", { count: "exact", head: true });
    console.log(`  tabla ${t}: ${error ? `NO EXISTE / sin acceso (${error.message.slice(0, 60)})` : `${count} filas`}`);
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
