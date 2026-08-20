/**
 * CANDADOS — inventario COMPLETO de frenos de la bajada. **SOLO LECTURA**.
 *
 * El candado es sólo uno de los motivos por los que una familia no baja sus
 * niveles. Aquí se enumeran TODOS los que el código puede producir, con su
 * recuento sobre la población real:
 *
 *   F1. La familia no tiene regla de escalado calibrada  → ABORTA sin escribir.
 *   F2. La familia no tiene ancla (`canonical_block_id` NULL).
 *   F3. El ancla apunta a un bloque que ya no existe.
 *   F4. El ancla no tiene ni un peldaño → se propaga el vacío.
 *   F5. El nivel derivado tiene candado → ese nivel se salta entero.
 *   F6. El peldaño concreto tiene candado → ese peldaño se conserva.
 *   F7. COORDENADA DUPLICADA: hay 2+ bloques en la misma casilla
 *       (disciplina, zona, objetivo, nivel). `upsertDerivedBlock` la lee con
 *       `.maybeSingle()`, que con 2+ filas devuelve error y `data = null`; el
 *       código ignora el error y cae a INSERT → crea un TERCER duplicado.
 *   F8. La coordenada no tiene familia ninguna → fuera del sistema.
 *   F9. Nadie dispara la propagación: sólo ocurre al GUARDAR la celda del
 *       nivel ancla, o al pulsar "Adaptar a todos los niveles", o al aceptar
 *       una regla. El guardado en lote NO propaga (por diseño).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-frenos.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string, order = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order(order).range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface Block {
  id: number; discipline_id: number; zone_id: number; objective_id: number;
  level_id: number; family_id: string | null; level_locked: boolean; owner_user_id: string | null;
}
interface Family {
  id: string; discipline_id: number; zone_id: number; objective_id: number;
  scaling_rule: unknown | null; canonical_block_id: number | null; owner_user_id: string | null;
}
interface Workout {
  id: number; block_id: number; variation_index: number | null;
  parent_workout_id: number | null; peldano_locked: boolean;
}

async function main() {
  const [blocks, families, levels, disciplines, zones, objectives, workouts] = await Promise.all([
    pageAll<Block>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,family_id,level_locked,owner_user_id"),
    pageAll<Family>("workout_families", "id,discipline_id,zone_id,objective_id,scaling_rule,canonical_block_id,owner_user_id", "id"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; name: string }>("disciplines", "id,name"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; name: string }>("objectives", "id,name"),
    pageAll<Workout>("workouts", "id,block_id,variation_index,parent_workout_id,peldano_locked"),
  ]);

  const nOf = new Map(levels.map((l) => [l.id, l.n]));
  const dOf = new Map(disciplines.map((d) => [d.id, d.name]));
  const zOf = new Map(zones.map((z) => [z.id, z.code]));
  const oOf = new Map(objectives.map((o) => [o.id, o.name]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const lab = (x: { discipline_id: number; zone_id: number; objective_id: number }) =>
    `${dOf.get(x.discipline_id)} · ${zOf.get(x.zone_id)} · ${oOf.get(x.objective_id)}`;

  const espinaDe = new Map<number, number>();
  const colgadasDe = new Map<number, number>();
  const lockedPeldanos = new Map<number, number>();
  for (const w of workouts) {
    if (w.parent_workout_id == null && w.variation_index != null) {
      espinaDe.set(w.block_id, (espinaDe.get(w.block_id) ?? 0) + 1);
      if (w.peldano_locked) lockedPeldanos.set(w.block_id, (lockedPeldanos.get(w.block_id) ?? 0) + 1);
    } else colgadasDe.set(w.block_id, (colgadasDe.get(w.block_id) ?? 0) + 1);
  }

  console.log("═".repeat(92));
  console.log("INVENTARIO DE FRENOS — por qué una familia no baja sus niveles");
  console.log(`población: ${families.length} familias · ${blocks.length} bloques · ${workouts.length} peldaños`);
  console.log("═".repeat(92));

  const F1 = families.filter((f) => f.scaling_rule == null);
  const F2 = families.filter((f) => f.canonical_block_id == null);
  const F3 = families.filter((f) => f.canonical_block_id != null && !blockById.has(f.canonical_block_id));
  const F4 = families.filter((f) => {
    if (f.canonical_block_id == null) return false;
    const c = blockById.get(f.canonical_block_id);
    return c != null && (espinaDe.get(c.id) ?? 0) === 0;
  });

  const byFamily = new Map<string, Block[]>();
  for (const b of blocks) if (b.family_id) {
    if (!byFamily.has(b.family_id)) byFamily.set(b.family_id, []);
    byFamily.get(b.family_id)!.push(b);
  }
  let F5todas = 0, F5algunas = 0, F5nivelesSaltados = 0;
  for (const f of families) {
    const canon = f.canonical_block_id != null ? blockById.get(f.canonical_block_id) : undefined;
    const anchorN = canon ? nOf.get(canon.level_id) : 10;
    const derivados = (byFamily.get(f.id) ?? []).filter((b) => nOf.get(b.level_id) !== anchorN);
    const bloq = derivados.filter((b) => b.level_locked);
    F5nivelesSaltados += bloq.length;
    if (derivados.length > 0 && bloq.length === derivados.length) F5todas++;
    else if (bloq.length > 0) F5algunas++;
  }

  const F6 = [...lockedPeldanos.values()].reduce((a, b) => a + b, 0);

  // F7 — coordenada duplicada (disciplina, zona, objetivo, NIVEL)
  const porCasilla = new Map<string, Block[]>();
  for (const b of blocks) {
    const k = `${b.discipline_id}/${b.zone_id}/${b.objective_id}/${b.level_id}`;
    if (!porCasilla.has(k)) porCasilla.set(k, []);
    porCasilla.get(k)!.push(b);
  }
  const dup = [...porCasilla.entries()].filter(([, bs]) => bs.length > 1);

  const F8 = blocks.filter((b) => b.family_id == null);

  console.log(`\nF1 · sin regla de escalado → ABORTA, cero escrituras ..... ${F1.length} familias (${((F1.length / families.length) * 100).toFixed(1)}%)`);
  console.log(`F2 · sin ancla (canonical_block_id NULL) ................. ${F2.length} familias`);
  for (const f of F2) console.log(`        ${lab(f)}`);
  console.log(`F3 · el ancla apunta a un bloque borrado ................. ${F3.length} familias`);
  console.log(`F4 · el ancla no tiene NI UN peldaño en la espina ........ ${F4.length} familias`);
  for (const f of F4) console.log(`        ${lab(f)}  (ancla = bloque ${f.canonical_block_id})`);
  console.log(`F5 · candado de NIVEL: familias con TODOS los derivados .. ${F5todas} familias`);
  console.log(`     familias con ALGUNOS derivados con candado .......... ${F5algunas} familias`);
  console.log(`     niveles que se saltarían por candado ............... ${F5nivelesSaltados}`);
  console.log(`F6 · candado de PELDAÑO (peldano_locked) ................. ${F6} peldaños`);
  console.log(`F7 · CASILLAS DUPLICADAS (2+ bloques en la misma casilla)  ${dup.length}`);
  for (const [k, bs] of dup.slice(0, 40)) {
    const b0 = bs[0];
    console.log(`        ${lab(b0)} · N${nOf.get(b0.level_id)} → ${bs.length} bloques: ${bs.map((b) => `${b.id}(${b.owner_user_id ? "coach" : "seed"}${b.family_id ? ",fam" : ""})`).join(" ")}`);
  }
  console.log(`F8 · bloques sin familia (fuera del sistema) ............. ${F8.length} bloques (${((F8.length / blocks.length) * 100).toFixed(1)}%)`);

  // ── Cuántas familias bajarían HOY, y qué pasa si se quitan los candados ───
  console.log("\n" + "─".repeat(92));
  console.log("SIMULACIÓN EN SECO — ¿cuántas familias bajarían?");
  console.log("─".repeat(92));
  let hoy = 0, siSeQuitanCandados = 0, siSeCalibranReglas = 0, siAmbos = 0;
  for (const f of families) {
    const canon = f.canonical_block_id != null ? blockById.get(f.canonical_block_id) : undefined;
    const anchorOk = canon != null && (espinaDe.get(canon.id) ?? 0) > 0;
    const derivados = (byFamily.get(f.id) ?? []).filter((b) => nOf.get(b.level_id) !== (canon ? nOf.get(canon.level_id) : 10));
    const hayDerivadoLibre = derivados.some((b) => !b.level_locked);
    const reglaOk = f.scaling_rule != null;

    if (anchorOk && reglaOk && hayDerivadoLibre) hoy++;
    if (anchorOk && reglaOk) siSeQuitanCandados++;
    if (anchorOk && hayDerivadoLibre) siSeCalibranReglas++;
    if (anchorOk) siAmbos++;
  }
  console.log(`bajan HOY, tal y como está la base ....................... ${hoy} de ${families.length}`);
  console.log(`bajarían si SOLO se quitaran los candados ................ ${siSeQuitanCandados} de ${families.length}   (+${siSeQuitanCandados - hoy})`);
  console.log(`bajarían si SOLO se calibraran las reglas ................ ${siSeCalibranReglas} de ${families.length}   (+${siSeCalibranReglas - hoy})`);
  console.log(`bajarían si se hicieran LAS DOS cosas .................... ${siAmbos} de ${families.length}   (+${siAmbos - hoy})`);
  console.log(`\n(«bajar» = propagateFamily escribiría al menos un nivel: ancla con peldaños,`);
  console.log(` regla calibrada y al menos un nivel derivado sin candado)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
