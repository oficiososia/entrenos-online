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

import type { Database } from "@/lib/database.types";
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

  /* ── APPLY: aquí irían los inserts (pool → blocks → family → variations → wiring). ──
   * Bloqueado a propósito hasta OK explícito del coach y verificación de nullability
   * de owner_user_id. No implementado en este commit para no arriesgar escrituras. */
  throw new Error("APPLY todavía no implementado — pendiente de OK del coach y verificación de owner_user_id nullable.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
