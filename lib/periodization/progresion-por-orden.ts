/**
 * progresion-por-orden.ts — QUÉ PELDAÑO le toca a una sesión en cada semana del
 * bloque cuando él duplica su semana con «Progresar»: el siguiente en SU orden,
 * no el que diga una dureza calculada. PURO: sin BD, sin fechas, sin LLM.
 *
 * Lo llama `proyectarFila` (proyectar-semana.ts), por donde pasan «Duplicar
 * semana» con su resumen previo (duplicar-semanas.ts), el «Poner» del sugeridor
 * (`copiarSesionConProgresion`) y lo que el sugeridor enseña
 * (sugeridor-de-huecos.ts). Los tres deciden aquí, así que lo que se enseña es
 * lo que se escribe.
 *
 * ── LA DECISIÓN (del entrenador, 15-oct-2026) ───────────────────────────────
 * «Progresiones con sentido y no dinámicas». El ORDEN lo pone la biblioteca:
 * sus peldaños de un nivel (`workouts.variation_index` dentro de un
 * `workout_blocks`), en su orden. Al duplicar una semana a las siguientes, la
 * sesión avanza por ESE orden —puede saltar escalones de los que hay—, las
 * semanas de carga van HACIA DELANTE y la de descarga HACIA ATRÁS. La dureza
 * calculada (`workouts.hardness`) NO decide: mide mal su notación de bici y
 * carrera. En el plan deea0d1f la bici Z6 N8 iba p5→p3→p4→p9 porque el p5
 * («10’PZ4/bajada; 7’ prog…; 3’PZ6; 1’all out») sale con dureza 1,0.
 *
 * ── LA REGLA (desde el 23-oct-2026: el criterio de siguiente-peldano.ts) ────
 * Su decisión del 22-23-oct: lo que sube al progresar es el VOLUMEN EN ZONA,
 * eligiendo entre SUS peldaños el que sube ~+25 %, y sus escaleras de densidad
 * se recorren igual (`siguientePeldano`). El orden de la biblioteca sigue
 * siendo el de las posiciones y el del selector, pero ya no es el paso.
 *  · Semana de carga a `k` pasos de la base (`pasosRelativosDesdeLaBase`,
 *    duplicate-week.ts: reinicia en cada bloque nuevo) → `k × porSemanaDeCarga`
 *    pasos de `siguientePeldano` desde la base. Cuando ya no hay ninguno suyo
 *    que suba, se repite (`repite_fin_de_escalera`): nunca se inventa un peldaño.
 *  · Descarga → `peldanoEnDescarga` desde la base: el suyo con menos volumen
 *    más cerca de la base × el factor de la descarga (`factorDescarga`, el de
 *    las horas, factor-de-descarga.ts); `enDescarga` = 0 deja la base.
 *  · Nivel de UN solo peldaño en Z1/Z2 → ese (`repite_por_diseno`: no tienen
 *    escalera de catálogo por doctrina, `esZonaSinEscaleraPorDiseno`).
 *  · `k = 0` (la primera semana de un bloque nuevo, o una semana de ENTRADA:
 *    la primera del ciclo siguiente, carga suave puesta a mano en el mapa) →
 *    la base, tal cual. Tras una ENTRADA, `k` cuenta desde ella.
 *  · Lo que ÉL elige en el selector manda (`elegido`), y las semanas de carga
 *    siguientes del mismo bloque siguen desde ahí (`desde`): si salta del 2 al
 *    6, la semana siguiente es el 7 y no el 4.
 *
 * ── SUS PELDAÑOS Y, EN N1–N9, LO DERIVADO DE SU ESCALERA ────────────────────
 * (decisión del dueño, 15-oct-2026; ampliada por él el 25-oct: «también por
 * los derivados»). Los pasos AUTOMÁTICOS (carga y descarga) recorren solo lo
 * que `cuentaParaProgresar` (siguiente-peldano.ts, la única definición) deja
 * pasar: los peldaños del entrenador (`esDelEntrenador`) y, en N1–N9, las
 * derivadas de máquina de SU escalera de N10 (`parent_workout_id` a un peldaño
 * suyo de N10 de la misma celda; lo resuelve `conSusSemillas` al cargar el
 * índice). Los demás de máquina (sueltos, compuestos, `unknown`/NULL) se
 * saltan y solo entran si él los ELIGE en el selector (donde siguen marcados
 * «máquina»). Si por delante (o por debajo) no queda ninguno que cuente, la
 * sesión se repite y se dice (`repite_sin_suyos`): nunca se entra sola en uno
 * de máquina suelto. Las posiciones (`posicion`, `total`) siguen contando
 * TODOS los peldaños del nivel: son las del selector.
 *
 * Los tamaños de paso son PARÁMETROS (`PASOS_POR_ORDEN`, y los de
 * `PASO_DE_VOLUMEN` en siguiente-peldano.ts), no constantes enterradas: los
 * valores de doctrina los calibra él.
 */

import { FACTOR_DESCARGA_POR_DEFECTO } from "./factor-de-descarga";
import {
  cuentaParaProgresar,
  peldanoEnDescarga,
  siguientePeldano,
  type DerivadosParaProgresar,
  type PeldanoMedido,
} from "./siguiente-peldano";
import { esZonaSinEscaleraPorDiseno } from "./trayectoria-escalera";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** Cuántos pasos de `siguientePeldano` da la sesión. */
export interface PasosPorOrden {
  /** Pasos de `siguientePeldano` por cada semana de carga desde la base. */
  porSemanaDeCarga: number;
  /** Pasos de `peldanoEnDescarga` desde la base en la semana de descarga (0 = la base). */
  enDescarga: number;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — lo calibra el entrenador, no el agente. Un paso
 * por semana de carga y bajar en la descarga (su decisión del 15-oct; el
 * tamaño del paso, desde el 23-oct, lo pone `PASO_DE_VOLUMEN`). Se pueden
 * pasar otros por llamada (`pasosPorOrden`).
 */
export const PASOS_POR_ORDEN: Readonly<PasosPorOrden> = Object.freeze({
  porSemanaDeCarga: 1,
  enDescarga: 1,
});

function saneado(v: number | undefined, porDefecto: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : porDefecto;
}

/* -------------------------------------------------------------------------- */
/* La escalera: sus peldaños de UN nivel, en su orden                          */
/* -------------------------------------------------------------------------- */

/**
 * La semilla de una derivada: el peldaño de OTRO nivel de la misma celda del
 * que salió (`parent_workout_id`, la cadena de los diez niveles). La resuelve
 * `conSusSemillas`; la lee `cuentaParaProgresar`.
 */
export interface SemillaDelPeldano {
  workoutId: number;
  source: string | null;
  /** `workout_blocks.level_id` de la semilla. */
  levelId: number;
  /** `athlete_levels.n` de la semilla (1..10); `null` si el índice no lo trae. */
  nivel: number | null;
}

/** Lo mínimo de un peldaño para ordenarlo. */
export interface PeldanoEnOrden {
  workoutId: number;
  variationIndex?: number | null;
  /** `workouts.source`. Ausente o null = no consta = de máquina (no se recorre solo). */
  source?: string | null;
  /** `athlete_levels.n` (1..10) de su nivel: con `semilla`, si es una derivada que cuenta. */
  nivel?: number | null;
  /** Su semilla de otro nivel, si la tiene (`conSusSemillas`). */
  semilla?: SemillaDelPeldano | null;
}

/** Lo mínimo de una fila del índice del catálogo para saber de qué nivel es. */
export interface FilaDelNivel extends PeldanoEnOrden {
  blockId?: number | null;
  familyId?: string | null;
  levelId: number;
  /** La coordenada de su bloque (las trae el índice del catálogo). */
  disciplineId?: number | null;
  zoneId?: number | null;
  objectiveId?: number | null;
}

/**
 * SU orden: `variation_index` ascendente (desempate por id, determinista). Las
 * alternativas colgadas (índice NULL) no son peldaños y no entran.
 */
export function ordenarEscalera<T extends PeldanoEnOrden>(peldanos: readonly T[]): T[] {
  return peldanos
    .filter((p) => p.variationIndex != null)
    .sort((a, b) => a.variationIndex! - b.variationIndex! || a.workoutId - b.workoutId);
}

/**
 * Clave del NIVEL de un entreno: su coordenada × nivel (disciplina, zona,
 * objetivo, nivel). Un nivel con un SEGUNDO BLOQUE es una sola escalera —los
 * del 1 y luego los del 2, numerados en el nivel por `loadCatalogIndex`
 * (segundo-bloque.ts)—, así que la clave es el nivel y no el bloque; con un
 * bloque por nivel es lo mismo que su `workout_blocks.id`. Sin coordenada (un
 * índice que no la trae), el bloque; sin él, la familia × nivel, que en BD es
 * 1:1 con el bloque 1 (resolve-catalog-workout.ts, `familyId`). Sin nada,
 * `null`: no se sabe de qué escalera es.
 */
export function claveDelNivel(
  fila: Pick<FilaDelNivel, "blockId" | "familyId" | "levelId" | "disciplineId" | "zoneId" | "objectiveId">,
): string | null {
  if (fila.disciplineId != null && fila.zoneId != null && fila.objectiveId != null) {
    return `n:${fila.disciplineId}|${fila.zoneId}|${fila.objectiveId}|${fila.levelId}`;
  }
  if (fila.blockId != null) return `b:${fila.blockId}`;
  if (fila.familyId != null) return `f:${fila.familyId}|${fila.levelId}`;
  return null;
}

/**
 * Los peldaños del NIVEL de `workoutId` (sus bloques), en su orden. `[]`
 * si el entreno no está en el índice o no se sabe de qué nivel es.
 */
export function escaleraDelNivel<T extends FilaDelNivel>(index: readonly T[], workoutId: number): T[] {
  const propia = index.find((r) => r.workoutId === workoutId);
  if (!propia) return [];
  const clave = claveDelNivel(propia);
  if (clave == null) return [];
  return ordenarEscalera(index.filter((r) => claveDelNivel(r) === clave));
}

/** Lo que `conSusSemillas` necesita de una fila del índice. */
export interface FilaConPadre extends FilaDelNivel {
  /** `workouts.parent_workout_id`. */
  parentWorkoutId?: number | null;
}

/**
 * Resuelve la SEMILLA de cada fila del índice: la fila de su
 * `parent_workout_id` cuando vive en OTRO nivel de la MISMA celda (disciplina ×
 * zona × objetivo; sin coordenada, la misma familia). Un padre en su mismo
 * nivel (una variación, la copia de una asignación) o fuera del índice no es
 * semilla. PURA; la llama `loadCatalogIndex` (assign-catalog-workouts.ts), así
 * que todo lo que progresa con ese índice —el atleta, el sugeridor, el motor y
 * el grupo— lo ve igual.
 */
export function conSusSemillas<T extends FilaConPadre>(index: readonly T[]): T[] {
  const porId = new Map(index.map((r) => [r.workoutId, r]));
  const mismaCelda = (a: T, b: T): boolean =>
    a.disciplineId != null && b.disciplineId != null
      ? a.disciplineId === b.disciplineId && a.zoneId === b.zoneId && a.objectiveId === b.objectiveId
      : a.familyId != null && a.familyId === b.familyId;
  return index.map((r): T => {
    const padre = r.parentWorkoutId != null ? porId.get(r.parentWorkoutId) : undefined;
    if (!padre || padre.levelId === r.levelId || !mismaCelda(padre, r)) return r;
    return {
      ...r,
      semilla: { workoutId: padre.workoutId, source: padre.source ?? null, levelId: padre.levelId, nivel: padre.nivel ?? null },
    };
  });
}

/* -------------------------------------------------------------------------- */
/* El peldaño de la semana                                                     */
/* -------------------------------------------------------------------------- */

/** Por qué la semana acaba en ese peldaño. Vocabulario cerrado. */
export type EstadoDelPeldano =
  /** `k = 0`: el peldaño que puso él, exacto (primera semana de un bloque nuevo). */
  | "base"
  /** Sube (por volumen en zona o, en sus escaleras de densidad, por dureza). */
  | "sube"
  /** Ya no hay más peldaños por delante: se repite el último. */
  | "repite_fin_de_escalera"
  /** Z1/Z2 con un solo peldaño: no hay escalera por doctrina. */
  | "repite_por_diseno"
  /** Por delante (o por debajo, en la descarga) solo quedan peldaños de máquina que no cuentan: se repite. */
  | "repite_sin_suyos"
  /** Semana de descarga: por debajo de la base (o la base si no hay nada debajo). */
  | "descarga"
  /** Lo eligió él en el selector. */
  | "elegido";

export interface PeldanoDeLaSemana {
  workoutId: number;
  /** Posición 1-based del peldaño entregado en su escalera. */
  posicion: number;
  /** Posición 1-based de la base (el que puso él). */
  posicionBase: number;
  total: number;
  estado: EstadoDelPeldano;
}

/**
 * Una elección suya en una semana ANTERIOR del mismo bloque, de la que sigue la
 * cadena: `pasos` son los de aquella semana desde la base.
 */
export interface DesdeSuEleccion {
  workoutId: number;
  pasos: number;
}

/**
 * El peldaño que le toca a una sesión en una semana destino. `null` solo si la
 * base no está en la escalera (el caller lo dice como «sin celda»): nunca se
 * inventa un entreno.
 */
export function peldanoDeLaSemana(args: {
  /** Sus peldaños del nivel, con su volumen y su dureza. Se ordenan aquí: el orden lo pone él. */
  escalera: readonly PeldanoMedido[];
  /** `workoutId` del peldaño que puso él en la semana base. */
  base: number;
  /** Pasos desde la base (`pasosRelativosDesdeLaBase`). */
  pasos: number;
  descarga: boolean;
  /** Código de zona del nivel ("Z1".."Z8"), para el caso Z1/Z2. */
  zona: string | null;
  /** Lo que ha elegido él para ESTA semana y ESTA sesión, si lo ha hecho. */
  elegido?: number | null;
  /** Su última elección en una semana de carga anterior del MISMO bloque. */
  desde?: DesdeSuEleccion | null;
  pasosPorOrden?: Partial<PasosPorOrden>;
  /** Profundidad de la descarga (`factorDeDescarga` de su ciclo); ausente, la de un 3+1. */
  factorDescarga?: number;
  /** Celda de rotación (`progression_semantics.direccion`): rota por su orden. */
  rotacion?: boolean;
  /** Qué derivadas cuentan (`DERIVADOS_PARA_PROGRESAR`, siguiente-peldano.ts); ausente, el de doctrina. */
  derivados?: Partial<DerivadosParaProgresar>;
}): PeldanoDeLaSemana | null {
  const escalera = ordenarEscalera(args.escalera);
  const total = escalera.length;
  const iBase = escalera.findIndex((p) => p.workoutId === args.base);
  if (iBase < 0) return null;

  const salida = (i: number, estado: EstadoDelPeldano): PeldanoDeLaSemana => ({
    workoutId: escalera[i]!.workoutId,
    posicion: i + 1,
    posicionBase: iBase + 1,
    total,
    estado,
  });

  // 1. Lo que elige él manda — dentro de SUS peldaños del nivel; un id ajeno
  //    se ignora y decide la regla (lo que se enseña sigue siendo lo escrito).
  if (args.elegido != null) {
    const iElegido = escalera.findIndex((p) => p.workoutId === args.elegido);
    if (iElegido >= 0) return salida(iElegido, "elegido");
  }

  // 2. Z1/Z2 de un solo peldaño: no hay escalera por doctrina.
  if (total === 1 && esZonaSinEscaleraPorDiseno(args.zona)) return salida(iBase, "repite_por_diseno");

  const porCarga = saneado(args.pasosPorOrden?.porSemanaDeCarga, PASOS_POR_ORDEN.porSemanaDeCarga);
  const enDescarga = saneado(args.pasosPorOrden?.enDescarga, PASOS_POR_ORDEN.enDescarga);
  const pasos = saneado(args.pasos, 0);
  // Las posiciones (en la escalera entera) de lo que cuenta para progresar
  // (`cuentaParaProgresar`): lo único que se recorre solo. Los demás de
  // máquina solo entran eligiéndolos (paso 1).
  const der = args.derivados;
  const cuenta = (p: PeldanoMedido) => cuentaParaProgresar(p, der);
  const suyos = escalera.flatMap((p, i) => (cuenta(p) ? [i] : []));

  // 3. Descarga: desde la base ORIGINAL, el suyo con menos volumen más cerca
  //    de la base × el factor de la descarga; sin nada suyo debajo, la base (y
  //    si debajo solo hay de máquina, se dice).
  if (args.descarga) {
    if (enDescarga === 0) return salida(iBase, "descarga");
    let id = escalera[iBase]!.workoutId;
    for (let m = 0; m < enDescarga; m++) {
      const d = peldanoEnDescarga({
        escalera,
        desde: id,
        factor: args.factorDescarga ?? FACTOR_DESCARGA_POR_DEFECTO,
        derivados: der,
      });
      if (d.eje === "ninguno") break;
      id = d.workoutId;
    }
    if (id === escalera[iBase]!.workoutId) {
      const debajoSoloMaquina = iBase > 0 && !suyos.some((i) => i < iBase);
      return salida(iBase, debajoSoloMaquina ? "repite_sin_suyos" : "descarga");
    }
    return salida(escalera.findIndex((p) => p.workoutId === id), "descarga");
  }

  // 4. Carga: `k × porSemanaDeCarga` pasos de `siguientePeldano` desde la base,
  //    o desde su última elección del bloque, por lo que cuenta.
  let iAncla = iBase;
  let pasosAncla = 0;
  if (args.desde && args.desde.pasos <= pasos) {
    const iDesde = escalera.findIndex((p) => p.workoutId === args.desde!.workoutId);
    if (iDesde >= 0) {
      iAncla = iDesde;
      pasosAncla = saneado(args.desde.pasos, 0);
    }
  }
  const k = pasos - pasosAncla;
  /** La posición tras `n` pasos; `parado` = el último paso ya no encontró nada suyo que suba. */
  const enPaso = (n: number): { i: number; parado: boolean } => {
    let id = escalera[iAncla]!.workoutId;
    let parado = false;
    for (let m = 0; m < n; m++) {
      const sig = siguientePeldano({ escalera, desde: id, rotacion: args.rotacion, derivados: der });
      if (sig.eje === "ninguno") {
        parado = true;
        break;
      }
      id = sig.workoutId;
    }
    return { i: escalera.findIndex((p) => p.workoutId === id), parado };
  };
  const { i, parado } = enPaso(k * porCarga);
  if (k === 0) return salida(i, i === iBase ? "base" : "sube");
  // Sin nada suyo que suba se repite. «Repite» solo cuando de verdad no se ha
  // movido respecto de la semana de carga anterior; si el tope solo recorta un
  // salto, ha subido igual. Si quedan peldaños de máquina por delante, se dice.
  if (parado && enPaso((k - 1) * porCarga).i === i) {
    const maquinaDelante = escalera.some((p, j) => j > i && !cuenta(p));
    return salida(i, maquinaDelante ? "repite_sin_suyos" : "repite_fin_de_escalera");
  }
  return salida(i, i === iBase ? "base" : "sube");
}
