/**
 * atletas-de-prueba.ts — LOS ATLETAS DE PRUEBA de las semillas y CÓMO se dan
 * de alta. Un solo sitio para los dos scripts que siembran atletas inventados:
 *   · `scripts/demo-grupo.ts` — los cinco, en un grupo REAL del entrenador;
 *   · `scripts/crear-entrenador-de-prueba.ts` — cuatro de ellos, en el grupo de
 *     la cuenta de entrenador de PRUEBA.
 * Nada de la app lo importa.
 *
 * Todo con el MODELO REAL de la app y, donde existe, con su propia función de
 * `lib/`:
 *   - `athletes` con la misma fila que arma `crearAtleta`
 *     (`lib/athletes/alta.ts`), validada con `athleteCreateSchema` y su banda
 *     ATP (`validateAtpVolumeBand`); `is_test = true`, apellido con
 *     « (prueba)», sin `user_id` ni email;
 *   - `athlete_discipline_levels` (N1-N10 por disciplina);
 *   - `athlete_thresholds` + su espejo en `athlete_physiology`
 *     (`buildPhysiologyMirror`); el umbral sale del ANCLA DEL NIVEL
 *     (`level_thresholds.z4_*`) con un ajuste personal pequeño;
 *   - la pertenencia al grupo con `moverAtletas` y las excepciones con
 *     `fijarExcepcion` (`lib/grupos/grupos-escritura.ts`);
 *   - la lesión con `crearLesion` (`lib/athletes/lesiones/lesiones-escritura.ts`):
 *     de UNA etapa aguda, o con las etapas de la PLANTILLA de su tejido
 *     (`plantillaDeEtapas` + `plantillaConFechas`, `lib/athletes/lesiones/etapas.ts`)
 *     si la lesión dice su tejido.
 *
 * Recibe el cliente: con la service role (demo-grupo) o con la sesión del
 * propio entrenador (la cuenta de prueba, que así escribe por la RLS).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { athleteCreateSchema, athleteThresholdSchema, firstZodMessage, validateAtpVolumeBand } from "@/lib/schemas";
import {
  BODY_ZONES,
  INJURY_SEVERITIES,
  INJURY_SIDES,
  INJURY_STATUSES,
  compileRestrictions,
  type BodyZone,
  type InjurySeverity,
  type InjurySide,
} from "@/lib/athletes/injuries";
import { guardarNotasPrivadas } from "@/lib/athletes/notas-privadas";
import { buildPhysiologyMirror, type ThresholdDisciplineCode } from "@/lib/athletes/threshold-sync";
import { fijarExcepcion, moverAtletas } from "@/lib/grupos/grupos-escritura";
import type { CampoDeExcepcion } from "@/lib/grupos/grupos";
import { addDays, formatDate, parseDate } from "@/lib/periodization/utils";
import { etapaDesdeEstado, plantillaConFechas, plantillaDeEtapas, type Tejido } from "@/lib/athletes/lesiones/etapas";
import { crearLesion, type EtapaAGuardar, type LesionAGuardar } from "@/lib/athletes/lesiones/lesiones-escritura";

export type Sb = SupabaseClient<Database>;

export const SUFIJO = " (prueba)";
export const DISCIPLINAS: ThresholdDisciplineCode[] = ["natacion", "ciclismo", "carrera"];

/** ¿Es `s` una fecha AAAA-MM-DD que existe en el calendario? */
export function esFechaReal(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayMadrid(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
}

// ─── Los atletas ────────────────────────────────────────────────────────────

type PorDisciplina<T> = Record<ThresholdDisciplineCode, T>;

export interface LesionDemo {
  body_zone: BodyZone;
  side: InjurySide;
  severity: InjurySeverity;
  title: string;
  notes: string;
  /** Alias de la UI o códigos crudos: pasan por `compileRestrictions`. */
  restricciones: string[];
  /** Hace cuántos días empezó (relativo a `--hoy`). */
  haceDias: number;
  /**
   * Con tejido, la lesión lleva las etapas de la plantilla de ese tejido,
   * encadenadas desde su inicio (las ya pasadas, con fechas reales). Sin él,
   * UNA etapa aguda con `restricciones`.
   */
  tejido?: Tejido;
}

export interface ObjetivoPropio {
  nombre: string;
  fecha: string;
  lugar: string;
}

export interface AtletaDemo {
  first_name: string;
  /** Sin el sufijo: se le añade `SUFIJO`. */
  apellido: string;
  gender: "male" | "female";
  birthdate: string;
  body_weight_kg: number;
  niveles: PorDisciplina<number>;
  anios: PorDisciplina<number>;
  /** Ajuste del umbral sobre el ancla de su nivel, en fracción (+0,02 = un 2 % mejor). */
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

/** Los cinco de `demo-grupo.ts` (datos inventados). */
export const ATLETAS: AtletaDemo[] = [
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

/** Uno de `ATLETAS` por su nombre (falla si no está: es un error del script). */
export function atletaDemo(nombre: string): AtletaDemo {
  const a = ATLETAS.find((x) => x.first_name === nombre);
  if (!a) throw new Error(`No hay atleta de prueba «${nombre}»`);
  return a;
}

// ─── Catálogos ──────────────────────────────────────────────────────────────

export interface Catalogos {
  disciplinaId: Map<string, number>;
  nivelId: Map<number, number>;
  /** `${disciplina}|${n}` → ancla Z4 (segundos o W/kg). */
  ancla: Map<string, number>;
}

/** Disciplinas, niveles y anclas Z4 (tablas de catálogo: lectura para cualquier autenticado). */
export async function leerCatalogos(sb: Sb): Promise<Catalogos> {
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
  return { disciplinaId, nivelId, ancla };
}

// ─── Plan de alta ───────────────────────────────────────────────────────────

export interface PlanAtleta {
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

/** Las etapas de la lesión: la plantilla de su tejido con fechas, o UNA etapa aguda. */
function etapasDeLaLesion(l: LesionDemo, desde: string, hoy: string, codes: string[]): { etapas: EtapaAGuardar[]; actual: number } {
  if (!l.tejido) {
    const etapa = { ...etapaDesdeEstado({ status: "activa", started_on: desde, resolved_on: null, restrictions: codes }), politica: { excepciones: [] } };
    return { etapas: [etapa], actual: 1 };
  }
  const conFechas = plantillaConFechas(plantillaDeEtapas(l.tejido, l.body_zone), desde);
  // La etapa en curso: la última que ya ha empezado (y nunca el alta: sigue lesionada).
  let actual = 1;
  conFechas.forEach((e, i) => {
    if (e.inicio_previsto <= hoy && e.etapa !== "alta") actual = i + 1;
  });
  const etapas: EtapaAGuardar[] = conFechas.map((e, i) => ({
    etapa: e.etapa,
    inicio_previsto: e.inicio_previsto,
    fin_previsto: e.fin_previsto,
    // Las ya pasadas, con sus fechas reales; la actual, con su inicio real.
    inicio_real: i + 1 <= actual ? e.inicio_previsto : null,
    fin_real: i + 1 < actual ? e.fin_previsto : null,
    restrictions: e.restrictions,
    solo_aviso: [],
    politica: { excepciones: [] },
    vuelta_family_id: null,
    vuelta_peldano_inicial: null,
    vuelta_ritmo: null,
    umbral_dolor: null,
    criterio_paso: e.criterio_paso,
  }));
  return { etapas, actual };
}

export function planDeAtleta(a: AtletaDemo, coachId: string, cat: Catalogos, hoy: string): PlanAtleta {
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
    if (codes.length === 0 && !l.tejido) errores.push("lesión sin ninguna restricción válida");
    if (!(BODY_ZONES as readonly string[]).includes(l.body_zone)) errores.push(`zona «${l.body_zone}» fuera del CHECK`);
    if (!(INJURY_SIDES as readonly string[]).includes(l.side)) errores.push(`lado «${l.side}» fuera del CHECK`);
    if (!(INJURY_SEVERITIES as readonly string[]).includes(l.severity)) errores.push(`gravedad «${l.severity}» fuera del CHECK`);
    if (!(INJURY_STATUSES as readonly string[]).includes("activa")) errores.push("«activa» ya no es un estado de lesión");
    if (l.title.length > 120) errores.push("título de la lesión > 120");
    if (l.notes.length > 2000) errores.push("notas de la lesión > 2000");
    const desde = formatDate(addDays(parseDate(hoy), -l.haceDias));
    const { etapas, actual } = etapasDeLaLesion(l, desde, hoy, codes);
    lesion = {
      body_zone: l.body_zone,
      side: l.side,
      severity: l.severity,
      title: l.title,
      notes: l.notes,
      started_on: desde,
      tejido: l.tejido ?? null,
      inicio: null,
      objetivo_gestion: null,
      nota_para_atleta: null,
      etapas,
      actual,
      // Las de la etapa en curso: las que comprueba la función del CHECK.
      restrictions: l.tejido ? (compileRestrictions(etapas[actual - 1]!.restrictions).codes) : codes,
    };
  }

  return { demo: a, fila, niveles, umbrales, lesion, errores };
}

/** Las restricciones de cada lesión, contra la función REAL del CHECK de la base (solo lectura). */
export async function comprobarRestricciones(sb: Sb, planes: PlanAtleta[]): Promise<void> {
  for (const p of planes) {
    if (!p.lesion) continue;
    const { data: ok, error } = await sb.rpc("fn_injury_restrictions_valid", { p_codes: p.lesion.restrictions ?? [] });
    if (error) p.errores.push(`no se pudo comprobar la restricción en la base: ${error.message}`);
    else if (ok !== true) p.errores.push(`la base rechaza las restricciones ${JSON.stringify(p.lesion.restrictions)}`);
  }
}

// ─── Alta ───────────────────────────────────────────────────────────────────

/** Da de alta al atleta con todo lo suyo; si algo falla a medias, lo retira (CASCADE). */
export async function crearAtletaDePrueba(sb: Sb, p: PlanAtleta, grupoId: string, notaUmbral: string): Promise<string> {
  const { data: creado, error } = await sb.from("athletes").insert(p.fila).select("id").single();
  if (error || !creado) throw new Error(`insert athletes (${p.fila.first_name}): ${error?.message}`);
  const id = creado.id;
  try {
    const { error: nErr } = await sb.from("athlete_discipline_levels").insert(
      p.niveles.map((n) => ({ athlete_id: id, discipline_id: n.discipline_id, level_id: n.level_id, years_experience: n.years_experience })),
    );
    if (nErr) throw new Error(`niveles: ${nErr.message}`);

    if (p.demo.coach_notes) {
      const { error: notasErr } = await guardarNotasPrivadas(sb, id, p.demo.coach_notes);
      if (notasErr) throw new Error(`notas: ${notasErr.message}`);
    }

    const ahora = new Date().toISOString();
    const { error: uErr } = await sb.from("athlete_thresholds").upsert(
      p.umbrales.map((u) => ({
        athlete_id: id,
        discipline_id: u.discipline_id,
        threshold_pace_seconds: u.threshold_pace_seconds,
        threshold_cycling_decimal: u.threshold_cycling_decimal,
        notes: notaUmbral,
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
