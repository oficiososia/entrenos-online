/**
 * LO PLANIFICADO DEL CORPUS → EL CALENDARIO, COMO ENTRENO «LIBRE» — qué fila
 * de `workout_assignments` sale de cada sesión planificada de TrainingPeaks
 * (`corpus_sesiones`) y qué plan la recibe. PURO: sin BD, sin reloj.
 *
 * Decisión del entrenador, 22-oct-2026 (opción A): lo planificado de sep-oct
 * de sus atletas entra en SU calendario para poder duplicar semanas y seguir
 * planificando desde ahí. Entra como el entreno «Libre» que él pone a mano
 * (`assignWorkout`, app/(app)/periodization/actions.ts: `custom_description`
 * + `is_manual_override`), NO como un `workouts` nuevo: todo `workouts` es una
 * casilla del catálogo y meter 194 sesiones de TP ahí sería un segundo concepto
 * de entreno en su biblioteca. Consecuencia sabida: el Libre guarda el TEXTO y
 * la duración y la distancia, no la estructura del lector. Los totales por
 * disciplina lo cuentan por su CABECERA (la primera línea, «Ciclismo · …»:
 * `disciplinaDelLibre`, lib/periodization/disciplina-del-libre.ts, que lee
 * estas mismas etiquetas): su sesión y su duración en su deporte, la fuerza
 * como sesión de fuerza. Su TSS, no (no hay estructura ni zona con qué
 * estimarlo): cuenta como «sin TSS».
 *
 * ## El texto del Libre
 *
 *   · Resistencia: primera línea = la disciplina (y el título de TP si es suyo,
 *     no el que TP pone por defecto); debajo, la descripción TAL CUAL.
 *   · Bici o carrera SIN texto: el rodaje en Z1 por su duración
 *     (`rodajeDeSesionSinTexto`, la regla dictada el 22-oct; no se reescribe
 *     aquí), con su notación (`120'Z1`).
 *   · Nado SIN MÁS TEXTO que `0W`/`open water`/`variiaados`: nado libre de su
 *     duración (`nadoLibreDeSuDuracion`, la regla del 24-oct), con su notación
 *     (`45'Z1 OW`, `45' variado`).
 *   · Fuerza: «Fuerza · <su título>» y los ejercicios debajo. El prefijo es
 *     A PROPÓSITO: su título de TP es una dosis (`3 x 8 (20) ~65% 1RM. R:1m30`,
 *     el formato que el motor copió de él) y una fila con ese título al
 *     principio la app la toma por FUERZA DEL MOTOR (`esFuerzaDelMotor`,
 *     semanas-del-entrenador.ts): sale como «máquina», «Rellenar foto» la
 *     puede rehacer y «Duplicar semana» le cambia el título por el del motor.
 *     Es suya, no del motor; los totales la cuentan como fuerza por su
 *     cabecera (`disciplinaDelLibre`). Medido en pantalla el 22-oct-2026.
 *   · Duración planificada → `planned_duration_s`; distancia planificada →
 *     `planned_distance_m` (columna del 23-oct-2026, decisión del entrenador),
 *     solo en natación, bici y carrera. En carrera TP la calcula desde el
 *     ritmo (sesion-sin-texto.ts): se guarda igual, es lo que él planificó en
 *     TP. Las ya importadas sin ella las rellena
 *     `scripts/rellenar-distancia-planificada-tp.ts` (`distanciasARellenar`).
 *   · Nada que medir (sin texto y sin rodaje posible: un nado vacío, un tipo
 *     que no es nado/bici/carrera/fuerza) → no entra, con su motivo.
 *
 * ## Idempotente
 *
 * Una sesión YA ESTÁ si el atleta tiene en esa fecha una fila con el mismo
 * texto (`yaEsta`). Re-ejecutar no crea nada.
 *
 * ## El plan que la recibe
 *
 * `estructuraConSemanasPrevias`: la estructura del plan del GRUPO (la misma
 * copia que hace «Aplicar» para un atleta sin plan, `estructuraParaElAtleta`)
 * con un bloque de BASE delante que cubre desde el lunes de su primera sesión
 * hasta la víspera del plan del grupo. Las semanas del grupo quedan idénticas,
 * así que «Aplicar» encuentra su semana en cada hueco.
 *
 * Lo llama `planificadas-al-calendario-escritura.ts` (y el script
 * `scripts/importar-planificado-tp.ts`).
 */

import type { BloqueDelPlan, EstructuraDelPlan, SemanaDelPlan } from "@/lib/grupos/estructura-del-plan";
import { lunesDe } from "@/lib/grupos/estructura-del-plan";
import { shiftIso } from "@/lib/periodization/utils";
import { sportToDiscipline } from "@/lib/workouts/import-trainingpeaks";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { nadoLibreDeSuDuracion, rodajeDeSesionSinTexto } from "@/lib/workouts/sesion-sin-texto";
import { ETIQUETA_DEL_LIBRE, ETIQUETA_DEL_LIBRE_DE_FUERZA } from "@/lib/periodization/disciplina-del-libre";

/** Una sesión planificada del corpus (las columnas que se leen). */
export interface SesionPlanificada {
  workout_day: string;
  tipo: string | null;
  titulo: string | null;
  descripcion: string | null;
  duracion_planificada_h: number | null;
  /** Ausente en lecturas viejas: entonces el Libre sale sin distancia. */
  distancia_planificada_m?: number | null;
}

/** La fila Libre que sale de una sesión. */
export interface LibreDeTp {
  fecha: string;
  texto: string;
  duracionS: number | null;
  /** Metros planificados en TP (`null` = no los fijó; la fuerza nunca). */
  distanciaM: number | null;
  /** Lo que es, para contarlo: la disciplina, «fuerza», o «rodaje» (sin texto). */
  clase: DisciplineCode | "fuerza";
  rodaje: boolean;
}

export type ResultadoDeSesion = { ok: true; libre: LibreDeTp } | { ok: false; fecha: string; motivo: string };

/** La cabecera la LEE la cuenta única (`disciplinaDelLibre`): una sola definición. */
const ETIQUETA = ETIQUETA_DEL_LIBRE;

/** Los títulos que pone TrainingPeaks cuando él no escribe ninguno. */
const TITULOS_POR_DEFECTO = new Set(
  ["road cycling", "cycling", "running", "run", "bike", "swim", "swimming", "strength"],
);

function tituloSuyo(titulo: string | null): string | null {
  const t = (titulo ?? "").trim();
  if (!t) return null;
  return TITULOS_POR_DEFECTO.has(t.toLowerCase()) ? null : t;
}

/** Los metros de TP si son un número > 0 (y no absurdos: menos de 1.000 km). */
export function distanciaDe(m: number | string | null | undefined): number | null {
  if (m == null) return null;
  const v = Number(m);
  return Number.isFinite(v) && v > 0 && v < 1_000_000 ? Math.round(v) : null;
}

function duracionDe(h: number | null): number | null {
  if (h == null || !Number.isFinite(h) || h <= 0) return null;
  const s = Math.round(h * 3600);
  return s > 0 && s <= 86_400 ? s : null;
}

/** El Libre de UNA sesión planificada. PURA. */
export function libreDeSesionPlanificada(s: SesionPlanificada): ResultadoDeSesion {
  const tipo = (s.tipo ?? "").trim();
  const descripcion = (s.descripcion ?? "").trim();
  const duracionS = duracionDe(s.duracion_planificada_h);

  if (tipo.toLowerCase() === "strength") {
    const titulo = (s.titulo ?? "").trim();
    if (titulo === "" && descripcion === "") return { ok: false, fecha: s.workout_day, motivo: "fuerza sin título ni texto" };
    const lineas = [titulo === "" ? ETIQUETA_DEL_LIBRE_DE_FUERZA : `${ETIQUETA_DEL_LIBRE_DE_FUERZA} · ${titulo}`, descripcion].filter((x) => x !== "");
    return { ok: true, libre: { fecha: s.workout_day, texto: lineas.join("\n"), duracionS, distanciaM: null, clase: "fuerza", rodaje: false } };
  }

  const disc = sportToDiscipline(tipo);
  const distanciaM = distanciaDe(s.distancia_planificada_m);
  if (!disc) return { ok: false, fecha: s.workout_day, motivo: `tipo de TP sin sitio: «${tipo || "vacío"}»` };

  const cabecera = [ETIQUETA[disc], tituloSuyo(s.titulo)].filter(Boolean).join(" · ");
  const libre = nadoLibreDeSuDuracion({ discipline: disc, descripcion, duracionPlanificadaH: s.duracion_planificada_h });
  if (libre) {
    // No es un rodaje (eso es bici/carrera sin texto): cuenta como su nado.
    return {
      ok: true,
      libre: { fecha: s.workout_day, texto: `${cabecera}\n${libre.notacion}`, duracionS: libre.duracionS, distanciaM, clase: disc, rodaje: false },
    };
  }
  if (descripcion !== "") {
    return { ok: true, libre: { fecha: s.workout_day, texto: `${cabecera}\n${descripcion}`, duracionS, distanciaM, clase: disc, rodaje: false } };
  }
  const rodaje = rodajeDeSesionSinTexto({ discipline: disc, descripcion: s.descripcion, duracionPlanificadaH: s.duracion_planificada_h });
  if (!rodaje) return { ok: false, fecha: s.workout_day, motivo: `${ETIQUETA[disc].toLowerCase()} sin texto ni duración` };
  return {
    ok: true,
    libre: { fecha: s.workout_day, texto: `${cabecera}\n${rodaje.notacion}`, duracionS: rodaje.duracionS, distanciaM, clase: disc, rodaje: true },
  };
}

/** ¿Esta fila de TP ya está en su calendario? Misma fecha y mismo texto. PURA. */
export function yaEsta(libre: Pick<LibreDeTp, "fecha" | "texto">, existentes: ReadonlyArray<{ scheduled_date: string; custom_description: string | null }>): boolean {
  return existentes.some((e) => e.scheduled_date === libre.fecha && (e.custom_description ?? "") === libre.texto);
}

/**
 * La estructura del plan de un atleta que entra con lo planificado de TP:
 * la del grupo, con un bloque de base delante desde `primeraFecha` (su
 * lunes) hasta la víspera del grupo. Si su primera sesión ya cae dentro del
 * plan del grupo, la del grupo tal cual. `faseBase` = el id de `training_phases`
 * con code `base`. PURA.
 */
export function estructuraConSemanasPrevias(delGrupo: EstructuraDelPlan, primeraFecha: string, faseBase: number): EstructuraDelPlan {
  const inicio = lunesDe(primeraFecha);
  if (inicio >= delGrupo.start_date) return { ...delGrupo, bloques: delGrupo.bloques.map((b) => ({ ...b })), semanas: delGrupo.semanas.map((s) => ({ ...s })) };
  const previo: BloqueDelPlan = {
    phase_id: faseBase,
    start_date: inicio,
    end_date: shiftIso(delGrupo.start_date, -1),
    order_index: 0,
    loading_pattern: null,
  };
  const semanasPrevias: SemanaDelPlan[] = [];
  for (let ws = inicio; ws < delGrupo.start_date; ws = shiftIso(ws, 7)) {
    semanasPrevias.push({ bloque: 0, week_start: ws, microcycle_type: null });
  }
  return {
    start_date: inicio,
    end_date: delGrupo.end_date,
    bloques: [previo, ...delGrupo.bloques.map((b) => ({ ...b, order_index: b.order_index + 1 }))],
    semanas: [...semanasPrevias, ...delGrupo.semanas.map((s) => ({ ...s, bloque: s.bloque + 1 }))],
  };
}

/** Una asignación del atleta que puede recibir la distancia (las columnas que se leen). */
export interface AsignacionConDistancia {
  id: string;
  scheduled_date: string;
  custom_description: string | null;
  planned_distance_m: number | string | null;
}

/**
 * EL RELLENO de la distancia en los Libres YA importados (antes del 23-oct no
 * se guardaba). Casa cada Libre de TP con su asignación por el MISMO criterio
 * con el que se creó (`yaEsta`: misma fecha y mismo texto) y devuelve qué
 * escribir. Idempotente y conservador:
 *   · solo donde la asignación NO tiene distancia (nunca pisa);
 *   · solo si el Libre la trae;
 *   · si una fecha+texto casa con más de un Libre o con más de una
 *     asignación, no se toca (no se sabe cuál es cuál).
 * PURA.
 */
export function distanciasARellenar(
  libres: ReadonlyArray<Pick<LibreDeTp, "fecha" | "texto" | "distanciaM">>,
  existentes: ReadonlyArray<AsignacionConDistancia>,
): { rellenar: Array<{ id: string; distanciaM: number }>; ambiguas: number } {
  const clave = (fecha: string, texto: string) => `${fecha}\u0000${texto}`;
  const libresPorClave = new Map<string, number>();
  for (const l of libres) libresPorClave.set(clave(l.fecha, l.texto), (libresPorClave.get(clave(l.fecha, l.texto)) ?? 0) + 1);
  const filasPorClave = new Map<string, AsignacionConDistancia[]>();
  for (const e of existentes) {
    const k = clave(e.scheduled_date, e.custom_description ?? "");
    (filasPorClave.get(k) ?? filasPorClave.set(k, []).get(k)!).push(e);
  }
  const rellenar: Array<{ id: string; distanciaM: number }> = [];
  let ambiguas = 0;
  for (const l of libres) {
    if (l.distanciaM == null) continue;
    const k = clave(l.fecha, l.texto);
    const filas = filasPorClave.get(k) ?? [];
    if (filas.length === 0) continue;
    if (filas.length > 1 || (libresPorClave.get(k) ?? 0) > 1) {
      ambiguas++;
      continue;
    }
    if (filas[0]!.planned_distance_m != null) continue;
    rellenar.push({ id: filas[0]!.id, distanciaM: l.distanciaM });
  }
  return { rellenar, ambiguas };
}
