/**
 * demo-atleta.ts — Puebla con datos de DEMO al atleta de pruebas del dueño para
 * poder VER la app del atleta (entrenos-atleta) con un plan vivo.
 *
 * Qué crea (`--apply`), todo colgando de UNA periodización cuyo nombre empieza
 * por `[DEMO]`:
 *   - periodización desde el lunes de hace 3 semanas hasta el domingo de dentro
 *     de 5 semanas (9 microciclos semanales);
 *   - dos mesociclos (base 4 semanas con la 4ª de descarga, específico 5);
 *   - 4-6 asignaciones por semana de natación, ciclismo y carrera con workouts
 *     REALES de la biblioteca del entrenador del atleta (sus bloques + el
 *     catálogo base, que su RLS deja leer a cualquiera), con estructura válida
 *     para la app del atleta y al menos 3 con campos «nuevos» (target.metric,
 *     stroke, mode, equipment, progression, pool_length_m);
 *   - días pasados: ~75% `completed` con RPE / sensación / nota en voz del
 *     atleta, el resto `skipped` o `planned`; días de hoy en adelante: `planned`;
 *   - si un día pasado hay una actividad de Strava de la misma disciplina, se
 *     empareja con el mecanismo REAL de la app: la RPC
 *     `auto_match_activity_to_assignment` (la misma que llama el trigger de
 *     `strava_activities` y `/api/strava/repair` de la app del atleta). Con la
 *     guarda de propiedad de 20261011100500 la RPC sigue abierta a service_role,
 *     que es la clave con la que corre este script.
 *
 * Qué NO hace: no crea ni toca objetivos (`athlete_goal_events`), no borra
 * actividades de Strava, no toca nada fuera de periodizaciones `[DEMO]` de este
 * atleta.
 *
 * Modos:
 *   (por defecto)  ENSAYO EN SECO: lee la base y enseña exactamente qué crearía
 *                  y qué borraría. No escribe nada.
 *   --apply        crea la demo. Si ya hay una periodización [DEMO] del atleta,
 *                  no hace nada (no duplica): primero --clean.
 *   --clean        borra SOLO lo que cuelga de periodizaciones [DEMO] del atleta
 *                  (hijo primero) y deshace los emparejamientos de Strava.
 *   --clean --apply  rehace: limpia y vuelve a crear.
 *   --hoy=AAAA-MM-DD   ancla la ventana a otro día (por defecto, hoy en Madrid).
 *   --volcar-estructuras=<ruta.json>  escribe las `structure` elegidas en un
 *                  JSON (para validarlas contra el esquema de la app del atleta).
 *   --semana-real  la semana del lunes 2026-10-05 deja de ser inventada: es la
 *                  semana REAL que el entrenador tiene en TrainingPeaks
 *                  (`SEMANA_REAL`), toda hecha. Cada sesión busca primero su
 *                  workout en la biblioteca (`casarConBiblioteca`); si no hay
 *                  uno equivalente va «a medida» como la crea la app (texto en
 *                  `custom_description`, `assignWorkout`/add-assignment-sheet),
 *                  y la fuerza va por su camino propio (título de dosis +
 *                  `strength_session_items`, como `assignStrengthSessions`).
 *                  Sin demo, `--apply` la crea con esa semana dentro; con la
 *                  demo ya creada, `--apply` SUSTITUYE solo esa semana (borra
 *                  sus asignaciones y vuelve a escribirlas: se puede repetir).
 *
 *   npm run demo:atleta                       # ensayo en seco
 *   npm run demo:atleta -- --apply            # crear
 *   npm run demo:atleta -- --clean            # limpiar
 *   npm run demo:atleta -- --clean --apply    # rehacer
 *   npm run demo:atleta -- --semana-real              # ensayo con la semana real
 *   npm run demo:atleta -- --semana-real --apply      # crear / sustituir la semana
 *
 * Determinista: la elección de workouts y de estados sale de un PRNG sembrado
 * con el atleta y la fecha de inicio, así que el ensayo enseña lo mismo que
 * crea `--apply` el mismo día.
 */

import { writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  addDays,
  enumerateWeekStarts,
  formatDate,
  getISOWeekStart,
  parseDate,
} from "@/lib/periodization/utils";
import { isStrengthDoseTitle } from "@/lib/periodization/strength-volume";
import { buildStrengthSession } from "@/lib/strength/session-plan";
import { isValidStructure } from "@/lib/workouts/structure";

// ─── Config ─────────────────────────────────────────────────────────────────

/** Miguel Benito Castellanos — atleta de pruebas del dueño (tiene login). */
const ATHLETE_ID = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

const DEMO_PREFIX = "[DEMO]";
const DEMO_NAME = `${DEMO_PREFIX} Plan de muestra para la app del atleta`;

const APPLY = process.argv.includes("--apply");
const CLEAN = process.argv.includes("--clean");
const HOY_ARG = argValue("--hoy");
const DUMP_PATH = argValue("--volcar-estructuras");
const SEMANA_REAL_ON = process.argv.includes("--semana-real");

const WEEKS_BEFORE = 3;
const WEEKS_AFTER = 5;

function argValue(name: string): string | null {
  const a = process.argv.find((x) => x.startsWith(`${name}=`));
  return a ? a.slice(name.length + 1) : null;
}

// ─── Client ─────────────────────────────────────────────────────────────────

type Sb = SupabaseClient<Database>;

function buildClient(): Sb {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY. " +
        "Lánzalo con: npm run demo:atleta",
    );
  }
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function chunk<T>(arr: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Pagina por encima del tope de 1.000 filas de PostgREST. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const page = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < page) break;
  }
  return all;
}

/** PRNG determinista (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function todayMadrid(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
}

const DOW = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

// ─── Modelo ─────────────────────────────────────────────────────────────────

type Disc = "natacion" | "ciclismo" | "carrera";

/** Misma tabla que `auto_match_activity_to_assignment` (sport_type → disciplina). */
const SPORT_TO_DISC: Record<string, Disc> = {
  Run: "carrera",
  TrailRun: "carrera",
  VirtualRun: "carrera",
  Ride: "ciclismo",
  VirtualRide: "ciclismo",
  GravelRide: "ciclismo",
  MountainBikeRide: "ciclismo",
  EBikeRide: "ciclismo",
  EMountainBikeRide: "ciclismo",
  Swim: "natacion",
};

interface LibWorkout {
  id: number;
  description: string;
  structure: unknown;
  disc: Disc;
  zone: string;
  owner: "entrenador" | "catálogo base";
  nuevos: string[];
}

interface Slot {
  dow: number; // 0 = lunes
  disc: Disc;
  zones: string[];
  /** Preferir workouts con campos nuevos de structure. */
  preferNuevos?: boolean;
}

/**
 * Semana tipo. Las semanas quitan huecos para quedar en 4-6 sesiones
 * (WEEK_SIZES); la de descarga se queda en 4.
 */
const WEEK_TEMPLATE: Slot[] = [
  { dow: 0, disc: "natacion", zones: ["Z1", "Z2"], preferNuevos: true },
  { dow: 1, disc: "carrera", zones: ["Z4", "Z5", "Z6"] },
  { dow: 2, disc: "ciclismo", zones: ["Z6", "Z7", "Z8"], preferNuevos: true },
  { dow: 3, disc: "natacion", zones: ["Z5", "Z6", "Z7"] },
  { dow: 5, disc: "ciclismo", zones: ["Z1", "Z2", "Z3", "Z4"] },
  { dow: 6, disc: "carrera", zones: ["Z1", "Z2", "Z3"] },
];
/** Sesiones por semana (índice = semana del plan). */
const WEEK_SIZES = [6, 5, 6, 4, 6, 5, 6, 5, 6];
/** Orden en que se caen huecos cuando la semana es más corta. */
const DROP_ORDER = [3, 0, 4];

const RPE_BY_ZONE: Record<string, number> = {
  Z1: 2, Z2: 3, Z3: 5, Z4: 6, Z5: 7, Z6: 8, Z7: 8, Z8: 9,
};

type Feeling = "very_bad" | "bad" | "normal" | "good" | "very_good";

const FEEDBACK: Record<Disc, string[]> = {
  natacion: [
    "Buenas sensaciones en el agua.",
    "Hombros algo cargados al final.",
    "Me costó coger ritmo los primeros metros.",
    "Calle compartida, algún parón de más.",
    "Salidas cumplidas, la última justa.",
  ],
  ciclismo: [
    "Vatios estables toda la sesión.",
    "Se me hizo largo el final.",
    "Viento en contra a la vuelta.",
    "En rodillo, sudando a mares.",
    "Piernas frescas, podía haber apretado más.",
  ],
  carrera: [
    "Piernas pesadas al principio, luego bien.",
    "Ritmos cómodos, buen día.",
    "Las últimas series fueron duras.",
    "Calor, bajé un poco el ritmo.",
    "Muy a gusto, terreno llano.",
  ],
};
const SKIP_FEEDBACK = [
  "Trabajo hasta tarde, no llegué.",
  "Molestia en el gemelo, preferí descansar.",
  "Viaje, imposible entrenar hoy.",
];

function nuevosOf(structure: unknown): string[] {
  const found = new Set<string>();
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(visit);
      return;
    }
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    if (o.pool_length_m !== undefined) found.add("pool_length_m");
    if (o.stroke !== undefined) found.add("stroke");
    if (o.mode !== undefined) found.add("mode");
    if (o.equipment !== undefined) found.add("equipment");
    if (o.progression !== undefined) found.add("progression");
    const t = o.target as Record<string, unknown> | undefined;
    if (t && t.metric !== undefined) found.add("target.metric");
    Object.values(o).forEach(visit);
  };
  visit(structure);
  return [...found].sort();
}

// ─── Lecturas ───────────────────────────────────────────────────────────────

async function loadLibrary(sb: Sb, coachId: string): Promise<{ pool: LibWorkout[]; invalid: number }> {
  type Row = {
    id: number;
    description: string;
    structure: unknown;
    workout_blocks: {
      owner_user_id: string | null;
      disciplines: { code: string } | null;
      zones: { code: string } | null;
    } | null;
  };
  const rows = await fetchAll<Row>((from, to) =>
    sb
      .from("workouts")
      .select(
        "id, description, structure, workout_blocks!inner ( owner_user_id, disciplines ( code ), zones ( code ) )",
      )
      .not("structure", "is", null)
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
  );
  const pool: LibWorkout[] = [];
  let invalid = 0;
  for (const r of rows) {
    const b = r.workout_blocks;
    if (!b) continue;
    if (b.owner_user_id !== null && b.owner_user_id !== coachId) continue;
    const disc = b.disciplines?.code as Disc | undefined;
    if (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera") continue;
    if (!isValidStructure(r.structure)) {
      invalid++;
      continue;
    }
    pool.push({
      id: r.id,
      description: r.description,
      structure: r.structure,
      disc,
      zone: b.zones?.code ?? "?",
      owner: b.owner_user_id === null ? "catálogo base" : "entrenador",
      nuevos: nuevosOf(r.structure),
    });
  }
  return { pool, invalid };
}

interface DemoTree {
  periodizationIds: string[];
  names: string[];
  mesoIds: string[];
  microIds: string[];
  assignmentIds: string[];
}

async function loadDemoTree(sb: Sb): Promise<DemoTree> {
  const { data: pers, error } = await sb
    .from("periodizations")
    .select("id, name")
    .eq("athlete_id", ATHLETE_ID)
    .like("name", `${DEMO_PREFIX}%`);
  if (error) throw new Error(`periodizations: ${error.message}`);
  const periodizationIds = (pers ?? []).map((p) => p.id);
  const tree: DemoTree = {
    periodizationIds,
    names: (pers ?? []).map((p) => p.name),
    mesoIds: [],
    microIds: [],
    assignmentIds: [],
  };
  for (const ids of chunk(periodizationIds)) {
    const { data, error: e } = await sb.from("mesocycles").select("id").in("periodization_id", ids);
    if (e) throw new Error(`mesocycles: ${e.message}`);
    tree.mesoIds.push(...(data ?? []).map((r) => r.id));
  }
  for (const ids of chunk(tree.mesoIds)) {
    const { data, error: e } = await sb.from("microcycles").select("id").in("mesocycle_id", ids);
    if (e) throw new Error(`microcycles: ${e.message}`);
    tree.microIds.push(...(data ?? []).map((r) => r.id));
  }
  for (const ids of chunk(tree.microIds)) {
    const { data, error: e } = await sb.from("workout_assignments").select("id").in("microcycle_id", ids);
    if (e) throw new Error(`workout_assignments: ${e.message}`);
    tree.assignmentIds.push(...(data ?? []).map((r) => r.id));
  }
  return tree;
}

/** Tabla retirada por una migración: 42P01 en Postgres, PGRST205 en PostgREST. */
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

async function countIn(sb: Sb, table: string, col: string, ids: string[]): Promise<number> {
  let total = 0;
  for (const c of chunk(ids)) {
    const { count, error } = await sb
      .from(table as "periodizations")
      .select("*", { count: "exact", head: true })
      .in(col as "id", c);
    if (isMissingTable(error)) return 0;
    if (error) throw new Error(`${table}: ${error.message}`);
    total += count ?? 0;
  }
  return total;
}

// ─── Limpieza ───────────────────────────────────────────────────────────────

/**
 * Hijos a borrar, del más profundo al padre. [tabla, columna, nivel].
 * `ai_plan_proposals` no está a propósito: la demo nunca la escribe, cuelga por
 * CASCADE y su tabla se retira en el lote 5 (20261011100100) — nombrarla aquí
 * sería un consumidor más que bloquea esa migración. Una tabla que ya no exista
 * se salta (ver `isMissingTable`).
 */
const CLEAN_STEPS: Array<[string, string, keyof Omit<DemoTree, "names">]> = [
  ["strength_session_items", "assignment_id", "assignmentIds"],
  ["ai_workout_proposals", "assignment_id", "assignmentIds"],
  ["workout_assignments", "microcycle_id", "microIds"],
  ["ai_workout_proposals", "microcycle_id", "microIds"],
  ["microcycle_plan_volume", "microcycle_id", "microIds"],
  ["microcycle_tests", "microcycle_id", "microIds"],
  ["microcycle_zone_distribution", "microcycle_id", "microIds"],
  ["microcycle_zone_targets", "microcycle_id", "microIds"],
  ["microcycles", "mesocycle_id", "mesoIds"],
  ["mesocycle_discipline_intent", "mesocycle_id", "mesoIds"],
  ["mesocycles", "periodization_id", "periodizationIds"],
  ["plan_warnings", "periodization_id", "periodizationIds"],
  ["period_objectives", "plan_id", "periodizationIds"],
  ["coach_dial_overrides", "plan_id", "periodizationIds"],
  ["periodization_day_preferences", "periodization_id", "periodizationIds"],
  ["periodizations", "id", "periodizationIds"],
];

async function clean(sb: Sb, tree: DemoTree, apply: boolean): Promise<void> {
  console.log(`\n── LIMPIEZA ${apply ? "(APLICANDO)" : "(ensayo)"} ─────────────────────────────`);
  if (tree.periodizationIds.length === 0) {
    console.log("   No hay periodizaciones [DEMO] de este atleta. Nada que limpiar.");
    return;
  }
  tree.names.forEach((n, i) => console.log(`   - ${tree.periodizationIds[i]}  "${n}"`));

  // Objetivos: nunca se tocan. Si alguno apunta a la demo, el borrado lo
  // arrastraría por CASCADE — se para antes.
  const goals = await countIn(sb, "athlete_goal_events", "periodization_id", tree.periodizationIds);
  if (goals > 0) {
    throw new Error(
      `${goals} objetivo(s) de athlete_goal_events apuntan a una periodización [DEMO]; ` +
        "borrarla los arrastraría. Desvincúlalos en la app y repite.",
    );
  }

  const { data: paired, error: pe } = tree.assignmentIds.length
    ? await sb
        .from("strava_activities")
        .select("id, name, matched_assignment_id")
        .eq("athlete_id", ATHLETE_ID)
        .in("matched_assignment_id", tree.assignmentIds)
    : { data: [], error: null };
  if (pe) throw new Error(`strava_activities: ${pe.message}`);
  const messages = await countIn(sb, "coach_athlete_messages", "assignment_id", tree.assignmentIds);

  console.log(`   strava_activities emparejadas a deshacer: ${(paired ?? []).length} (no se borran)`);
  if (messages > 0) {
    console.log(`   coach_athlete_messages que citan asignaciones demo: ${messages} (no se borran; su FK pasa a NULL)`);
  }
  for (const [table, col, level] of CLEAN_STEPS) {
    const n = await countIn(sb, table, col, tree[level]);
    if (n > 0) console.log(`   ${table.padEnd(30)} ${String(n).padStart(4)}  (por ${col})`);
  }
  if (!apply) return;

  for (const ids of chunk((paired ?? []).map((p) => p.id), 200)) {
    const { error } = await sb
      .from("strava_activities")
      .update({ matched_assignment_id: null, manual_pair: false })
      .in("id", ids)
      .eq("athlete_id", ATHLETE_ID);
    if (error) throw new Error(`desemparejar: ${error.message}`);
  }
  for (const [table, col, level] of CLEAN_STEPS) {
    for (const ids of chunk(tree[level])) {
      const { error } = await sb.from(table as "periodizations").delete().in(col as "id", ids);
      if (isMissingTable(error)) break;
      if (error) throw new Error(`delete ${table}: ${error.message}`);
    }
  }
  const after = await loadDemoTree(sb);
  if (after.periodizationIds.length > 0) throw new Error("Tras limpiar quedan periodizaciones [DEMO].");
  console.log("   Limpieza hecha: 0 periodizaciones [DEMO] del atleta.");
}

// ─── Plan ───────────────────────────────────────────────────────────────────

interface PlannedAssignment {
  week: number;
  date: string;
  disc: Disc;
  workout: LibWorkout;
  status: "planned" | "completed" | "skipped";
  rpe: number | null;
  feeling: Feeling | null;
  feedback: string | null;
  activity: { id: number; name: string | null; sport: string } | null;
}

interface Activity {
  id: number;
  name: string | null;
  sport_type: string | null;
  start_date_local: string;
  matched_assignment_id: string | null;
  manual_pair: boolean;
}

function buildPlan(
  today: string,
  pool: LibWorkout[],
  activities: Activity[],
): { start: string; end: string; weeks: string[]; items: PlannedAssignment[] } {
  const startD = getISOWeekStart(addDays(parseDate(today), -7 * WEEKS_BEFORE));
  const endD = addDays(getISOWeekStart(addDays(parseDate(today), 7 * WEEKS_AFTER)), 6);
  const start = formatDate(startD);
  const end = formatDate(endD);
  const weeks = enumerateWeekStarts(startD, endD).map(formatDate);
  const rnd = mulberry32(hashString(`${ATHLETE_ID}|${start}`));
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];

  // Actividades libres (sin emparejar, no manuales) por fecha|disciplina, con la
  // misma fecha que usa la RPC: (start_date_local at time zone 'UTC')::date.
  const actByKey = new Map<string, Activity>();
  for (const a of activities) {
    const d = SPORT_TO_DISC[a.sport_type ?? ""];
    if (!d || a.manual_pair || a.matched_assignment_id) continue;
    const day = new Date(a.start_date_local).toISOString().slice(0, 10);
    const k = `${day}|${d}`;
    if (!actByKey.has(k)) actByKey.set(k, a);
  }

  const used = new Set<number>();
  const items: PlannedAssignment[] = [];
  weeks.forEach((weekStart, w) => {
    const size = WEEK_SIZES[w % WEEK_SIZES.length];
    const drop = new Set(DROP_ORDER.slice(0, WEEK_TEMPLATE.length - size));
    WEEK_TEMPLATE.forEach((slot, si) => {
      if (drop.has(si)) return;
      const date = formatDate(addDays(parseDate(weekStart), slot.dow));
      const base = pool.filter((p) => p.disc === slot.disc && slot.zones.includes(p.zone) && !used.has(p.id));
      // Variedad de zona: primero se elige la zona y luego el workout.
      const zonesAvail = slot.zones.filter((z) => base.some((p) => p.zone === z));
      if (zonesAvail.length === 0) throw new Error(`Sin workouts válidos para ${slot.disc} ${slot.zones.join("/")}`);
      let cands = base.filter((p) => p.zone === pick(zonesAvail));
      if (slot.preferNuevos && w % 2 === 0) {
        const nuevos = base.filter((p) => p.nuevos.length > 0);
        if (nuevos.length > 0) cands = nuevos;
      }
      const workout = pick(cands);
      used.add(workout.id);

      const past = date < today;
      const act = past ? actByKey.get(`${date}|${slot.disc}`) ?? null : null;
      let status: PlannedAssignment["status"] = "planned";
      const roll = rnd();
      if (past) status = act || roll < 0.75 ? "completed" : roll < 0.92 ? "skipped" : "planned";

      let rpe: number | null = null;
      let feeling: Feeling | null = null;
      let feedback: string | null = null;
      if (status === "completed") {
        const f = rnd();
        feeling = f < 0.15 ? "very_good" : f < 0.55 ? "good" : f < 0.85 ? "normal" : f < 0.97 ? "bad" : "very_bad";
        const adj = feeling === "very_good" ? -1 : feeling === "bad" ? 1 : feeling === "very_bad" ? 2 : 0;
        rpe = Math.max(1, Math.min(10, (RPE_BY_ZONE[workout.zone] ?? 5) + adj));
        feedback = rnd() < 0.7 ? pick(FEEDBACK[slot.disc]) : null;
      } else if (status === "skipped") {
        feedback = rnd() < 0.6 ? pick(SKIP_FEEDBACK) : null;
      }
      if (act) actByKey.delete(`${date}|${slot.disc}`);
      items.push({
        week: w,
        date,
        disc: slot.disc,
        workout,
        status,
        rpe,
        feeling,
        feedback,
        activity: act ? { id: act.id, name: act.name, sport: act.sport_type ?? "?" } : null,
      });
    });
  });
  return { start, end, weeks, items };
}

/** Tamaño leído de la propia structure (los `target_*` del bloque no siempre están en la misma unidad). */
function structureSize(structure: unknown): { s: number; m: number } {
  const acc = { s: 0, m: 0 };
  const walk = (steps: unknown, mult: number): void => {
    if (!Array.isArray(steps)) return;
    for (const st of steps as Array<Record<string, unknown>>) {
      if (st.type === "repeat") walk(st.children, mult * (Number(st.reps) || 1));
      else {
        if (typeof st.duration_s === "number") acc.s += st.duration_s * mult;
        if (typeof st.distance_m === "number") acc.m += st.distance_m * mult;
      }
    }
  };
  walk((structure as { steps?: unknown } | null)?.steps, 1);
  return acc;
}

function fmtWorkout(wk: LibWorkout): string {
  const z = structureSize(wk.structure);
  const parts = [z.s ? `${Math.round(z.s / 60)}'` : "", z.m ? `${z.m} m` : ""].filter(Boolean);
  const size = parts.length ? parts.join("+") : "—";
  const desc = wk.description.replace(/\s+/g, " ").slice(0, 46);
  const nuevos = wk.nuevos.length ? `  [${wk.nuevos.join(", ")}]` : "";
  return `#${wk.id} ${wk.zone} ${size.padStart(11)}  ${desc}${nuevos}`;
}

// ─── Semana real (--semana-real) ────────────────────────────────────────────

/** Lunes de la semana real; la demo tiene que cubrirla. */
const SEMANA_REAL_LUNES = "2026-10-05";

type TssKind = "TSS" | "rTSS" | "hrTSS";

/** Cifras de TrainingPeaks. Lo que no viene, no se rellena. */
interface Cifras {
  dur_s?: number;
  dist_m?: number;
  tss?: number;
  tssKind?: TssKind;
  /** Intensity Factor. */
  if_?: number;
}

interface SesionReal {
  date: string;
  /** Hora para ORDENAR los días con varias sesiones; null en los de una sola. */
  time: string | null;
  disc: Disc | "gimnasio";
  /** El título tal cual lo tiene él en TrainingPeaks. */
  title: string;
  plan: Cifras;
  done: Cifras;
  /** Qué buscar en la biblioteca. Ausente = no hay nada que buscar (natación: sesiones enteras de técnica). */
  busca?: { zones: string[]; re: RegExp; dur_s?: number };
  /** Fuerza: título de dosis en el formato de la app y qué sesión de la semana es. */
  fuerza?: {
    titulo: string;
    sessionIdx: number;
    descansoPrincipalS?: number;
    extra?: Array<{ code: string; sets: number; reps: number; rest_s: number }>;
  };
}

const h = (hh: number, mm = 0, ss = 0): number => hh * 3600 + mm * 60 + ss;

/**
 * La semana del 5 al 11 de octubre de 2026 tal cual está en TrainingPeaks
 * (dictada por el dueño). Orden del día: mañana carrera, mediodía fuerza, tarde
 * natación — la hora solo existe para ordenar.
 *
 * Dos decisiones que no son de los datos:
 *  - Donde TP da UNA sola cifra sin decir si es plan o hecho (bici del jueves,
 *    natación) se toma como HECHO; el plan solo se escribe cuando TP lo da.
 *  - Los «…» de las nataciones del miércoles, jueves y viernes son cortes del
 *    texto que llegó aquí, no de TP: se guardan así y hay que completarlos.
 */
const SEMANA_REAL: SesionReal[] = [
  {
    date: "2026-10-05", time: "07:30", disc: "carrera", title: "Rodaje 30'",
    plan: { dur_s: h(0, 30), dist_m: 6550, tss: 25, tssKind: "rTSS", if_: 0.71 },
    done: { dur_s: h(0, 30, 59), dist_m: 6330, tss: 26, tssKind: "rTSS", if_: 0.69 },
    busca: { zones: ["Z1", "Z2"], re: /continuo/i, dur_s: h(0, 30) },
  },
  {
    date: "2026-10-05", time: "14:00", disc: "gimnasio", title: "3×8 (20) ~65% 1RM · R 1'30",
    plan: { dur_s: h(0, 45), tss: 30, tssKind: "TSS" },
    done: {},
    fuerza: { titulo: "3 x 8 (20) ~65% 1RM. R:1m30", sessionIdx: 0 },
  },
  {
    date: "2026-10-05", time: "19:30", disc: "natacion",
    title: "2× [8×75/15\" 1-Z1 1-M/BZ/ESP]; 8×25/10\" 1-PN OND 1-PN PROG; 200/20\" TUBO pa",
    plan: {},
    done: { dur_s: h(0, 36, 18), dist_m: 2000, tss: 22, tssKind: "TSS", if_: 0.72 },
  },
  {
    date: "2026-10-06", time: null, disc: "ciclismo", title: "Bici 1:30",
    plan: { dur_s: h(1, 30), tss: 60, tssKind: "TSS", if_: 0.63 },
    done: { dur_s: h(1, 30), tss: 60, tssKind: "TSS", if_: 0.63 },
    busca: { zones: ["Z1", "Z2"], re: /continuo/i, dur_s: h(1, 30) },
  },
  {
    date: "2026-10-07", time: "07:30", disc: "carrera", title: "16'Z1 · 4×40\" PROG · 10×1'Z5/1'Z1 · 10'Z1",
    plan: { dur_s: h(0, 54), dist_m: 11200, tss: 45, tssKind: "rTSS", if_: 0.67 },
    done: { dur_s: h(0, 51, 52), dist_m: 11700, tss: 53, tssKind: "rTSS", if_: 0.75 },
    // El principal: en su biblioteca el bloque es la serie, y el calentamiento y
    // la vuelta a la calma los pone el bloque por defecto.
    busca: { zones: ["Z5"], re: /10\s*x\s*1\s*[’'′]\s*Z5\s*r\s*=\s*1\s*[’'′]\s*Z1/i },
  },
  {
    date: "2026-10-07", time: "19:30", disc: "natacion",
    title: "6×50/10\" PROG 1-3 (Z1-Z2); 6×100/10\" br pa tubo (25 RE…)",
    plan: {},
    done: { dur_s: h(0, 34, 51), dist_m: 2100, tss: 28, tssKind: "TSS", if_: 0.78 },
  },
  {
    date: "2026-10-08", time: "07:30", disc: "ciclismo", title: "RODILLO 4×17' fáciles",
    plan: {},
    done: { dur_s: h(1, 20), tss: 49, tssKind: "TSS", if_: 0.61 },
    busca: { zones: ["Z1", "Z2"], re: /continuo/i, dur_s: h(1, 20) },
  },
  {
    date: "2026-10-08", time: "19:30", disc: "natacion", title: "12×50/10\" 12,5 X-37,5 Z1 …",
    plan: {},
    done: { dur_s: h(0, 33, 24), dist_m: 2000, tss: 26, tssKind: "TSS" },
  },
  {
    date: "2026-10-09", time: "07:30", disc: "carrera", title: "Rodaje 30'",
    plan: { dur_s: h(0, 30), dist_m: 6550, tss: 25, tssKind: "rTSS", if_: 0.71 },
    done: { dur_s: h(0, 30, 18), dist_m: 6460, tss: 27, tssKind: "rTSS", if_: 0.7 },
    busca: { zones: ["Z1", "Z2"], re: /continuo/i, dur_s: h(0, 30) },
  },
  {
    date: "2026-10-09", time: "14:00", disc: "gimnasio", title: "3×8 (20) ~65% 1RM · R 20\"/3'00 · Dominadas",
    plan: { dur_s: h(0, 45), tss: 30, tssKind: "TSS" },
    done: {},
    fuerza: {
      titulo: "3 x 8 (20) ~65% 1RM. R:20s/3m · Dominadas",
      sessionIdx: 1,
      descansoPrincipalS: 180,
      extra: [{ code: "dominada", sets: 3, reps: 8, rest_s: 180 }],
    },
  },
  {
    date: "2026-10-09", time: "19:30", disc: "natacion",
    title: "4×150/10\" pa AL Z1; 2× [4×75/10\" 25Z1-25PN ESP-25Z1]; 4×25/10\" PROG 1-4; 2× [4×25/30\" SU…]",
    plan: {},
    done: { dur_s: h(0, 33, 58), dist_m: 2000, tss: 25, tssKind: "TSS", if_: 0.77 },
  },
  {
    date: "2026-10-10", time: null, disc: "ciclismo", title: "Cycling",
    plan: { dur_s: h(2, 15), tss: 90, tssKind: "hrTSS", if_: 0.63 },
    done: { dur_s: h(2), dist_m: 65400, tss: 100, tssKind: "hrTSS", if_: 0.67 },
    busca: { zones: ["Z1", "Z2"], re: /continuo/i, dur_s: h(2, 15) },
  },
  // Domingo 11: descanso, solo métricas — no hay fila que escribir.
];

/** Tolerancia de duración al casar con la biblioteca (±10 %). */
const TOLERANCIA_DURACION = 0.1;

interface StrengthItemRow {
  exercise_id: number;
  code: string;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
}

interface SesionResuelta {
  s: SesionReal;
  workout: LibWorkout | null;
  candidatos: number;
  custom: string | null;
  items: StrengthItemRow[];
}

/**
 * Busca el workout de la biblioteca (del entrenador + catálogo base) que case
 * con la sesión: misma disciplina, zona permitida, texto que case y, si la
 * sesión fija duración, la del workout a ±10 %. Desempate: duración más
 * cercana, zona en el orden pedido, el del entrenador antes que el base, id.
 */
function casarConBiblioteca(pool: LibWorkout[], s: SesionReal): { workout: LibWorkout | null; candidatos: number } {
  const b = s.busca;
  if (!b || s.disc === "gimnasio") return { workout: null, candidatos: 0 };
  const cands = pool
    .filter((p) => p.disc === s.disc && b.zones.includes(p.zone) && b.re.test(p.description))
    .map((p) => ({ p, dur: structureSize(p.structure).s }))
    .filter(({ dur }) => b.dur_s === undefined || Math.abs(dur - b.dur_s) <= b.dur_s * TOLERANCIA_DURACION);
  cands.sort(
    (x, y) =>
      (b.dur_s === undefined ? 0 : Math.abs(x.dur - b.dur_s) - Math.abs(y.dur - b.dur_s)) ||
      b.zones.indexOf(x.p.zone) - b.zones.indexOf(y.p.zone) ||
      (x.p.owner === y.p.owner ? 0 : x.p.owner === "entrenador" ? -1 : 1) ||
      x.p.id - y.p.id,
  );
  return { workout: cands[0]?.p ?? null, candidatos: cands.length };
}

/**
 * Ejercicios de una sesión de fuerza, por el MISMO constructor que usa
 * `assignStrengthSessions` (`buildStrengthSession`).
 *
 * Fase `mxs` y peldaño 0 a propósito: es la combinación cuyo principal sale
 * EXACTAMENTE con la dosis que él escribió (3×8 @65 %, R 1'30). La fase que el
 * motor derivaría de la demo (base, primer mesociclo → `aa`) daría 3×15 @40 %,
 * que contradice su título. Lo que su título añade y el constructor no pone
 * (el descanso de 3' y las dominadas del viernes) se aplica encima y se marca.
 */
function itemsDeFuerza(f: NonNullable<SesionReal["fuerza"]>, exIdByCode: Map<string, number>): StrengthItemRow[] {
  const base = buildStrengthSession("mxs", { stepIndex: 0, sessionIndexInWeek: f.sessionIdx });
  const out: StrengthItemRow[] = [];
  for (const it of base) {
    const id = exIdByCode.get(it.exerciseCode);
    if (id == null) throw new Error(`strength_exercises no tiene el código ${it.exerciseCode}`);
    const cambiaDescanso = it.principal && f.descansoPrincipalS !== undefined;
    out.push({
      exercise_id: id,
      code: it.exerciseCode,
      ord: it.ord,
      sets: it.sets,
      reps: it.reps,
      duration_s: it.durationS,
      pct_1rm: it.pct1rm,
      rest_s: cambiaDescanso ? f.descansoPrincipalS! : it.restS,
      principal: it.principal,
      note: cambiaDescanso ? "Descanso del título del entrenador en TrainingPeaks." : null,
    });
  }
  for (const e of f.extra ?? []) {
    if (out.some((o) => o.code === e.code)) continue;
    const id = exIdByCode.get(e.code);
    if (id == null) throw new Error(`strength_exercises no tiene el código ${e.code}`);
    out.push({
      exercise_id: id,
      code: e.code,
      ord: Math.max(0, ...out.map((o) => o.ord)) + 1,
      sets: e.sets,
      reps: e.reps,
      duration_s: null,
      pct_1rm: null,
      rest_s: e.rest_s,
      principal: false,
      note: "Del título del entrenador en TrainingPeaks.",
    });
  }
  return out;
}

const NOMBRE_DISC: Record<Disc, string> = { natacion: "Natación", ciclismo: "Bici", carrera: "Carrera" };

/**
 * Texto «a medida»: su título, precedido de la disciplina y la distancia. Una
 * asignación a medida no tiene columna de disciplina ni de distancia, y la app
 * del atleta la titula «Entreno»: si el texto no lo dice, no lo dice nadie.
 */
function textoAMedida(s: SesionReal): string {
  if (s.disc === "gimnasio") return s.title;
  const dist = s.done.dist_m ?? s.plan.dist_m;
  return `${NOMBRE_DISC[s.disc]}${dist !== undefined ? ` ${dist} m` : ""} · ${s.title}`;
}

function resolverSemanaReal(pool: LibWorkout[], exIdByCode: Map<string, number>): SesionResuelta[] {
  return SEMANA_REAL.map((s) => {
    if (s.fuerza) {
      if (!isStrengthDoseTitle(s.fuerza.titulo)) {
        throw new Error(`«${s.fuerza.titulo}» no lo reconoce la app como fuerza (isStrengthDoseTitle)`);
      }
      return { s, workout: null, candidatos: 0, custom: s.fuerza.titulo, items: itemsDeFuerza(s.fuerza, exIdByCode) };
    }
    const { workout, candidatos } = casarConBiblioteca(pool, s);
    return { s, workout, candidatos, custom: workout ? null : textoAMedida(s), items: [] };
  });
}

/** `AAAA-MM-DDTHH:MM:00±hh:mm` en hora de Madrid ese día. */
function madridIso(date: string, time: string): string {
  const tz =
    new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", timeZoneName: "shortOffset" })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
  const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(tz);
  const off = m ? `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}` : "+01:00";
  return `${date}T${time}:00${off}`;
}

function filaDeSesion(r: SesionResuelta, microcycleId: string) {
  const s = r.s;
  return {
    microcycle_id: microcycleId,
    scheduled_date: s.date,
    scheduled_time: s.time ? `${s.time}:00` : null,
    workout_id: r.workout?.id ?? null,
    custom_description: r.custom,
    status: "completed",
    // Hecho = status + completed_at, juntos. Sin hora, el mediodía (no cambia de día en ninguna zona).
    completed_at: madridIso(s.date, s.time ?? "12:00"),
    actual_tss: s.done.tss ?? null,
    planned_tss: s.plan.tss ?? null,
    planned_duration_s: s.plan.dur_s ?? null,
    // Autoría directa del entrenador, como `assignWorkout`.
    is_manual_override: true,
  };
}

const fmtHms = (s: number): string =>
  `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const fmtNum = (n: number, d: number): string => n.toFixed(d).replace(".", ",");

function fmtCifras(c: Cifras): string {
  const p: string[] = [];
  if (c.dur_s !== undefined) p.push(fmtHms(c.dur_s));
  if (c.dist_m !== undefined) p.push(c.dist_m >= 5000 ? `${fmtNum(c.dist_m / 1000, 2)} km` : `${c.dist_m} m`);
  if (c.tss !== undefined) p.push(`${c.tss} ${c.tssKind ?? "TSS"}`);
  if (c.if_ !== undefined) p.push(`IF ${fmtNum(c.if_, 2)}`);
  return p.length ? p.join(" · ") : "—";
}

/** Qué de las cifras de TP NO tiene dónde guardarse en `workout_assignments`. */
function sinColumna(c: Cifras, lado: "plan" | "hecho"): string[] {
  const out: string[] = [];
  if (lado === "hecho" && c.dur_s !== undefined) out.push("duración");
  if (c.dist_m !== undefined) out.push("distancia");
  if (c.if_ !== undefined) out.push("IF");
  if (c.tssKind && c.tssKind !== "TSS" && c.tss !== undefined) out.push(`tipo ${c.tssKind}`);
  return out;
}

function imprimirSemanaReal(res: SesionResuelta[]): void {
  console.log(`\n── SEMANA REAL ${SEMANA_REAL_LUNES} → ${formatDate(addDays(parseDate(SEMANA_REAL_LUNES), 6))} (TrainingPeaks) ──────────`);
  const porDia = new Map<string, SesionResuelta[]>();
  for (const r of res) porDia.set(r.s.date, [...(porDia.get(r.s.date) ?? []), r]);
  for (let d = 0; d < 7; d++) {
    const date = formatDate(addDays(parseDate(SEMANA_REAL_LUNES), d));
    const del = (porDia.get(date) ?? []).sort((a, b) => (a.s.time ?? "").localeCompare(b.s.time ?? ""));
    if (del.length === 0) {
      console.log(`\n${date} ${DOW[d]}  descanso — sin fila (las métricas del día no tienen tabla)`);
      continue;
    }
    del.forEach((r, i) => {
      const s = r.s;
      const fila = filaDeSesion(r, "<microciclo>");
      console.log(`\n${date} ${DOW[d]} ${i + 1}/${del.length} ${(s.time ?? "--:--")} ${s.disc.padEnd(9)} «${s.title}»`);
      const planCols = [
        fila.planned_duration_s !== null ? `planned_duration_s=${fila.planned_duration_s}` : "",
        fila.planned_tss !== null ? `planned_tss=${fila.planned_tss}` : "",
      ].filter(Boolean);
      const planFuera = sinColumna(s.plan, "plan");
      console.log(
        `     plan   ${fmtCifras(s.plan).padEnd(42)} → ${planCols.join(", ") || "nada"}${planFuera.length ? `  (sin columna: ${planFuera.join(", ")})` : ""}`,
      );
      const doneFuera = sinColumna(s.done, "hecho");
      console.log(
        `     hecho  ${fmtCifras(s.done).padEnd(42)} → completed, completed_at=${fila.completed_at}` +
          `${fila.actual_tss !== null ? `, actual_tss=${fila.actual_tss}` : ""}${doneFuera.length ? `  (sin columna: ${doneFuera.join(", ")})` : ""}`,
      );
      if (r.workout) {
        console.log(`     BIBLIOTECA (${r.workout.owner}; ${r.candidatos} candidato(s)): ${fmtWorkout(r.workout)}`);
      } else if (s.fuerza) {
        console.log(`     FUERZA: custom_description «${r.custom}» + ${r.items.length} ejercicios en strength_session_items`);
        for (const it of r.items) {
          const dosis = it.reps !== null ? `${it.sets}×${it.reps}` : `${it.sets}×${it.duration_s}"`;
          console.log(
            `        ${it.ord}. ${it.code.padEnd(22)} ${dosis.padEnd(6)} ${it.pct_1rm !== null ? `@${it.pct_1rm}%` : "    "} R ${it.rest_s}s${it.principal ? "  PRINCIPAL" : ""}${it.note ? `  — ${it.note}` : ""}`,
          );
        }
      } else {
        console.log(
          `     A MEDIDA (custom_description, sin workout${s.busca ? "; nada de la biblioteca casa" : "; su biblioteca no tiene sesiones de técnica de nado enteras"}): «${r.custom}»`,
        );
        console.log(`        ✗ la app no sabrá que es ${s.disc}: una asignación a medida no tiene disciplina`);
      }
    });
  }
  const casadas = res.filter((r) => r.workout).length;
  const fuerza = res.filter((r) => r.s.fuerza).length;
  console.log(
    `\nSemana real: ${res.length} sesiones, todas completed — ${casadas} con workout de la biblioteca, ` +
      `${fuerza} de fuerza, ${res.length - casadas - fuerza} a medida.`,
  );
}

async function insertarSemanaReal(sb: Sb, microcycleId: string, res: SesionResuelta[]): Promise<void> {
  const clave = (date: string, time: string | null) => `${date}|${time ? time.slice(0, 5) : ""}`;
  const claves = new Set(res.map((r) => clave(r.s.date, r.s.time)));
  if (claves.size !== res.length) throw new Error("Dos sesiones reales con el mismo día y hora: no se pueden correlacionar.");
  const { data: created, error } = await sb
    .from("workout_assignments")
    .insert(res.map((r) => filaDeSesion(r, microcycleId)))
    .select("id, scheduled_date, scheduled_time");
  if (error || !created) throw new Error(`insert semana real: ${error?.message}`);
  const idByClave = new Map(created.map((c) => [clave(c.scheduled_date, c.scheduled_time), c.id]));
  const items = res.flatMap((r) =>
    r.items.map((it) => ({
      assignment_id: idByClave.get(clave(r.s.date, r.s.time))!,
      exercise_id: it.exercise_id,
      ord: it.ord,
      sets: it.sets,
      reps: it.reps,
      duration_s: it.duration_s,
      pct_1rm: it.pct_1rm,
      rest_s: it.rest_s,
      principal: it.principal,
      note: it.note,
    })),
  );
  if (items.some((i) => !i.assignment_id)) throw new Error("Una sesión de fuerza no volvió del insert.");
  if (items.length > 0) {
    const { error: iErr } = await sb.from("strength_session_items").insert(items);
    if (iErr) throw new Error(`insert strength_session_items: ${iErr.message}`);
  }
  console.log(`   semana real: ${created.length} asignaciones completed, ${items.length} ejercicios de fuerza`);
}

/** Microciclo de la semana real dentro de la demo ya creada, con lo que tiene colgado. */
async function semanaRealEnDemo(
  sb: Sb,
  tree: DemoTree,
): Promise<{ microId: string; assignmentIds: string[]; paired: number[] }> {
  let microId: string | null = null;
  for (const ids of chunk(tree.microIds)) {
    const { data, error } = await sb.from("microcycles").select("id").in("id", ids).eq("week_start", SEMANA_REAL_LUNES);
    if (error) throw new Error(`microcycles: ${error.message}`);
    microId = microId ?? data?.[0]?.id ?? null;
  }
  if (!microId) {
    throw new Error(
      `La demo existente no tiene la semana del ${SEMANA_REAL_LUNES}. Rehazla con --clean --apply --semana-real.`,
    );
  }
  const { data: as, error: aErr } = await sb.from("workout_assignments").select("id").eq("microcycle_id", microId);
  if (aErr) throw new Error(`workout_assignments: ${aErr.message}`);
  const assignmentIds = (as ?? []).map((a) => a.id);
  const { data: acts, error: sErr } = assignmentIds.length
    ? await sb.from("strava_activities").select("id").eq("athlete_id", ATHLETE_ID).in("matched_assignment_id", assignmentIds)
    : { data: [], error: null };
  if (sErr) throw new Error(`strava_activities: ${sErr.message}`);
  return { microId, assignmentIds, paired: (acts ?? []).map((a) => a.id) };
}

/** Sustituye la semana real en una demo ya creada: desempareja, borra lo de esa semana y escribe la real. */
async function sustituirSemanaReal(sb: Sb, tree: DemoTree, res: SesionResuelta[]): Promise<void> {
  const w = await semanaRealEnDemo(sb, tree);
  console.log(
    `\nSUSTITUYENDO la semana ${SEMANA_REAL_LUNES} de la demo: ${w.assignmentIds.length} asignaciones fuera, ` +
      `${w.paired.length} actividades de Strava desemparejadas (no se borran)…`,
  );
  if (w.paired.length > 0) {
    const { error } = await sb
      .from("strava_activities")
      .update({ matched_assignment_id: null, manual_pair: false })
      .in("id", w.paired)
      .eq("athlete_id", ATHLETE_ID);
    if (error) throw new Error(`desemparejar: ${error.message}`);
  }
  if (w.assignmentIds.length > 0) {
    const { error: iErr } = await sb.from("strength_session_items").delete().in("assignment_id", w.assignmentIds);
    if (iErr && !isMissingTable(iErr)) throw new Error(`delete strength_session_items: ${iErr.message}`);
    const { error: aErr } = await sb.from("workout_assignments").delete().in("id", w.assignmentIds);
    if (aErr) throw new Error(`delete workout_assignments: ${aErr.message}`);
  }
  await insertarSemanaReal(sb, w.microId, res);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const sb = buildClient();
  const today = HOY_ARG ?? todayMadrid();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`--hoy inválido: ${today}`);

  const mode = APPLY && CLEAN ? "REHACER (--clean --apply)" : APPLY ? "APLICAR (--apply)" : CLEAN ? "LIMPIAR (--clean)" : "ENSAYO EN SECO";
  console.log("=".repeat(78));
  console.log(
    `demo-atleta — ${mode}${SEMANA_REAL_ON ? ` + SEMANA REAL ${SEMANA_REAL_LUNES}` : ""} — hoy=${today}${HOY_ARG ? " (forzado)" : ""}`,
  );
  console.log("=".repeat(78));

  const { data: athlete, error: aErr } = await sb
    .from("athletes")
    .select("id, coach_id, user_id")
    .eq("id", ATHLETE_ID)
    .maybeSingle();
  if (aErr) throw new Error(`athletes: ${aErr.message}`);
  if (!athlete) throw new Error(`No existe el atleta ${ATHLETE_ID}`);
  console.log(`Atleta ${athlete.id}  entrenador=${athlete.coach_id}  login=${athlete.user_id ? "sí" : "NO"}`);

  const tree = await loadDemoTree(sb);
  console.log(
    `Demo existente: ${tree.periodizationIds.length} periodización(es) [DEMO], ` +
      `${tree.mesoIds.length} mesociclos, ${tree.microIds.length} microciclos, ${tree.assignmentIds.length} asignaciones`,
  );

  if (CLEAN || (!APPLY && tree.periodizationIds.length > 0)) {
    await clean(sb, tree, CLEAN && (APPLY || CLEAN));
  }
  if (CLEAN && !APPLY) {
    console.log("\nHecho.");
    return;
  }

  // ── Construir el plan ────────────────────────────────────────────────────
  const { pool, invalid } = await loadLibrary(sb, athlete.coach_id);
  const byDisc = (d: Disc) => pool.filter((p) => p.disc === d).length;
  console.log(
    `\nBiblioteca utilizable (entrenador + catálogo base, structure válida): ${pool.length} ` +
      `(natación ${byDisc("natacion")}, ciclismo ${byDisc("ciclismo")}, carrera ${byDisc("carrera")}); ` +
      `descartadas por structure inválida: ${invalid}`,
  );

  const tentativeStart = formatDate(getISOWeekStart(addDays(parseDate(today), -7 * WEEKS_BEFORE)));
  const activities = await fetchAll<Activity>((from, to) =>
    sb
      .from("strava_activities")
      .select("id, name, sport_type, start_date_local, matched_assignment_id, manual_pair")
      .eq("athlete_id", ATHLETE_ID)
      .gte("start_date_local", `${tentativeStart}T00:00:00Z`)
      .lt("start_date_local", `${today}T00:00:00Z`)
      .order("start_date_local", { ascending: true })
      .range(from, to),
  );
  const plan = buildPlan(today, pool, activities);
  console.log(`Actividades de Strava del atleta en la ventana pasada (${plan.start} → ayer): ${activities.length}`);

  // ── Semana real: sustituye a la inventada de esa semana ──────────────────
  // Se genera la demo entera y DESPUÉS se quita la semana: así el resto de la
  // demo sale idéntico con o sin el flag (el PRNG consume lo mismo).
  let semanaReal: SesionResuelta[] | null = null;
  const semanaRealIdx = plan.weeks.indexOf(SEMANA_REAL_LUNES);
  if (SEMANA_REAL_ON) {
    if (semanaRealIdx < 0) {
      throw new Error(
        `La ventana de la demo (${plan.start} → ${plan.end}) no cubre la semana del ${SEMANA_REAL_LUNES}. Ajusta --hoy.`,
      );
    }
    plan.items = plan.items.filter((i) => i.week !== semanaRealIdx);
    const { data: exRows, error: exErr } = await sb.from("strength_exercises").select("id, code");
    if (exErr) throw new Error(`strength_exercises: ${exErr.message}`);
    semanaReal = resolverSemanaReal(pool, new Map((exRows ?? []).map((e) => [e.code, e.id])));
    const finSemana = formatDate(addDays(parseDate(SEMANA_REAL_LUNES), 7));
    const enSemana = activities.filter((a) => {
      const d = new Date(a.start_date_local).toISOString().slice(0, 10);
      return d >= SEMANA_REAL_LUNES && d < finSemana;
    });
    if (enSemana.length > 0) {
      console.log(
        `Strava en la semana real: ${enSemana.length} actividad(es) — NO se emparejan (el hecho y el TSS los da TP): ` +
          enSemana.map((a) => `#${a.id} ${a.sport_type}`).join(", "),
      );
    }
  }

  console.log(`\nPeriodización: "${DEMO_NAME}"  ${plan.start} → ${plan.end}  (${plan.weeks.length} semanas)`);
  console.log(`  mesociclo 0  base         ${plan.weeks[0]} → ${formatDate(addDays(parseDate(plan.weeks[3]), 6))}  (3+1, semana 4 = REC)`);
  console.log(`  mesociclo 1  específico   ${plan.weeks[4]} → ${plan.end}`);

  console.log("\nsemana       tipo   n  completed skipped planned  emparejadas");
  plan.weeks.forEach((ws, w) => {
    const its = plan.items.filter((i) => i.week === w);
    const c = (s: string) => its.filter((i) => i.status === s).length;
    const tipo = w === 3 ? "REC" : "CARGA";
    if (semanaReal && w === semanaRealIdx) {
      const n = semanaReal.length;
      console.log(
        `${ws}  ${tipo.padEnd(5)} ${String(n).padStart(2)}  ${String(n).padStart(9)} ${"0".padStart(7)} ${"0".padStart(7)}  ${"0".padStart(11)}   ← SEMANA REAL (TrainingPeaks)`,
      );
      return;
    }
    console.log(
      `${ws}  ${tipo.padEnd(5)} ${String(its.length).padStart(2)}  ${String(c("completed")).padStart(9)} ${String(c("skipped")).padStart(7)} ${String(c("planned")).padStart(7)}  ${String(its.filter((i) => i.activity).length).padStart(11)}`,
    );
  });
  const past = plan.items.filter((i) => i.date < today);
  const pastDone = past.filter((i) => i.status === "completed").length;
  console.log(
    `TOTAL ${plan.items.length} asignaciones; días pasados ${past.length}: ${pastDone} completed ` +
      `(${past.length ? Math.round((100 * pastDone) / past.length) : 0}%), ` +
      `${past.filter((i) => i.status === "skipped").length} skipped, ${past.filter((i) => i.status === "planned").length} planned; ` +
      `futuras ${plan.items.length - past.length} planned` +
      (semanaReal ? `; más ${semanaReal.length} de la semana real, todas completed` : ""),
  );

  console.log("\nDetalle:");
  for (const i of plan.items) {
    const extra =
      i.status === "completed"
        ? `  RPE ${i.rpe} ${i.feeling}${i.feedback ? ` «${i.feedback}»` : ""}`
        : i.feedback
          ? `  «${i.feedback}»`
          : "";
    const act = i.activity ? `  ↔ Strava #${i.activity.id} ${i.activity.sport}` : "";
    console.log(
      `  ${i.date} ${DOW[(parseDate(i.date).getUTCDay() + 6) % 7]} ${i.disc.padEnd(8)} ${i.status.padEnd(9)} ${fmtWorkout(i.workout)}${extra}${act}`,
    );
  }

  const nuevosItems = plan.items.filter((i) => i.workout.nuevos.length > 0);
  const zonesUsed = [...new Set(plan.items.map((i) => `${i.disc}:${i.workout.zone}`))].sort();
  const owners = {
    entrenador: plan.items.filter((i) => i.workout.owner === "entrenador").length,
    base: plan.items.filter((i) => i.workout.owner === "catálogo base").length,
  };
  console.log(`\nWorkouts distintos: ${new Set(plan.items.map((i) => i.workout.id)).size}  (del entrenador ${owners.entrenador}, catálogo base ${owners.base})`);
  console.log(`Zonas usadas: ${zonesUsed.join(" ")}`);
  console.log(`Con campos nuevos de structure: ${nuevosItems.length}`);
  for (const i of nuevosItems) console.log(`   #${i.workout.id} ${i.disc} → ${i.workout.nuevos.join(", ")}`);
  if (nuevosItems.length < 3) throw new Error("Menos de 3 asignaciones con campos nuevos de structure.");
  const invalidChosen = plan.items.filter((i) => !isValidStructure(i.workout.structure));
  console.log(`isValidStructure (esquema de lib/workouts/structure.ts) sobre las elegidas: ${plan.items.length - invalidChosen.length}/${plan.items.length} válidas`);
  if (invalidChosen.length > 0) throw new Error("Hay structure inválidas entre las elegidas.");
  const emparejadas = plan.items.filter((i) => i.activity);
  console.log(`Emparejamientos Strava previstos: ${emparejadas.length}`);
  for (const i of emparejadas) console.log(`   ${i.date} ${i.disc} ↔ #${i.activity!.id} «${i.activity!.name ?? ""}»`);

  if (semanaReal) {
    imprimirSemanaReal(semanaReal);
    const invalidas = semanaReal.filter((r) => r.workout && !isValidStructure(r.workout.structure));
    if (invalidas.length > 0) throw new Error("Hay structure inválidas en la semana real.");
    if (!CLEAN && tree.periodizationIds.length > 0) {
      const w = await semanaRealEnDemo(sb, tree);
      console.log(
        `\nLa demo YA existe: --apply SUSTITUIRÍA solo esta semana — borraría sus ${w.assignmentIds.length} asignaciones ` +
          `(y sus ejercicios de fuerza), desemparejaría ${w.paired.length} actividad(es) de Strava y escribiría las ${semanaReal.length} reales.`,
      );
    }
  }

  if (DUMP_PATH) {
    const uniq = new Map(plan.items.map((i) => [i.workout.id, i.workout.structure]));
    for (const r of semanaReal ?? []) if (r.workout) uniq.set(r.workout.id, r.workout.structure);
    writeFileSync(DUMP_PATH, JSON.stringify([...uniq].map(([id, structure]) => ({ id, structure })), null, 2));
    console.log(`\nStructures volcadas en ${DUMP_PATH} (${uniq.size}).`);
  }

  if (!APPLY) {
    console.log("\n" + "=".repeat(78));
    console.log("ENSAYO EN SECO: no se ha escrito nada.");
    console.log(`Crear:   npm run demo:atleta -- ${SEMANA_REAL_ON ? "--semana-real " : ""}--apply`);
    console.log("Limpiar: npm run demo:atleta -- --clean      Rehacer: npm run demo:atleta -- --clean --apply");
    console.log("=".repeat(78));
    return;
  }

  // ── Aplicar ──────────────────────────────────────────────────────────────
  const existing = CLEAN ? { periodizationIds: [] as string[] } : tree;
  if (existing.periodizationIds.length > 0) {
    if (semanaReal) {
      await sustituirSemanaReal(sb, tree, semanaReal);
      console.log("\nHecho. Entra en la app del atleta con su login para verlo.");
      return;
    }
    console.log("\nYa hay una periodización [DEMO] para este atleta: no se duplica. Usa --clean --apply para rehacerla.");
    return;
  }

  const { data: phases, error: phErr } = await sb.from("training_phases").select("id, code");
  if (phErr) throw new Error(`training_phases: ${phErr.message}`);
  const phaseId = (code: string): number => {
    const p = (phases ?? []).find((x) => x.code === code);
    if (!p) throw new Error(`Fase ${code} no existe en training_phases`);
    return p.id;
  };

  console.log("\nAPLICANDO…");
  const { data: per, error: perErr } = await sb
    .from("periodizations")
    .insert({
      athlete_id: ATHLETE_ID,
      name: DEMO_NAME,
      start_date: plan.start,
      end_date: plan.end,
      notes: "Datos de demostración creados por scripts/demo-atleta.ts. Se borran con `npm run demo:atleta -- --clean`.",
    })
    .select("id")
    .single();
  if (perErr || !per) throw new Error(`insert periodizations: ${perErr?.message}`);

  try {
    const mesoEnd0 = formatDate(addDays(parseDate(plan.weeks[3]), 6));
    const { data: mesos, error: mErr } = await sb
      .from("mesocycles")
      .insert([
        {
          periodization_id: per.id,
          phase_id: phaseId("base"),
          start_date: plan.start,
          end_date: mesoEnd0,
          order_index: 0,
          loading_pattern: "3+1",
          coach_block_mode: "base",
        },
        {
          periodization_id: per.id,
          phase_id: phaseId("especifico"),
          start_date: plan.weeks[4],
          end_date: plan.end,
          order_index: 1,
          coach_block_mode: "calidad",
        },
      ])
      .select("id, order_index");
    if (mErr || !mesos) throw new Error(`insert mesocycles: ${mErr?.message}`);
    const mesoByIdx = new Map(mesos.map((m) => [m.order_index, m.id]));

    const microRows = plan.weeks.map((ws, w) => ({
      mesocycle_id: mesoByIdx.get(w < 4 ? 0 : 1)!,
      week_start: ws,
      microcycle_type: w === 3 ? "REC" : "CARGA",
      intensity_target: w === 3 ? "recup" : w % 2 === 0 ? "alta" : "media",
    }));
    const { data: micros, error: miErr } = await sb.from("microcycles").insert(microRows).select("id, week_start");
    if (miErr || !micros) throw new Error(`insert microcycles: ${miErr?.message}`);
    const microByWeek = new Map(micros.map((m) => [m.week_start, m.id]));

    const rows = plan.items.map((i) => ({
      microcycle_id: microByWeek.get(plan.weeks[i.week])!,
      scheduled_date: i.date,
      workout_id: i.workout.id,
      status: i.status,
      athlete_rpe: i.rpe,
      athlete_feeling: i.feeling,
      athlete_feedback: i.feedback,
      // Autoría directa, como `assignWorkout` del calendario del entrenador.
      is_manual_override: true,
    }));
    const { data: created, error: waErr } = await sb
      .from("workout_assignments")
      .insert(rows)
      .select("id, scheduled_date, workout_id");
    if (waErr || !created) throw new Error(`insert workout_assignments: ${waErr?.message}`);
    console.log(`   periodización ${per.id}: 2 mesociclos, ${micros.length} microciclos, ${created.length} asignaciones`);
    if (semanaReal) await insertarSemanaReal(sb, microByWeek.get(SEMANA_REAL_LUNES)!, semanaReal);

    // Emparejar con el mecanismo real (la RPC del trigger), solo actividades libres.
    let ok = 0;
    for (const i of emparejadas) {
      const { error } = await sb.rpc("auto_match_activity_to_assignment", { p_activity_id: i.activity!.id });
      if (error) {
        console.warn(`   emparejar #${i.activity!.id}: ${error.message}`);
        continue;
      }
      const expected = created.find((c) => c.scheduled_date === i.date && c.workout_id === i.workout.id);
      const { data: back } = await sb
        .from("strava_activities")
        .select("matched_assignment_id")
        .eq("id", i.activity!.id)
        .maybeSingle();
      if (back?.matched_assignment_id && back.matched_assignment_id === expected?.id) ok++;
      else console.warn(`   #${i.activity!.id} quedó emparejada a ${back?.matched_assignment_id ?? "nada"} (esperada ${expected?.id})`);
    }
    console.log(`   emparejamientos Strava: ${ok}/${emparejadas.length}`);
  } catch (e) {
    console.error("   Fallo a mitad: se retira la periodización recién creada (CASCADE).");
    await sb.from("periodizations").delete().eq("id", per.id);
    throw e;
  }
  console.log("\nHecho. Entra en la app del atleta con su login para verlo.");
}

main().catch((e) => {
  console.error("\nFATAL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
