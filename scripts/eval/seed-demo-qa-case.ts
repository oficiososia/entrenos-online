/**
 * seed-demo-qa-case.ts — DRY-RUN por defecto. Siembra un CASO DE DEMO para QA
 * visual: un plan pequeño con DOS asignaciones que hacen VISIBLES dos cosas que
 * hoy ningún plan de la BD dev muestra (todos son bici Z2, cero fuerza):
 *
 *   1. RAMPA AUTOMÁTICA (`auto-ramp`). Una asignación de SESIÓN con un main Z4+
 *      cuyo calentamiento cableado no llega a la zona del main → el render
 *      (`assignmentEffectiveSegments` → `SessionBody` en assignment-detail-sheet)
 *      INSERTA un "Puente de activación" hacia la zona del main. La rampa SOLO se
 *      pinta en `SessionBody` (sesión con `session_id`), no en `WorkoutBody`
 *      (workout suelto): por eso la asignación Z4+ es una SESIÓN, no un
 *      `workout_id` pelado.
 *   2. Card `StrengthBody`. Una asignación de FUERZA (`workout_id`/`session_id`
 *      null, título de dosis `4 x 5 (10) ~80% 1RM. R:2m30` + varios
 *      `strength_session_items`) → `isStrength` true → sale la card de fuerza con
 *      sus ejercicios (series×reps, %1RM, descanso).
 *
 * ── POR QUÉ ESTE MONTAJE (verificado en BD dev, solo-lectura, antes de escribir)
 *   · NO existe ninguna `workout_sessions` de catálogo con un main Z4+, así que
 *     la sesión Z4+ hay que CREARLA. Se compone de:
 *       - un segmento warmup (texto Z1→Z2→Z3, tope Z3),
 *       - un segmento main que apunta a un `workout` de catálogo Z4+ REAL
 *         (block 151 · ciclismo Z6 · el que YA trae warmup/cooldown cableados en
 *         `default_*_session_id`) → `declaredMainZone` lo lee de
 *         `workout.block.zone_code = "Z6"`.
 *     Warmup tope Z3, main Z6 → la rampa emite el puente Z3→Z6. VISIBLE.
 *   · Los `workout_blocks.zone_id` están DUPLICADOS por disciplina (Z4 = ids
 *     10/11/12): se resuelve el bloque Z4+ por su `workout_id` real, no por
 *     código de zona suelto.
 *   · El atleta demo NO se marca `is_test`: `lib/athletes/test-visibility.ts`
 *     OCULTA los `is_test` de todo listado/selector salvo `?testAthletes=1`, y el
 *     coach tiene que ENCONTRAR el plan en su roster / listado de periodizaciones
 *     para abrirlo. Se etiqueta por NOMBRE ("DEMO-QA") en su lugar.
 *
 * IDEMPOTENTE, SELECT-primero por clave estable "DEMO-QA" (nombre del atleta y de
 * la periodización). Re-ejecutar --apply reutiliza lo que ya existe, no duplica.
 *
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/seed-demo-qa-case.ts
 *   ... scripts/eval/seed-demo-qa-case.ts --apply   (escribe BD; requiere OK del coach)
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { strengthDoseForStep } from "@/lib/periodization/strength-volume";

/* ── Config ──────────────────────────────────────────────────────────────── */
const APPLY = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

/* ── Claves estables DEMO-QA ─────────────────────────────────────────────── */
const ATHLETE_FIRST = "DEMO-QA";
const ATHLETE_LAST = "Rampa y Fuerza";
const PLAN_NAME = "QA — rampa y fuerza";
const SESSION_NAME = "DEMO-QA · Sesión Z4+ (rampa automática)";

/* ── Semana actual (lunes ISO) ───────────────────────────────────────────── */
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function mondayOfThisWeek(): string {
  const now = new Date();
  const dow = (now.getUTCDay() + 6) % 7; // 0 = lunes
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow));
  return isoDate(monday);
}
function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoDate(new Date(Date.UTC(y!, m! - 1, d! + n)));
}

/**
 * Elige el bloque Z4+ de catálogo para el main de la sesión: bici/carrera Z4+
 * (que YA traen el warmup/cooldown compartido cableado) con al menos un
 * `workout` (variación). Devuelve el bloque, su zona, y el workout_id del main.
 * Preferimos la zona MÁS ALTA disponible (más contraste en el puente) pero con
 * warmup cableado. Read-only.
 */
async function pickZ4PlusMainBlock(
  discById: Map<number, string>,
  zoneById: Map<number, string>,
): Promise<{
  blockId: number;
  disc: string;
  zone: string;
  workoutId: number;
  variationIndex: number;
  workoutDesc: string;
  warmupSessionId: string | null;
  cooldownSessionId: string | null;
} | null> {
  const z4plusCodes = new Set(["Z4", "Z5", "Z6", "Z7", "Z8"]);
  const z4plusZoneIds = [...zoneById.entries()]
    .filter(([, code]) => z4plusCodes.has(code))
    .map(([id]) => id);

  const { data: blocks } = await supa
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, default_warmup_session_id, default_cooldown_session_id",
    )
    .in("discipline_id", [2, 3]) // ciclismo, carrera (warmup compartido cableado)
    .in("zone_id", z4plusZoneIds);

  // Solo bloques con warmup cableado, ordenados por zona DESC (más contraste).
  const wired = (blocks ?? [])
    .filter((b: { default_warmup_session_id: string | null }) => b.default_warmup_session_id)
    .sort((a: { zone_id: number }, b: { zone_id: number }) => {
      const za = Number((zoneById.get(a.zone_id) ?? "Z0").slice(1));
      const zb = Number((zoneById.get(b.zone_id) ?? "Z0").slice(1));
      return zb - za;
    });

  for (const b of wired) {
    const { data: ws } = await supa
      .from("workouts")
      .select("id, variation_index, description")
      .eq("block_id", b.id)
      .not("variation_index", "is", null)
      .order("variation_index")
      .limit(1);
    if ((ws ?? []).length > 0) {
      return {
        blockId: b.id,
        disc: discById.get(b.discipline_id) ?? String(b.discipline_id),
        zone: zoneById.get(b.zone_id) ?? String(b.zone_id),
        workoutId: ws[0].id,
        variationIndex: ws[0].variation_index,
        workoutDesc: ws[0].description ?? "",
        warmupSessionId: b.default_warmup_session_id,
        cooldownSessionId: b.default_cooldown_session_id,
      };
    }
  }
  return null;
}

/* ── Los ejercicios de la FUERZA (deterministas: dosis del peldaño 2) ──────── */
const STRENGTH_STEP = 2; // 4 x 5 (10) ~80% 1RM
interface StrengthItemSeed {
  code: string;
  ord: number;
  sets: number;
  reps: number | null;
  durationS: number | null;
  pct1rm: number | null;
  restS: number;
  principal: boolean;
}
const STRENGTH_ITEMS: StrengthItemSeed[] = [
  { code: "sentadilla_trasera", ord: 1, sets: 4, reps: 5, durationS: null, pct1rm: 80, restS: 150, principal: true },
  { code: "peso_muerto_rumano", ord: 2, sets: 3, reps: 8, durationS: null, pct1rm: 70, restS: 120, principal: false },
  { code: "hip_thrust", ord: 3, sets: 3, reps: 10, durationS: null, pct1rm: 65, restS: 90, principal: false },
  { code: "salto_cajon", ord: 4, sets: 4, reps: 6, durationS: null, pct1rm: null, restS: 90, principal: false },
];
// NOTA: `sentadilla_trasera` es el code habitual del principal; si no está en BD
// se cae al primer ejercicio 'carga' disponible (ver resolveStrengthExerciseIds).

/* ── Main ────────────────────────────────────────────────────────────────── */
async function main() {
  const line = "═".repeat(80);
  console.log(line);
  console.log(`SEED DEMO-QA — ${APPLY ? "APPLY (escribe BD)" : "DRY-RUN (no escribe nada)"}`);
  console.log(line);

  /* ── Lookups read-only ────────────────────────────────────────────────── */
  const { data: discs } = await supa.from("disciplines").select("id, code");
  const discById = new Map<number, string>(
    (discs ?? []).map((d: { id: number; code: string }) => [d.id, d.code]),
  );
  const { data: zones } = await supa.from("zones").select("id, code");
  const zoneById = new Map<number, string>(
    (zones ?? []).map((z: { id: number; code: string }) => [z.id, z.code]),
  );

  // Coach al que colgar el atleta demo: el único coach de la BD (o el primero).
  const { data: coachRows } = await supa.from("athletes").select("coach_id").limit(1);
  const coachId = (coachRows ?? [])[0]?.coach_id as string | undefined;
  if (!coachId) throw new Error("No hay ningún atleta del que derivar el coach_id.");

  // Bloque Z4+ del main (con warmup cableado).
  const z4 = await pickZ4PlusMainBlock(discById, zoneById);
  if (!z4) throw new Error("No hay ningún bloque Z4+ de bici/carrera con warmup cableado y un workout.");

  // La sesión warmup cableada del bloque (para mostrar su tope de zona).
  let warmupTop = "?";
  if (z4.warmupSessionId) {
    const { data: wuSegs } = await supa
      .from("session_segments")
      .select("custom_description, segment_kind")
      .eq("session_id", z4.warmupSessionId)
      .eq("segment_kind", "warmup");
    warmupTop = (wuSegs ?? [])
      .map((s: { custom_description: string | null }) => s.custom_description ?? "")
      .join(" | ");
  }

  // ¿Existe ya el atleta / plan DEMO-QA?
  const { data: existingAth } = await supa
    .from("athletes")
    .select("id, first_name, last_name, is_test")
    .eq("coach_id", coachId)
    .eq("first_name", ATHLETE_FIRST)
    .eq("last_name", ATHLETE_LAST)
    .maybeSingle();

  let existingPlanId: string | null = null;
  if (existingAth?.id) {
    const { data: existingPlan } = await supa
      .from("periodizations")
      .select("id")
      .eq("athlete_id", existingAth.id)
      .eq("name", PLAN_NAME)
      .maybeSingle();
    existingPlanId = existingPlan?.id ?? null;
  }

  const weekStart = mondayOfThisWeek();
  const z4Date = addDays(weekStart, 1); // martes
  const strengthDate = addDays(weekStart, 3); // jueves
  const dose = strengthDoseForStep(STRENGTH_STEP);

  /* ── Impresión del PLAN (dry-run) ─────────────────────────────────────── */
  console.log(`Coach: ${coachId}`);
  console.log(
    `Atleta demo: "${ATHLETE_FIRST} ${ATHLETE_LAST}" ` +
      `${existingAth?.id ? `(YA existe · ${existingAth.id} · reutiliza)` : "(nuevo · sin is_test)"}`,
  );
  console.log(
    `Plan: "${PLAN_NAME}" ${existingPlanId ? `(YA existe · ${existingPlanId} · reutiliza)` : "(nuevo)"}`,
  );
  console.log(`  · 1 mesociclo (fase base) + 1 microciclo · semana ${weekStart}`);
  console.log("");

  console.log("① ASIGNACIÓN Z4+ (para la RAMPA automática) — sesión con session_id");
  console.log("─".repeat(80));
  console.log(`   Sesión demo: "${SESSION_NAME}" (workout_sessions kind='template')`);
  console.log(`     · segmento warmup (texto): "${warmupTop || "10' Z1 · 3' Z2 · 2' Z3"}"  → tope Z3`);
  console.log(
    `     · segmento main → workout #${z4.workoutId} (vi ${z4.variationIndex}) del block #${z4.blockId} ` +
      `[${z4.disc} · ${z4.zone}]`,
  );
  console.log(`         "${z4.workoutDesc.slice(0, 74)}"`);
  console.log(`   Fecha: ${z4Date} (martes)`);
  console.log(
    `   → main ${z4.zone} (Z4+) + warmup que NO alcanza ${z4.zone} → ` +
      `assignmentEffectiveSegments INSERTA "Puente de activación Z3 → ${z4.zone}" (auto-ramp). VISIBLE en SessionBody.`,
  );
  console.log(`   Warmup cableado del bloque: ${z4.warmupSessionId ?? "—"}`);
  console.log("");

  console.log("② ASIGNACIÓN DE FUERZA (para la card StrengthBody) — workout_id/session_id null");
  console.log("─".repeat(80));
  console.log(`   Título de dosis (isStrengthDoseTitle): "${dose.title}"`);
  console.log(`   Fecha: ${strengthDate} (jueves)`);
  console.log(`   strength_session_items (${STRENGTH_ITEMS.length}):`);
  for (const it of STRENGTH_ITEMS) {
    const load =
      it.pct1rm != null ? `~${it.pct1rm}% 1RM` : it.durationS != null ? `${it.durationS}s` : "peso corporal";
    console.log(
      `     ${it.ord}. ${it.code.padEnd(22)} ${it.sets}×${it.reps ?? "—"} · ${load} · R:${it.restS}s` +
        (it.principal ? "  [principal]" : ""),
    );
  }
  console.log(`   → isStrength true → card StrengthBody con los ${STRENGTH_ITEMS.length} ejercicios.`);
  console.log("");

  if (!APPLY) {
    console.log(line);
    console.log("DRY-RUN: no se ha tocado la BD.");
    console.log(
      "URL a abrir tras --apply: /periodization/<id-del-plan-creado> " +
        (existingPlanId ? `(hoy sería /periodization/${existingPlanId})` : "(el id se imprime al aplicar)"),
    );
    console.log(
      "Para sembrar de verdad: añade --apply\n" +
        "  npx --yes @dotenvx/dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/seed-demo-qa-case.ts --apply",
    );
    console.log(line);
    return;
  }

  /* ── APPLY: escritura idempotente, SELECT-primero ─────────────────────── */
  console.log(line);
  console.log("APPLY — escribiendo en BD (idempotente)");
  console.log(line);

  // 1) Atleta demo (reutiliza por (coach, nombre); NO is_test).
  let athleteId: string;
  if (existingAth?.id) {
    athleteId = existingAth.id;
    console.log(`① Atleta: reutilizado ${athleteId}`);
  } else {
    const { data: created, error } = await supa
      .from("athletes")
      .insert({
        coach_id: coachId,
        first_name: ATHLETE_FIRST,
        last_name: ATHLETE_LAST,
        is_active: true,
        is_test: false, // visible en el roster para que el coach abra el plan
        includes_gym: true,
        available_days: [1, 2, 3, 4, 5, 6, 7],
        modality: "triathlon",
        notes: "Atleta de DEMO para QA visual (rampa automática + card de fuerza).",
      })
      .select("id")
      .single();
    if (error || !created) throw new Error(`INSERT athlete: ${error?.message ?? "sin datos"}`);
    athleteId = created.id;
    console.log(`① Atleta: creado ${athleteId}`);
  }

  // 2) Periodización + meso + micro (reutiliza plan por (atleta, nombre)).
  let planId: string;
  if (existingPlanId) {
    planId = existingPlanId;
    console.log(`② Plan: reutilizado ${planId}`);
  } else {
    const { data: plan, error: pErr } = await supa
      .from("periodizations")
      .insert({
        athlete_id: athleteId,
        name: PLAN_NAME,
        start_date: weekStart,
        end_date: addDays(weekStart, 6),
        notes: "Plan de DEMO para QA visual: rampa automática (main Z4+) + card de fuerza.",
      })
      .select("id")
      .single();
    if (pErr || !plan) throw new Error(`INSERT periodization: ${pErr?.message ?? "sin datos"}`);
    planId = plan.id;
    console.log(`② Plan: creado ${planId}`);
  }

  // Mesociclo (fase base = id 1). SELECT-primero por (plan, order_index=0).
  let mesoId: string;
  {
    const { data: existingMeso } = await supa
      .from("mesocycles")
      .select("id")
      .eq("periodization_id", planId)
      .eq("order_index", 0)
      .maybeSingle();
    if (existingMeso?.id) {
      mesoId = existingMeso.id;
    } else {
      const { data: meso, error: mErr } = await supa
        .from("mesocycles")
        .insert({
          periodization_id: planId,
          phase_id: 1, // base
          start_date: weekStart,
          end_date: addDays(weekStart, 6),
          order_index: 0,
          notes: "DEMO-QA",
        })
        .select("id")
        .single();
      if (mErr || !meso) throw new Error(`INSERT mesocycle: ${mErr?.message ?? "sin datos"}`);
      mesoId = meso.id;
    }
  }

  // Microciclo (esta semana). SELECT-primero por (meso, week_start).
  let microId: string;
  {
    const { data: existingMicro } = await supa
      .from("microcycles")
      .select("id")
      .eq("mesocycle_id", mesoId)
      .eq("week_start", weekStart)
      .maybeSingle();
    if (existingMicro?.id) {
      microId = existingMicro.id;
    } else {
      const { data: micro, error: mcErr } = await supa
        .from("microcycles")
        .insert({
          mesocycle_id: mesoId,
          week_start: weekStart,
          microcycle_type: "CARGA",
          target_tss: 350,
          notes: "DEMO-QA",
        })
        .select("id")
        .single();
      if (mcErr || !micro) throw new Error(`INSERT microcycle: ${mcErr?.message ?? "sin datos"}`);
      microId = micro.id;
    }
  }
  console.log(`   meso ${mesoId} · micro ${microId} (${weekStart})`);

  // 3) Sesión demo Z4+ (warmup texto + main → workout de catálogo Z4+).
  //    SELECT-primero por (nombre, kind='template', owner NULL).
  let sessionId: string;
  {
    const { data: existingSess } = await supa
      .from("workout_sessions")
      .select("id")
      .eq("name", SESSION_NAME)
      .eq("kind", "template")
      .is("owner_user_id", null)
      .maybeSingle();
    if (existingSess?.id) {
      sessionId = existingSess.id;
      console.log(`③ Sesión Z4+: reutilizada ${sessionId}`);
    } else {
      const { data: sess, error: sErr } = await supa
        .from("workout_sessions")
        .insert({
          kind: "template",
          piece_kind: null,
          owner_user_id: null,
          discipline_id: 2, // ciclismo (coincide con el main Z4+)
          name: SESSION_NAME,
          notes: "DEMO-QA: warmup Z1→Z3 + main Z4+ → la rampa puentea a la zona del main.",
          total_duration_estimate_s: null,
        })
        .select("id")
        .single();
      if (sErr || !sess) throw new Error(`INSERT workout_session: ${sErr?.message ?? "sin datos"}`);
      sessionId = sess.id;

      const { error: segErr } = await supa.from("session_segments").insert([
        {
          session_id: sessionId,
          position: 1,
          segment_kind: "warmup",
          workout_id: null,
          custom_description: "10' Z1 · 3' Z2 · 2' Z3",
          duration_seconds: 900,
          volume_meters: null,
          discipline_id: 2,
        },
        {
          session_id: sessionId,
          position: 2,
          segment_kind: "main",
          workout_id: z4.workoutId, // main Z4+ REAL del catálogo → zone_code Z4+
          custom_description: null,
          duration_seconds: null,
          volume_meters: null,
          discipline_id: 2,
        },
      ]);
      if (segErr) {
        await supa.from("workout_sessions").delete().eq("id", sessionId);
        throw new Error(`INSERT session_segments: ${segErr.message}`);
      }
      console.log(`③ Sesión Z4+: creada ${sessionId} (warmup Z1→Z3 + main #${z4.workoutId} ${z4.zone})`);
    }
  }

  // 3b) Asignación de la sesión Z4+ (session_id). SELECT-primero por (micro, fecha, session).
  {
    const { data: existingA } = await supa
      .from("workout_assignments")
      .select("id")
      .eq("microcycle_id", microId)
      .eq("scheduled_date", z4Date)
      .eq("session_id", sessionId)
      .maybeSingle();
    if (existingA?.id) {
      console.log(`   Asignación Z4+: reutilizada ${existingA.id}`);
    } else {
      const { data: a, error } = await supa
        .from("workout_assignments")
        .insert({
          microcycle_id: microId,
          scheduled_date: z4Date,
          session_id: sessionId,
          // El CHECK workout_assignments_check exige workout_id o custom_description
          // (no cuenta session_id solo). Ponemos la descripción de la sesión.
          custom_description: "Sesión Z8 — activación + 5x6\" al 100% (demo QA)",
          status: "planned",
        })
        .select("id")
        .single();
      if (error || !a) throw new Error(`INSERT asignación Z4+: ${error?.message ?? "sin datos"}`);
      console.log(`   Asignación Z4+: creada ${a.id} (${z4Date})`);
    }
  }

  // 4) Asignación de FUERZA (workout_id/session_id null + strength_session_items).
  {
    const exerciseIds = await resolveStrengthExerciseIds();
    const { data: existingS } = await supa
      .from("workout_assignments")
      .select("id")
      .eq("microcycle_id", microId)
      .eq("scheduled_date", strengthDate)
      .is("workout_id", null)
      .is("session_id", null)
      .eq("custom_description", dose.title)
      .maybeSingle();
    if (existingS?.id) {
      console.log(`④ Fuerza: reutilizada ${existingS.id}`);
    } else {
      const { data: s, error } = await supa
        .from("workout_assignments")
        .insert({
          microcycle_id: microId,
          scheduled_date: strengthDate,
          workout_id: null,
          session_id: null,
          status: "planned",
          planned_tss: null,
          planned_duration_s: null,
          custom_description: dose.title,
        })
        .select("id")
        .single();
      if (error || !s) throw new Error(`INSERT asignación fuerza: ${error?.message ?? "sin datos"}`);

      const itemRows = STRENGTH_ITEMS.map((it) => {
        const exId = exerciseIds.get(it.code) ?? exerciseIds.get("__fallback_carga__");
        if (exId == null) return null;
        return {
          assignment_id: s.id,
          exercise_id: exId,
          ord: it.ord,
          sets: it.sets,
          reps: it.reps,
          duration_s: it.durationS,
          pct_1rm: it.pct1rm,
          rest_s: it.restS,
          principal: it.principal,
        };
      }).filter((r): r is NonNullable<typeof r> => r !== null);

      if (itemRows.length > 0) {
        const { error: iErr } = await supa.from("strength_session_items").insert(itemRows);
        if (iErr) throw new Error(`INSERT strength_session_items: ${iErr.message}`);
      }
      console.log(`④ Fuerza: creada ${s.id} (${strengthDate}) · ${itemRows.length} ejercicios`);
    }
  }

  console.log("\n" + line);
  console.log("HECHO");
  console.log(line);
  console.log(`  URL a abrir:  /periodization/${planId}`);
  console.log(`  · Asignación Z4+ (martes ${z4Date}): abre → verás el "Puente de activación" (auto-ramp).`);
  console.log(`  · Asignación de fuerza (jueves ${strengthDate}): abre → verás la card StrengthBody.`);
  console.log(`  Re-ejecutar --apply es seguro: reutiliza por clave estable "DEMO-QA".`);
  console.log(line + "\n");
}

/**
 * Resuelve los ids de `strength_exercises` por code. Añade una entrada
 * `__fallback_carga__` = primer ejercicio de régimen 'carga', por si algún code
 * del seed no está en la BD (seed del catálogo desactualizado) — mejor una card
 * con un ejercicio sustituto que una card vacía.
 */
async function resolveStrengthExerciseIds(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const { data: rows } = await supa
    .from("strength_exercises")
    .select("id, code, regimen")
    .order("id");
  for (const r of (rows ?? []) as Array<{ id: number; code: string; regimen: string }>) {
    out.set(r.code, r.id);
    if (!out.has("__fallback_carga__") && r.regimen === "carga") {
      out.set("__fallback_carga__", r.id);
    }
  }
  return out;
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
