/**
 * UNA ASIGNACIÓN → SUS TRES PARTES, listas para unificar. PURO.
 *
 * ── LO QUE ESTE MÓDULO ARREGLA ──────────────────────────────────────────────
 * `zwo-assignment.ts` ya sabía aplanar una asignación… pero solo por el camino
 * de la SESIÓN COMPUESTA (`assignment.session` → `effectiveSegments`). Medido
 * en su base el 2026-08-28 (solo lectura): **sus 2.716 asignaciones son las
 * 2.716 «celda suelta»** (`assignment.workout`), **cero** sesiones compuestas.
 * O sea que el camino que unificaba lo usaban 0 de 2.716, y el que se usaba de
 * verdad no miraba el calentamiento.
 *
 * Y el calentamiento estaba puesto: **432 de sus 502 bloques declaran
 * `default_warmup_session_id`** y 360 declaran vuelta a la calma. Él los había
 * asociado uno a uno; el fichero salía sin ellos y nada lo decía.
 *
 * Este módulo cubre LOS DOS caminos con la misma regla, para que el fichero
 * diga lo mismo venga de donde venga la asignación.
 *
 * ── LA PRECEDENCIA NO ES NUEVA ──────────────────────────────────────────────
 * Cuál es el calentamiento efectivo (override de la asignación > defecto del
 * bloque > ninguno) lo decide `resolveWarmupCooldown`, **la misma función** que
 * ya usan el desplegable de la ficha y el botón de copiar. No se inventa aquí
 * una segunda regla paralela: dos reglas para elegir la misma pieza es
 * exactamente la divergencia silenciosa que esta casa ya ha pagado dos veces.
 *
 * ── PURO, Y LAS PIEZAS ENTRAN YA LEÍDAS ─────────────────────────────────────
 * Las series de una pieza viven en `session_segments` y hay que leerlas de la
 * base, pero eso NO se hace aquí: entran por parámetro (`notacionesPorSesion`),
 * ya leídas por quien tenga el cliente de Supabase y la RLS del entrenador. Así
 * este módulo se puede probar sin base y sin red, y quien lo llama decide si
 * lee una pieza o las cien de un plan en una sola consulta.
 */

import {
  resolveWarmupCooldown,
} from "@/lib/library/warmup-cooldown-resolver";
import { effectiveSegments } from "@/lib/workouts/effective-segments";
import { workoutDisplayTitle } from "@/lib/workouts/workout-title";
import type { PiezaDelEntreno, ParteDelEntreno } from "@/lib/publish/entreno-unificado";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { lineasLimpias, type MarcoEditado } from "@/lib/workouts/marco-editado";
import { principalConMarco } from "@/lib/workouts/marco-del-entreno";
import { disciplinaDeUnLibre, partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { yaLlevaGomas } from "@/lib/publish/linea-de-gomas";

/** Notaciones de las series de una pieza, en orden, indexadas por sesión. */
export type NotacionesPorSesion = ReadonlyMap<string, readonly string[]>;

/** Lo que hace falta para escribir el fichero de una asignación. */
export interface EntrenoDeAsignacion {
  titulo: string;
  discipline: DisciplineCode;
  piezas: PiezaDelEntreno[];
  /** Las sesiones-pieza que se han usado (para saber si faltó leer alguna). */
  sesionesUsadas: string[];
}

/**
 * La notación del PRINCIPAL, y solo la del principal.
 *
 * La quiere `contextoDeEjecucion`, que deriva el «subiendo puerto» re-parseando
 * el texto. Y tiene que ser el principal a secas, no la descripción unificada:
 * el contexto ANOTA la serie que se entrena, y dársela mezclada con los rótulos
 * («Calentamiento:», «Principal:») y con el texto de las piezas es darle a
 * parsear algo que él nunca escribió de una pieza. Antes del 2026-08-29 recibía
 * `workouts.description`, que es exactamente esto; se mantiene igual.
 */
export function notacionPrincipalDe(entreno: EntrenoDeAsignacion): string {
  return entreno.piezas
    .filter((p) => p.parte === "main")
    .map((p) => (p.notacion ?? "").trim())
    .filter(Boolean)
    .join("\n");
}

/** `segment_kind` → parte del entreno. Transición y libre cuentan como principal. */
function parteDeSegmento(kind: string): ParteDelEntreno {
  if (kind === "warmup") return "warmup";
  if (kind === "cooldown") return "cooldown";
  return "main";
}

/**
 * Los ids de sesión-pieza que hay que leer ANTES de llamar a
 * `entrenoDeAsignacion`, para que quien tenga la base los pida todos de una vez
 * en lugar de una consulta por asignación.
 */
export function sesionesPiezaDe(assignment: AssignmentRow): string[] {
  // Una sesión compuesta trae sus segmentos dentro: no hay nada que leer aparte.
  if (assignment.session) return [];
  // Con el marco que él editó, las piezas son las suyas: tampoco.
  if (assignment.marco_editado) return [];
  const bloque = assignment.workout?.block;
  const { warmup_session_id, cooldown_session_id } = resolveWarmupCooldown(
    assignment.override_warmup_session_id,
    assignment.override_cooldown_session_id,
    bloque?.default_warmup_session_id,
    bloque?.default_cooldown_session_id,
  );
  return [warmup_session_id, cooldown_session_id].filter((id): id is string => id != null);
}

/**
 * Una asignación → título, disciplina y sus tres partes en orden.
 *
 * `null` cuando no hay disciplina (entreno libre, fuerza): sin ella no se puede
 * ni elegir formato ni resolver zonas, y solo cabe el texto que ya compone
 * `sessionToPlainText`.
 */
export function entrenoDeAsignacion(input: {
  assignment: AssignmentRow;
  notacionesPorSesion?: NotacionesPorSesion;
  /**
   * La línea de gomas de hombro que le toca a esta asignación
   * (`lineaDeGomasDelDia`, `linea-de-gomas.ts`): quien llama sabe cuáles son
   * las otras asignaciones del día; este módulo no. Va la primera del
   * calentamiento, como texto sin pasos, y solo si ninguna pieza ya trae las
   * gomas escritas por el entrenador.
   */
  lineaPrevia?: string | null;
}): EntrenoDeAsignacion | null {
  const entreno = entrenoSinLineaPrevia(input);
  return entreno ? conLineaDeGomas(entreno, input.lineaPrevia) : null;
}

/** Pone la línea de gomas delante del calentamiento de un entreno de natación, si no está ya. */
function conLineaDeGomas(entreno: EntrenoDeAsignacion, linea: string | null | undefined): EntrenoDeAsignacion {
  if (!linea?.trim() || entreno.discipline !== "natacion") return entreno;
  if (yaLlevaGomas(entreno.piezas.map((p) => p.notacion))) return entreno;
  return { ...entreno, piezas: [{ parte: "warmup", notacion: linea, sinMedir: true }, ...entreno.piezas] };
}

function entrenoSinLineaPrevia(input: {
  assignment: AssignmentRow;
  notacionesPorSesion?: NotacionesPorSesion;
}): EntrenoDeAsignacion | null {
  const { assignment, notacionesPorSesion } = input;

  /* ---------------------------------------------------------------------- */
  /* Camino A — sesión compuesta: sus segmentos YA vienen dentro.            */
  /* ---------------------------------------------------------------------- */
  if (assignment.session) {
    const session = assignment.session;
    if (!isDisciplineCode(session.discipline.code)) return null;

    // `effectiveSegments` aplica el override SUSTITUYENDO (nunca añadiendo), y
    // ya devuelve los segmentos en orden global.
    const ordenados = effectiveSegments({
      base: session.segments,
      overrideWarmup: assignment.override_warmup_session?.segments ?? null,
      overrideCooldown: assignment.override_cooldown_session?.segments ?? null,
    });

    const piezas: PiezaDelEntreno[] = [];
    if (session.notes?.trim()) {
      piezas.push({ parte: "main", notacion: session.notes });
    }
    for (const seg of ordenados) {
      piezas.push({
        parte: parteDeSegmento(seg.segment_kind),
        notacion: seg.workout?.description ?? seg.custom_description,
        structure: seg.workout?.structure,
      });
    }
    return {
      titulo: session.name,
      discipline: session.discipline.code,
      piezas,
      sesionesUsadas: [],
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Camino B — celda suelta: las 2.716 de hoy. Aquí es donde faltaba todo.  */
  /* ---------------------------------------------------------------------- */
  const w = assignment.workout;
  if (!w) return libreConMarco(assignment);
  const bloque = w.block;
  if (!isDisciplineCode(bloque?.disc_code)) return null;

  const titulo =
    workoutDisplayTitle({
      disciplineCode: bloque.disc_code,
      objectiveName: bloque.obj_name ?? null,
      description: w.description,
    }) ?? `Entrenamiento #${w.id}`;

  const resolucion = resolveWarmupCooldown(
    assignment.override_warmup_session_id,
    assignment.override_cooldown_session_id,
    bloque.default_warmup_session_id,
    bloque.default_cooldown_session_id,
  );

  const piezas: PiezaDelEntreno[] = [];
  const sesionesUsadas: string[] = [];

  // EL MARCO QUE ÉL EDITÓ («Pide un entreno», `marco_editado`) manda sobre las
  // piezas del bloque: su antes, la principal de esta fila y su después.
  const marco = assignment.marco_editado;
  if (marco) {
    piezas.push(...piezasConMarco(marco, w.description ?? "", w.structure, bloque.disc_code));
    return { titulo, discipline: bloque.disc_code, piezas, sesionesUsadas };
  }

  function anadirPieza(parte: ParteDelEntreno, sessionId: string | null): void {
    if (!sessionId) return;
    const notaciones = notacionesPorSesion?.get(sessionId);
    if (!notaciones || notaciones.length === 0) return;
    sesionesUsadas.push(sessionId);
    for (const notacion of notaciones) piezas.push({ parte, notacion });
  }

  anadirPieza("warmup", resolucion.warmup_session_id);
  // El principal SÍ trae su árbol guardado: manda sobre volver a medir el texto.
  piezas.push({ parte: "main", notacion: w.description, structure: w.structure });
  anadirPieza("cooldown", resolucion.cooldown_session_id);

  return { titulo, discipline: bloque.disc_code, piezas, sesionesUsadas };
}

/**
 * Las tres partes con el marco que él editó o aceptó: su antes, la principal
 * (con la recuperación entre series que aceptó, `principalConMarco`; entonces
 * el árbol guardado ya no es el de la notación y se vuelve a medir) y su después.
 */
export function piezasConMarco(
  marco: MarcoEditado,
  principal: string,
  structure: unknown,
  disciplina: DisciplineCode,
): PiezaDelEntreno[] {
  const conRec = principalConMarco(principal, marco, disciplina);
  return [
    ...lineasLimpias(marco.antes).map((notacion): PiezaDelEntreno => ({ parte: "warmup", notacion })),
    conRec === principal ? { parte: "main", notacion: principal, structure } : { parte: "main", notacion: conRec },
    ...lineasLimpias(marco.despues).map((notacion): PiezaDelEntreno => ({ parte: "cooldown", notacion })),
  ];
}

/**
 * Camino C — un LIBRE con su marco (25-oct, «que nuestro editor lo pida»): lo
 * que él escribió (el cuerpo, sin la cabecera «Ciclismo · …») y el marco que
 * aceptó en el editor. Así lo que llega a intervals.icu y al reloj lleva el
 * calentamiento, las recuperaciones y la vuelta, y su duración cuadra. Sin
 * marco, o sin cabecera de disciplina de resistencia, `null`: el texto de
 * siempre (`sessionToPlainText`).
 */
function libreConMarco(assignment: AssignmentRow): EntrenoDeAsignacion | null {
  if (!assignment.marco_editado) return null;
  return entrenoDelLibre(assignment);
}

/**
 * Un LIBRE de resistencia → sus piezas: con su marco aceptado, el camino C de
 * arriba; sin marco, lo que él escribió (el cuerpo, sin la cabecera) como la
 * principal, para que intervals.icu lo reciba con su deporte y, si el lector
 * lo lee ENTERO, con sus pasos (la decisión de medir es de quien publica:
 * `assignmentToIcuEvent`, `icu-payload.ts`).
 *
 * El deporte: el propio de la asignación o su cabecera (`disciplinaDeUnLibre`).
 * `null` si no es un Libre, si es fuerza o si no hay cuerpo que escribir.
 * Con la línea de gomas de los días de nado, como cualquier otro entreno.
 */
export function entrenoDelLibre(assignment: AssignmentRow, lineaPrevia?: string | null): EntrenoDeAsignacion | null {
  if (assignment.session || assignment.workout) return null;
  const disciplina = disciplinaDeUnLibre(assignment);
  if (!disciplina || !isDisciplineCode(disciplina)) return null;
  const texto = assignment.custom_description ?? "";
  const { cabecera, cuerpo } = partirLibre(texto);
  const principal = cuerpo.trim();
  if (!principal) return null;
  const titulo = cabecera?.trim() || (principal.split("\n", 1)[0] ?? principal).trim().slice(0, 80);
  const marco = assignment.marco_editado;
  const piezas: PiezaDelEntreno[] = marco
    ? piezasConMarco(marco, principal, undefined, disciplina)
    : [{ parte: "main", notacion: principal }];
  return conLineaDeGomas({ titulo, discipline: disciplina, piezas, sesionesUsadas: [] }, lineaPrevia);
}
