/**
 * scripts/eval/seed-columna-z3-bici.ts — DRY-RUN por defecto. Siembra la
 * columna de CICLISMO × Z3 (familia `tempo_z3_sostenido`, tempo / sweet-spot
 * sostenido), que hoy vale 0 en el catalogo (verificado: 0 familias y 0 bloques
 * en la coordenada ciclismo/Z3).
 *
 * FUENTE (determinista, ya revisada por el entrenador-juez, SIN LLM):
 *   docs/specs/eje2-contenido/lote-z3-bici.json  (family.ladder N1..N10)
 *   Incluye los ajustes del juez (2026-08-08): N10 = 2x25' Z3 r=6'Z1 (antes
 *   1x50' continuo), N9 = 3x14' Z3 r=4'Z1 (antes 2x21').
 *
 * EJE = TIEMPO EN Z3 (segundos), no metros. Bici es disciplina de tiempo:
 *   - workout_blocks.zone_volume_seconds / target_duration_seconds (NO _meters).
 *   - scaling_rule.dimension = "duration_s".
 *   - measureHardness() mide estas estructuras en unit="s" (verificado).
 *
 * MODELO (replica de seed-z4-swim-decomposed.ts, adaptado a 1 familia y a tiempo):
 *   - workout_families: 1 familia ciclismo×Z3 (`desarrollo_progresion`),
 *     canonical_block_id = N10, con scaling_rule (dimension=duration_s,
 *     mode=relative, factores z3_seconds[N]/z3_seconds[N10]).
 *   - workout_blocks: 10 niveles N1..N10, structure = la FOTO de cada peldano
 *     del lote (construida a mano desde la notacion; N10 canonico).
 *   - workouts: 1 variacion por bloque (variation_index=1) = la misma foto del
 *     peldano. Regla de origen del coach: las fotos reales del histórico/Excel
 *     (N3,5,6,7,8) van con source 'coach' (entrenador); las extrapoladas las
 *     calcula la IA (N1,2,4,9,10) → source 'llm_variation'. El CHECK
 *     workouts_source_check solo admite NULL|coach|llm_variation|voice.
 *
 * El SEGUNDO paso (fuera de alcance) es rellenar los 10 peldanos internos
 * (variation_index 1..9 fraccionado->continuo) de cada nivel con la receta de
 * scripts/seed-columna-z3-*.ts. Aqui solo se siembra la foto del nivel.
 *
 * N8 (2x9' + 3x6') se construye A MANO (dos `repeat` concatenados): el parser
 * tiene un bug de unidad compartida con '+'. Aqui NADA pasa por el parser: cada
 * peldano se construye desde su notacion con un builder determinista propio, y
 * se RE-MIDE con measureHardness para verificar los segundos en Z3.
 *
 * IDEMPOTENTE y DRY-RUN por defecto (imprime la escalera N1-N10 con su tiempo Z3
 * y que crearia). owner_user_id = null (catalogo global). --apply escribe.
 *
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/seed-columna-z3-bici.ts
 *   ... scripts/eval/seed-columna-z3-bici.ts --apply   (requiere OK del coach)
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";

/* ── Config ──────────────────────────────────────────────────────────────── */
const APPLY = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

/** Catalogo global: sin dueno (como el precedente z4-swim). */
const SEED_OWNER: string | null = null;
/** Coordenada objetivo. El objective exacto lo fija el coach; el lote sugiere `desarrollo_progresion`. */
const OBJECTIVE_CODE = "desarrollo_progresion";
const DISCIPLINE_CODE = "ciclismo";
const ZONE_CODE = "Z3";
/* Todas las fotos van con source NULL (catálogo); las extrapoladas se marcan en
 * la descripción — el CHECK workouts_source_check no admite un valor "extrapolado". */

/* ── Tipos del JSON del lote ─────────────────────────────────────────────── */
interface LadderRung {
  level_n: number;
  z3_min: number;
  z3_seconds: number;
  notation: string;
  origen: "real" | "extrapolado";
  csv_row: number | null;
}
interface Lote {
  family: {
    code: string;
    discipline: string;
    zone_code: string;
    axis: string;
    ladder: LadderRung[];
  };
}

/* ── Builder determinista: notacion Z3 (tiempo) -> WorkoutStructure ────────────
 * NO usa el parser (bug de unidad compartida con '+'). Cubre exactamente las
 * formas de este lote:
 *   · "NxM' Z3 r=T'Z1"       -> un `repeat` de N (interval M' Z3 + rest T' Z1)
 *   · "A + B" (solo N8)      -> concatenacion de dos `repeat` construidos igual
 * Los minutos van con "'" y los segundos con '"'. r= es el recupero Z1.
 */

/** "6'" | "6'30\"" | "90\"" -> segundos. */
function toSeconds(raw: string): number {
  const t = raw.trim();
  const mmss = t.match(/^(\d+)\s*'\s*(\d+)?\s*"?$/); // 14' o 6'30"
  if (mmss) return Number(mmss[1]) * 60 + (mmss[2] ? Number(mmss[2]) : 0);
  const sec = t.match(/^(\d+)\s*"$/); // 30"
  if (sec) return Number(sec[1]);
  const min = t.match(/^(\d+)\s*'$/); // 14'
  if (min) return Number(min[1]) * 60;
  throw new Error(`No se interpretan como tiempo: ${JSON.stringify(raw)}`);
}

/** Un termino "NxM' Zz r=T'Zr" -> un `repeat` (interval + rest opcional). */
function buildRepeatTerm(term: string): Step {
  // reps x duracion Zzona [r=recupero Zrecupero]
  const m = term
    .trim()
    .match(/^(\d+)\s*[x×]\s*([\d'"]+)\s*Z(\d+)\s*(?:r\s*=\s*([\d'"]+)\s*Z(\d+))?$/i);
  if (!m) throw new Error(`Termino no reconocido: ${JSON.stringify(term)}`);
  const reps = Number(m[1]);
  const workS = toSeconds(m[2]);
  const workZone = `Z${m[3]}`;
  const children: Step[] = [
    { type: "interval", target: { zone: workZone }, duration_s: workS },
  ];
  if (m[4]) {
    const restS = toSeconds(m[4]);
    const restZone = `Z${m[5]}`;
    children.push({ type: "rest", target: { zone: restZone }, duration_s: restS });
  }
  return { type: "repeat", reps, children };
}

/** Notacion completa (con posibles '+' de primer nivel) -> WorkoutStructure. */
function buildStructure(notation: string): WorkoutStructure {
  const terms = notation.split("+").map((s) => s.trim()).filter(Boolean);
  const steps: Step[] = terms.map(buildRepeatTerm);
  return { version: 1, steps };
}

/* ── Regla de escalado por TIEMPO (relativa a la semilla N10) ─────────────────
 * dimension = duration_s, mode = relative: base/increment son FACTORES (N10=1.00)
 * que multiplican la MEDIDA de la semilla (los segundos en Z3 del N10 canonico).
 * factor(N) = z3_seconds[N] / z3_seconds[N10]. increment = 0 (una sola forma por
 * nivel; la progresion intra-mesociclo se calibrara aparte). deload = N4 x0.6
 * como el precedente z4-swim.
 */
function buildScalingRule(ladder: LadderRung[]): ProgressionRules {
  const n10 = ladder.find((r) => r.level_n === 10);
  if (!n10) throw new Error("Falta N10 en la escalera");
  const byLevel: Record<string, { base: number; increment: number }> = {};
  for (const r of ladder) {
    byLevel[`N${r.level_n}`] = { base: r.z3_seconds / n10.z3_seconds, increment: 0 };
  }
  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "duration_s",
    mode: "relative",
    by_level: byLevel,
  };
}

/* ── Main ────────────────────────────────────────────────────────────────── */
async function main() {
  const jsonPath = resolve(process.cwd(), "docs/specs/eje2-contenido/lote-z3-bici.json");
  const lote = JSON.parse(readFileSync(jsonPath, "utf8")) as Lote;
  const ladder = [...lote.family.ladder].sort((a, b) => a.level_n - b.level_n);

  // Construir + verificar cada peldano.
  interface Rung extends LadderRung {
    structure: WorkoutStructure;
    measuredZoneS: number;
    hardness: number;
    pieces: number;
  }
  const rungs: Rung[] = ladder.map((r) => {
    const structure = buildStructure(r.notation);
    if (!isValidStructure(structure)) {
      throw new Error(`N${r.level_n}: estructura invalida para ${JSON.stringify(r.notation)}`);
    }
    const m = measureHardness(structure, { cellZone: ZONE_CODE });
    if (!m.measurable || m.unit !== "s") {
      throw new Error(`N${r.level_n}: no medible en segundos (${JSON.stringify(r.notation)})`);
    }
    // El tiempo en Z3 medido debe casar con z3_seconds del lote (la ley del eje).
    if (m.zoneSeconds !== r.z3_seconds) {
      throw new Error(
        `N${r.level_n}: tiempo en Z3 medido ${m.zoneSeconds}s != ${r.z3_seconds}s del lote (${r.notation})`,
      );
    }
    return { ...r, structure, measuredZoneS: m.zoneSeconds, hardness: m.hardness, pieces: m.pieces };
  });

  // Monotonia estricta del tiempo en Z3 (la escalera sube).
  for (let i = 1; i < rungs.length; i++) {
    if (rungs[i].measuredZoneS <= rungs[i - 1].measuredZoneS) {
      throw new Error(`Escalera no monotona en Z3-seg entre N${rungs[i - 1].level_n} y N${rungs[i].level_n}`);
    }
  }

  const rule = buildScalingRule(ladder);
  const n10 = rungs.find((r) => r.level_n === 10)!;

  // Self-check: el resolver, sobre el N10 canonico y en modo relativo, reproduce
  // los segundos EN Z3 de cada nivel (dentro de la cuantizacion legible). No es
  // un requisito de la siembra (cada bloque lleva su propia foto), pero confirma
  // que la scaling_rule es fiel a la escalera del lote. Se compara el TIEMPO EN
  // ZONA (measureHardness), no la duracion total (que incluye el recupero Z1).
  const resolverCheck = rungs.map((r) => {
    const resolved = resolveWithRule(n10.structure as unknown as Json, r.level_n, 1, rule);
    const rs = resolved.structure as unknown as WorkoutStructure | null;
    const zoneS =
      rs && isValidStructure(rs) ? measureHardness(rs, { cellZone: ZONE_CODE }).zoneSeconds : 0;
    return { level: r.level_n, target: r.z3_seconds, resolved: zoneS };
  });

  /* ── Lookups read-only ──────────────────────────────────────────────────── */
  const { data: discs } = await supa.from("disciplines").select("id, code");
  const discId = discs?.find((d: { code: string }) => d.code === DISCIPLINE_CODE)?.id;
  const { data: zones } = await supa.from("zones").select("id, code, discipline_id").eq("code", ZONE_CODE);
  const zoneId = zones?.find((z: { discipline_id: number }) => z.discipline_id === discId)?.id;
  const { data: objs } = await supa.from("objectives").select("id, code");
  const objId = objs?.find((o: { code: string }) => o.code === OBJECTIVE_CODE)?.id;
  const { data: levels } = await supa.from("athlete_levels").select("id, n");
  const levelId = (n: number) => levels?.find((l: { n: number }) => l.n === n)?.id;

  /* ── Impresion del PLAN (dry-run) ───────────────────────────────────────── */
  const line = "=".repeat(78);
  console.log(line);
  console.log(`SEMBRADO COLUMNA CICLISMO Z3 (tempo_z3_sostenido) — ${APPLY ? "APPLY (escribe BD)" : "DRY-RUN (no escribe nada)"}`);
  console.log(line);
  console.log(`Fuente: docs/specs/eje2-contenido/lote-z3-bici.json · eje = TIEMPO en Z3 (segundos)`);
  console.log(`Coordenada BD: ${DISCIPLINE_CODE}=${discId} · Z3=${zoneId} · ${OBJECTIVE_CODE}=${objId} · niveles=${levels?.length ?? 0}`);
  console.log(`owner_user_id = ${SEED_OWNER === null ? "null (catalogo global)" : SEED_OWNER}`);
  console.log("");

  console.log("ESCALERA N1-N10 (foto de cada nivel · tiempo en Z3 · forma · dureza medida)");
  console.log("-".repeat(78));
  console.log("  N   │ min Z3 │ seg Z3 │ notacion                    │ origen       │ dureza · piezas");
  for (const r of rungs) {
    const src = r.origen === "real" ? "real (coach)" : "extrapolado";
    const canon = r.level_n === 10 ? " *canonico" : "";
    console.log(
      `  N${String(r.level_n).padEnd(2)} │  ${String(r.z3_min).padStart(4)}' │ ${String(r.measuredZoneS).padStart(5)}s │ ${r.notation.padEnd(27)} │ ${src.padEnd(12)} │ ${r.hardness.toFixed(4)} · ${r.pieces}${canon}`,
    );
  }
  console.log("");

  console.log("SCALING_RULE (para propagacion futura; cada bloque ya lleva su foto)");
  console.log("-".repeat(78));
  console.log(`  dimension=duration_s · mode=relative · weeks=4 · deload_week=4 (x0.6)`);
  console.log(`  factores por nivel (N10=1.00): ${rungs.map((r) => `N${r.level_n}=${(r.z3_seconds / n10.z3_seconds).toFixed(3)}`).join(" ")}`);
  console.log("  Self-check resolver (N10 canonico -> segundos por nivel vs objetivo del lote):");
  for (const c of resolverCheck) {
    const flag = Math.abs(c.resolved - c.target) <= 60 ? "ok" : "DESVIA";
    console.log(`    N${String(c.level).padEnd(2)} objetivo=${String(c.target).padStart(5)}s · resolver=${String(c.resolved).padStart(5)}s · ${flag}`);
  }
  console.log("");

  console.log("QUE SE CREARIA (idempotente: SELECT-primero por clave estable)");
  console.log("-".repeat(78));
  console.log(`  · 1 workout_families (${DISCIPLINE_CODE} x Z3 x ${OBJECTIVE_CODE}, owner null) + scaling_rule`);
  console.log(`  · 10 workout_blocks N1..N10 (structure = foto del nivel; zone_volume_seconds/target_duration_seconds = seg Z3)`);
  console.log(`  · canonical_block_id de la familia = bloque N10`);
  const nReal = rungs.filter((r) => r.origen === "real").length;
  console.log(`  · 10 workouts (1 variacion/bloque = la foto): ${nReal} reales (source 'coach') + ${10 - nReal} extrapoladas (source 'llm_variation', IA)`);
  console.log("");

  // Objeciones de coordenada.
  const coordErrs: string[] = [];
  if (!discId) coordErrs.push(`disciplina ${DISCIPLINE_CODE} no resoluble`);
  if (!zoneId) coordErrs.push(`zona ${ZONE_CODE} de ${DISCIPLINE_CODE} no resoluble`);
  if (!objId) coordErrs.push(`objetivo ${OBJECTIVE_CODE} no resoluble`);
  for (let n = 1; n <= 10; n++) if (!levelId(n)) coordErrs.push(`nivel N${n} no resoluble`);
  if (coordErrs.length) {
    console.log("OBJECIONES DE COORDENADA:");
    for (const e of coordErrs) console.log(`  ! ${e}`);
    console.log("");
  }

  if (!APPLY) {
    console.log("DRY-RUN: no se ha tocado la BD. Revisa el plan arriba.");
    console.log("Para sembrar de verdad: anade --apply (requiere OK del coach).");
    console.log(line);
    return;
  }

  /* ── APPLY: escritura real, IDEMPOTENTE, respetando el orden de FKs ────────
   * Precedente EXACTO: seed-z4-swim-decomposed.ts (validado por el coach):
   *   · SELECT-primero por clave ESTABLE, se salta / reutiliza el id existente.
   *   · Orden de FKs: familia -> bloques N1..N10 -> canonical_block_id=N10 ->
   *     variaciones.
   *   · owner_user_id = null. Claves estables:
   *       familia -> (discipline_id, zone_id, objective_id) con owner IS NULL.
   *       bloque  -> (discipline_id, zone_id, objective_id, level_id).
   *       variacion -> (block_id, variation_index).
   */
  if (coordErrs.length) throw new Error(`Coordenada no resoluble: ${coordErrs.join("; ")}`);

  const line2 = "=".repeat(78);
  console.log(line2);
  console.log("APPLY — escribiendo en BD (idempotente)");
  console.log(line2);

  const stats = {
    familiesCreated: 0,
    familiesReused: 0,
    blocksCreated: 0,
    blocksReused: 0,
    variationsCreated: 0,
    variationsReused: 0,
  };

  // ① Familia (SELECT-primero por coordenada + owner NULL).
  const { data: existingFam, error: famSelErr } = await supa
    .from("workout_families")
    .select("id, canonical_block_id")
    .eq("discipline_id", discId)
    .eq("zone_id", zoneId)
    .eq("objective_id", objId)
    .is("owner_user_id", null)
    .maybeSingle();
  if (famSelErr) throw new Error(`SELECT familia: ${famSelErr.message}`);

  let familyId: string;
  if (existingFam?.id) {
    familyId = existingFam.id as string;
    stats.familiesReused += 1;
  } else {
    const { data: createdFam, error: famInsErr } = await supa
      .from("workout_families")
      .insert({
        discipline_id: discId,
        zone_id: zoneId,
        objective_id: objId,
        owner_user_id: SEED_OWNER,
        canonical_block_id: null, // se rellena tras crear N10
        name: "Ciclismo tempo · Z3 sostenido",
        scaling_rule: rule as unknown as Json,
      })
      .select("id")
      .single();
    if (famInsErr || !createdFam) throw new Error(`INSERT familia: ${famInsErr?.message ?? "sin datos"}`);
    familyId = createdFam.id as string;
    stats.familiesCreated += 1;
  }

  // ② Bloques N1..N10 (SELECT-primero por coordenada; el N10 canonico lleva family_id).
  let n10BlockId: number | null = null;
  const blockIdByLevel = new Map<number, number>();

  for (const r of rungs) {
    const lvlId = levelId(r.level_n);
    const structure = r.structure as unknown as Json;

    const { data: existingBlock, error: blkSelErr } = await supa
      .from("workout_blocks")
      .select("id, family_id")
      .eq("discipline_id", discId)
      .eq("zone_id", zoneId)
      .eq("objective_id", objId)
      .eq("level_id", lvlId)
      .maybeSingle();
    if (blkSelErr) throw new Error(`SELECT bloque N${r.level_n}: ${blkSelErr.message}`);

    let blockId: number;
    if (existingBlock?.id) {
      blockId = existingBlock.id as number;
      stats.blocksReused += 1;
      if (!existingBlock.family_id) {
        const { error: upErr } = await supa
          .from("workout_blocks")
          .update({ family_id: familyId })
          .eq("id", blockId);
        if (upErr) throw new Error(`UPDATE family_id bloque #${blockId}: ${upErr.message}`);
      }
    } else {
      const { data: createdBlock, error: blkInsErr } = await supa
        .from("workout_blocks")
        .insert({
          discipline_id: discId,
          zone_id: zoneId,
          objective_id: objId,
          level_id: lvlId,
          family_id: familyId,
          owner_user_id: SEED_OWNER,
          name: `Z3 · ${OBJECTIVE_CODE} · N${r.level_n}`,
          notes: `Semilla ciclismo Z3 (tempo sostenido). N10 canonico; foto del nivel = ${r.notation}. ${r.origen === "real" ? `Ancla real (csv row ${r.csv_row}).` : "Extrapolado (ajuste juez 2026-08-08 en N9/N10)."}`,
          structure,
          // EJE TIEMPO: metros null; los segundos en Z3 mandan.
          target_volume_meters: null,
          target_duration_seconds: r.measuredZoneS,
          zone_volume_meters: null,
          zone_volume_seconds: r.measuredZoneS,
          level_locked: false,
        })
        .select("id")
        .single();
      if (blkInsErr || !createdBlock) throw new Error(`INSERT bloque N${r.level_n}: ${blkInsErr?.message ?? "sin datos"}`);
      blockId = createdBlock.id as number;
      stats.blocksCreated += 1;
    }
    blockIdByLevel.set(r.level_n, blockId);
    if (r.level_n === 10) n10BlockId = blockId;
  }

  // ③ canonical_block_id de la familia = bloque N10.
  if (n10BlockId) {
    const { data: famRow } = await supa
      .from("workout_families")
      .select("canonical_block_id")
      .eq("id", familyId)
      .single();
    if (famRow && famRow.canonical_block_id == null) {
      const { error: canErr } = await supa
        .from("workout_families")
        .update({ canonical_block_id: n10BlockId })
        .eq("id", familyId);
      if (canErr) throw new Error(`UPDATE canonical_block_id: ${canErr.message}`);
    }
  }

  // ④ Variaciones (workouts): 1 por bloque = la foto del nivel.
  for (const r of rungs) {
    const blockId = blockIdByLevel.get(r.level_n)!;
    const { data: existingVar, error: varSelErr } = await supa
      .from("workouts")
      .select("id")
      .eq("block_id", blockId)
      .eq("variation_index", 1)
      .maybeSingle();
    if (varSelErr) throw new Error(`SELECT workout N${r.level_n}: ${varSelErr.message}`);
    // Origen (regla del coach): entrenos del histórico (Excel) = 'coach';
    // los peldaños extrapolados los calcula la IA = 'llm_variation'.
    // `coach_imported` cuando la fila sale de una FOTO suya (origen "real") —
    // la escribió él, fuera de la app. `machine_generated` cuando la IA
    // extrapoló el nivel. Antes eran 'coach'/'llm_variation'.
    const wantSource = r.origen === "real" ? "coach_imported" : "machine_generated";
    if (existingVar?.id) {
      // Auto-sanador: corrige source/descripción de filas ya sembradas.
      await supa
        .from("workouts")
        .update({ source: wantSource, description: r.notation })
        .eq("id", existingVar.id);
      stats.variationsReused += 1;
      continue;
    }
    const { error: varInsErr } = await supa.from("workouts").insert({
      block_id: blockId,
      variation_index: 1,
      description: r.notation,
      structure: r.structure as unknown as Json,
      structure_status: "parsed",
      source: wantSource,
      peldano_locked: false,
    });
    if (varInsErr) throw new Error(`INSERT workout N${r.level_n}: ${varInsErr.message}`);
    stats.variationsCreated += 1;
  }

  console.log(`Familia ${familyId} · canonico N10 #${n10BlockId}`);
  console.log("\n" + line2);
  console.log("HECHO — resumen de escritura");
  console.log(line2);
  console.log(`  · Familias:    ${stats.familiesCreated} creadas · ${stats.familiesReused} reutilizadas`);
  console.log(`  · Bloques:     ${stats.blocksCreated} creados · ${stats.blocksReused} reutilizados`);
  console.log(`  · Variaciones: ${stats.variationsCreated} creadas · ${stats.variationsReused} reutilizadas`);
  console.log(`  · Re-ejecutar --apply es seguro: reutiliza por clave estable, no duplica.`);
  console.log(`  · Tras aplicar, refresca metricas derivadas si procede:`);
  console.log(`      npx --yes @dotenvx/dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts`);
  console.log(line2 + "\n");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
