/**
 * proyectar-semana.ts — "Duplicar y PROGRESAR": qué peldaño le toca a cada
 * entreno de la semana base cuando esa semana se proyecta sobre otra semana
 * del plan.
 *
 * Contexto (la propuesta «semana base con progresiones», que nunca se versionó en docs/): el
 * entrenador planifica hoy COPIANDO Y PEGANDO semanas en TrainingPeaks y
 * cambiándolas a mano. Duplicar ya existe (`duplicate-week.ts`) pero copia
 * IDÉNTICO: el `workout_id` viaja tal cual, ni un peldaño de diferencia. Lo
 * que falta es el "y las cambia", y el paso de peldaño **ya existe y funciona**
 * — `selectRungBySemantics` lo hace cada vez que el motor siembra un plan. Lo
 * único que le faltaba era poder ARRANCAR del peldaño que eligió ÉL en vez del
 * que eligió el motor. Este módulo es exactamente ese arranque, y nada más.
 *
 * REUTILIZA, NO REINVENTA. Aquí no hay ninguna regla de progresión nueva:
 *   · `collectFamilyRungs` (assign-catalog-workouts.ts) junta los hermanos,
 *   · `selectRungBySemantics` (select-rung-by-semantics.ts) elige el peldaño
 *     — rampa por dureza, rotación LRU o paso por índice, con su techo de
 *     fase, su cupo del peldaño más duro y su GARANTÍA DURA de descarga,
 *   · `estadoDeLaCelda` (trayectoria-escalera.ts) da el vocabulario honesto
 *     de por qué una casilla no progresa.
 * Si mañana cambia la doctrina de la escalera, cambia ahí y aquí no se toca.
 *
 * ── LO QUE ESTE MÓDULO NO PUEDE HACER, Y HAY QUE DECIRLO ─────────────────────
 * `collectFamilyRungs` filtra `familyId === … && levelId === …`
 * (assign-catalog-workouts.ts), o sea que la escalera del motor es de NIVEL
 * FIJO. Y las progresiones MEDIDAS del entrenador (355 secuencias,
 * docs/diseno/diseno-progresiones.md §2) usan DOS ejes:
 *   · la FILA (mismo nivel, peldaño a peldaño) mueve la forma y el reloj,
 *   · la COLUMNA (mismo peldaño, nivel a nivel) mueve el VOLUMEN — sube el
 *     59,1 % de las transiciones, mediana +10,0 %.
 * Proyectar con lo de hoy mueve la FILA y solo la fila: **media progresión
 * suya**. No se tapa — se dice en la pantalla de confirmación
 * (`AVISO_MEDIA_PROGRESION`), porque la puerta correcta para cruzar niveles es
 * que lo declare ÉL encadenando una `cell_progressions`, no que el código lo
 * decida (propuesta §3.2, y `project_ley_de_bajar_nivel`: cuándo un atleta
 * sube de nivel es decisión SUYA).
 *
 * PURO: sin Supabase, sin fechas, sin LLM. El caller (la server action) trae el
 * índice del catálogo y la posición de la semana destino; aquí solo se decide.
 */

import { collectFamilyRungs } from "./assign-catalog-workouts";
import type { PlanPhase } from "./discipline-volume";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import { selectRungBySemantics } from "./select-rung-by-semantics";
import { STRENGTH_LADDER, strengthDoseForStep } from "./strength-volume";
import {
  estadoDeLaCelda,
  type EstadoDeCelda,
} from "./trayectoria-escalera";

/* -------------------------------------------------------------------------- */
/* La semana destino                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Lo que hay que saber de la semana DESTINO para dar el paso. Sale entero de
 * piezas que el motor ya calcula: `mesocycleWeekPositions` (weekInBlock,
 * loadWeeks) y `deloadByMicro` (microcycles.microcycle_type con la derivación
 * de `resolveWeekPlansByMicrocycle` como respaldo) — ver
 * assign-catalog-workouts.ts, donde las dos se derivan del MISMO mapa para que
 * no puedan divergir.
 */
export interface SemanaDestino {
  /** ¿Es semana de descarga? (REC/RECU/AJUSTE.) */
  deload: boolean;
  /** Fase del mesociclo destino. */
  phase: PlanPhase;
  /**
   * Semanas de CARGA del ciclo de carga al que pertenece la semana destino —
   * el denominador del paso de dureza. En un 3+1 son **3**, y de ahí sale
   * literalmente el `paso = recorrido_de_la_ventana / 3` del diseño
   * (select-rung-by-hardness.ts: `step = spanForStep / loadWeeks`).
   */
  loadWeeksInBlock: number;
  /** Posición 1-based de la semana destino dentro de su mesociclo. */
  weekInBlock: number;
  /**
   * PASOS DESDE LA SEMANA BASE, contados por quien pega (opcional). Lo pone
   * «Duplicar a varias semanas» (`pasosRelativosDesdeLaBase`,
   * duplicate-week.ts): semana+1 = 1 paso, semana+2 = 2… desde la semana que
   * escribió él, y reiniciando en cada bloque nuevo (decisión del entrenador,
   * 12-oct-2026). Ausente = el contrato de
   * antes, `weekInBlock − 1` acotado a las semanas de carga del ciclo.
   */
  pasosDesdeLaBase?: number;
}

/* -------------------------------------------------------------------------- */
/* El resultado, por fila                                                      */
/* -------------------------------------------------------------------------- */

/**
 * POR QUÉ esa fila acaba donde acaba. Vocabulario cerrado declarado en código
 * (NUCLEO-PERIODIZACION.md §1.0 regla 3), y los dos "sin escalera" NO se
 * conflactan: `plana_por_diseno` es DOCTRINA (Z1/Z2 no tienen escalera de
 * catálogo, doctrina-escalera.md §2.9) y `plana_por_carencia` es un HUECO real
 * del catálogo. Decir "no progresa" sin decir cuál de los dos es exactamente
 * la avería de "la consulta falló mostrado como no hay datos".
 */
export type MotivoDeProyeccion =
  /** El peldaño avanza: la escalera sube. */
  | "sube"
  /** Semana de descarga: el peldaño BAJA (garantía dura de `selectRungByHardness`). */
  | "descarga"
  /** Hay escalera, pero el peldaño entregado es el mismo (techo, meseta o rotación que repite). */
  | "se_mantiene"
  /** Z1/Z2: no hay escalera de catálogo POR DOCTRINA. La dosis la mueve el presupuesto semanal. */
  | "sin_escalera_por_diseno"
  /** Z3+ con menos de 2 peldaños: hueco real del catálogo. */
  | "sin_escalera_por_carencia"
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
  /** Nº de peldaños de la escalera (familia × nivel). */
  totalPeldanos: number;
  /** Código de zona ("Z1".."Z8") de la casilla, para poder separar diseño de carencia. */
  zona: string | null;
  estado: Exclude<EstadoDeCelda, "sin_celda"> | "sin_celda";
  motivo: MotivoDeProyeccion;
  /** `true` solo si el `workout_id` cambia de verdad. */
  cambia: boolean;
}

/**
 * EL AVISO que la pantalla de confirmación tiene que enseñar tal cual. No es
 * decoración: es la mitad de la maniobra del entrenador que esta versión NO
 * puede reproducir (ver la cabecera del módulo). Vive aquí, junto a la razón,
 * y no suelto en el JSX.
 */
export const AVISO_MEDIA_PROGRESION =
  "La escalera del motor no cruza niveles: mueve la FORMA y el reloj (la fila), no el volumen (la columna). Sus progresiones medidas mueven las dos cosas, así que esto es media progresión — el salto de nivel lo decides tú.";

/* -------------------------------------------------------------------------- */
/* A) Proyectar UNA fila                                                       */
/* -------------------------------------------------------------------------- */

/**
 * CUÁNTOS pasos semanales separan la semana destino de la semana base — el
 * número que convierte la meseta en rampa.
 *
 * El motor no lo necesita: al sembrar, el cursor de cada familia arrastra el
 * objetivo de dureza de la semana ANTERIOR, así que un paso por semana ya
 * acumula (`assignCatalogWorkouts` guarda `weekTargetHardness`). Proyectar no
 * tiene cursor — las tres semanas de carga se proyectan desde la MISMA semana
 * base, y con un solo paso las tres aterrizaban en el mismo peldaño.
 *
 * `weekInBlock − 1` es exactamente el contrato de la pantalla: semana 1 = su
 * peldaño exacto (cero pasos), semana 2 = un paso, semana 3 = dos pasos. En
 * descarga da igual: manda la garantía de descarga, que baja desde el ancla.
 *
 * Se ACOTA a las semanas de CARGA del ciclo (en un 3+1, a 2) para que un
 * mesociclo más largo de la cuenta —o un tipado de semanas a medias— no pida un
 * objetivo fuera de la ventana de la fase. Mismo criterio que
 * `strengthDoseForStep`: acotar a los extremos, nunca ciclar.
 */
export function pasosDesdeElAncla(semana: SemanaDestino): number {
  // Pasos declarados por quien pega a varias semanas: se respetan tal cual
  // (solo se impide un negativo). El TECHO lo pone la escalera, no este número.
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
 * Qué peldaño le toca a `workoutId` en la semana `semana`, arrancando del
 * peldaño que puso ÉL.
 *
 * `previousTargetHardness` se pasa deliberadamente a `null`: cuando el ancla no
 * viene dada, `selectRungByHardness` la deriva de la dureza del peldaño
 * anterior (`prevHardness`), que aquí es exactamente h(P₀) — el peldaño de la
 * semana base. Pasarla a mano sería duplicar esa derivación y arriesgarse a que
 * las dos versiones se separen.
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
  /**
   * Repetición de la MISMA familia dentro de la semana destino (0 = la
   * primera). Da variedad sin mover el peldaño de la semana — mismo contrato
   * que en `assignCatalogWorkouts`.
   */
  occurrence?: number;
  /** Semilla determinista para el desempate de la rotación. */
  seed?: number;
  /** Los `variation_index` que esa familia ya lleva entregados en esta proyección. */
  recentVariationIndexes?: readonly number[];
}): ProyeccionDeFila {
  const { sourceId, workoutId, index, semana } = args;

  const base: ProyeccionDeFila = {
    sourceId,
    workoutIdOrigen: workoutId,
    workoutIdDestino: workoutId,
    peldanoOrigen: null,
    peldanoDestino: null,
    totalPeldanos: 0,
    zona: null,
    estado: "sin_celda",
    motivo: "no_es_de_catalogo",
    cambia: false,
  };

  // Fuerza (workout_id null), sesión de biblioteca o texto libre: no es un
  // peldaño de catálogo y la escalera no le aplica. La fuerza tiene su PROPIA
  // escalera y se re-dosifica aparte (`redosificarFuerza`).
  if (workoutId == null) return base;

  const block = index.find((r) => r.workoutId === workoutId);
  if (!block) return { ...base, motivo: "sin_celda" };

  const zona = block.zoneCode || null;
  const rungs = collectFamilyRungs(index, block);
  const ordenados = [...rungs].sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
  const idxOrigen = ordenados.findIndex((r) => r.workoutId === workoutId);
  const peldanoOrigen = idxOrigen >= 0 ? idxOrigen + 1 : null;
  const estado = estadoDeLaCelda({ zona, numeroDePeldanos: ordenados.length });

  // Menos de 2 peldaños: no hay recorrido. Y los dos casos NO son el mismo —
  // Z1/Z2 es doctrina (la dosis la mueve el presupuesto semanal, que ya ondula
  // con el mesociclo), Z3+ es un hueco del catálogo. 138 de 361 casillas-nivel
  // caen aquí (BD viva 2026-08-29), así que esto no es un borde: es un tercio.
  if (ordenados.length < 2) {
    return {
      ...base,
      peldanoOrigen,
      peldanoDestino: peldanoOrigen,
      totalPeldanos: ordenados.length,
      zona,
      estado,
      motivo:
        estado === "plana_por_diseno"
          ? "sin_escalera_por_diseno"
          : "sin_escalera_por_carencia",
    };
  }

  const sel = selectRungBySemantics({
    rungs: ordenados,
    deload: semana.deload,
    phase: semana.phase,
    loadWeeksInBlock: semana.loadWeeksInBlock,
    weekInBlock: semana.weekInBlock,
    // EL ARRANQUE: el peldaño que puso ÉL, no el que eligió el motor. Es la
    // única línea que separa este módulo de una siembra normal.
    previousVariationIndex: block.variationIndex ?? null,
    previousTargetHardness: null,
    // LA ARITMÉTICA DEL 3+1. El motor no necesita decir esto porque su cursor
    // arrastra el objetivo de la semana anterior y un paso por semana acumula
    // la rampa solo. Aquí NO hay cursor: cada semana destino se proyecta desde
    // la MISMA semana base, así que la distancia al ancla hay que declararla o
    // las semanas 2 y 3 del bloque caen las dos en `ancla + un paso` — una
    // MESETA donde el diseño pide una rampa (propuesta §3.2). Semana 1 = cero
    // pasos = su peldaño exacto.
    stepsFromAnchor: pasosDesdeElAncla(semana),
    occurrence: args.occurrence ?? 0,
    cellHardnessSpan: block.hardnessSpan ?? null,
    semantics: block.progressionSemantics ?? null,
    recentVariationIndexes: args.recentVariationIndexes ?? [],
    seed: args.seed ?? 0,
  });

  if (!sel) {
    // Ningún peldaño utilizable (todos sin `variation_index`). Se queda como
    // está y se dice: nunca se inventa un entreno.
    return {
      ...base,
      peldanoOrigen,
      peldanoDestino: peldanoOrigen,
      totalPeldanos: ordenados.length,
      zona,
      estado,
      motivo: "sin_escalera_por_carencia",
    };
  }

  const destino = sel.rung.workoutId;
  const idxDestino = ordenados.findIndex((r) => r.workoutId === destino);
  const cambia = destino !== workoutId;

  return {
    sourceId,
    workoutIdOrigen: workoutId,
    workoutIdDestino: destino,
    peldanoOrigen,
    peldanoDestino: idxDestino >= 0 ? idxDestino + 1 : null,
    totalPeldanos: ordenados.length,
    zona,
    estado,
    motivo: !cambia ? "se_mantiene" : semana.deload ? "descarga" : "sube",
    cambia,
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
 * Proyecta todas las filas de la semana base sobre la semana destino.
 *
 * El ledger por familia se lleva DENTRO de la pasada (no se persiste, igual que
 * `ladderCursor` en el motor — `athlete_family_progress` sigue con 0 filas a
 * propósito): dos sesiones de la misma familia en la misma semana no reciben el
 * mismo peldaño, y la segunda se desplaza por `occurrence` sin mover el peldaño
 * de la semana. Es el mismo contrato "un peldaño por semana (R1), no uno por
 * sesión" de `assignCatalogWorkouts`.
 */
export function proyectarSemana(args: {
  filas: readonly FilaAProyectar[];
  index: readonly CatalogBlockRow[];
  semana: SemanaDestino;
}): ProyeccionDeFila[] {
  const { filas, index, semana } = args;
  const occurrenceByFamily = new Map<string, number>();
  const ledgerByFamily = new Map<string, number[]>();
  const out: ProyeccionDeFila[] = [];

  filas.forEach((fila, i) => {
    const block = fila.workout_id == null ? undefined : index.find((r) => r.workoutId === fila.workout_id);
    const familyKey = block?.familyId != null ? `${block.familyId}|${block.levelId}` : null;
    const occurrence = familyKey ? (occurrenceByFamily.get(familyKey) ?? 0) : 0;
    let ledger = familyKey ? ledgerByFamily.get(familyKey) : undefined;
    if (familyKey && !ledger) {
      ledger = [];
      ledgerByFamily.set(familyKey, ledger);
    }

    const p = proyectarFila({
      sourceId: fila.id,
      workoutId: fila.workout_id,
      index,
      semana,
      occurrence,
      // Misma semilla por ordinal de sesión que usa el motor (`weekIndex +
      // sessionIdx*37`): dos casillas de la misma semana entran por formas
      // distintas y reproyectar da exactamente lo mismo.
      seed: semana.weekInBlock + i * 37,
      recentVariationIndexes: ledger ?? [],
    });

    if (familyKey) {
      occurrenceByFamily.set(familyKey, occurrence + 1);
      const vi = index.find((r) => r.workoutId === p.workoutIdDestino)?.variationIndex;
      if (vi != null) ledger!.push(vi);
    }
    out.push(p);
  });

  return out;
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
/* C) El resumen que se enseña ANTES de escribir                              */
/* -------------------------------------------------------------------------- */

/**
 * "Estas N sesiones subirán, estas M se quedan igual y por qué." Sin esto no se
 * entrega: 138 de 361 casillas-nivel no pueden progresar nada, y descubrirlo
 * DESPUÉS de escribir es la avería de siempre en esta casa
 * (`project_errores_tragados_y_rls`).
 */
export interface ResumenDeProyeccion {
  /** Filas de la semana base consideradas (todas, incluida la fuerza). */
  total: number;
  suben: number;
  bajan: number;
  seMantienen: number;
  sinEscaleraPorDiseno: number;
  sinEscaleraPorCarencia: number;
  sinCelda: number;
  /** Fuerza, sesiones de biblioteca y texto libre: no llevan peldaño de catálogo. */
  fueraDeCatalogo: number;
}

/**
 * Una línea del resumen previo, ya reducida a lo que la pantalla pinta. Vive
 * aquí y no en la server action porque un fichero `"use server"` solo puede
 * exportar funciones async.
 */
export interface LineaDeProyeccion {
  motivo: MotivoDeProyeccion;
  peldanoOrigen: number | null;
  peldanoDestino: number | null;
  totalPeldanos: number;
  zona: string | null;
}

/**
 * TODO lo que la pantalla de confirmación necesita para decir qué va a pasar.
 * Es el contrato entre `previsualizarDuplicado` (duplicar-semanas.ts) y
 * `DuplicateWeekDialog`; vive aquí porque un fichero `"use server"` solo puede
 * exportar funciones async.
 */
export interface ResumenPrevioDeProyeccion {
  resumen: ResumenDeProyeccion;
  lineas: LineaDeProyeccion[];
  /** Posición 1-based de la semana destino dentro de su bloque. */
  semanaDelBloque: number;
  /** Semanas de CARGA del ciclo de la semana destino (3 en un 3+1). */
  semanasDeCarga: number;
  esDescarga: boolean;
  /**
   * Pasos de escalera que separan la semana destino de la semana base
   * (`pasosDesdeElAncla`). 0 = su peldaño exacto. Se enseña porque es LA
   * aritmética que el 3+1 promete, y enseñarla es la única forma de que un
   * "semana 2 y semana 3 dan lo mismo" se vea antes de escribirlo.
   */
  pasosDesdeLaBase: number;
  /** Sesiones de gimnasio NUESTRAS (sin workout, sin sesión, con título de dosis). */
  sesionesDeFuerza: number;
  /**
   * La dosis de gimnasio que se va a ESCRIBIR — `4 x 5 (10) ~80% 1RM. R:2m30`.
   * `null` si esa semana no lleva gimnasio nuestro. En su sistema la dosis va en
   * el título, así que esto es literalmente lo que va a aparecer en pantalla, y
   * decirlo ANTES es la diferencia entre "se re-deriva su dosis" y pisarle sin
   * avisar las series, las repeticiones, el %1RM y el descanso que escribió él.
   */
  tituloDeFuerza: string | null;
  /** La limitación que hay que enseñar, no esconder (`AVISO_MEDIA_PROGRESION`). */
  aviso: string;
}

export function resumirProyeccion(
  filas: readonly ProyeccionDeFila[],
): ResumenDeProyeccion {
  const r: ResumenDeProyeccion = {
    total: filas.length,
    suben: 0,
    bajan: 0,
    seMantienen: 0,
    sinEscaleraPorDiseno: 0,
    sinEscaleraPorCarencia: 0,
    sinCelda: 0,
    fueraDeCatalogo: 0,
  };
  for (const f of filas) {
    switch (f.motivo) {
      case "sube": r.suben += 1; break;
      case "descarga": r.bajan += 1; break;
      case "se_mantiene": r.seMantienen += 1; break;
      case "sin_escalera_por_diseno": r.sinEscaleraPorDiseno += 1; break;
      case "sin_escalera_por_carencia": r.sinEscaleraPorCarencia += 1; break;
      case "sin_celda": r.sinCelda += 1; break;
      case "no_es_de_catalogo": r.fueraDeCatalogo += 1; break;
    }
  }
  return r;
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
 */
export function pasoDeFuerzaDeLaSemana(weekInBlock: number): number {
  return Math.max(0, Math.floor(weekInBlock) - 1);
}

/**
 * El TÍTULO de la dosis de fuerza que le toca a la semana destino —
 * `4 x 5 (10) ~80% 1RM. R:2m30`. En su sistema la dosis va en el TÍTULO y los
 * ejercicios en la descripción, y por eso esto es literalmente lo que se
 * escribe en `workout_assignments.custom_description`
 * (assign-strength-sessions.ts hace lo mismo con `dose.title`).
 */
export function tituloDeDosisDeFuerza(weekInBlock: number): string {
  return strengthDoseForStep(pasoDeFuerzaDeLaSemana(weekInBlock)).title;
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
): FuerzaRedosificada {
  const paso = pasoDeFuerzaDeLaSemana(weekInBlockDestino);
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
