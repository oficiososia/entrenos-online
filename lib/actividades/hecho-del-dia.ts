/**
 * hecho-del-dia.ts — QUÉ SE HIZO de lo planificado, CON QUÉ DATOS, y cuándo
 * NO SE SABE. PURO; lo prueba `hecho-del-dia.test.ts`. Es el mismo fichero en
 * las dos apps (entrenos-atleta lo copia literal, cabecera ESPEJO idéntico).
 *
 * TRES ESTADOS de una sesión (26-oct, `estadoDelHecho`):
 *  (a) `con-actividad` — hay una actividad suya: emparejada en la base
 *      (`matched_assignment_id`) o casada por día y deporte (`casarSueltasDelDia`).
 *  (b) `marcado-sin-datos` — marcada como hecha (`status = 'completed'`, por el
 *      atleta o por el entrenador) y SIN actividad. El caso de Alejandro el
 *      26-oct: marcó el nado y la fuerza y no grabó nada. No es un fallo: se
 *      hizo, y lo que se sabe de ella es lo PLANIFICADO. Cuenta como hecha y
 *      se rellena con lo planificado (`actividadSegunLoPlanificado`), con la
 *      marca `segun_plan` para que quien la pinte lo distinga de lo medido. Si
 *      luego llega una actividad de ese día y deporte, pasa a (a) y manda la real.
 *  (c) `no-hecho` — ni marcada ni con actividad (o saltada).
 *
 * Por qué de las otras dos piezas (25-oct): en «Hoy» de Gonzalo salía «0/13
 * hechos · 0 entrenos · 0s» y todas las barras en rojo. Dos causas:
 *
 *  1. Lo que entrenó llegó por TrainingPeaks (la importación), y TrainingPeaks
 *     NO se empareja con el plan en la base (`lib/actividades/emparejar.ts`:
 *     solo intervals.icu tiene `auto_match_intervals_activity`). Su carrera,
 *     su natación y su fuerza del lunes estaban en la base, sueltas.
 *     → `casarSueltasDelDia`: una actividad suelta del MISMO DÍA y del MISMO
 *     DEPORTE que una sesión sin emparejar es esa sesión hecha. Cada actividad
 *     sirve para una sola sesión, y una sesión sin deporte conocido (un Libre
 *     escrito a mano) no se casa con nada: no se adivina.
 *
 * LA REGLA ES LA DE LA BASE (28-oct, migración 20261028120000_casar_actividades
 * _con_libres.sql, `private.asignacion_para_actividad`): las actividades, por
 * orden de hora, cada una con la sesión libre de su día y su deporte de
 * DURACIÓN PLANIFICADA más parecida (sin duración, al final; a igualdad, la
 * primera en el orden dado). Desde esa migración la base GUARDA el casado de
 * intervals.icu también con los Libres; esto sigue casando al leer lo que la
 * base no casa (TrainingPeaks) y, hasta que se aplique, lo de intervals.icu.
 * Una actividad descasada A MANO (`manual_pair` sin sesión) no se casa sola.
 *
 *  2. Después del día 20 no había NINGUNA actividad suya de ninguna fuente (la
 *     importación de TP acabó ahí e intervals.icu aún no le trae nada), y la
 *     app pintaba cada sesión como «No realizado» en rojo. No lo sabemos: no
 *     es lo mismo «no lo hizo» que «no nos ha llegado nada».
 *     → `hayDatoDelDia`: solo se juzga «no realizado» un día del que SÍ
 *     tenemos datos (entre su primera y su última actividad). Si no, la
 *     sesión pasada queda «Sin datos», en gris, ni hecha ni fallada, y él
 *     puede marcarla. Lo mismo ANTES de su primera actividad: su histórico
 *     anterior al emparejado no está aquí.
 *
 * Lo usan: en entrenos-atleta, las dos lecturas de asignaciones
 * (`lib/athlete/queries.ts` y `lib/athlete/calendar.ts`); en las dos apps, la
 * carga (`leerCargaDeAtletas`, metrics-sql.ts) con `hecho-del-dia-queries.ts`;
 * en entrenos-online, lo hecho de cada sesión de las semanas
 * (`fetchHechoPorAsignacion`, lib/carga/coach-queries.ts) y la tabla de volúmenes.
 */

import { esDeporteDeFuerza, sportToDiscipline } from "@/lib/actividades/discipline";
import type { DisciplineCode } from "@/lib/workouts/stringify";

export interface SesionSinEmparejar {
  id: string;
  fecha: string;
  disciplina: DisciplineCode | null;
  esFuerza: boolean;
  /** La duración planificada que manda, en segundos (desempata varias del mismo deporte). */
  duracionS?: number | null;
}

export interface ActividadSuelta {
  id: string;
  fecha: string;
  disciplina: DisciplineCode | null;
  esFuerza: boolean;
  /** Su duración en segundos (en movimiento; si no, la total). */
  duracionS?: number | null;
  /** Su `start_date_local`: el orden en que se casan (como la base, por hora). */
  inicio?: string | null;
  /** Descasada a mano (`manual_pair`): no se casa sola. */
  manual?: boolean;
}

const positivoONull = (n: number | null | undefined): number | null =>
  n != null && Number.isFinite(n) && n > 0 ? n : null;

/**
 * id de sesión → id de actividad suelta que la cumple. Las actividades por
 * orden de hora; cada una, con la sesión libre de su día y su deporte de
 * duración más parecida (la regla de la base, ver la cabecera).
 */
export function casarSueltasDelDia(
  sesiones: readonly SesionSinEmparejar[],
  sueltas: readonly ActividadSuelta[],
): Map<string, string> {
  const usadas = new Set<string>();
  const out = new Map<string, string>();
  const enOrden = sueltas
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => !a.manual)
    .sort(
      (x, y) =>
        (x.a.inicio ?? x.a.fecha).localeCompare(y.a.inicio ?? y.a.fecha) ||
        (x.a.id < y.a.id ? -1 : x.a.id > y.a.id ? 1 : 0) ||
        x.i - y.i,
    );
  for (const { a } of enOrden) {
    if (!a.disciplina && !a.esFuerza) continue;
    const dur = positivoONull(a.duracionS);
    let mejor: SesionSinEmparejar | null = null;
    let mejorDif = Infinity;
    for (const s of sesiones) {
      if (usadas.has(s.id) || s.fecha !== a.fecha) continue;
      if (!s.disciplina && !s.esFuerza) continue;
      if (s.esFuerza ? !a.esFuerza : a.esFuerza || s.disciplina !== a.disciplina) continue;
      const plan = positivoONull(s.duracionS);
      const dif = plan != null && dur != null ? Math.abs(plan - dur) : Infinity;
      if (mejor == null || dif < mejorDif) {
        mejor = s;
        mejorDif = dif;
      }
    }
    if (!mejor) continue;
    usadas.add(mejor.id);
    out.set(mejor.id, a.id);
  }
  return out;
}

/* ------------------------------------------------- Los tres estados (a b c) */

export type EstadoDelHecho = "con-actividad" | "marcado-sin-datos" | "no-hecho";

/**
 * El estado de UNA sesión: (a) con actividad, (b) marcada sin datos, (c) no
 * hecha. `conActividad` = emparejada o casada por día y deporte. Una saltada
 * es (c) aunque tenga actividad: la saltó.
 */
export function estadoDelHecho(status: string, conActividad: boolean): EstadoDelHecho {
  if (status === "skipped") return "no-hecho";
  if (conActividad) return "con-actividad";
  return status === "completed" ? "marcado-sin-datos" : "no-hecho";
}

/** Una actividad de los días de las sesiones, emparejada o no. */
export interface ActividadDelDia extends ActividadSuelta {
  matched_assignment_id: string | null;
}

/** Lo mínimo de una sesión para decidir su estado. */
export interface SesionConEstado extends SesionSinEmparejar {
  status: string;
}

/**
 * id de sesión → id de la actividad que la cumple (emparejada en la base o
 * casada por día y deporte con una suelta). Las que no salen aquí no tienen
 * actividad. Una actividad emparejada con otra sesión no está suelta.
 */
export function actividadDeCadaSesion(
  sesiones: readonly SesionConEstado[],
  actividades: readonly ActividadDelDia[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of actividades) {
    if (a.matched_assignment_id && !out.has(a.matched_assignment_id)) out.set(a.matched_assignment_id, a.id);
  }
  const casadas = casarSueltasDelDia(
    sesiones.filter((s) => s.status !== "skipped" && !out.has(s.id)),
    actividades.filter((a) => !a.matched_assignment_id && !a.manual),
  );
  for (const [s, a] of casadas) out.set(s, a);
  return out;
}

/** Las sesiones (b): marcadas hechas y sin ninguna actividad (ni emparejada ni casada). */
export function marcadasSinDatos<T extends SesionConEstado>(
  sesiones: readonly T[],
  actividades: readonly ActividadDelDia[],
): T[] {
  const con = actividadDeCadaSesion(sesiones, actividades);
  return sesiones.filter((s) => estadoDelHecho(s.status, con.has(s.id)) === "marcado-sin-datos");
}

/* ---------------------------------------- (b) rellenada con lo planificado */

/** Una sesión (b) con lo que tenía planificado. */
export interface SesionMarcadaConPlan extends SesionConEstado {
  /** La duración que manda en lo planificado, en segundos. */
  duracionS: number | null;
  /** La distancia que manda en lo planificado, en metros. */
  metros: number | null;
  /** El TSS planificado (`planned_tss`). */
  tss: number | null;
}

/**
 * Una sesión (b) como si fuera su actividad, con lo PLANIFICADO: su día, su
 * deporte, su duración, su distancia y su TSS. `segun_plan` dice que no es
 * medida. `matched_assignment_id` es la sesión: si el entrenador le corrige el
 * TSS, su corrección manda (`cargaDiaria` descarta la actividad emparejada con
 * una sesión corregida), igual que con una real.
 */
export interface ActividadSegunLoPlanificado {
  id: string;
  start_date_local: string;
  sport_type: string | null;
  moving_time_s: number | null;
  elapsed_time_s: number | null;
  distance_m: number | null;
  total_elevation_gain: number | null;
  tss: number | null;
  matched_assignment_id: string;
  segun_plan: true;
}

/** El `sport_type` con que `sportToDiscipline` / `esDeporteDeFuerza` la reconocen. */
const SPORT_DE: Record<DisciplineCode, string> = { natacion: "Swim", ciclismo: "Ride", carrera: "Run" };

export function actividadSegunLoPlanificado(s: SesionMarcadaConPlan): ActividadSegunLoPlanificado {
  const pos = (n: number | null) => (n != null && Number.isFinite(n) && n > 0 ? n : null);
  return {
    id: `plan:${s.id}`,
    start_date_local: `${s.fecha.slice(0, 10)}T00:00:00`,
    sport_type: s.esFuerza ? "WeightTraining" : s.disciplina ? SPORT_DE[s.disciplina] : null,
    moving_time_s: pos(s.duracionS),
    elapsed_time_s: null,
    distance_m: pos(s.metros),
    total_elevation_gain: null,
    tss: s.tss != null && Number.isFinite(s.tss) && s.tss >= 0 ? s.tss : null,
    matched_assignment_id: s.id,
    segun_plan: true,
  };
}

/** Una actividad leída (`lib/actividades/leer.ts`), con su día y su deporte. */
export function aActividadDelDia(a: {
  id: string;
  start_date_local: string;
  sport_type: string | null;
  matched_assignment_id: string | null;
  moving_time_s?: number | null;
  elapsed_time_s?: number | null;
  manual_pair?: boolean | null;
}): ActividadDelDia {
  return {
    id: a.id,
    fecha: a.start_date_local.slice(0, 10),
    disciplina: sportToDiscipline(a.sport_type),
    esFuerza: esDeporteDeFuerza(a.sport_type),
    duracionS: positivoONull(a.moving_time_s) ?? positivoONull(a.elapsed_time_s),
    inicio: a.start_date_local,
    manual: a.manual_pair === true && !a.matched_assignment_id,
    matched_assignment_id: a.matched_assignment_id,
  };
}

/**
 * Las sesiones (b) de `sesiones` —marcadas y sin actividad entre `actividades`—
 * como lo planificado. Es lo que la carga suma a lo medido: con ellas, lo
 * marcado a mano cuenta su duración, su distancia y su TSS planificados. Las
 * actividades tienen que cubrir los días de las sesiones (si no, una sesión
 * con actividad fuera de la lectura pasaría por (b)).
 */
export function segunLoPlanificadoDeLasMarcadas(
  sesiones: readonly SesionMarcadaConPlan[],
  actividades: ReadonlyArray<Parameters<typeof aActividadDelDia>[0]>,
): ActividadSegunLoPlanificado[] {
  return marcadasSinDatos(sesiones, actividades.map(aActividadDelDia)).map(actividadSegunLoPlanificado);
}

/** ¿Es lo planificado de una sesión (b) y no una actividad medida? */
export function esSegunLoPlanificado(a: object): a is ActividadSegunLoPlanificado {
  return (a as { segun_plan?: unknown }).segun_plan === true;
}

/* -------------------------------------------------------- El tramo con datos */

/** El tramo de días del que tenemos datos suyos: su primera y su última actividad (de cualquier fuente). */
export interface TramoConDatos {
  primera: string;
  ultima: string;
}

/**
 * ¿Tenemos datos de ese día? Solo si cae DENTRO del tramo con datos: desde su
 * primera actividad hasta la última. Dentro, su fuente estaba viva y una
 * sesión sin actividad es una sesión no hecha; fuera, no lo sabemos:
 *  · ANTES de la primera: lo que hizo antes de enlazar su reloj (o de que le
 *    importaran TrainingPeaks) no está aquí — Garmin no trae lo anterior al
 *    emparejado. A Gonzalo le salía en rojo lo que sí completó en TP.
 *  · DESPUÉS de la última: no nos ha llegado nada todavía (la importación
 *    acabó, o intervals.icu aún no le trae nada).
 * `null` = no tiene ninguna actividad: no se juzga ningún día.
 */
export function hayDatoDelDia(fecha: string, tramo: TramoConDatos | null): boolean {
  if (!tramo) return false;
  return fecha >= tramo.primera.slice(0, 10) && fecha <= tramo.ultima.slice(0, 10);
}
