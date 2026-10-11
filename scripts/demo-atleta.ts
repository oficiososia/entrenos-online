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
 *
 *   npm run demo:atleta                       # ensayo en seco
 *   npm run demo:atleta -- --apply            # crear
 *   npm run demo:atleta -- --clean            # limpiar
 *   npm run demo:atleta -- --clean --apply    # rehacer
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

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const sb = buildClient();
  const today = HOY_ARG ?? todayMadrid();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`--hoy inválido: ${today}`);

  const mode = APPLY && CLEAN ? "REHACER (--clean --apply)" : APPLY ? "APLICAR (--apply)" : CLEAN ? "LIMPIAR (--clean)" : "ENSAYO EN SECO";
  console.log("=".repeat(78));
  console.log(`demo-atleta — ${mode} — hoy=${today}${HOY_ARG ? " (forzado)" : ""}`);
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

  console.log(`\nPeriodización: "${DEMO_NAME}"  ${plan.start} → ${plan.end}  (${plan.weeks.length} semanas)`);
  console.log(`  mesociclo 0  base         ${plan.weeks[0]} → ${formatDate(addDays(parseDate(plan.weeks[3]), 6))}  (3+1, semana 4 = REC)`);
  console.log(`  mesociclo 1  específico   ${plan.weeks[4]} → ${plan.end}`);

  console.log("\nsemana       tipo   n  completed skipped planned  emparejadas");
  plan.weeks.forEach((ws, w) => {
    const its = plan.items.filter((i) => i.week === w);
    const c = (s: string) => its.filter((i) => i.status === s).length;
    const tipo = w === 3 ? "REC" : "CARGA";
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
      `futuras ${plan.items.length - past.length} planned`,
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

  if (DUMP_PATH) {
    const uniq = new Map(plan.items.map((i) => [i.workout.id, i.workout.structure]));
    writeFileSync(DUMP_PATH, JSON.stringify([...uniq].map(([id, structure]) => ({ id, structure })), null, 2));
    console.log(`\nStructures volcadas en ${DUMP_PATH} (${uniq.size}).`);
  }

  if (!APPLY) {
    console.log("\n" + "=".repeat(78));
    console.log("ENSAYO EN SECO: no se ha escrito nada.");
    console.log("Crear:   npm run demo:atleta -- --apply");
    console.log("Limpiar: npm run demo:atleta -- --clean      Rehacer: npm run demo:atleta -- --clean --apply");
    console.log("=".repeat(78));
    return;
  }

  // ── Aplicar ──────────────────────────────────────────────────────────────
  const existing = CLEAN ? { periodizationIds: [] as string[] } : tree;
  if (existing.periodizationIds.length > 0) {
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
