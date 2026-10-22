/**
 * demo-grupo.ts — Da de alta en un grupo REAL del entrenador (por defecto
 * «Adarraga») cinco atletas de prueba con casuísticas distintas, para que él
 * pruebe la planificación de grupo con algo más que un miembro.
 *
 * Lo llama el dueño a mano con `npm run demo:grupo`. Nada de la app lo importa.
 *
 * Todo se escribe con el MODELO REAL de la app y, donde existe, con su propia
 * función de `lib/`:
 *   - `athletes` con la misma fila que arma `crearAtleta`
 *     (`lib/athletes/alta.ts`, que usa `createAthlete`), validada con su esquema
 *     (`athleteCreateSchema`) y su banda ATP (`validateAtpVolumeBand`);
 *     `is_test = true`, apellido con « (prueba)», sin `user_id` ni email;
 *   - `athlete_discipline_levels` (N1-N10 por disciplina, la única fuente del
 *     nivel: `lib/athletes/niveles-por-disciplina.ts`);
 *   - `athlete_thresholds` + su espejo en `athlete_physiology` con
 *     `buildPhysiologyMirror` (`lib/athletes/threshold-sync.ts`), como hace
 *     `upsertAthleteThreshold`. El umbral sale del ANCLA DEL NIVEL
 *     (`level_thresholds.z4_*`, leída de la base) con un ajuste personal
 *     pequeño, así que es coherente con su nivel por construcción;
 *   - la pertenencia al grupo con `moverAtletas` y las excepciones con
 *     `fijarExcepcion` (`lib/grupos/grupos-escritura.ts`);
 *   - la lesión con `crearLesion` (`lib/athletes/lesiones/lesiones-escritura.ts`,
 *     el MISMO camino que la ficha: la lesión con UNA etapa aguda y sus
 *     restricciones, compiladas con `compileRestrictions` y comprobadas además
 *     contra la función real de la base, `fn_injury_restrictions_valid`, la del
 *     CHECK de `injury_stages.restrictions`);
 *   - el calendario de carreras con el importador de la app
 *     (`lib/carreras/importar.ts` + `importarCarreras`).
 *
 * Los cinco:
 *   1. Ana   — veterana, N8 en todo, 12 h, 6 días. Hereda todo del grupo.
 *   2. Luis  — principiante, N3 en todo, 6 h, L-X-V-S. Hereda todo (sirve para
 *              ver los huecos del grupo en los días que él no tiene).
 *   3. Carla — vuelve de lesión: rodilla ACTIVA desde hace 6 semanas con
 *              carrera topada a Z2 y a 40 min; carrera N3, bici y nado N6; 7 h
 *              y 5 días con excepción `dias_horas_propios`.
 *   4. Javi  — N6 en todo, 9 h. Su A propia es el Campeonato de España de
 *              Duatlón (Avilés): ver `objetivoPropio`.
 *   5. Marta — nadadora: nado N9, bici N5, carrera N4; limitador declarado en
 *              carrera; 10 h. Hereda todo.
 *
 * LA A DE JAVI: la liga del grupo MÁS su campeonato (lib/carreras/: las del
 * grupo ∪ las suyas). Con `--apuntar-subgrupos` se le apunta a ella, si está
 * en el bloque «subgrupos» del calendario; si no, el ensayo la enseña y no se
 * escribe.
 *
 * Las carreras del GRUPO no se inventan: son el calendario real que pasa el
 * entrenador en un JSON (`--carreras-grupo=<ruta.json>`), una lista o un
 * objeto `{ "grupo": [...], "subgrupos": [...] }` (las claves con `_` se
 * ignoran). Cada entrada:
 *
 *   { "nombre": "…", "fecha": "AAAA-MM-DD", "fin": "AAAA-MM-DD", "lugar": "…",
 *     "prioridad": "A|B|C", "deporte": "triatlon|duatlon|…", "distancia":
 *     "sprint|olimpico|supersprint|…", "por_equipos": true, "categorias": [...],
 *     "notas": "…", "fuente": "https://…" }
 *
 * Las palabras del calendario («duatlón», «olímpico», «supersprint») se
 * traducen con el importador de la app (`lib/carreras/importar.ts`): cada
 * carrera con sus campos propios (lugar, fin, distancia oficial, por equipos,
 * categorías, fuente), las del bloque «grupo» apuntadas al grupo y las de
 * «subgrupos» en el calendario; con `--apuntar-subgrupos`, Javi apuntado a su
 * campeonato (la liga del grupo ∪ su A: lo resuelve
 * `lib/carreras/carreras-efectivas.ts`). Una sola entrada inválida para el
 * `--apply` entero (no se escribe medio calendario); las que ya están en el
 * calendario (mismo nombre y fecha) no se duplican. Llevan
 * `carreras.alta_detalle = ALTA_DETALLE`.
 *
 * Modos:
 *   (por defecto)   ENSAYO EN SECO: lee la base, valida y enseña exactamente
 *                   qué crearía y qué borraría. No escribe nada.
 *   --apply         crea. Idempotente: un atleta que ya existe (mismo nombre y
 *                   apellido «(prueba)» en ese entrenador) no se duplica.
 *   --clean         borra SOLO esos cinco (apellido «(prueba)» + `is_test` +
 *                   sin `user_id` + uno de los cinco nombres), hijos primero.
 *                   Lo que el entrenador les haya creado al probar (planes,
 *                   mensajes…) se va con ellos por CASCADE: el ensayo lo cuenta.
 *                   Las carreras del grupo NO se borran: son su calendario real.
 *   --clean --borrar-carreras-grupo   además borra las carreras del
 *                   calendario que dio de alta este script (`ALTA_DETALLE`) y
 *                   las participaciones del grupo que llevan `MARCA_CARRERA`
 *                   en `notes` (las que daba de alta antes del calendario).
 *   --clean --apply rehace los cinco.
 *   --apuntar-subgrupos  además de dar de alta los campeonatos del
 *                   bloque «subgrupos» en el calendario, apunta a ellos a
 *                   quien los tiene como objetivo propio (Javi → Cto. España
 *                   de Duatlón, Avilés) con prioridad A.
 *   --hoy=AAAA-MM-DD  ancla las fechas relativas (inicio de la lesión).
 *   --grupo=<uuid>  otro grupo (por defecto, Adarraga).
 *
 * Nunca toca al atleta de pruebas con login (Miguel, `MIGUEL_ID`) ni al grupo
 * en sí (ni su nombre, ni lo que decide, ni su plan).
 *
 *   npm run demo:grupo                                             # ensayo
 *   npm run demo:grupo -- --carreras-grupo=calendario.json         # ensayo con carreras
 *   npm run demo:grupo -- --apply --carreras-grupo=calendario.json # crear
 *   npm run demo:grupo -- --clean                                  # borrar los cinco
 */

import { readFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { athleteCreateSchema, athleteThresholdSchema, firstZodMessage, validateAtpVolumeBand } from "@/lib/schemas";
import {
  BODY_ZONES,
  INJURY_SEVERITIES,
  INJURY_SIDES,
  INJURY_STATUSES,
  compileRestrictions,
  restrictionLabel,
  type BodyZone,
  type InjurySeverity,
  type InjurySide,
} from "@/lib/athletes/injuries";
import { buildPhysiologyMirror, type ThresholdDisciplineCode } from "@/lib/athletes/threshold-sync";
import { fijarExcepcion, moverAtletas } from "@/lib/grupos/grupos-escritura";
import { apuntar, importarCarreras } from "@/lib/carreras/carreras-escritura";
import { claveDeCarrera, leerListaDeCarreras, type ListaLeida } from "@/lib/carreras/importar";
import type { CampoDeExcepcion } from "@/lib/grupos/grupos";
import { addDays, formatDate, parseDate } from "@/lib/periodization/utils";
import { etapaDesdeEstado } from "@/lib/athletes/lesiones/etapas";
import { crearLesion, type LesionAGuardar } from "@/lib/athletes/lesiones/lesiones-escritura";

// ─── Config ─────────────────────────────────────────────────────────────────

/** Grupo «Adarraga» del entrenador. */
const GRUPO_POR_DEFECTO = "660892d4-16d1-48dd-af1a-000258b2b284";

/** Miguel Benito — atleta de pruebas con login. Este script no lo toca jamás. */
const MIGUEL_ID = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

const SUFIJO = " (prueba)";

/** Última línea de `notes` de las carreras del grupo que daba de alta este script antes del calendario. */
const MARCA_CARRERA = "alta: scripts/demo-grupo.ts";

const APPLY = process.argv.includes("--apply");
const CLEAN = process.argv.includes("--clean");
const BORRAR_CARRERAS = process.argv.includes("--borrar-carreras-grupo");
const APUNTAR_SUBGRUPOS = process.argv.includes("--apuntar-subgrupos");
/** `carreras.alta_detalle` de las carreras que da de alta este script. */
const ALTA_DETALLE = "scripts/demo-grupo.ts";
const CARRERAS_PATH = argValue("--carreras-grupo");
const HOY_ARG = argValue("--hoy");
const GRUPO_ID = argValue("--grupo") ?? GRUPO_POR_DEFECTO;

function argValue(name: string): string | null {
  const a = process.argv.find((x) => x.startsWith(`${name}=`));
  return a ? a.slice(name.length + 1) : null;
}

// ─── Cliente ────────────────────────────────────────────────────────────────

type Sb = SupabaseClient<Database>;

function buildClient(): Sb {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY. Lánzalo con: npm run demo:grupo",
    );
  }
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

function todayMadrid(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
}

const DIAS = ["", "L", "M", "X", "J", "V", "S", "D"];
const DISCIPLINAS: ThresholdDisciplineCode[] = ["natacion", "ciclismo", "carrera"];

/** ¿Es `s` una fecha AAAA-MM-DD que existe en el calendario? */
function esFechaReal(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function ritmo(seg: number, unidad: string): string {
  return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}${unidad}`;
}

// ─── Los cinco ──────────────────────────────────────────────────────────────

type PorDisciplina<T> = Record<ThresholdDisciplineCode, T>;

interface LesionDemo {
  body_zone: BodyZone;
  side: InjurySide;
  severity: InjurySeverity;
  title: string;
  notes: string;
  /** Alias de la UI o códigos crudos: pasan por `compileRestrictions`. */
  restricciones: string[];
  /** Hace cuántos días empezó (relativo a `--hoy`). */
  haceDias: number;
}

/** Su A propia: se le apunta con `--apuntar-subgrupos` si está en el calendario. */
interface ObjetivoPropio {
  nombre: string;
  fecha: string;
  lugar: string;
}

interface AtletaDemo {
  first_name: string;
  /** Sin el sufijo: se le añade `SUFIJO`. */
  apellido: string;
  gender: "male" | "female";
  birthdate: string;
  body_weight_kg: number;
  niveles: PorDisciplina<number>;
  anios: PorDisciplina<number>;
  /**
   * Ajuste del umbral sobre el ancla de su nivel (`level_thresholds.z4_*`), en
   * fracción: +0,02 = un 2 % mejor (ritmo más rápido / más W/kg).
   */
  ajusteUmbral: PorDisciplina<number>;
  available_days: number[];
  weekly_hours_target: number;
  performance_limiter_run?: "vo2max" | "economy" | "strength" | "none";
  coach_notes?: string;
  excepciones: Partial<Record<CampoDeExcepcion, true>>;
  lesion?: LesionDemo;
  objetivoPropio?: ObjetivoPropio;
  /** Qué casuística prueba (solo para el ensayo). */
  casuistica: string;
}

const ATLETAS: AtletaDemo[] = [
  {
    first_name: "Ana",
    apellido: "Veterana",
    gender: "female",
    birthdate: "1979-04-12",
    body_weight_kg: 56,
    niveles: { natacion: 8, ciclismo: 8, carrera: 8 },
    anios: { natacion: 14, ciclismo: 14, carrera: 14 },
    ajusteUmbral: { natacion: 0.02, ciclismo: 0.02, carrera: 0.02 },
    available_days: [1, 2, 3, 4, 6, 7],
    weekly_hours_target: 12,
    excepciones: {},
    casuistica: "veterana N8, hereda todo del grupo",
  },
  {
    first_name: "Luis",
    apellido: "Principiante",
    gender: "male",
    birthdate: "1994-09-03",
    body_weight_kg: 78,
    niveles: { natacion: 3, ciclismo: 3, carrera: 3 },
    anios: { natacion: 1, ciclismo: 1, carrera: 1 },
    ajusteUmbral: { natacion: -0.03, ciclismo: -0.03, carrera: -0.03 },
    available_days: [1, 3, 5, 6],
    weekly_hours_target: 6,
    excepciones: {},
    casuistica: "principiante N3, 4 días (L-X-V-S): huecos del grupo en los días que no tiene",
  },
  {
    first_name: "Carla",
    apellido: "Retorno",
    gender: "female",
    birthdate: "1988-01-22",
    body_weight_kg: 60,
    niveles: { natacion: 6, ciclismo: 6, carrera: 3 },
    anios: { natacion: 6, ciclismo: 6, carrera: 6 },
    // La carrera, por debajo de su ancla: seis semanas sin correr de calidad.
    ajusteUmbral: { natacion: 0, ciclismo: -0.02, carrera: -0.06 },
    available_days: [1, 2, 4, 6, 7],
    weekly_hours_target: 7,
    coach_notes:
      "Vuelve de una tendinopatía rotuliana (rodilla derecha). Vuelta progresiva a la carrera: " +
      "solo rodaje suave (hasta Z2) y sesiones de 40 min como máximo hasta que la rodilla tolere " +
      "carga sin dolor al día siguiente. Bici y natación sin restricción, pero con las horas " +
      "rebajadas a 7 y 5 días mientras dure la vuelta. Atleta de PRUEBA (scripts/demo-grupo.ts).",
    excepciones: { diasHoras: true },
    lesion: {
      body_zone: "rodilla",
      side: "der",
      severity: "moderada",
      title: "Tendinopatía rotuliana (prueba)",
      notes:
        "Dolor en el tendón rotuliano al correr y en las bajadas. Fisio: carga progresiva, " +
        "nada de series de carrera ni cuestas abajo hasta nueva valoración.",
      restricciones: ["sin_series_carrera", "tope_duracion:carrera:40"],
      haceDias: 42,
    },
    casuistica: "vuelve de lesión (rodilla activa), excepción días/horas propios",
  },
  {
    first_name: "Javi",
    apellido: "Campeonato",
    gender: "male",
    birthdate: "1991-06-30",
    body_weight_kg: 72,
    niveles: { natacion: 6, ciclismo: 6, carrera: 6 },
    anios: { natacion: 4, ciclismo: 4, carrera: 4 },
    ajusteUmbral: { natacion: 0, ciclismo: 0, carrera: 0 },
    available_days: [1, 2, 3, 5, 6, 7],
    weekly_hours_target: 9,
    excepciones: {},
    objetivoPropio: {
      nombre: "Campeonato de España de Duatlón",
      fecha: "2027-04-03",
      lugar: "Avilés",
    },
    casuistica: "N6 que, además de la liga del grupo, va a por SU campeonato",
  },
  {
    first_name: "Marta",
    apellido: "Nadadora",
    gender: "female",
    birthdate: "1996-11-08",
    body_weight_kg: 62,
    niveles: { natacion: 9, ciclismo: 5, carrera: 4 },
    anios: { natacion: 15, ciclismo: 3, carrera: 3 },
    ajusteUmbral: { natacion: 0.03, ciclismo: 0, carrera: -0.02 },
    available_days: [1, 2, 3, 4, 6, 7],
    weekly_hours_target: 10,
    performance_limiter_run: "economy",
    excepciones: {},
    casuistica: "nadadora (nado N9, bici N5, carrera N4), limitador en carrera, hereda todo",
  },
];

const NOMBRES = new Set(ATLETAS.map((a) => `${a.first_name}|${a.apellido}${SUFIJO}`));

// ─── Plan de alta ───────────────────────────────────────────────────────────

interface Catalogos {
  disciplinaId: Map<string, number>;
  nivelId: Map<number, number>;
  /** `${disciplina}|${n}` → ancla Z4 (segundos o W/kg). */
  ancla: Map<string, number>;
}

interface PlanAtleta {
  demo: AtletaDemo;
  fila: Database["public"]["Tables"]["athletes"]["Insert"];
  niveles: Array<{ discipline_id: number; level_id: number; years_experience: number; n: number; code: string }>;
  umbrales: Array<{
    code: ThresholdDisciplineCode;
    discipline_id: number;
    threshold_pace_seconds: number | null;
    threshold_cycling_decimal: number | null;
    ancla: number;
  }>;
  lesion: (Omit<LesionAGuardar, "athleteId"> & { started_on: string; restrictions: string[]; title: string }) | null;
  errores: string[];
}

function planDeAtleta(a: AtletaDemo, coachId: string, cat: Catalogos, hoy: string): PlanAtleta {
  const errores: string[] = [];
  const last_name = `${a.apellido}${SUFIJO}`;

  // La misma validación que `createAthlete`.
  const parsed = athleteCreateSchema.safeParse({
    first_name: a.first_name,
    last_name,
    email: null,
    birthdate: a.birthdate,
    level_natacion: a.niveles.natacion,
    level_ciclismo: a.niveles.ciclismo,
    level_carrera: a.niveles.carrera,
    available_days: a.available_days,
    weekly_hours_target: a.weekly_hours_target,
    recovery_cycle_weeks: null,
    min_weekly_hours: null,
    max_weekly_hours: null,
    modality: "triathlon",
    includes_gym: true,
    body_weight_kg: a.body_weight_kg,
    performance_limiter_swim: null,
    performance_limiter_bike: null,
    performance_limiter_run: a.performance_limiter_run ?? null,
    gender: a.gender,
    menstrual_cycle_tracking: false,
    intervals_icu_athlete_id: null,
  });
  if (!parsed.success) errores.push(`ficha: ${firstZodMessage(parsed.error)}`);
  const banda = validateAtpVolumeBand({ weekly_hours_target: a.weekly_hours_target, min_weekly_hours: null, max_weekly_hours: null });
  if (banda) errores.push(`horas: ${banda}`);
  if (!esFechaReal(a.birthdate)) errores.push(`fecha de nacimiento «${a.birthdate}» no existe`);
  if (a.available_days.length !== new Set(a.available_days).size) errores.push("días repetidos");

  const fila: PlanAtleta["fila"] = {
    coach_id: coachId,
    first_name: a.first_name,
    last_name,
    email: null,
    birthdate: a.birthdate,
    available_days: parsed.success ? parsed.data.available_days : a.available_days,
    weekly_hours_target: a.weekly_hours_target,
    recovery_cycle_weeks: null,
    min_weekly_hours: null,
    max_weekly_hours: null,
    modality: "triathlon",
    includes_gym: true,
    body_weight_kg: a.body_weight_kg,
    performance_limiter_swim: null,
    performance_limiter_bike: null,
    performance_limiter_run: a.performance_limiter_run ?? null,
    gender: a.gender,
    menstrual_cycle_tracking: false,
    intervals_icu_athlete_id: null,
    coach_notes: a.coach_notes ?? null,
    is_test: true,
    // Sin login: nunca `user_id`.
    user_id: null,
  };

  const niveles: PlanAtleta["niveles"] = [];
  const umbrales: PlanAtleta["umbrales"] = [];
  for (const code of DISCIPLINAS) {
    const n = a.niveles[code];
    const discipline_id = cat.disciplinaId.get(code);
    const level_id = cat.nivelId.get(n);
    if (discipline_id == null) {
      errores.push(`la disciplina ${code} no está en \`disciplines\``);
      continue;
    }
    if (level_id == null) {
      errores.push(`el nivel N${n} no está en \`athlete_levels\``);
      continue;
    }
    const anios = a.anios[code];
    if (!Number.isInteger(anios) || anios < 0 || anios > 80) errores.push(`años de ${code} fuera de 0-80`);
    niveles.push({ discipline_id, level_id, years_experience: anios, n, code });

    const ancla = cat.ancla.get(`${code}|${n}`);
    if (ancla == null) {
      errores.push(`no hay ancla Z4 de ${code} N${n} en \`level_thresholds\``);
      continue;
    }
    const aj = a.ajusteUmbral[code];
    const esRitmo = code !== "ciclismo";
    const threshold_pace_seconds = esRitmo ? Math.round(ancla / (1 + aj)) : null;
    const threshold_cycling_decimal = esRitmo ? null : Math.round(ancla * (1 + aj) * 100) / 100;
    const t = athleteThresholdSchema.safeParse({
      athleteId: "00000000-0000-4000-8000-000000000000",
      disciplineId: discipline_id,
      thresholdPaceSeconds: threshold_pace_seconds,
      thresholdCyclingDecimal: threshold_cycling_decimal,
    });
    if (!t.success) errores.push(`umbral de ${code}: ${firstZodMessage(t.error)}`);
    umbrales.push({ code, discipline_id, threshold_pace_seconds, threshold_cycling_decimal, ancla });
  }

  let lesion: PlanAtleta["lesion"] = null;
  if (a.lesion) {
    const l = a.lesion;
    const { codes, rejected } = compileRestrictions(l.restricciones);
    for (const r of rejected) errores.push(`lesión: ${r.reason}`);
    if (codes.length === 0) errores.push("lesión sin ninguna restricción válida");
    if (!(BODY_ZONES as readonly string[]).includes(l.body_zone)) errores.push(`zona «${l.body_zone}» fuera del CHECK`);
    if (!(INJURY_SIDES as readonly string[]).includes(l.side)) errores.push(`lado «${l.side}» fuera del CHECK`);
    if (!(INJURY_SEVERITIES as readonly string[]).includes(l.severity)) errores.push(`gravedad «${l.severity}» fuera del CHECK`);
    if (!(INJURY_STATUSES as readonly string[]).includes("activa")) errores.push("«activa» ya no es un estado de lesión");
    if (l.title.length > 120) errores.push("título de la lesión > 120");
    if (l.notes.length > 2000) errores.push("notas de la lesión > 2000");
    const desde = formatDate(addDays(parseDate(hoy), -l.haceDias));
    // UNA etapa aguda, en curso desde el inicio (la regla de las lesiones de una etapa).
    const etapa = { ...etapaDesdeEstado({ status: "activa", started_on: desde, resolved_on: null, restrictions: codes }), politica: { excepciones: [] } };
    lesion = {
      body_zone: l.body_zone,
      side: l.side,
      severity: l.severity,
      title: l.title,
      notes: l.notes,
      started_on: desde,
      tejido: null,
      inicio: null,
      objetivo_gestion: null,
      nota_para_atleta: null,
      etapas: [etapa],
      actual: 1,
      restrictions: codes,
    };
  }

  return { demo: a, fila, niveles, umbrales, lesion, errores };
}

// ─── Limpieza ───────────────────────────────────────────────────────────────

interface Existente {
  id: string;
  first_name: string;
  last_name: string;
  is_test: boolean;
  user_id: string | null;
}

/** Los que `--clean` puede borrar: criterio CONSERVADOR y explícito. */
function borrables(existentes: Existente[]): Existente[] {
  return existentes.filter(
    (a) =>
      a.id !== MIGUEL_ID &&
      a.is_test === true &&
      a.user_id == null &&
      a.last_name.endsWith(SUFIJO) &&
      NOMBRES.has(`${a.first_name}|${a.last_name}`),
  );
}

/** Hijos primero; lo que el entrenador les haya creado se va por CASCADE con el atleta. */
const TABLAS_HIJAS = [
  "athlete_group_members",
  "athlete_injuries",
  "athlete_goal_events",
  "athlete_thresholds",
  "athlete_physiology",
  "athlete_discipline_levels",
] as const;

async function contar(sb: Sb, tabla: string, col: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { count, error } = await (sb.from(tabla as "athletes") as unknown as ReturnType<Sb["from"]>)
    .select("*", { count: "exact", head: true })
    .in(col, ids);
  if (error) throw new Error(`contar ${tabla}: ${error.message}`);
  return count ?? 0;
}

async function limpiar(sb: Sb, objetivo: Existente[], grupoId: string, carrerasMarcadas: Array<{ id: string; name: string }>, escribir: boolean): Promise<void> {
  const ids = objetivo.map((a) => a.id);
  console.log(`\n${escribir ? "LIMPIANDO" : "Lo que borraría --clean"}:`);
  if (ids.length === 0) console.log("   (ningún atleta de prueba de este script)");
  for (const a of objetivo) console.log(`   - ${a.first_name} ${a.last_name}  ${a.id}`);
  if (ids.length > 0) {
    for (const t of TABLAS_HIJAS) console.log(`     ${t}: ${await contar(sb, t, "athlete_id", ids)}`);
    const planes = await contar(sb, "periodizations", "athlete_id", ids);
    console.log(`     periodizations (se irían por CASCADE con lo que cuelga): ${planes}`);
  }
  if (BORRAR_CARRERAS) {
    console.log(`   carreras del grupo con la marca: ${carrerasMarcadas.length}`);
    for (const c of carrerasMarcadas) console.log(`     - ${c.name}`);
  } else if (carrerasMarcadas.length > 0) {
    console.log(`   carreras del grupo con la marca: ${carrerasMarcadas.length} — se CONSERVAN (son su calendario; --borrar-carreras-grupo para quitarlas)`);
  }
  if (!escribir) return;

  for (const t of TABLAS_HIJAS) {
    if (ids.length === 0) break;
    const { error } = await (sb.from(t as "athletes") as unknown as ReturnType<Sb["from"]>).delete().in("athlete_id", ids);
    if (error) throw new Error(`borrar ${t}: ${error.message}`);
  }
  if (ids.length > 0) {
    const { error } = await sb
      .from("athletes")
      .delete()
      .in("id", ids)
      .eq("is_test", true)
      .is("user_id", null)
      .neq("id", MIGUEL_ID);
    if (error) throw new Error(`borrar athletes: ${error.message}`);
  }
  if (BORRAR_CARRERAS && carrerasMarcadas.length > 0) {
    const { error } = await sb
      .from("athlete_goal_events")
      .delete()
      .in("id", carrerasMarcadas.map((c) => c.id))
      .eq("group_id", grupoId)
      .like("notes", `%${MARCA_CARRERA}%`);
    if (error) throw new Error(`borrar carreras del grupo: ${error.message}`);
  }
  console.log(`   borrados: ${ids.length} atletas${BORRAR_CARRERAS ? ` y ${carrerasMarcadas.length} carreras del grupo` : ""}.`);
}

// ─── Alta ───────────────────────────────────────────────────────────────────

async function crearAtleta(sb: Sb, p: PlanAtleta, grupoId: string): Promise<string> {
  const { data: creado, error } = await sb.from("athletes").insert(p.fila).select("id").single();
  if (error || !creado) throw new Error(`insert athletes (${p.fila.first_name}): ${error?.message}`);
  const id = creado.id;
  try {
    const { error: nErr } = await sb.from("athlete_discipline_levels").insert(
      p.niveles.map((n) => ({ athlete_id: id, discipline_id: n.discipline_id, level_id: n.level_id, years_experience: n.years_experience })),
    );
    if (nErr) throw new Error(`niveles: ${nErr.message}`);

    const ahora = new Date().toISOString();
    const { error: uErr } = await sb.from("athlete_thresholds").upsert(
      p.umbrales.map((u) => ({
        athlete_id: id,
        discipline_id: u.discipline_id,
        threshold_pace_seconds: u.threshold_pace_seconds,
        threshold_cycling_decimal: u.threshold_cycling_decimal,
        notes: "Umbral de prueba derivado del ancla de su nivel (scripts/demo-grupo.ts).",
        updated_at: ahora,
      })),
      { onConflict: "athlete_id,discipline_id" },
    );
    if (uErr) throw new Error(`umbrales: ${uErr.message}`);

    // El espejo que hace `upsertAthleteThreshold`, de una vez para las tres.
    const fisio = Object.assign(
      {},
      ...p.umbrales.map((u) =>
        buildPhysiologyMirror({
          code: u.code,
          thresholdPaceSeconds: u.threshold_pace_seconds,
          thresholdCyclingDecimal: u.threshold_cycling_decimal,
          cyclingWatts: null,
          bodyWeightKg: p.demo.body_weight_kg,
        }),
      ),
    );
    const { error: fErr } = await sb
      .from("athlete_physiology")
      .upsert({ athlete_id: id, ...fisio, updated_at: ahora }, { onConflict: "athlete_id" });
    if (fErr) throw new Error(`fisiología: ${fErr.message}`);

    const mov = await moverAtletas(sb, [id], grupoId);
    if (!mov.ok) throw new Error(`grupo: ${mov.error}`);
    for (const campo of Object.keys(p.demo.excepciones) as CampoDeExcepcion[]) {
      const r = await fijarExcepcion(sb, id, campo, true);
      if (!r.ok) throw new Error(`excepción ${campo}: ${r.error}`);
    }

    if (p.lesion) {
      const { restrictions: _codes, ...lesion } = p.lesion;
      void _codes;
      const r = await crearLesion(sb, { ...lesion, athleteId: id }, formatDate(new Date()));
      if (!r.ok) throw new Error(`lesión: ${r.error}`);
    }
  } catch (e) {
    // Un atleta a medias es peor que ninguno (mismo criterio que `createAthlete`).
    console.error(`   Fallo con ${p.fila.first_name}: se retira el atleta recién creado (CASCADE).`);
    await sb.from("athletes").delete().eq("id", id).eq("is_test", true);
    throw e;
  }
  return id;
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const sb = buildClient();
  const hoy = HOY_ARG ?? todayMadrid();
  if (!esFechaReal(hoy)) throw new Error(`--hoy=${hoy} no es una fecha válida`);
  const modo = APPLY && CLEAN ? "REHACER (--clean --apply)" : APPLY ? "APLICAR (--apply)" : CLEAN ? "LIMPIAR (--clean)" : "ENSAYO EN SECO";
  console.log(`demo-grupo · ${modo} · hoy ${hoy}`);

  // ── Grupo ────────────────────────────────────────────────────────────────
  const { data: grupo, error: gErr } = await sb
    .from("athlete_groups")
    .select("id, name, coach_id, available_days, weekly_hours_target, recovery_cycle_weeks")
    .eq("id", GRUPO_ID)
    .maybeSingle();
  if (gErr) throw new Error(`athlete_groups: ${gErr.message}`);
  if (!grupo) throw new Error(`No existe el grupo ${GRUPO_ID}.`);
  const coachId = grupo.coach_id;

  const { data: miembros, error: mErr } = await sb
    .from("athlete_group_members")
    .select("athlete_id, ciclo_propio, dias_horas_propios, athletes ( first_name, last_name )")
    .eq("group_id", GRUPO_ID);
  if (mErr) throw new Error(`athlete_group_members: ${mErr.message}`);
  const { data: carrerasGrupo, error: cgErr } = await sb
    .from("athlete_goal_events")
    .select("id, name, event_date, priority, notes")
    .eq("group_id", GRUPO_ID)
    .order("event_date");
  if (cgErr) throw new Error(`carreras del grupo: ${cgErr.message}`);
  const { data: planGrupo } = await sb
    .from("periodizations")
    .select("id, name, start_date, end_date")
    .eq("group_id", GRUPO_ID)
    .gte("end_date", hoy)
    .limit(1);

  const dias = (d: number[] | null) => (d && d.length > 0 ? d.map((x) => DIAS[x]).join("-") : "—");
  console.log(`\nGrupo «${grupo.name}» (${grupo.id}) · entrenador ${coachId}`);
  console.log(
    `   decide: ciclo ${grupo.recovery_cycle_weeks ?? "—"} · días ${dias(grupo.available_days)} · horas ${grupo.weekly_hours_target ?? "—"}` +
      (grupo.available_days == null && grupo.weekly_hours_target == null && grupo.recovery_cycle_weeks == null
        ? "  (el grupo aún no decide nada: «hereda» = manda la ficha de cada uno)"
        : ""),
  );
  console.log(`   plan vigente: ${planGrupo?.[0] ? `${planGrupo[0].name} (${planGrupo[0].start_date} → ${planGrupo[0].end_date})` : "ninguno"}`);
  console.log(`   miembros hoy: ${(miembros ?? []).length}`);
  for (const m of miembros ?? []) {
    const at = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name: string; last_name: string } | null;
    console.log(`     - ${at?.first_name ?? "?"} ${at?.last_name ?? ""}${m.athlete_id === MIGUEL_ID ? "  (Miguel: no se toca)" : ""}`);
  }
  console.log(`   carreras del grupo hoy: ${(carrerasGrupo ?? []).length}`);
  for (const c of carrerasGrupo ?? []) console.log(`     - ${c.event_date} [${c.priority}] ${c.name}${c.notes?.includes(MARCA_CARRERA) ? "  (de este script)" : ""}`);

  // ── Catálogos ────────────────────────────────────────────────────────────
  const [{ data: disc, error: dErr }, { data: lv, error: lvErr }, { data: lt, error: ltErr }] = await Promise.all([
    sb.from("disciplines").select("id, code"),
    sb.from("athlete_levels").select("id, n"),
    sb.from("level_thresholds").select("level_id, discipline_id, z4_pace_seconds, z4_cycling_decimal"),
  ]);
  if (dErr || lvErr || ltErr) throw new Error(`catálogos: ${(dErr ?? lvErr ?? ltErr)?.message}`);
  const disciplinaId = new Map((disc ?? []).map((d) => [d.code, d.id]));
  const nivelId = new Map((lv ?? []).map((l) => [l.n, l.id]));
  const nDeNivelId = new Map((lv ?? []).map((l) => [l.id, l.n]));
  const codeDeDisc = new Map((disc ?? []).map((d) => [d.id, d.code]));
  const ancla = new Map<string, number>();
  for (const r of lt ?? []) {
    const code = codeDeDisc.get(r.discipline_id);
    const n = nDeNivelId.get(r.level_id);
    const v = code === "ciclismo" ? r.z4_cycling_decimal : r.z4_pace_seconds;
    if (code && n != null && v != null) ancla.set(`${code}|${n}`, Number(v));
  }
  const cat: Catalogos = { disciplinaId, nivelId, ancla };

  // ── Existentes ───────────────────────────────────────────────────────────
  const { data: exRaw, error: exErr } = await sb
    .from("athletes")
    .select("id, first_name, last_name, is_test, user_id")
    .eq("coach_id", coachId)
    .like("last_name", `%${SUFIJO}`);
  if (exErr) throw new Error(`athletes: ${exErr.message}`);
  const existentes = (exRaw ?? []) as Existente[];
  const yaExiste = (a: AtletaDemo) =>
    existentes.find((e) => e.first_name === a.first_name && e.last_name === `${a.apellido}${SUFIJO}`) ?? null;

  // ── Plan + validación ────────────────────────────────────────────────────
  const planes = ATLETAS.map((a) => planDeAtleta(a, coachId, cat, hoy));

  // Las restricciones contra la función REAL del CHECK de la base (solo lectura).
  for (const p of planes) {
    if (!p.lesion) continue;
    const { data: ok, error } = await sb.rpc("fn_injury_restrictions_valid", { p_codes: p.lesion.restrictions ?? [] });
    if (error) p.errores.push(`no se pudo comprobar la restricción en la base: ${error.message}`);
    else if (ok !== true) p.errores.push(`la base rechaza las restricciones ${JSON.stringify(p.lesion.restrictions)}`);
  }

  console.log(`\nLos ${planes.length} atletas de prueba (is_test, sin login, apellido «${SUFIJO.trim()}»):`);
  for (const p of planes) {
    const a = p.demo;
    const ex = yaExiste(a);
    console.log(`\n ${a.first_name} ${p.fila.last_name} — ${a.casuistica}${ex ? `  · YA EXISTE (${ex.id}): no se duplica` : ""}`);
    console.log(
      `   ${a.gender === "female" ? "mujer · nacida" : "hombre · nacido"} ${a.birthdate} · ${a.body_weight_kg} kg · ` +
        `${a.weekly_hours_target} h/sem · días ${dias(a.available_days)} (${a.available_days.length}) · triatlón · con gimnasio`,
    );
    console.log(`   niveles: ${p.niveles.map((n) => `${n.code} N${n.n} (${n.years_experience} años)`).join(" · ")}`);
    console.log(
      `   umbrales: ${p.umbrales
        .map((u) =>
          u.code === "ciclismo"
            ? `bici ${u.threshold_cycling_decimal} W/kg ≈ ${Math.round((u.threshold_cycling_decimal ?? 0) * a.body_weight_kg)} W (ancla N${a.niveles.ciclismo}: ${u.ancla})`
            : u.code === "natacion"
              ? `nado ${ritmo(u.threshold_pace_seconds ?? 0, "/100")} (ancla ${ritmo(u.ancla, "")})`
              : `carrera ${ritmo(u.threshold_pace_seconds ?? 0, "/km")} (ancla ${ritmo(u.ancla, "")})`,
        )
        .join(" · ")}`,
    );
    if (a.performance_limiter_run) console.log(`   limitador en carrera: ${a.performance_limiter_run}`);
    const exc = Object.keys(a.excepciones);
    console.log(`   grupo: ${exc.length === 0 ? "sin excepciones (hereda todo)" : `excepción ${exc.map((c) => ({ ciclo: "ciclo_propio", diasHoras: "dias_horas_propios" })[c as CampoDeExcepcion]).join(", ")}`}`);
    if (p.lesion) {
      console.log(
        `   lesión ACTIVA: ${p.lesion.title} · ${p.lesion.body_zone} ${p.lesion.side} · ${p.lesion.severity} · desde ${p.lesion.started_on}`,
      );
      console.log(`     restricciones: ${(p.lesion.restrictions ?? []).map((c) => `${c} («${restrictionLabel(c)}»)`).join(" · ")}`);
    }
    if (a.coach_notes) console.log(`   nota del entrenador: ${a.coach_notes.slice(0, 110)}…`);
    if (a.objetivoPropio) {
      const o = a.objetivoPropio;
      console.log(`   su A propia: ${o.fecha} ${o.nombre} (${o.lugar}) — se le apunta con --apuntar-subgrupos`);
    }
    console.log(p.errores.length === 0 ? "   validación: OK (esquema de la ficha, banda ATP, catálogos, CHECKs)" : `   validación: ${p.errores.length} ERROR(ES)`);
    for (const e of p.errores) console.log(`     ✗ ${e}`);
  }

  // ── Carreras del grupo ───────────────────────────────────────────────────
  let listaDelCalendario: ListaLeida | null = null;
  if (CARRERAS_PATH) {
    listaDelCalendario = leerListaDeCarreras(readFileSync(CARRERAS_PATH, "utf8"));
    const { data: yaRaw } = await sb.from("carreras").select("nombre, fecha").eq("coach_id", coachId);
    const ya = new Set((yaRaw ?? []).map((c) => claveDeCarrera(c.nombre, c.fecha)));
    console.log(`\nCalendario desde ${CARRERAS_PATH}: ${listaDelCalendario.carreras.length} carreras`);
    for (const e of listaDelCalendario.errores) console.log(`   ✗ ${e}`);
    for (const c of listaDelCalendario.carreras) {
      const estado = c.error ? `INVÁLIDA: ${c.error}` : ya.has(claveDeCarrera(c.datos!.nombre, c.datos!.fecha)) ? "ya está: no se duplica" : "se crearía";
      const para = c.bloque === "grupo" ? "el grupo" : c.bloque === "subgrupo" ? "subgrupo" : "calendario";
      console.log(`   - ${c.fecha} [${c.prioridad}] ${c.nombre} → ${para} · ${estado}${c.notas.length ? ` (${c.notas.join(" · ")})` : ""}`);
    }
    for (const p of planes) {
      const o = p.demo.objetivoPropio;
      if (o) console.log(`   ${p.demo.first_name}: ${APUNTAR_SUBGRUPOS ? "se apuntaría" : "no se apunta (falta --apuntar-subgrupos)"} a ${o.nombre} (${o.fecha}), prioridad A`);
    }
  } else {
    console.log("\nCarreras del GRUPO: ninguna pedida (pásalas con --carreras-grupo=<ruta.json>).");
  }

  const erroresAtletas = planes.reduce((s, p) => s + p.errores.length, 0);
  const erroresCarreras = listaDelCalendario ? listaDelCalendario.errores.length + listaDelCalendario.carreras.filter((c) => c.error).length : 0;

  // ── Limpieza ─────────────────────────────────────────────────────────────
  const objetivoLimpieza = borrables(existentes);
  const raros = existentes.filter((e) => !objetivoLimpieza.includes(e));
  if (raros.length > 0) {
    console.log(`\nAtletas con «${SUFIJO.trim()}» que NO son de este script (no se tocan): ${raros.map((r) => `${r.first_name} ${r.last_name}`).join(", ")}`);
  }
  const marcadas = (carrerasGrupo ?? []).filter((c) => c.notes?.includes(MARCA_CARRERA)).map((c) => ({ id: c.id, name: c.name }));
  if (CLEAN || (!APPLY && (objetivoLimpieza.length > 0 || marcadas.length > 0))) {
    await limpiar(sb, objetivoLimpieza, GRUPO_ID, marcadas, CLEAN);
  }
  if (BORRAR_CARRERAS) {
    // Las de este script se reconocen por su alta.
    const { data: suyas } = await sb
      .from("carreras")
      .select("id, nombre")
      .eq("coach_id", coachId)
      .eq("alta_detalle", ALTA_DETALLE);
    const lista = suyas ?? [];
    console.log(`   carreras del calendario dadas de alta por este script: ${lista.length}${CLEAN ? " — se borran" : ""}`);
    if (CLEAN && lista.length > 0) {
      const { error } = await sb.from("carreras").delete().in("id", lista.map((c) => c.id));
      if (error) throw new Error(`borrar carreras del script: ${error.message}`);
    }
  }

  if (!APPLY) {
    if (!CLEAN) {
      console.log(
        `\nENSAYO: no se ha escrito nada. Validación: ${erroresAtletas + erroresCarreras === 0 ? "todo válido" : `${erroresAtletas + erroresCarreras} error(es)`}.`,
      );
      console.log("Para crear: npm run demo:grupo -- --apply" + (CARRERAS_PATH ? ` --carreras-grupo=${CARRERAS_PATH}` : ""));
      console.log("Los atletas de prueba están OCULTOS por defecto en /athletes y en los selectores: se ven con ?testAthletes=1 (en la página del grupo salen siempre).");
    }
    return;
  }

  // ── Aplicar ──────────────────────────────────────────────────────────────
  if (erroresAtletas + erroresCarreras > 0) {
    throw new Error(`Hay ${erroresAtletas + erroresCarreras} error(es) de validación: no se escribe nada.`);
  }
  console.log("\nAPLICANDO…");
  const recienBorrados = CLEAN ? new Set(objetivoLimpieza.map((o) => `${o.first_name}|${o.last_name}`)) : new Set<string>();
  for (const p of planes) {
    const ex = yaExiste(p.demo);
    if (ex && !recienBorrados.has(`${ex.first_name}|${ex.last_name}`)) {
      console.log(`   ${p.fila.first_name}: ya existe (${ex.id}), se deja como está.`);
      continue;
    }
    const id = await crearAtleta(sb, p, GRUPO_ID);
    console.log(`   ${p.fila.first_name} ${p.fila.last_name}: ${id}`);
  }
  if (listaDelCalendario) {
    const lista = listaDelCalendario;
    const r = await importarCarreras(sb, coachId, lista.carreras, { grupoId: GRUPO_ID, altaDetalle: ALTA_DETALLE });
    if (!r.ok) throw new Error(`importar el calendario: ${r.error}`);
    for (const x of r.data) {
      console.log(`   ${x.estado === "creada" ? "carrera nueva" : x.estado}: ${x.nombre}${x.grupo ? ` · grupo ${x.grupo}` : ""}${x.error ? ` ✗ ${x.error}` : ""}`);
    }
    if (APUNTAR_SUBGRUPOS) {
      const porClave = new Map<string, string>();
      for (const x of r.data) {
        const c = lista.carreras.find((k) => k.fila === x.fila);
        if (x.carreraId && c?.datos) porClave.set(claveDeCarrera(c.datos.nombre, c.datos.fecha), x.carreraId);
      }
      const { data: ahora } = await sb
        .from("athletes")
        .select("id, first_name, last_name")
        .eq("coach_id", coachId)
        .like("last_name", `%${SUFIJO}`);
      for (const p of planes) {
        const o = p.demo.objetivoPropio;
        if (!o) continue;
        const atleta = (ahora ?? []).find((a) => a.first_name === p.demo.first_name && a.last_name === p.fila.last_name);
        const carreraId = porClave.get(claveDeCarrera(o.nombre, o.fecha));
        if (!atleta || !carreraId) {
          console.log(`   ${p.demo.first_name}: no se pudo apuntar a ${o.nombre} (${!atleta ? "no existe el atleta" : "la carrera no está en el calendario"})`);
          continue;
        }
        const a = await apuntar(sb, coachId, carreraId, [{ athleteId: atleta.id }], "A");
        console.log(`   ${p.demo.first_name} → ${o.nombre}: ${a.ok ? a.data[0]?.estado : `✗ ${a.error}`}`);
      }
    }
  }
  console.log("\nHecho. Están en la página del grupo; en /athletes, con ?testAthletes=1.");
}

main().catch((e) => {
  console.error("\nFATAL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
