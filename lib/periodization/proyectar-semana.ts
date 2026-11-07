/**
 * proyectar-semana.ts — "Duplicar y PROGRESAR": qué peldaño le toca a cada
 * entreno de la semana base cuando esa semana se proyecta sobre otra semana
 * del plan.
 *
 * Contexto (docs/specs/semana-base-progresiones/propuesta.md): el entrenador
 * planifica COPIANDO Y PEGANDO semanas y cambiándolas a mano. Duplicar
 * (`duplicate-week.ts`) copia IDÉNTICO; este módulo es el "y las cambia".
 *
 * QUIÉN DECIDE EL PELDAÑO: `peldanoDeLaSemana` (progresion-por-orden.ts), por
 * SU orden en la biblioteca — carga hacia delante, descarga hacia atrás, lo que
 * él elige en el selector manda. Decisión suya del 15-oct-2026: la dureza
 * calculada ya NO elige aquí (medía mal su notación de bici y carrera); el
 * motor de siembra (`assignCatalogWorkouts`) sigue con la suya.
 *
 * Lo llaman `duplicar-semanas.ts` (el pegado, su resumen previo y el «Poner»
 * del sugeridor) y `sugeridor-de-huecos.ts` (lo que el panel enseña antes de
 * «Poner»). Todos pasan por `proyectarFila`, así que lo enseñado es lo escrito.
 *
 * Lo que NO hace: cruzar niveles. La escalera es la de SU nivel; el salto de
 * nivel lo decide él (`project_ley_de_bajar_nivel`).
 *
 * PURO: sin Supabase, sin fechas, sin LLM. El caller trae el índice del
 * catálogo y la posición de la semana destino; aquí solo se decide.
 */

import type { PlanPhase } from "./discipline-volume";
import { factorDeDescarga } from "./factor-de-descarga";
import { esCeldaDeRotacion } from "./siguiente-peldano";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import {
  escaleraDelNivel,
  peldanoDeLaSemana,
  type DesdeSuEleccion,
  type EstadoDelPeldano,
  type PasosPorOrden,
} from "./progresion-por-orden";
import { STRENGTH_LADDER, strengthDoseForStep, strengthStepForWeek } from "./strength-volume";

/* -------------------------------------------------------------------------- */
/* La semana destino                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Lo que hay que saber de la semana DESTINO para dar el paso. Sale de piezas
 * que el motor ya calcula: `mesocycleWeekPositions` (weekInBlock, loadWeeks) y
 * `deloadByMicro` (microcycles.microcycle_type con la derivación de
 * `resolveWeekPlansByMicrocycle` como respaldo) — ver assign-catalog-workouts.ts.
 */
export interface SemanaDestino {
  /** ¿Es semana de descarga? (REC/RECU/AJUSTE.) */
  deload: boolean;
  /** Fase del mesociclo destino. */
  phase: PlanPhase;
  /** Semanas de CARGA del ciclo de carga de la semana destino (3 en un 3+1). */
  loadWeeksInBlock: number;
  /** Posición 1-based de la semana destino dentro de su mesociclo. */
  weekInBlock: number;
  /** Semanas del mesociclo destino (carga y descarga). */
  weeksInBlock?: number;
  /**
   * PASOS DESDE LA SEMANA BASE, contados por quien pega (opcional). Lo pone
   * «Duplicar a varias semanas» (`pasosRelativosDesdeLaBase`,
   * duplicate-week.ts): semana+1 = 1 paso, semana+2 = 2… desde la semana que
   * escribió él, y reiniciando en cada bloque nuevo (decisión del entrenador,
   * 12-oct-2026). Ausente = `weekInBlock − 1` acotado a las semanas de carga.
   */
  pasosDesdeLaBase?: number;
  /**
   * El bloque (mesociclo) de la semana destino. Lo usa quien pega a varias
   * semanas para que una elección suya arrastre a las semanas siguientes del
   * MISMO bloque y no a las del siguiente, que reinicia en su peldaño.
   */
  bloqueId?: string;
  /**
   * ¿Semana de ENTRADA? (la primera del ciclo siguiente, carga suave, puesta a
   * mano en el mapa). Se proyecta como una de carga en la que la escalera
   * vuelve a arrancar (`pasosDesdeLaBase` = 0) y corta la cadena de sus
   * elecciones anteriores: las semanas de carga que siguen cuentan desde ella.
   */
  entrada?: boolean;
}

/* -------------------------------------------------------------------------- */
/* El resultado, por fila                                                      */
/* -------------------------------------------------------------------------- */

/**
 * POR QUÉ esa fila acaba donde acaba: el estado de la política
 * (`EstadoDelPeldano`) o, si no es un peldaño de catálogo, cuál de los dos
 * casos. Vocabulario cerrado declarado en código (NUCLEO-PERIODIZACION.md §1.0
 * regla 3).
 */
export type MotivoDeProyeccion =
  | EstadoDelPeldano
  /** El entreno no se pudo situar en el índice del catálogo (workout borrado, índice incompleto). */
  | "sin_celda"
  /** Fuerza, sesión de biblioteca o texto libre: no es un peldaño de catálogo. */
  | "no_es_de_catalogo";

/** Qué le pasa a UNA fila de la semana base al proyectarla. */
export interface ProyeccionDeFila {
  /** `workout_assignments.id` de la fila ORIGEN. */
  sourceId: string;
  workoutIdOrigen: number | null;
  /** El peldaño que se escribirá. Igual al origen cuando no hay progresión posible. */
  workoutIdDestino: number | null;
  /** Posición 1-based del peldaño ORIGEN dentro de su escalera. `null` = no está en ella. */
  peldanoOrigen: number | null;
  /** Posición 1-based del peldaño DESTINO. `null` = no hay escalera que recorrer. */
  peldanoDestino: number | null;
  /** Nº de peldaños de su nivel. */
  totalPeldanos: number;
  /** Sus peldaños del nivel (`workoutId`), en su orden: lo que ofrece el selector. */
  escalera: number[];
  /** Código de zona ("Z1".."Z8") del nivel. */
  zona: string | null;
  motivo: MotivoDeProyeccion;
  /** `true` solo si el `workout_id` cambia de verdad. */
  cambia: boolean;
}

/* -------------------------------------------------------------------------- */
/* A) Proyectar UNA fila                                                       */
/* -------------------------------------------------------------------------- */

/**
 * CUÁNTOS pasos semanales separan la semana destino de la semana base.
 *
 * Con `pasosDesdeLaBase` (quien pega lo cuenta) se respeta tal cual, sin
 * negativos: el TECHO lo pone la escalera. Sin él, `weekInBlock − 1` acotado a
 * las semanas de CARGA del ciclo (en un 3+1, a 2) — el contrato del sugeridor
 * cuando propone una celda para la semana del bloque. Acotar, nunca ciclar.
 */
export function pasosDesdeElAncla(semana: SemanaDestino): number {
  if (semana.pasosDesdeLaBase != null && Number.isFinite(semana.pasosDesdeLaBase)) {
    return Math.max(0, Math.floor(semana.pasosDesdeLaBase));
  }
  const cargas = Number.isFinite(semana.loadWeeksInBlock)
    ? Math.floor(semana.loadWeeksInBlock)
    : 1;
  const tope = Math.max(1, cargas - 1);
  const crudo = Number.isFinite(semana.weekInBlock) ? Math.floor(semana.weekInBlock) - 1 : 0;
  return Math.max(0, Math.min(tope, crudo));
}

/**
 * «REPITE ESTA SEMANA» (decisión del entrenador del 22-oct-2026, encuesta,
 * pregunta 5: en sus planes repite tal cual el 19 % de las veces, rachas de 1-2
 * semanas, docs/investigacion/progresion-historico-vs-app.md §1.2): la semana
 * destino con UN paso menos, es decir, el peldaño que le tocó a la semana
 * anterior del bloque. La descarga no cambia (baja igual). Lo usa «Poner la
 * semana» (`EntradaDePoner.repetir`); «Duplicar» repite copiando tal cual (sin
 * «Progresar»), así que no lo necesita.
 */
export function semanaQueRepite(semana: SemanaDestino): SemanaDestino {
  return { ...semana, pasosDesdeLaBase: Math.max(0, pasosDesdeElAncla(semana) - 1) };
}

/**
 * Qué peldaño le toca a `workoutId` en la semana `semana`, arrancando del
 * peldaño que puso ÉL y avanzando por SU orden (`peldanoDeLaSemana`).
 *
 * Nunca lanza: cualquier dato raro degrada a "se queda como está" con su
 * `motivo` puesto. Proyectar NUNCA puede empeorar la semana que él escribió.
 */
export function proyectarFila(args: {
  sourceId: string;
  workoutId: number | null;
  /** Índice del catálogo (`loadCatalogIndex`). */
  index: readonly CatalogBlockRow[];
  semana: SemanaDestino;
  /** Lo que ha elegido él para esta fila en esta semana (selector del diálogo). */
  elegido?: number | null;
  /** Su última elección en una semana de carga anterior del MISMO bloque. */
  desde?: DesdeSuEleccion | null;
  pasosPorOrden?: Partial<PasosPorOrden>;
}): ProyeccionDeFila {
  const { sourceId, workoutId, index, semana } = args;

  const base: ProyeccionDeFila = {
    sourceId,
    workoutIdOrigen: workoutId,
    workoutIdDestino: workoutId,
    peldanoOrigen: null,
    peldanoDestino: null,
    totalPeldanos: 0,
    escalera: [],
    zona: null,
    motivo: "no_es_de_catalogo",
    cambia: false,
  };

  // Fuerza (workout_id null), sesión de biblioteca o texto libre: no es un
  // peldaño de catálogo. La fuerza tiene su PROPIA escalera y se re-dosifica
  // aparte (`redosificarFuerza`).
  if (workoutId == null) return base;

  const block = index.find((r) => r.workoutId === workoutId);
  if (!block) return { ...base, motivo: "sin_celda" };

  const escalera = escaleraDelNivel(index, workoutId);
  const zona = block.zoneCode || null;
  const sel = peldanoDeLaSemana({
    escalera,
    base: workoutId,
    pasos: pasosDesdeElAncla(semana),
    descarga: semana.deload,
    zona,
    elegido: args.elegido ?? null,
    desde: args.desde ?? null,
    pasosPorOrden: args.pasosPorOrden,
    factorDescarga: factorDeDescarga(semana.loadWeeksInBlock),
    rotacion: esCeldaDeRotacion(block.progressionSemantics),
  });
  // Sin escalera que lo contenga (un índice sin `variation_index`): se queda
  // como está y se dice — nunca se inventa un entreno.
  if (!sel) return { ...base, zona, motivo: "sin_celda" };

  return {
    sourceId,
    workoutIdOrigen: workoutId,
    workoutIdDestino: sel.workoutId,
    peldanoOrigen: sel.posicionBase,
    peldanoDestino: sel.posicion,
    totalPeldanos: sel.total,
    escalera: escalera.map((r) => r.workoutId),
    zona,
    motivo: sel.estado,
    cambia: sel.workoutId !== workoutId,
  };
}

/* -------------------------------------------------------------------------- */
/* B) Proyectar la SEMANA entera                                               */
/* -------------------------------------------------------------------------- */

/** Lo mínimo que hace falta de una fila de la semana base para proyectarla. */
export interface FilaAProyectar {
  id: string;
  workout_id: number | null;
}

/**
 * Proyecta todas las filas de la semana base sobre la semana destino. Cada fila
 * avanza desde SU peldaño: dos sesiones del mismo nivel con peldaños distintos
 * siguen cada una su camino, y dos con el mismo peldaño reciben el mismo — es
 * la semana que escribió él, unos pasos más allá.
 *
 * `elecciones` y `desde` van por `sourceId` (la fila ORIGEN).
 */
export function proyectarSemana(args: {
  filas: readonly FilaAProyectar[];
  index: readonly CatalogBlockRow[];
  semana: SemanaDestino;
  elecciones?: ReadonlyMap<string, number>;
  desde?: ReadonlyMap<string, DesdeSuEleccion>;
  pasosPorOrden?: Partial<PasosPorOrden>;
}): ProyeccionDeFila[] {
  const { filas, index, semana } = args;
  return filas.map((fila) =>
    proyectarFila({
      sourceId: fila.id,
      workoutId: fila.workout_id,
      index,
      semana,
      elegido: args.elecciones?.get(fila.id) ?? null,
      desde: args.desde?.get(fila.id) ?? null,
      pasosPorOrden: args.pasosPorOrden,
    }),
  );
}

/**
 * Aplica la proyección a las filas ORIGEN antes de que `duplicate-week.ts` las
 * mapee al día destino. Se sustituye SOLO el `workout_id`: día, hora,
 * calentamiento, vuelta a la calma y carga por sesión siguen siendo los suyos
 * (propuesta §3.4). Una fila sin proyección utilizable viaja intacta.
 *
 * Genérico sobre el shape de la fila para no arrastrar `CopyableAssignmentFields`
 * hasta este módulo puro.
 */
export function aplicarProyeccion<T extends { id: string; workout_id: number | null }>(
  filas: readonly T[],
  proyeccion: readonly ProyeccionDeFila[],
): T[] {
  const porId = new Map(proyeccion.map((p) => [p.sourceId, p]));
  return filas.map((f) => {
    const p = porId.get(f.id);
    if (!p || !p.cambia || p.workoutIdDestino == null) return f;
    return { ...f, workout_id: p.workoutIdDestino };
  });
}

/* -------------------------------------------------------------------------- */
/* C) Lo que se enseña ANTES de escribir                                      */
/* -------------------------------------------------------------------------- */

/**
 * Por qué una línea de la tabla acaba donde acaba: el motivo de la proyección
 * o, en el plan del grupo, `fijado` (el mismo entreno para todos: no se elige).
 */
export type MotivoDeLinea = MotivoDeProyeccion | "fijado";

/**
 * Una fila de la semana destino tal y como la pinta la tabla del duplicado
 * (`TablaDePeldanos`, components/periodization/tabla-de-peldanos.tsx): el
 * peldaño que se va a escribir y, si es de catálogo, la escalera de la que se
 * puede elegir otro. La MISMA para una sesión del plan de un atleta
 * (duplicar-semanas.ts) y para un hueco del plan del grupo
 * (lib/grupos/duplicar-huecos.ts). Vive aquí y no en la server action porque un
 * fichero `"use server"` solo puede exportar funciones async.
 */
export interface LineaDeProyeccion {
  /** La fila ORIGEN (sesión o hueco): la clave de su elección. */
  sourceId: string;
  /** Fecha en la semana destino (`YYYY-MM-DD`). */
  fecha: string;
  motivo: MotivoDeLinea;
  /** El peldaño que se escribe. `null` = no es un entreno de catálogo. */
  workoutId: number | null;
  /** Clave de su escalera en `EscalerasParaElegir`. `null` = no hay selector. */
  escalera: string | null;
  /** Lo que se escribe cuando NO es un peldaño: la dosis de fuerza o su texto. */
  titulo: string | null;
  /**
   * Un texto del plan del grupo con «Progresar»: quién lo decidió (su serie,
   * progresar-por-tendencia.ts, o las reglas). Ausente = no aplica.
   */
  porQue?: "meseta" | "racha" | "punto medio" | "regla" | "volumen" | "forma" | "ia";
  /*
   * Lo que el plan del GRUPO añade para editar cada copia en la vista previa
   * (duplicar-huecos.ts, `lineasDelDestino`). Ausentes en el plan de un atleta.
   */
  /** Su disciplina. */
  disciplina?: string;
  /** Lo que se escribe, en su notación (también si es un peldaño). */
  texto?: string | null;
  /** Lo planificado que lleva (s / m). */
  duracionS?: number | null;
  distanciaM?: number | null;
  /** Lo editó él en la vista previa. */
  editado?: "igual" | "texto" | "quitar" | "poner";
  /** No entra (la quitó él, o la propuesta de volumen): se enseña tachada para volver a ponerla. */
  fuera?: boolean;
  /**
   * No entra y NO se puede poner: su día y su disciplina los ocupa un hueco que
   * se queda por sus cambios individuales (`queda`, su texto). Con `fuera`.
   */
  fueraPor?: "cambios_individuales";
  queda?: string;
  /** Una sesión que la semana no tenía (la propuesta de volumen): se acepta o se quita. */
  nueva?: boolean;
  /** Lo que la semana destino tiene ese día y en esa disciplina y se sustituye por esta copia (su texto). */
  antes?: string;
  /** Un hueco de la semana destino que se sustituye sin copia en su sitio: solo se enseña (no se edita). */
  sale?: boolean;
  /** Otras formas que se le ofrecen (y la vieja progresada): elegir una es editarla con lo suyo. */
  alternativas?: Array<{ clave: string; origen: "corpus" | "biblioteca" | "progresada"; titulo: string; duracionS: number | null; distanciaM: number | null }>;
}

/** Un peldaño de su nivel, tal y como lo ofrece el selector. */
export interface PeldanoParaElegir {
  workoutId: number;
  /** `variation_index`: su número en el nivel. */
  indice: number;
  /** Su notación (`workouts.description`). */
  texto: string;
  /** Lo escribió la máquina (o no consta quién): se marca «IA». */
  maquina: boolean;
  /** La medida de su nivel (`workout_blocks.target_duration_seconds` / `target_volume_meters`), para la tarjeta. */
  duracionS?: number | null;
  distanciaM?: number | null;
}

/** Dónde escribir otro peldaño de ese nivel (el panel de la biblioteca). */
export interface CoordenadaDelNivel {
  disciplina: "natacion" | "ciclismo" | "carrera";
  zona: string;
  objetivo: string;
  nivel: number;
  blockId: number | null;
}

export interface EscaleraParaElegir {
  peldanos: PeldanoParaElegir[];
  /** `null` = no se puede situar en la rejilla de la biblioteca: sin «Escribir otro». */
  coordenada: CoordenadaDelNivel | null;
}

/** Las escaleras de las filas proyectadas, por clave (`claveDelNivel`). */
export type EscalerasParaElegir = Record<string, EscaleraParaElegir>;

/**
 * TODO lo que la pantalla de confirmación necesita de UNA semana destino. Es el
 * contrato entre `previsualizarDuplicado` (duplicar-semanas.ts) y
 * `DuplicateWeekDialog`.
 */
export interface ResumenPrevioDeProyeccion {
  lineas: LineaDeProyeccion[];
  /** Posición 1-based de la semana destino dentro de su bloque. */
  semanaDelBloque: number;
  /** Semanas de CARGA del ciclo de la semana destino (3 en un 3+1). */
  semanasDeCarga: number;
  esDescarga: boolean;
  /** Pasos de su orden que separan la semana destino de la semana base. */
  pasosDesdeLaBase: number;
}

/* -------------------------------------------------------------------------- */
/* D) La FUERZA no se proyecta: se RE-DERIVA                                  */
/* -------------------------------------------------------------------------- */

/**
 * PELDAÑO DE FUERZA de la semana destino. El contrato es el de fase 2b y ya
 * está escrito en el motor: **el índice de peldaño ES la semana dentro del
 * mesociclo** (assign-strength-sessions.ts, paso 5 — los microciclos del meso
 * ordenados por `week_start`, 0-based). `weekInBlock` es exactamente esa
 * posición en 1-based, así que el paso es `weekInBlock − 1`.
 *
 * `strengthDoseForStep` ya ACOTA a los extremos: la semana 5+ de un mesociclo
 * se queda en el peldaño más alto en vez de volver a `3×8`, que sería
 * retroceder a mitad de bloque.
 *
 * EXCEPCIÓN (decisión del entrenador, 19-oct-2026): en la semana de DESCARGA la
 * fuerza vuelve al peldaño 0 (`strengthStepForWeek`), salvo en mantenimiento
 * (taper/carrera: «no se baja la carga, se baja el volumen»). El MISMO criterio
 * que `assignStrengthSessions`, para que pegar una semana y rellenarla den la
 * misma dosis.
 */
export function pasoDeFuerzaDeLaSemana(
  weekInBlock: number,
  opts?: OpcionesDePasoDeFuerza,
): number {
  return strengthStepForWeek(Math.max(0, Math.floor(weekInBlock) - 1), opts);
}

/** Lo que cambia el peldaño de fuerza de una semana (ver `strengthStepForWeek`). */
export interface OpcionesDePasoDeFuerza {
  deload?: boolean;
  mantenimiento?: boolean;
}

/**
 * Las opciones de peldaño de una semana DESTINO. `mantenimiento` es la fase de
 * fuerza de taper/carrera, que en BD es `training_phases.code = descarga`
 * (`PlanPhase` «taper»): `phase-map.ts` la manda a motor «taper».
 */
export function opcionesDePasoDeFuerzaDeLaSemana(
  semana: Pick<SemanaDestino, "deload" | "phase">,
): OpcionesDePasoDeFuerza {
  return { deload: semana.deload, mantenimiento: semana.phase === "taper" };
}

/**
 * El TÍTULO de la dosis de fuerza que le toca a la semana destino —
 * `4 x 5 (10) ~80% 1RM. R:2m30`. En su sistema la dosis va en el TÍTULO y los
 * ejercicios en la descripción, y por eso esto es literalmente lo que se
 * escribe en `workout_assignments.custom_description`
 * (assign-strength-sessions.ts hace lo mismo con `dose.title`).
 */
export function tituloDeDosisDeFuerza(
  weekInBlock: number,
  opts?: OpcionesDePasoDeFuerza,
): string {
  return strengthDoseForStep(pasoDeFuerzaDeLaSemana(weekInBlock, opts)).title;
}

/** Un `strength_session_items` tal y como viaja entre semanas. */
export interface ItemDeFuerza {
  exercise_id: number;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
}

/**
 * Régimen del ejercicio del catálogo (`strength_exercises.regimen`). Solo
 * `carga` se prescribe en series × repeticiones × %1RM, que es la única forma
 * que la escalera del entrenador sabe hablar.
 */
export type RegimenDeEjercicio = "carga" | "reps" | "tiempo" | "contactos";

/** La fuerza de una semana ya re-dosificada: los ejercicios y el título. */
export interface FuerzaRedosificada {
  items: ItemDeFuerza[];
  /** `3 x 8 (20) ~65% 1RM. R:1m30` — lo que va en `custom_description`. */
  titulo: string;
  /** Peldaño realmente aplicado (ya acotado). */
  paso: number;
  /**
   * Ejercicios marcados `principal` a los que la escalera NO se les pudo
   * aplicar porque no se prescriben en series × repeticiones × %1RM (una
   * plancha no tiene repeticiones). Viajan INTACTOS, y el número está aquí para
   * poder decirlo: un salto en silencio es la misma avería que escribir mal.
   */
  principalesSinEscalera: number;
}

/**
 * ¿Puede este ítem tomar la escalera del entrenador? La escalera es
 * `series × repeticiones @ %1RM, R:descanso` — cuatro números que solo
 * significan algo juntos y solo en régimen `carga`. Es LA MISMA invariante que
 * el motor ya exige (`buildStrengthSession`, lib/strength/session-plan.ts:
 * `const isPrincipal = pattern === principalPattern && exercise.regimen ===
 * "carga"`), escrita aquí porque este camino recibe filas que NO escribió el
 * motor.
 *
 * Sin régimen conocido se cae a la forma del DATO: un ítem con `duration_s` se
 * prescribe por tiempo, y escribirle `reps` lo deja con los dos campos puestos
 * —violando `strength_item_reps_xor_duration`— y tumba el INSERT ENTERO del
 * lote, que es el gimnasio de toda la semana.
 */
function tomaLaEscalera(
  it: ItemDeFuerza,
  regimen: RegimenDeEjercicio | undefined,
): boolean {
  if (!it.principal) return false;
  if (regimen != null) return regimen === "carga";
  return it.duration_s == null;
}

/**
 * Re-dosifica la fuerza de la semana base para la semana DESTINO.
 *
 * EL ENTRENADOR MANDA EN LA ESTRUCTURA, EL CÓDIGO MANDA EN LA DOSIS. Los
 * EJERCICIOS son suyos y no se tocan: mismos movimientos, mismo orden, misma
 * nota. Lo que se recalcula es la DOSIS, y solo la del movimiento PRINCIPAL —
 * que es el único que toma la escalera (`buildStrengthSession`
 * lib/strength/session-plan.ts: `if (isPrincipal && shape.principalUsesLadder)`
 * toma el peldaño; los accesorios llevan la banda de su fase y son
 * independientes del paso). Re-dosificar los accesorios sería inventarles una
 * progresión que su doctrina no tiene.
 *
 * Y UN `principal` QUE NO PUEDE TOMARLA VIAJA INTACTO. La escalera son cuatro
 * números que solo significan algo juntos y solo en régimen `carga`; una
 * plancha frontal no tiene repeticiones ni %1RM. El motor nunca marca principal
 * a un movimiento de tiempo (`session-plan.ts` lo exige), pero el CRUD del
 * coach sí lo aceptaba, y escribirle `reps` encima de su `duration_s` dejaba la
 * fila con los dos campos puestos: `strength_item_reps_xor_duration` rechazaba
 * el INSERT, que es UN SOLO LOTE, y la semana destino nacía con el título de
 * dosis correcto y CERO ejercicios — incluidas las sesiones sanas. Por eso la
 * guarda vive aquí ADEMÁS de en el CRUD: el CRUD impide que nazcan filas así,
 * esto impide que las que YA existen se lleven por delante el gimnasio entero.
 *
 * Por qué re-derivar y no copiar (propuesta §4): duplicar la semana 1 sobre la
 * semana 3 entregaba `3×8 @65 %` donde la escalera pedía `4×5 @80 %`, y ahí se
 * quedaba para siempre — `assignStrengthSessions` NUNCA reescribe un
 * (microciclo, día) que ya tiene título de dosis (su paso 6, `alreadyPlaced`) y
 * no borra nada en toda la función. El gimnasio ya sabe progresar solo: lo que
 * había que hacer es DEJARLO progresar.
 */
export function redosificarFuerza(
  items: readonly ItemDeFuerza[],
  weekInBlockDestino: number,
  /**
   * `exercise_id → strength_exercises.regimen`, si el caller lo sabe. Lo que
   * decide es si un `principal` puede tomar la escalera; sin el mapa se decide
   * por la forma del dato (ver `tomaLaEscalera`), que cubre el caso FATAL.
   */
  regimenPorEjercicio?: ReadonlyMap<number, RegimenDeEjercicio>,
  /** Descarga / mantenimiento de la semana destino (ver `pasoDeFuerzaDeLaSemana`). */
  opcionesDePaso?: OpcionesDePasoDeFuerza,
): FuerzaRedosificada {
  const paso = pasoDeFuerzaDeLaSemana(weekInBlockDestino, opcionesDePaso);
  const dosis = strengthDoseForStep(paso);
  const rung = STRENGTH_LADDER[dosis.stepIndex]!;
  let principalesSinEscalera = 0;
  const out = items.map((it) => {
    if (tomaLaEscalera(it, regimenPorEjercicio?.get(it.exercise_id))) {
      return {
        ...it,
        sets: rung.sets,
        reps: rung.reps,
        // La escalera es de CARGA: al escribir repeticiones hay que RETIRAR la
        // duración en el mismo paso, o la fila queda con las dos y el CHECK
        // `strength_item_reps_xor_duration` tumba el lote entero.
        duration_s: null,
        pct_1rm: rung.pct1rm,
        rest_s: rung.restS,
      };
    }
    if (it.principal) principalesSinEscalera += 1;
    return { ...it };
  });
  return {
    paso: dosis.stepIndex,
    titulo: dosis.title,
    items: out,
    principalesSinEscalera,
  };
}
