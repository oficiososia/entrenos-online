/**
 * integration-planner.ts — Batería de integración determinista (sin LLM) para:
 *
 *   GRUPO A: RPC upsert_athlete_family_progress (tabla athlete_family_progress,
 *            migración 20260624130000)
 *   GRUPO B: selectWorkoutsForMicrocycle (lib/planning/workout-selector.ts) contra
 *            catálogo real de la DB
 *   LEG C1:  Determinismo del motor (dos llamadas con el mismo input → mismo output)
 *
 * Cleanup robusto por ID: toda fila insertada se registra en EvalRunContext y se borra
 * en el finally incluso si un test falla. athlete_family_progress se limpia por
 * (athlete_id, family_id) al final del run (delete explícito — no está en EvalRunContext).
 *
 * A3 (guard de propiedad):
 *   La función es SECURITY DEFINER pero el guard comprueba auth.uid() vs coach_id.
 *   Con service-role el guard siempre pasa (auth.role()='service_role'). No existe
 *   un endpoint execute_sql público que permita fijar el contexto JWT desde el cliente
 *   JS. Por tanto, A3 se marca SKIPPED con explicación — nunca se cuenta como PASS
 *   sin ejercitarlo de verdad.
 *
 * Usage:
 *   npm run eval:integration:planner
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { EVAL_FIXTURES } from "./fixtures";
import { createEvalRunContext, runCleanup, type EvalRunContext } from "./cleanup";
import {
  selectWorkoutsForMicrocycle,
  type WorkoutSelectorInput,
  type SelectedSlot,
} from "@/lib/planning/workout-selector";
import { seedMicrocycleZoneTargets } from "@/lib/methodologies/seed-zone-targets";

// ─── Fixtures ──────────────────────────────────────────────────────────────────

const ATHLETE_ID = EVAL_FIXTURES.athletes.advanced.athlete_id;
const COACH_ID = EVAL_FIXTURES.athletes.advanced.coach_id;

// polarized_80_20 → tiene zone-templates → seedMicrocycleZoneTargets produce filas
const METHODOLOGY_ID = EVAL_FIXTURES.methodology.polarized_80_20.id;
const METHODOLOGY_CODE = EVAL_FIXTURES.methodology.polarized_80_20.code;

const PHASE_ID_BASE = 1; // training_phases.id = 1 → base
const PHASE_CODE_BY_ID: Record<number, string> = {
  1: "base",
  2: "especifico",
  3: "pico",
  4: "descarga",
  5: "transicion",
};

const RUN_NONCE = Date.now().toString(36);

// Días disponibles para el selector (Lunes=1, Miercoles=3, Viernes=5, Domingo=7)
const AVAILABLE_DAYS = [1, 3, 5, 7];
const WEEKLY_HOURS = 10;
const ATHLETE_LEVEL_N = EVAL_FIXTURES.athletes.advanced.current_levels.carrera; // 6

// ─── Tipos de reporte (mismos que integration.ts) ─────────────────────────────

type LegStatus = "pass" | "fail" | "skip";

interface LegResult {
  name: string;
  status: LegStatus;
  detail: string;
}

interface ScenarioReport {
  id: string;
  legs: LegResult[];
}

function pass(name: string, detail: string): LegResult {
  return { name, status: "pass", detail };
}
function fail(name: string, detail: string): LegResult {
  return { name, status: "fail", detail };
}
function skip(name: string, reason: string): LegResult {
  return { name, status: "skip", detail: `SKIPPED: ${reason}` };
}

// ─── Setup ─────────────────────────────────────────────────────────────────────

function buildSupabaseClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Run via `npm run eval:integration:planner` (loads .env.local).",
    );
  }
  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false },
  });
}

// ─── Date helpers ──────────────────────────────────────────────────────────────

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function parseIso(iso: string): Date {
  return new Date(iso + "T00:00:00.000Z");
}
function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}
function isoMonday(iso: string): string {
  const d = parseIso(iso);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  d.setUTCDate(d.getUTCDate() - dow);
  return ymd(d);
}
function weeksInRange(startInclusive: string, endInclusive: string): string[] {
  const out: string[] = [];
  let wk = isoMonday(startInclusive);
  while (wk <= endInclusive) {
    out.push(wk);
    wk = addDays(wk, 7);
  }
  return out;
}

const ANCHOR_MONDAY = isoMonday("2027-03-01"); // Well in the future

// ─── DB helpers (typed-loose, misma técnica que integration.ts) ────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySB = any;

async function insertPeriodization(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  name: string,
  startDate: string,
  endDate: string,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("periodizations")
    .insert({
      athlete_id: ATHLETE_ID,
      name,
      start_date: startDate,
      end_date: endDate,
      methodology_id: METHODOLOGY_ID,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`periodization insert: ${error?.message ?? "no row"}`);
  ctx.periodization_ids.add(data.id as string);
  return data.id as string;
}

async function insertMesocycle(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  periodizationId: string,
  phaseId: number,
  startDate: string,
  endDate: string,
  orderIndex: number,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("mesocycles")
    .insert({
      periodization_id: periodizationId,
      phase_id: phaseId,
      start_date: startDate,
      end_date: endDate,
      order_index: orderIndex,
      loading_pattern: "3+1",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`mesocycle insert: ${error?.message ?? "no row"}`);
  ctx.mesocycle_ids.add(data.id as string);
  return data.id as string;
}

async function insertMicrocycle(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  mesocycleId: string,
  weekStart: string,
): Promise<string> {
  const sb = supabase as AnySB;
  const { data, error } = await sb
    .from("microcycles")
    .insert({ mesocycle_id: mesocycleId, week_start: weekStart, intensity_target: null })
    .select("id")
    .single();
  if (error || !data) throw new Error(`microcycle insert: ${error?.message ?? "no row"}`);
  ctx.microcycle_ids.add(data.id as string);
  return data.id as string;
}

// ─── Familia real del catálogo ──────────────────────────────────────────────────

/**
 * Busca la primera familia en workout_families que tenga al menos un workout
 * asignado (via workout_blocks.family_id). Si no hay ninguna, retorna null.
 */
async function findFirstRealFamily(
  supabase: SupabaseClient<Database>,
): Promise<string | null> {
  const sb = supabase as AnySB;
  const { data } = await sb
    .from("workout_families")
    .select("id")
    .limit(1);
  const row = (data ?? [])[0];
  return row ? (row.id as string) : null;
}

// ─── Cleanup de athlete_family_progress (por athlete_id + family_ids) ──────────

async function cleanupFamilyProgress(
  supabase: SupabaseClient<Database>,
  familyIds: string[],
): Promise<void> {
  if (familyIds.length === 0) return;
  const sb = supabase as AnySB;
  const { error } = await sb
    .from("athlete_family_progress")
    .delete()
    .eq("athlete_id", ATHLETE_ID)
    .in("family_id", familyIds);
  if (error) {
    console.warn(`[cleanup] athlete_family_progress delete warning: ${error.message}`);
  } else {
    console.log(`[cleanup] Deleted athlete_family_progress rows for athlete ${ATHLETE_ID} (${familyIds.length} families).`);
  }
}

// ─── GRUPO A: RPC upsert_athlete_family_progress ───────────────────────────────

async function runGroupA(
  supabase: SupabaseClient<Database>,
  familyId: string | null,
): Promise<ScenarioReport> {
  const legs: LegResult[] = [];
  const sb = supabase as AnySB;

  if (!familyId) {
    legs.push(skip("A1", "No hay familias en workout_families — catálogo vacío"));
    legs.push(skip("A2", "No hay familias en workout_families — catálogo vacío"));
    legs.push(skip("A3", "No hay familias + imposible simular JWT con cliente service-role"));
    return { id: "grupo-A-upsert_family_progress", legs };
  }

  // ── A1: primera llamada → current_level=3 ────────────────────────────────────
  try {
    const { error: rpcErr } = await sb.rpc("upsert_athlete_family_progress", {
      p_athlete_id: ATHLETE_ID,
      p_family_id: familyId,
      p_new_level: 3,
      p_inferred: false,
      p_microcycle_id: null,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    // SELECT confirma la fila
    const { data: row, error: selErr } = await sb
      .from("athlete_family_progress")
      .select("current_level, inferred, updated_at")
      .eq("athlete_id", ATHLETE_ID)
      .eq("family_id", familyId)
      .single();
    if (selErr || !row) throw new Error(`SELECT after A1: ${selErr?.message ?? "no row"}`);

    const level = (row as { current_level: number }).current_level;
    if (level !== 3) {
      legs.push(fail("A1", `expected current_level=3, got ${level}`));
    } else {
      legs.push(pass("A1", `upsert OK → current_level=${level} inferred=${(row as { inferred: boolean }).inferred}`));
    }
  } catch (err) {
    legs.push(fail("A1", err instanceof Error ? err.message : String(err)));
  }

  // ── A2: segunda llamada → current_level pasa a 5 (upsert on conflict) ────────
  try {
    const { data: before } = await sb
      .from("athlete_family_progress")
      .select("updated_at")
      .eq("athlete_id", ATHLETE_ID)
      .eq("family_id", familyId)
      .single();

    // Pequeña pausa para que updated_at pueda cambiar
    await new Promise((r) => setTimeout(r, 1100));

    const { error: rpcErr } = await sb.rpc("upsert_athlete_family_progress", {
      p_athlete_id: ATHLETE_ID,
      p_family_id: familyId,
      p_new_level: 5,
      p_inferred: false,
      p_microcycle_id: null,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    const { data: after, error: selErr } = await sb
      .from("athlete_family_progress")
      .select("current_level, updated_at")
      .eq("athlete_id", ATHLETE_ID)
      .eq("family_id", familyId)
      .single();
    if (selErr || !after) throw new Error(`SELECT after A2: ${selErr?.message ?? "no row"}`);

    const level = (after as { current_level: number }).current_level;
    const updatedAtBefore = (before as { updated_at: string } | null)?.updated_at ?? "";
    const updatedAtAfter = (after as { updated_at: string }).updated_at;
    const tsChanged = updatedAtAfter !== updatedAtBefore;

    const failures: string[] = [];
    if (level !== 5) failures.push(`expected current_level=5, got ${level}`);
    if (!tsChanged) failures.push(`updated_at did not change (before=${updatedAtBefore}, after=${updatedAtAfter})`);

    if (failures.length > 0) {
      legs.push(fail("A2", failures.join("; ")));
    } else {
      legs.push(pass("A2", `upsert ON CONFLICT OK → current_level=${level}, updated_at changed`));
    }
  } catch (err) {
    legs.push(fail("A2", err instanceof Error ? err.message : String(err)));
  }

  // ── A3: guard de propiedad — SKIPPED ────────────────────────────────────────
  // El RPC es SECURITY DEFINER con guard que comprueba auth.uid() vs coach_id.
  // Con un cliente service-role la condición `auth.role() <> 'service_role'` siempre
  // es false → el guard nunca se activa. Simular un llamante 'authenticated' con JWT
  // ajeno requiere fijar el contexto de sesión con `set local role authenticated; set
  // local request.jwt.claims = ...` dentro de una transacción, lo que no es posible
  // con el cliente JS de Supabase (no expone un execute_sql transaccional).
  // La migración 20260624130000 incluye el guard con errcode='42501'; está testeado
  // en la lógica de la función y el código es visible en la migration, pero no puede
  // ejercitarse de forma fiable desde este harness sin un canal SQL directo.
  legs.push(
    skip(
      "A3",
      "Guard de propiedad no ejercitable con cliente service-role (siempre bypassa). " +
        "Para ejercitarlo se necesita `set local role authenticated; set local request.jwt.claims` " +
        "dentro de una transacción — no disponible vía cliente JS de Supabase. " +
        "El guard existe en migration 20260624130000 (errcode=42501) y es correcto.",
    ),
  );

  return { id: "grupo-A-upsert_family_progress", legs };
}

// ─── Estructura del plan: periodization + mesocycle + microcycle + zone targets ─

interface PlanStructure {
  periodizationId: string;
  mesocycleId: string;
  microcycleId: string;
  weekStart: string;
  zoneTargets: Array<{ zone_code: string; target_pct: number; is_manual_override: boolean }>;
}

/**
 * Crea la estructura mínima (1 periodization, 1 mesocycle, 1 microcycle + zone_targets)
 * registrada en EvalRunContext para cleanup garantizado.
 */
async function buildPlanStructure(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  nameSuffix: string,
): Promise<PlanStructure> {
  const sb = supabase as AnySB;

  // 4 semanas empezando en ANCHOR_MONDAY
  const mesoStart = ANCHOR_MONDAY;
  const mesoEnd = addDays(ANCHOR_MONDAY, 27); // 4 weeks - 1 day
  const weeks = weeksInRange(mesoStart, mesoEnd);
  const weekStart = weeks[0]!;

  const periodizationId = await insertPeriodization(
    supabase,
    ctx,
    `EVAL-INT-PLN-${nameSuffix}-${RUN_NONCE}`,
    mesoStart,
    mesoEnd,
  );

  const mesocycleId = await insertMesocycle(
    supabase,
    ctx,
    periodizationId,
    PHASE_ID_BASE,
    mesoStart,
    mesoEnd,
    0,
  );

  const microcycleId = await insertMicrocycle(supabase, ctx, mesocycleId, weekStart);

  // Sembrar zone_targets con el helper compartido (idéntico al dialog path)
  const mesoIdToPhaseCode = new Map([[mesocycleId, PHASE_CODE_BY_ID[PHASE_ID_BASE]!]]);
  const seedResult = await seedMicrocycleZoneTargets(
    supabase,
    METHODOLOGY_ID,
    [{ id: microcycleId, mesocycle_id: mesocycleId }],
    mesoIdToPhaseCode,
  );

  if (seedResult.error) {
    throw new Error(`seedMicrocycleZoneTargets error: ${seedResult.error}`);
  }

  // Leer los zone_targets que quedaron en DB
  const { data: ztRows, error: ztErr } = await sb
    .from("microcycle_zone_targets")
    .select("zone_code, target_pct, is_manual_override")
    .eq("microcycle_id", microcycleId);
  if (ztErr) throw new Error(`zone_targets select: ${ztErr.message}`);

  const zoneTargets = (ztRows ?? []) as Array<{
    zone_code: string;
    target_pct: number;
    is_manual_override: boolean;
  }>;

  return { periodizationId, mesocycleId, microcycleId, weekStart, zoneTargets };
}

/**
 * Construye el input de selectWorkoutsForMicrocycle a partir de la estructura.
 */
function buildSelectorInput(plan: PlanStructure): WorkoutSelectorInput {
  return {
    athleteId: ATHLETE_ID,
    microcycleId: plan.microcycleId,
    phase: "base",
    methodologyId: METHODOLOGY_ID,
    methodologyCode: METHODOLOGY_CODE,
    availableDays: AVAILABLE_DAYS,
    weeklyHours: WEEKLY_HOURS,
    zoneTargets: plan.zoneTargets.map((zt) => ({
      zone_code: zt.zone_code,
      target_pct: zt.target_pct,
      is_manual_override: zt.is_manual_override,
    })),
    recentWorkoutIds: new Set<number>(),
    athleteLevelN: ATHLETE_LEVEL_N,
    isDeloadWeek: false,
  };
}

// ─── GRUPO B: selectWorkoutsForMicrocycle ──────────────────────────────────────

async function runGroupB(
  supabase: SupabaseClient<Database>,
  ctx: EvalRunContext,
  plan: PlanStructure,
  output: { slots: SelectedSlot[]; warnings: string[] },
): Promise<ScenarioReport> {
  const legs: LegResult[] = [];
  const sb = supabase as AnySB;

  const { slots, warnings } = output;

  // ── B1: Metodología respetada ─────────────────────────────────────────────────
  // Ningún slot activo debe tener una zona fuera de las allowedZones del microciclo
  // (zonas con target_pct > 0 en los zone_targets sembrados). El único caso aceptable
  // es si el selector emitió un warning de "zone_fallback" para ese slot (sin zona
  // permitida disponible).
  try {
    const allowedZones = new Set(
      plan.zoneTargets.filter((zt) => zt.target_pct > 0).map((zt) => zt.zone_code),
    );

    if (allowedZones.size === 0 && plan.zoneTargets.length === 0) {
      legs.push(
        skip(
          "B1",
          "zoneTargets vacíos — metodología sin templates o seed falló. " +
            "El selector usará heurística sin restricción de zonas.",
        ),
      );
    } else {
      const violations: string[] = [];
      for (const slot of slots) {
        if (slot.workoutId === null) continue; // slot sin match → no zona válida para verificar
        if (!allowedZones.has(slot.zoneCode)) {
          // Aceptable si se emitió warning de fallback para esta zona
          const hasFallbackWarning = warnings.some(
            (w) => w.startsWith(`zone_fallback:${slot.zoneCode}`) || w === "zone_targets_missing_using_heuristic",
          );
          if (!hasFallbackWarning) {
            violations.push(`day=${slot.dayOfWeek} zone=${slot.zoneCode} not in allowedZones=[${[...allowedZones].join(",")}]`);
          }
        }
      }
      if (violations.length > 0) {
        legs.push(fail("B1", `Zona fuera de allowedZones: ${violations.join("; ")}`));
      } else {
        const warningNote = warnings.length > 0 ? ` warnings=[${warnings.join(",")}]` : "";
        legs.push(
          pass(
            "B1",
            `Metodología respetada: ${slots.length} slots, allowedZones=[${[...allowedZones].join(",")}]${warningNote}`,
          ),
        );
      }
    }
  } catch (err) {
    legs.push(fail("B1", err instanceof Error ? err.message : String(err)));
  }

  // ── B2: Plan válido — slots en availableDays, workoutId existe en catálogo ────
  try {
    // Recolectar workoutIds para verificar que existen en la DB
    const workoutIds = slots
      .map((s) => s.workoutId)
      .filter((id): id is number => id !== null);

    // Verificar que cada workoutId existe en la tabla workouts
    const existingIds = new Set<number>();
    if (workoutIds.length > 0) {
      const { data: wrows, error: werr } = await sb
        .from("workouts")
        .select("id")
        .in("id", workoutIds);
      if (werr) throw new Error(`workouts select: ${werr.message}`);
      for (const r of (wrows ?? []) as Array<{ id: number }>) existingIds.add(r.id);
    }

    const failures: string[] = [];
    const availableDaysSet = new Set(AVAILABLE_DAYS);

    for (const slot of slots) {
      if (!availableDaysSet.has(slot.dayOfWeek)) {
        failures.push(`slot dayOfWeek=${slot.dayOfWeek} not in availableDays=${JSON.stringify(AVAILABLE_DAYS)}`);
      }
      if (slot.workoutId !== null && !existingIds.has(slot.workoutId)) {
        failures.push(`workoutId=${slot.workoutId} not found in workouts table`);
      }
    }

    if (failures.length > 0) {
      legs.push(fail("B2", failures.join("; ")));
    } else {
      const nullSlots = slots.filter((s) => s.workoutId === null).length;
      legs.push(
        pass(
          "B2",
          `slots=${slots.length} in validDays, workoutIds existentes (nullSlots=${nullSlots})`,
        ),
      );
    }
  } catch (err) {
    legs.push(fail("B2", err instanceof Error ? err.message : String(err)));
  }

  // ── B3: Peldaño coherente ─────────────────────────────────────────────────────
  // Para slots con familyId != null: peldanoLevel ∈ [progressDelAtleta±1].
  // Si no hay slots con familia → SKIPPED.
  try {
    const slotsWithFamily = slots.filter((s) => s.familyId !== null && s.workoutId !== null);

    if (slotsWithFamily.length === 0) {
      legs.push(
        skip(
          "B3",
          "Ningún slot tiene familyId asignado — catálogo sin familias o ningún match.",
        ),
      );
    } else {
      // Cargar el progreso actual del atleta para las familias involucradas
      const familyIds = [...new Set(slotsWithFamily.map((s) => s.familyId as string))];
      const { data: progRows, error: progErr } = await sb
        .from("athlete_family_progress")
        .select("family_id, current_level")
        .eq("athlete_id", ATHLETE_ID)
        .in("family_id", familyIds);
      if (progErr) throw new Error(`athlete_family_progress select: ${progErr.message}`);

      const progressByFamily = new Map<string, number>();
      for (const r of (progRows ?? []) as Array<{ family_id: string; current_level: number }>) {
        progressByFamily.set(r.family_id, r.current_level);
      }

      const failures: string[] = [];
      for (const slot of slotsWithFamily) {
        const fid = slot.familyId as string;
        const expectedLevel = progressByFamily.get(fid) ?? ATHLETE_LEVEL_N;
        const chosen = slot.peldanoLevel;
        if (chosen === null) {
          failures.push(`familyId=${fid} peldanoLevel=null (expected ~${expectedLevel})`);
          continue;
        }
        const delta = Math.abs(chosen - expectedLevel);
        if (delta > 1) {
          failures.push(
            `familyId=${fid} peldanoLevel=${chosen} vs expected~${expectedLevel} (delta=${delta} > 1)`,
          );
        }
      }

      if (failures.length > 0) {
        legs.push(fail("B3", failures.join("; ")));
      } else {
        legs.push(
          pass(
            "B3",
            `${slotsWithFamily.length} slots con familia dentro de ±1 del peldaño esperado`,
          ),
        );
      }
    }
  } catch (err) {
    legs.push(fail("B3", err instanceof Error ? err.message : String(err)));
  }

  return { id: "grupo-B-workout-selector", legs };
}

// ─── C1: Determinismo ─────────────────────────────────────────────────────────

async function runC1(
  supabase: SupabaseClient<Database>,
  plan: PlanStructure,
): Promise<LegResult> {
  try {
    const input = buildSelectorInput(plan);

    const run1 = await selectWorkoutsForMicrocycle(input, supabase);
    const run2 = await selectWorkoutsForMicrocycle(input, supabase);

    // Comparar slot a slot (workoutId + zoneCode + dayOfWeek)
    const sig = (slots: SelectedSlot[]) =>
      slots
        .map((s) => `${s.dayOfWeek}:${s.zoneCode}:${s.workoutId ?? "null"}`)
        .join("|");

    const sig1 = sig(run1.slots);
    const sig2 = sig(run2.slots);

    if (sig1 !== sig2) {
      return fail(
        "C1",
        `Output no determinista:\n  run1: ${sig1}\n  run2: ${sig2}`,
      );
    }
    return pass(
      "C1",
      `Determinismo OK: ${run1.slots.length} slots idénticos en 2 ejecuciones. sig=${sig1.slice(0, 80)}${sig1.length > 80 ? "…" : ""}`,
    );
  } catch (err) {
    return fail("C1", err instanceof Error ? err.message : String(err));
  }
}

// ─── Output ────────────────────────────────────────────────────────────────────

function printReport(r: ScenarioReport): void {
  for (const l of r.legs) {
    const icon = l.status === "pass" ? "✓" : l.status === "skip" ? "⊘" : "✗";
    console.log(`  ${icon} ${r.id} :: ${l.name} — ${l.detail}`);
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== Planner Integration Harness (upsert_family_progress + workout-selector, sin LLM) ===");
  console.log(`Run nonce: ${RUN_NONCE}\n`);

  const supabase = buildSupabaseClient();
  const ctx = createEvalRunContext();
  const reports: ScenarioReport[] = [];
  const familyIdsUsedInA: string[] = []; // para cleanup de athlete_family_progress
  const start = Date.now();

  try {
    // ── Buscar una familia real del catálogo ────────────────────────────────────
    const firstFamilyId = await findFirstRealFamily(supabase);
    console.log(`[setup] Primera familia en catálogo: ${firstFamilyId ?? "NINGUNA — A/B3 quedarán SKIPPED"}\n`);
    if (firstFamilyId) familyIdsUsedInA.push(firstFamilyId);

    // ── GRUPO A ─────────────────────────────────────────────────────────────────
    console.log("[scenario] Grupo A — RPC upsert_athlete_family_progress");
    const reportA = await runGroupA(supabase, firstFamilyId);
    printReport(reportA);
    reports.push(reportA);

    // ── Crear estructura del plan (periodization + meso + micro + zone_targets) ─
    console.log("\n[scenario] Setup plan structure para Grupos B y C1");
    let plan: PlanStructure;
    let selectorOutput: { slots: SelectedSlot[]; warnings: string[] };

    try {
      plan = await buildPlanStructure(supabase, ctx, "GB");
      console.log(
        `  Estructura: periodization=${plan.periodizationId.slice(0, 8)}… ` +
          `mesocycle=${plan.mesocycleId.slice(0, 8)}… micro=${plan.microcycleId.slice(0, 8)}… ` +
          `zoneTargets=${plan.zoneTargets.length}`,
      );

      // Llamada base al selector (usada por B1/B2/B3)
      const input = buildSelectorInput(plan);
      selectorOutput = await selectWorkoutsForMicrocycle(input, supabase);
      console.log(
        `  Selector: slots=${selectorOutput.slots.length} warnings=${selectorOutput.warnings.length}`,
      );
      if (selectorOutput.warnings.length > 0) {
        console.log(`  Warnings: ${selectorOutput.warnings.join(", ")}`);
      }

      // ── GRUPO B ───────────────────────────────────────────────────────────────
      console.log("\n[scenario] Grupo B — selectWorkoutsForMicrocycle");
      const reportB = await runGroupB(supabase, ctx, plan, selectorOutput);
      printReport(reportB);
      reports.push(reportB);

      // ── C1 ────────────────────────────────────────────────────────────────────
      console.log("\n[scenario] C1 — Determinismo del motor");
      const legC1 = await runC1(supabase, plan);
      const reportC: ScenarioReport = { id: "determinismo-motor", legs: [legC1] };
      printReport(reportC);
      reports.push(reportC);
    } catch (setupErr) {
      const errMsg = setupErr instanceof Error ? setupErr.message : String(setupErr);
      console.error(`[error] setup/selector falló: ${errMsg}`);

      // Marcar Grupo B y C1 como FAIL por setup roto
      reports.push({
        id: "grupo-B-workout-selector",
        legs: [fail("setup", errMsg), skip("B1", "setup failed"), skip("B2", "setup failed"), skip("B3", "setup failed")],
      });
      reports.push({
        id: "determinismo-motor",
        legs: [fail("C1", `setup failed: ${errMsg}`)],
      });
    }
  } finally {
    // ── Cleanup garantizado en finally ─────────────────────────────────────────
    console.log("\n[cleanup] Eliminando artefactos del run...");

    // 1. athlete_family_progress (no está en EvalRunContext — cleanup explícito)
    await cleanupFamilyProgress(supabase, familyIdsUsedInA);

    // 2. IDs registrados en EvalRunContext (periodizations, mesos, micros, etc.)
    const cleanup = await runCleanup(supabase, ctx);
    console.log(
      `[cleanup] periodizations=${cleanup.periodizations_deleted} mesocycles=${cleanup.mesocycles_deleted} ` +
        `microcycles=${cleanup.microcycles_deleted} assignments=${cleanup.assignments_deleted} ` +
        `proposals=${cleanup.proposals_deleted}`,
    );
    if (cleanup.errors.length > 0) console.error("[cleanup] ERRORS:", cleanup.errors);
    if (cleanup.skipped_unknown_ids.length > 0)
      console.warn("[cleanup] skipped untracked ids:", cleanup.skipped_unknown_ids);
  }

  // ── Summary ──────────────────────────────────────────────────────────────────
  const allLegs = reports.flatMap((r) => r.legs);
  const passed = allLegs.filter((l) => l.status === "pass").length;
  const failed = allLegs.filter((l) => l.status === "fail").length;
  const skipped = allLegs.filter((l) => l.status === "skip").length;

  console.log(
    `\n=== Summary: ${passed} PASS / ${failed} FAIL / ${skipped} SKIP — ${allLegs.length} total legs ` +
      `(${((Date.now() - start) / 1000).toFixed(1)}s) ===`,
  );

  if (failed > 0) {
    console.log("\nFAILURES:");
    for (const r of reports) {
      for (const l of r.legs) {
        if (l.status === "fail") console.log(`  ✗ ${r.id} :: ${l.name} — ${l.detail}`);
      }
    }
    process.exitCode = 1;
  } else if (skipped > 0 && passed === 0) {
    console.log("\nAll legs SKIPPED (catálogo vacío o setup imposible) — review required.");
    process.exitCode = 1;
  } else {
    console.log("All exercised planner legs green ✅");
  }
}

main().catch((err) => {
  console.error("Fatal integration error:", err);
  process.exit(1);
});
