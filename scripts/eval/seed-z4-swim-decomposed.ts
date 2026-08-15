/**
 * seed-z4-swim-decomposed.ts — DRY-RUN por defecto. Prepara el sembrado
 * DESCOMPUESTO del lote de UMBRAL (Z4) de natación en la forma que usa el sistema
 * (calentamiento + principal + suave, con calentamientos/suaves INTERCAMBIABLES).
 *
 * Fuente (determinista, ya revisada por el coach, SIN re-llamar al LLM):
 *   docs/specs/eje2-contenido/lote-z4-natacion.json
 *   (cada sesión trae proposal.segments etiquetados por rol y proposal.structure)
 *
 * Descomposición por sesión:
 *   - roles warmup/drill/kick/preset  → CALENTAMIENTO  → pieza `workout_sessions` (piece_kind='warmup')
 *   - rol   main                      → PRINCIPAL      → contenido rico = `workouts` (variación del bloque Z4)
 *   - rol   cooldown                  → SUAVE          → pieza `workout_sessions` (piece_kind='cooldown')
 *
 * Modelo de catálogo (idéntico al de familias aeróbicas 20260625180000):
 *   - workout_families: 2 familias natacion×Z4 (progresión, habilidad), canónico SIMPLE
 *     (un intervalo Z4 = volumen del nivel) + scaling_rule → 10 niveles con volumen correcto.
 *     El canónico es simple A PROPÓSITO: el resolver (applyDistanceToSteps) solo escala
 *     el primer `repeat`; un main rico multi-bloque se destrozaría. El volumen vive en el
 *     bloque; la ESTRUCTURA rica vive en `workouts` (variaciones).
 *   - workout_blocks: 10 niveles/familia (N1..N10), structure = canónico escalado.
 *   - workouts: variación(es) por bloque = el/los main(s) RICO(s) del lote donde los haya
 *     (N3/N5/N7); en 50 m como 2ª variación. Niveles sin muestra → variación = canónico simple.
 *   - default_warmup_session_id / default_cooldown_session_id en cada bloque → pool (intercambiable).
 *
 * NO escribe NADA salvo con --apply.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/seed-z4-swim-decomposed.ts
 *   (añade --apply para sembrar de verdad; NO lanzar sin OK del coach)
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import {
  resolveWithRule,
  type ProgressionRules,
} from "@/lib/library/block-resolver";

/* ── Config ──────────────────────────────────────────────────────────────── */
const APPLY = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

/** Catálogo global: sin dueño (como las familias aeróbicas). Verificar nullability antes de --apply. */
const SEED_OWNER: string | null = null;

/* ── Tipos del JSON del lote ─────────────────────────────────────────────── */
interface Seg {
  role: "warmup" | "drill" | "preset" | "main" | "pull" | "kick" | "cooldown";
  text: string;
  stroke?: string | null;
  mode?: string | null;
  equipment?: string[] | null;
  note?: string | null;
}
interface LoteSession {
  label: string;
  coord: { objective_code: string; level_n: number; pool_length_m: number; zone_code: string };
  proposal?: { segments: Seg[]; rationale: string };
}

const WARMUP_ROLES = new Set(["warmup", "drill", "kick", "preset"]);
const COOLDOWN_ROLES = new Set(["cooldown"]);

/* ── Doctrina de umbral: volumen EN Z4 por nivel (perfil TRIATLETA) ───────────
 * Fuente: docs/metodologias/umbral-natacion-z4.md §4 (tabla N1-N10). La tabla NO
 * es lineal: SATURA hacia el techo triatleta ~2000 m — >2000 ya es magnitud de
 * nadador (Martin & Whyte 2000). La recta anterior (225·(N+1)) pasaba por 3 anclas
 * pero se salía por arriba desde N4 y llegaba a 2475 en N10 (2871 en pico) → volumen
 * de nadador. Corregido: `base` = punto MEDIO del rango §4 de cada nivel. */
const Z4_BASE_BY_LEVEL: Record<number, number> =
  { 1: 475, 2: 600, 3: 800, 4: 975, 5: 1150, 6: 1350, 7: 1550, 8: 1650, 9: 1750, 10: 1900 };
/** Tope del rango §4 por nivel: la semana PICO del mesociclo no lo rebasa. */
const Z4_CEILING_BY_LEVEL: Record<number, number> =
  { 1: 550, 2: 700, 3: 900, 4: 1100, 5: 1300, 6: 1500, 7: 1700, 8: 1800, 9: 1900, 10: 2000 };
function z4TargetForLevel(n: number): number {
  return Z4_BASE_BY_LEVEL[n] ?? Math.round((225 * (n + 1)) / 25) * 25;
}
/* Incremento intra-mesociclo: lo justo para que el pico (base + 2·inc) aterrice en
 * el TOPE §4 del nivel, nunca por encima. Redondeo a la baja a 25 m (la piscina
 * manda). El % de incremento sale MENOR en los niveles altos por construcción
 * (rango más estrecho) — doctrina: "lo que se aprieta con el nivel es el descanso,
 * no los metros". Antes era un 8% plano que empujaba el pico fuera de la zona. */
function z4IncrementForLevel(n: number): number {
  const base = z4TargetForLevel(n);
  const ceil = Z4_CEILING_BY_LEVEL[n] ?? base;
  return Math.max(0, Math.floor((ceil - base) / 2 / 25) * 25);
}

/* ── Parsing determinista de notación → estructura ───────────────────────────*/
function parseSegs(segs: Seg[]): WorkoutStructure {
  const steps: Step[] = [];
  for (const s of segs) {
    const r = parseWorkoutDescription(s.text, "natacion");
    if (r.status === "parsed" && r.structure?.steps) steps.push(...r.structure.steps);
  }
  return { version: 1, steps };
}
function totalMeters(structure: WorkoutStructure): number {
  return summarizeWorkload(structure).total_distance_m;
}
function zoneMeters(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) visit(step.children, mult * (step.reps ?? 1));
      else if (step.type === "interval" && step.distance_m && step.target?.zone === zone)
        total += step.distance_m * mult;
    }
  };
  visit(structure.steps, 1);
  return total;
}

/* ── Estructura canónica SIMPLE (un intervalo Z4 = volumen del nivel) ─────────*/
function simpleZ4Canonical(meters: number): WorkoutStructure {
  return { version: 1, steps: [{ type: "interval", target: { zone: "Z4" }, distance_m: meters }] };
}

/* ── Descomposición ──────────────────────────────────────────────────────── */
interface Decomposed {
  label: string;
  objectiveCode: string;
  levelN: number;
  pool: number;
  warmupSegs: Seg[];
  mainSegs: Seg[];
  cooldownSegs: Seg[];
  warmupStruct: WorkoutStructure;
  mainStruct: WorkoutStructure;
  cooldownStruct: WorkoutStructure;
  warmupM: number;
  mainZ4M: number;
  cooldownM: number;
}

function decompose(s: LoteSession): Decomposed | null {
  if (!s.proposal) return null;
  const warmupSegs = s.proposal.segments.filter((x) => WARMUP_ROLES.has(x.role));
  const mainSegs = s.proposal.segments.filter((x) => x.role === "main" || x.role === "pull");
  const cooldownSegs = s.proposal.segments.filter((x) => COOLDOWN_ROLES.has(x.role));
  const warmupStruct = parseSegs(warmupSegs);
  const mainStruct = parseSegs(mainSegs);
  const cooldownStruct = parseSegs(cooldownSegs);
  return {
    label: s.label,
    objectiveCode: s.coord.objective_code,
    levelN: s.coord.level_n,
    pool: s.coord.pool_length_m,
    warmupSegs,
    mainSegs,
    cooldownSegs,
    warmupStruct,
    mainStruct,
    cooldownStruct,
    warmupM: totalMeters(warmupStruct),
    mainZ4M: zoneMeters(mainStruct, "Z4"),
    cooldownM: totalMeters(cooldownStruct),
  };
}

/* ── Pool deduplicado ────────────────────────────────────────────────────── */
interface PoolPiece {
  kind: "warmup" | "cooldown";
  sig: string;
  name: string;
  segs: Seg[];
  structure: WorkoutStructure;
  meters: number;
  fromLabels: string[];
}
function sigOf(segs: Seg[]): string {
  return segs.map((s) => `${s.role}:${s.text}`).join(" | ");
}
function warmupName(d: Decomposed, m: number): string {
  const has = (r: string) => d.warmupSegs.some((s) => s.role === r);
  const parts = [has("warmup") && "soltar", (has("drill") || has("kick")) && "técnica", has("preset") && "activación Z4"]
    .filter(Boolean)
    .join("+");
  return `Calentamiento natación ${m}m (${parts || "suave"})`;
}
function cooldownName(m: number): string {
  return `Vuelta a la calma natación ${m}m (Z1 suave)`;
}

/* ── Familias ────────────────────────────────────────────────────────────── */
interface FamilyPlan {
  objectiveCode: string;
  name: string;
  byLevel: Record<string, { base: number; increment: number }>;
  rule: ProgressionRules;
  /** level_n → variaciones ricas (mains del lote), ordenadas [25m, 50m]. */
  richByLevel: Map<number, Decomposed[]>;
  defaultWarmupSig: string | null;
  defaultCooldownSig: string | null;
}

function buildFamily(objectiveCode: string, name: string, decs: Decomposed[]): FamilyPlan {
  const byLevel: Record<string, { base: number; increment: number }> = {};
  for (let n = 1; n <= 10; n++) {
    const base = z4TargetForLevel(n);
    byLevel[`N${n}`] = { base, increment: z4IncrementForLevel(n) };
  }
  const rule: ProgressionRules = { weeks: 4, deload_week: 4, deload_pct: 0.6, dimension: "distance_m", by_level: byLevel };

  const mine = decs.filter((d) => d.objectiveCode === objectiveCode);
  const richByLevel = new Map<number, Decomposed[]>();
  for (const d of mine) {
    const arr = richByLevel.get(d.levelN) ?? [];
    arr.push(d);
    richByLevel.set(d.levelN, arr);
  }
  for (const [, arr] of richByLevel) arr.sort((a, b) => a.pool - b.pool); // 25m antes que 50m

  // Default de cal/suave = del canónico (muestra N7 · 25m si existe, si no la de más nivel · 25m).
  const canon =
    mine.find((d) => d.levelN === 7 && d.pool === 25) ??
    mine.filter((d) => d.pool === 25).sort((a, b) => b.levelN - a.levelN)[0] ??
    mine[0];

  return {
    objectiveCode,
    name,
    byLevel,
    rule,
    richByLevel,
    defaultWarmupSig: canon ? sigOf(canon.warmupSegs) : null,
    defaultCooldownSig: canon ? sigOf(canon.cooldownSegs) : null,
  };
}

/* ── Main ────────────────────────────────────────────────────────────────── */
async function main() {
  const jsonPath = resolve(process.cwd(), "docs/specs/eje2-contenido/lote-z4-natacion.json");
  const lote = JSON.parse(readFileSync(jsonPath, "utf8")) as { sessions: LoteSession[] };
  const decs = lote.sessions.map(decompose).filter((d): d is Decomposed => d !== null);

  // Lookups read-only.
  const { data: discs } = await supa.from("disciplines").select("id, code");
  const natId = discs?.find((d: { code: string }) => d.code === "natacion")?.id;
  const { data: zones } = await supa.from("zones").select("id, code");
  const z4Id = zones?.find((z: { code: string }) => z.code === "Z4")?.id;
  const { data: objs } = await supa.from("objectives").select("id, code");
  const objId = (code: string) => objs?.find((o: { code: string }) => o.code === code)?.id;
  const { data: levels } = await supa.from("athlete_levels").select("id, n");
  const levelId = (n: number) => levels?.find((l: { n: number }) => l.n === n)?.id;

  // Pool deduplicado.
  const poolMap = new Map<string, PoolPiece>();
  const addPiece = (kind: "warmup" | "cooldown", segs: Seg[], structure: WorkoutStructure, m: number, name: string, label: string) => {
    const sig = sigOf(segs);
    const existing = poolMap.get(sig);
    if (existing) existing.fromLabels.push(label);
    else poolMap.set(sig, { kind, sig, name, segs, structure, meters: m, fromLabels: [label] });
  };
  for (const d of decs) {
    if (d.warmupSegs.length) addPiece("warmup", d.warmupSegs, d.warmupStruct, d.warmupM, warmupName(d, d.warmupM), d.label);
    if (d.cooldownSegs.length) addPiece("cooldown", d.cooldownSegs, d.cooldownStruct, d.cooldownM, cooldownName(d.cooldownM), d.label);
  }
  const warmups = [...poolMap.values()].filter((p) => p.kind === "warmup");
  const cooldowns = [...poolMap.values()].filter((p) => p.kind === "cooldown");

  const families = [
    buildFamily("desarrollo_progresion", "Natación umbral · progresión", decs),
    buildFamily("desarrollo_habilidad", "Natación umbral · habilidad", decs),
  ];

  /* ── Impresión del PLAN (dry-run) ──────────────────────────────────────── */
  const line = "═".repeat(78);
  console.log(line);
  console.log(`SEMBRADO DESCOMPUESTO Z4 NATACIÓN — ${APPLY ? "APPLY (escribe BD)" : "DRY-RUN (no escribe nada)"}`);
  console.log(line);
  console.log(`Fuente: docs/specs/eje2-contenido/lote-z4-natacion.json · ${decs.length} sesiones`);
  console.log(`IDs BD: natacion=${natId} · Z4=${z4Id} · progresión=${objId("desarrollo_progresion")} · habilidad=${objId("desarrollo_habilidad")}`);
  console.log("");

  console.log("① POOL DE CALENTAMIENTOS (intercambiables) — workout_sessions piece_kind='warmup'");
  console.log("─".repeat(78));
  warmups.forEach((p, i) => {
    console.log(`  W${i + 1}. ${p.name}  [${p.meters}m]  ·usado por ${p.fromLabels.length} sesión(es)`);
    console.log(`      ${p.segs.map((s) => `${s.role}:${s.text}`).join("  ")}`);
  });
  console.log("");
  console.log("② POOL DE VUELTAS A LA CALMA (intercambiables) — piece_kind='cooldown'");
  console.log("─".repeat(78));
  cooldowns.forEach((p, i) => {
    console.log(`  C${i + 1}. ${p.name}  [${p.meters}m]  ·usado por ${p.fromLabels.length} sesión(es)`);
    console.log(`      ${p.segs.map((s) => s.text).join("  ")}`);
  });
  console.log("");

  console.log("③ FAMILIAS (principal escalable) — workout_families + 10 workout_blocks c/u");
  console.log("─".repeat(78));
  for (const f of families) {
    console.log(`\n▶ ${f.name}  (natacion × Z4 × ${f.objectiveCode})`);
    console.log(`  Regla: dimension=distance_m · weeks=4 · deload_week=4 (×0.6)`);
    console.log(`  Nivel │ base Z4 (doctrina) │ propagación resolver │ variación rica`);
    for (let n = 1; n <= 10; n++) {
      const canonical = simpleZ4Canonical(f.byLevel[`N${n}`].base);
      const resolved = resolveWithRule(
        canonical as unknown as Parameters<typeof resolveWithRule>[0],
        n,
        1,
        f.rule,
      );
      const rich = f.richByLevel.get(n) ?? [];
      const richTxt = rich.length
        ? rich.map((r) => `${r.pool}m:${r.mainZ4M}m Z4 [${r.mainSegs.length} tramos]`).join(" + ")
        : "— (canónico simple)";
      console.log(
        `   N${n}${n === 10 ? "*" : " "}  │  ${String(f.byLevel[`N${n}`].base).padStart(5)}m         │  ${String(resolved.volume_meters ?? 0).padStart(5)}m            │  ${richTxt}`,
      );
    }
    console.log(`  * N10 = canonical_block_id de la familia`);
    console.log(`  Cableado default: warmup="${warmups.find((w) => w.sig === f.defaultWarmupSig)?.name ?? "?"}"`);
    console.log(`                    cooldown="${cooldowns.find((c) => c.sig === f.defaultCooldownSig)?.name ?? "?"}"`);
    const richCount = [...f.richByLevel.values()].reduce((a, v) => a + v.length, 0);
    console.log(`  → ${richCount} variación(es) rica(s) del lote; ${10 - f.richByLevel.size} niveles solo canónico simple`);
  }

  console.log("\n" + line);
  console.log("RESUMEN DEL SEMBRADO");
  console.log(line);
  console.log(`  · ${warmups.length} calentamientos + ${cooldowns.length} vueltas a la calma (pool intercambiable)`);
  console.log(`  · 2 familias × 10 niveles = 20 workout_blocks (Z4)`);
  const totalRich = families.reduce((a, f) => a + [...f.richByLevel.values()].reduce((b, v) => b + v.length, 0), 0);
  console.log(`  · ${totalRich} variaciones ricas (workouts) del lote + relleno simple en el resto`);
  console.log(`  · cableado warmup/cooldown por bloque → pool`);
  console.log("");

  if (!APPLY) {
    console.log("DRY-RUN: no se ha tocado la BD. Revisa el plan arriba.");
    console.log("Para sembrar de verdad: añade --apply (requiere OK del coach).");
    return;
  }

  /* ── APPLY: escritura real, IDEMPOTENTE, respetando el orden de FKs. ──────────
   *
   * Modelo y precedente EXACTO seguido:
   *   · Pool de cal/suave = `workout_sessions` (kind='template', piece_kind=
   *     'warmup'|'cooldown', owner NULL) + UN `session_segments`
   *     (segment_kind='warmup'|'cooldown', custom_description = notación). Es la
   *     forma que ya usan las 15 piezas semilla y `saveSwimWarmupsToLibrary`, y la
   *     ÚNICA que lee el selector de bloques (`getWarmupOrCooldownTemplatesRaw`
   *     filtra por `session_segments.segment_kind`, no por `piece_kind`).
   *   · Familias + N10 canónico + scaling_rule + link family_id + workouts:
   *     réplica de la migración 20260625180000 (base aeróbica Z1/Z2).
   *
   * owner_user_id = null (catálogo global). VERIFICADO nullable en el esquema:
   *   workout_families.owner_user_id  uuid references auth.users(id)   (nullable;
   *     la migración 20260625180000 inserta `null` y el UNIQUE de la familia
   *     20260621120000 es (disc,zone,obj,owner) — con owner NULL la unicidad la
   *     garantiza el guard `not exists`, no el índice).
   *   workout_blocks.owner_user_id    text/uuid nullable (Insert opcional).
   *   workout_sessions.owner_user_id  uuid references auth.users(id) nullable
   *     (las 15 plantillas semilla tienen owner NULL).
   *
   * IDEMPOTENCIA (sin depender de nombres de índices): SELECT-primero por clave
   * ESTABLE y se salta / reutiliza el id existente. Claves:
   *   · sesión de pool → (discipline_id, kind='template', piece_kind, name) con
   *     owner IS NULL. El `name` codifica metros+composición (determinista).
   *   · familia        → (discipline_id, zone_id, objective_id) con owner IS NULL.
   *   · bloque         → (discipline_id, zone_id, objective_id, level_id).
   *   · variación      → (block_id, variation_index).
   */
  const line2 = "═".repeat(78);
  console.log(line2);
  console.log("APPLY — escribiendo en BD (idempotente)");
  console.log(line2);

  if (!natId || !z4Id) {
    throw new Error(`Coordenada base no resoluble: natacion=${natId}, Z4=${z4Id}.`);
  }

  const stats = {
    sessionsCreated: 0,
    sessionsReused: 0,
    familiesCreated: 0,
    familiesReused: 0,
    blocksCreated: 0,
    blocksReused: 0,
    variationsCreated: 0,
    variationsReused: 0,
    wired: 0,
  };

  /* ── ① Pool de sesiones (cal/suave) — dedup por nombre estable ────────────── */
  // sig → workout_sessions.id (para cablear luego los defaults por familia).
  const sessionIdBySig = new Map<string, string>();
  const pieceText = (segs: Seg[]) => segs.map((s) => s.text).join(" · ");

  const upsertPiece = async (p: PoolPiece): Promise<string> => {
    const segmentKind = p.kind; // 'warmup' | 'cooldown'
    // 1) ¿ya existe una sesión de catálogo con este nombre?
    const { data: existing, error: selErr } = await supa
      .from("workout_sessions")
      .select("id")
      .eq("discipline_id", natId)
      .eq("kind", "template")
      .eq("piece_kind", p.kind)
      .eq("name", p.name)
      .is("owner_user_id", null)
      .maybeSingle();
    if (selErr) throw new Error(`SELECT workout_sessions "${p.name}": ${selErr.message}`);
    if (existing?.id) {
      stats.sessionsReused += 1;
      return existing.id as string;
    }
    // 2) crear sesión + su único segmento.
    const { data: created, error: insErr } = await supa
      .from("workout_sessions")
      .insert({
        kind: "template",
        piece_kind: p.kind,
        owner_user_id: null,
        discipline_id: natId,
        name: p.name,
        notes: `Semilla Z4 natación (pool ${p.kind}). Usado por: ${p.fromLabels.join("; ")}.`,
        total_duration_estimate_s: null,
      })
      .select("id")
      .single();
    if (insErr || !created) throw new Error(`INSERT workout_sessions "${p.name}": ${insErr?.message ?? "sin datos"}`);
    const sessionId = created.id as string;
    const { error: segErr } = await supa.from("session_segments").insert({
      session_id: sessionId,
      position: 1,
      segment_kind: segmentKind,
      workout_id: null,
      custom_description: pieceText(p.segs),
      duration_seconds: null,
      volume_meters: p.meters > 0 ? p.meters : null,
      notes: null,
    });
    if (segErr) {
      // Best-effort rollback de la sesión huérfana.
      await supa.from("workout_sessions").delete().eq("id", sessionId);
      throw new Error(`INSERT session_segments de "${p.name}": ${segErr.message}`);
    }
    stats.sessionsCreated += 1;
    return sessionId;
  };

  for (const p of [...warmups, ...cooldowns]) {
    sessionIdBySig.set(p.sig, await upsertPiece(p));
  }
  console.log(
    `① Pool: ${stats.sessionsCreated} creadas · ${stats.sessionsReused} reutilizadas ` +
      `(${warmups.length} warmup + ${cooldowns.length} cooldown).`,
  );

  /* ── ② Por familia: familia → bloques N1..N10 → canónico N10 → link → wiring → variaciones ── */
  for (const f of families) {
    const objectiveId = objId(f.objectiveCode);
    if (!objectiveId) throw new Error(`objective_id no resoluble para ${f.objectiveCode}`);

    // 2a) Familia (SELECT-primero por coordenada + owner NULL).
    const { data: existingFam, error: famSelErr } = await supa
      .from("workout_families")
      .select("id")
      .eq("discipline_id", natId)
      .eq("zone_id", z4Id)
      .eq("objective_id", objectiveId)
      .is("owner_user_id", null)
      .maybeSingle();
    if (famSelErr) throw new Error(`SELECT familia ${f.objectiveCode}: ${famSelErr.message}`);

    let familyId: string;
    if (existingFam?.id) {
      familyId = existingFam.id as string;
      stats.familiesReused += 1;
    } else {
      const { data: createdFam, error: famInsErr } = await supa
        .from("workout_families")
        .insert({
          discipline_id: natId,
          zone_id: z4Id,
          objective_id: objectiveId,
          owner_user_id: null,
          canonical_block_id: null, // se rellena tras crear el bloque N10
          name: f.name,
          scaling_rule: f.rule as unknown as Json,
        })
        .select("id")
        .single();
      if (famInsErr || !createdFam) throw new Error(`INSERT familia ${f.objectiveCode}: ${famInsErr?.message ?? "sin datos"}`);
      familyId = createdFam.id as string;
      stats.familiesCreated += 1;
    }

    // 2b) Sesiones default de la familia (cableado warmup/cooldown).
    const defWarmupId = f.defaultWarmupSig ? (sessionIdBySig.get(f.defaultWarmupSig) ?? null) : null;
    const defCooldownId = f.defaultCooldownSig ? (sessionIdBySig.get(f.defaultCooldownSig) ?? null) : null;

    // 2c) Bloques N1..N10 (SELECT-primero por coordenada; el canónico N10 lleva family_id).
    const blockIdByLevel = new Map<number, number>();
    let n10BlockId: number | null = null;

    for (let n = 1; n <= 10; n++) {
      const lvlId = levelId(n);
      if (!lvlId) throw new Error(`level_id no resoluble para N${n}`);
      const base = f.byLevel[`N${n}`].base;
      // Estructura del bloque = canónico SIMPLE escalado por volumen del nivel
      // (un intervalo Z4 = `base` metros). Es exactamente lo que imprime el
      // dry-run y lo que exige el resolver (un solo repeat/interval escalable).
      const structure = simpleZ4Canonical(base) as unknown as Json;

      const { data: existingBlock, error: blkSelErr } = await supa
        .from("workout_blocks")
        .select("id, family_id, default_warmup_session_id, default_cooldown_session_id")
        .eq("discipline_id", natId)
        .eq("zone_id", z4Id)
        .eq("objective_id", objectiveId)
        .eq("level_id", lvlId)
        .maybeSingle();
      if (blkSelErr) throw new Error(`SELECT bloque ${f.objectiveCode} N${n}: ${blkSelErr.message}`);

      let blockId: number;
      if (existingBlock?.id) {
        blockId = existingBlock.id as number;
        stats.blocksReused += 1;
        // Re-cablear defaults / family_id si faltan (no pisa lo ya puesto por el coach).
        const patch: Record<string, unknown> = {};
        if (!existingBlock.family_id) patch.family_id = familyId;
        if (defWarmupId && !existingBlock.default_warmup_session_id) patch.default_warmup_session_id = defWarmupId;
        if (defCooldownId && !existingBlock.default_cooldown_session_id) patch.default_cooldown_session_id = defCooldownId;
        if (Object.keys(patch).length) {
          const { error: upErr } = await supa.from("workout_blocks").update(patch).eq("id", blockId);
          if (upErr) throw new Error(`UPDATE bloque #${blockId}: ${upErr.message}`);
          if ("default_warmup_session_id" in patch || "default_cooldown_session_id" in patch) stats.wired += 1;
        }
      } else {
        const { data: createdBlock, error: blkInsErr } = await supa
          .from("workout_blocks")
          .insert({
            discipline_id: natId,
            zone_id: z4Id,
            objective_id: objectiveId,
            level_id: lvlId,
            family_id: familyId,
            owner_user_id: null,
            name: `Z4 · ${f.objectiveCode} · N${n}`,
            notes: "Semilla Z4 natación (umbral). N10 canónico; N1-N9 por scaling_rule de la familia.",
            structure,
            target_volume_meters: base,
            target_duration_seconds: null,
            zone_volume_meters: base,
            level_locked: false,
            default_warmup_session_id: defWarmupId,
            default_cooldown_session_id: defCooldownId,
          })
          .select("id")
          .single();
        if (blkInsErr || !createdBlock) throw new Error(`INSERT bloque ${f.objectiveCode} N${n}: ${blkInsErr?.message ?? "sin datos"}`);
        blockId = createdBlock.id as number;
        stats.blocksCreated += 1;
        if (defWarmupId || defCooldownId) stats.wired += 1;
      }
      blockIdByLevel.set(n, blockId);
      if (n === 10) n10BlockId = blockId;
    }

    // 2d) canonical_block_id de la familia = bloque N10 (tras existir el bloque).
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
        if (canErr) throw new Error(`UPDATE canonical_block_id familia ${f.objectiveCode}: ${canErr.message}`);
      }
    }

    // 2e) Variaciones (workouts) por bloque.
    //   · Con muestra rica del lote → vi=1 = main rico 25m, vi=2 = main rico 50m.
    //   · Sin muestra              → vi=1 = canónico simple (relleno).
    for (let n = 1; n <= 10; n++) {
      const blockId = blockIdByLevel.get(n)!;
      const rich = f.richByLevel.get(n) ?? [];
      const base = f.byLevel[`N${n}`].base;

      interface VarRow { variationIndex: number; description: string; structure: Json }
      const varRows: VarRow[] = rich.length
        ? rich.map((r, i) => ({
            variationIndex: i + 1,
            description: r.mainSegs.map((s) => s.text).join(" · "),
            structure: r.mainStruct as unknown as Json,
          }))
        : [
            {
              variationIndex: 1,
              description: `${base}m continuo Z4`,
              structure: simpleZ4Canonical(base) as unknown as Json,
            },
          ];

      for (const v of varRows) {
        const { data: existingVar, error: varSelErr } = await supa
          .from("workouts")
          .select("id")
          .eq("block_id", blockId)
          .eq("variation_index", v.variationIndex)
          .maybeSingle();
        if (varSelErr) throw new Error(`SELECT workout N${n} vi=${v.variationIndex}: ${varSelErr.message}`);
        if (existingVar?.id) {
          stats.variationsReused += 1;
          continue;
        }
        const { error: varInsErr } = await supa.from("workouts").insert({
          block_id: blockId,
          variation_index: v.variationIndex,
          description: v.description,
          structure: v.structure,
          structure_status: "parsed",
          source: "coach_imported",
          peldano_locked: false,
        });
        if (varInsErr) throw new Error(`INSERT workout N${n} vi=${v.variationIndex}: ${varInsErr.message}`);
        stats.variationsCreated += 1;
      }
    }

    console.log(`② ${f.name}: familia ${familyId} · 10 bloques · canónico N10 #${n10BlockId}.`);
  }

  /* ── Resumen final ───────────────────────────────────────────────────────── */
  console.log("\n" + line2);
  console.log("HECHO — resumen de escritura");
  console.log(line2);
  console.log(`  · Sesiones pool:  ${stats.sessionsCreated} creadas · ${stats.sessionsReused} reutilizadas`);
  console.log(`  · Familias:       ${stats.familiesCreated} creadas · ${stats.familiesReused} reutilizadas`);
  console.log(`  · Bloques:        ${stats.blocksCreated} creados · ${stats.blocksReused} reutilizados`);
  console.log(`  · Variaciones:    ${stats.variationsCreated} creadas · ${stats.variationsReused} reutilizadas`);
  console.log(`  · Cableados warmup/cooldown aplicados: ${stats.wired}`);
  console.log(`  · Re-ejecutar este --apply es seguro: reutiliza por clave estable, no duplica.`);
  console.log(line2 + "\n");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
