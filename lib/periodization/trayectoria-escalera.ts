/**
 * trayectoria-escalera.ts — HACER VISIBLE LA ESCALERA. Lógica PURA.
 *
 * El motor ya recorre la escalera de cada celda semana a semana
 * (`assign-catalog-workouts.ts`, sección "LA ESCALERA" → `peldanoDelMotor`,
 * siguiente-peldano.ts), pero el resultado se tiraba: `workouts.hardness` y
 * `workouts.variation_index` no aparecían ni una vez en la pantalla del plan.
 * Este módulo reconstruye, a partir de lo que el plan YA tiene escrito, las dos
 * cosas que el entrenador necesita ver:
 *
 *   A) DÓNDE ESTÁ un entreno dentro de la escalera de su celda
 *      (`situarEnLaEscalera`) — "peldaño 3 de 9 · dureza 4,2".
 *   B) LA TRAYECTORIA de cada celda A LO LARGO DEL PLAN
 *      (`construirTrayectoriaDelPlan`) — semana 1 → peldaño 1, semana 3 →
 *      peldaño 2… que se vea que la progresión ES una progresión.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA REGLA DE DISEÑO QUE MANDA AQUÍ: EL CASO PLANO TAMBIÉN SE VE
 * ─────────────────────────────────────────────────────────────────────────────
 * Una vista que solo luce cuando hay escalera esconde justo el problema que el
 * entrenador tiene que ver (medido al nivel del atleta real: bici Z4 y Z5 no
 * existen en el catálogo; bici Z3, nado Z3 y nado Z4 tienen UN SOLO peldaño).
 * Por eso `estadoDeLaCelda` devuelve estados que nunca se conflactan:
 *
 *   · `escalera`            ≥2 peldaños: hay recorrido.
 *   · `plana_por_diseno`    1 peldaño en Z1/Z2. NO es una carencia:
 *                           `doctrina-escalera.md` §2.9 — "Z1/Z2 (y en gran
 *                           parte Z3): SIN escalera de catálogo… sesión
 *                           computada: zona + duración derivada del presupuesto
 *                           semanal". Son rodajes, se definen por FUNCIÓN y no
 *                           por objetivo. Pintarlos como hueco sería mentir.
 *   · `plana_por_carencia`  1 peldaño de Z3 para arriba. ESTE sí es el hueco.
 *   · `sin_celda`           la coordenada no existe en la biblioteca: el motor
 *                           no encontró celda y adaptó la zona vecina o generó
 *                           la sesión (`resolve-catalog-workout.ts`). No es lo
 *                           mismo que una celda que existe y es plana, y el
 *                           coach necesita separarlas: una se arregla añadiendo
 *                           peldaños, la otra creando la celda.
 *
 * Z3 queda deliberadamente en `plana_por_carencia` aunque la doctrina diga "y
 * en gran parte Z3": afirma Z1/Z2 sin matiz, y sobre Z3 dice "en gran parte"
 * con confianza media (§3, "sin escaleras B; confianza media"). Ante la duda se
 * enseña como hueco — que el coach lo vea y decida — en vez de silenciarlo por
 * una regla que él no ha fijado.
 *
 * NO lleva `server-only`: es puro, importable desde Server y Client Components
 * (mismo criterio que `validation-queue.ts`). Los `import type` de `queries.ts`
 * se borran en compilación y no arrastran su runtime.
 */

import { formatNumber } from "@/lib/format";
import type { AssignmentRow, MesocycleRow, MicrocycleRow } from "@/lib/periodization/queries";
import {
  GENERATED_MARKER,
  GENERATED_NEW_MARKER,
} from "@/lib/periodization/generated-session-note";

/* -------------------------------------------------------------------------- */
/* La escalera de una celda                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño del catálogo: una fila de `workouts` de esta celda (`block_id`)
 * con `variation_index`. La escalera de la celda son todos ellos ordenados por
 * ese índice — el mismo conjunto que `collectFamilyRungs` recorre en el motor
 * (familia × nivel ↔ bloque es 1:1, NUCLEO-PERIODIZACION.md §1.3 "Familia").
 */
export interface PeldanoDeCelda {
  workoutId: number;
  variationIndex: number;
  /** `workouts.hardness` en [0,1] (`lib/workouts/hardness.ts`). `null` = sin medir. */
  hardness: number | null;
  description: string;
}

/**
 * Una COPIA PROPIA del coach (`source='coach'` + `parent_workout_id`,
 * `assignment-structure-edit.ts`) vive en el MISMO bloque con
 * `variation_index = max+1`, así que colarla en la escalera haría que una celda
 * de UN peldaño más una copia se leyera como "2 peldaños" — es decir, taparía
 * exactamente el hueco que esta vista existe para enseñar. La copia no es un
 * peldaño nuevo: es una versión de uno (`peldano_locked=true`, y la propagación
 * de familia la conserva sin tocarla). Se separa aquí.
 */
export interface CopiaPropia {
  workoutId: number;
  /** El peldaño del que deriva (`workouts.parent_workout_id`). `null` si no se sabe. */
  parentWorkoutId: number | null;
}

/** Lo que la consulta trae por celda: sus peldaños y sus copias, ya separados. */
export interface EscaleraDeCelda {
  blockId: number;
  peldanos: PeldanoDeCelda[];
  copias: CopiaPropia[];
}

/** Mapa `block_id -> escalera`, que es lo que la vista consume. */
export type EscalerasPorCelda = ReadonlyMap<number, EscaleraDeCelda>;

/* -------------------------------------------------------------------------- */
/* Estado de una celda                                                        */
/* -------------------------------------------------------------------------- */

export type EstadoDeCelda =
  | "escalera"
  | "plana_por_diseno"
  | "plana_por_carencia"
  | "sin_celda";

/**
 * Zonas que NO llevan escalera de catálogo POR DISEÑO
 * (`doctrina-escalera.md` §2.9). Vocabulario cerrado declarado en código, no en
 * un comentario (NUCLEO-PERIODIZACION.md §1.0, regla 3).
 */
export const ZONAS_SIN_ESCALERA_POR_DISENO: ReadonlySet<string> = new Set([
  "Z1",
  "Z2",
]);

export function esZonaSinEscaleraPorDiseno(
  zona: string | null | undefined,
): boolean {
  return zona != null && ZONAS_SIN_ESCALERA_POR_DISENO.has(zona);
}

/**
 * Clasifica una celda por el nº de peldaños que tiene y su zona. `null` en
 * `zona` cae a carencia: sin saber la zona no se puede afirmar "es por diseño",
 * y afirmarlo de más silenciaría un hueco real.
 */
export function estadoDeLaCelda(args: {
  zona: string | null;
  numeroDePeldanos: number;
}): Exclude<EstadoDeCelda, "sin_celda"> {
  if (args.numeroDePeldanos >= 2) return "escalera";
  return esZonaSinEscaleraPorDiseno(args.zona)
    ? "plana_por_diseno"
    : "plana_por_carencia";
}

/* -------------------------------------------------------------------------- */
/* A) Situar UN entreno en su escalera                                        */
/* -------------------------------------------------------------------------- */

export interface PosicionEnLaEscalera {
  /** Posición 1..total dentro de la escalera ordenada. `null` = no está en ella. */
  peldano: number | null;
  /** Nº de peldaños de la celda (SIN copias propias). */
  total: number;
  /** Dureza del peldaño servido, en [0,1]. `null` = sin medir. */
  hardness: number | null;
  estado: Exclude<EstadoDeCelda, "sin_celda">;
  /** true si el entreno servido es una copia propia del coach, no un peldaño. */
  esCopiaPropia: boolean;
  /** La escalera entera, ordenada, para pintarla con el actual destacado. */
  peldanos: PeldanoDeCelda[];
}

/** Orden canónico de la escalera: por `variation_index` ascendente. */
export function ordenarPeldanos(
  peldanos: readonly PeldanoDeCelda[],
): PeldanoDeCelda[] {
  return [...peldanos].sort((a, b) => a.variationIndex - b.variationIndex);
}

/**
 * Sitúa el workout servido dentro de la escalera de su celda. Si el workout es
 * una COPIA PROPIA, se sitúa en el peldaño del que deriva (`parent_workout_id`)
 * — que es donde el coach lo reconoce — y se marca como copia.
 */
export function situarEnLaEscalera(args: {
  escalera: EscaleraDeCelda | null | undefined;
  zona: string | null;
  workoutId: number | null;
}): PosicionEnLaEscalera | null {
  if (!args.escalera) return null;
  const peldanos = ordenarPeldanos(args.escalera.peldanos);
  const total = peldanos.length;
  const estado = estadoDeLaCelda({
    zona: args.zona,
    numeroDePeldanos: total,
  });

  let buscado = args.workoutId;
  let esCopiaPropia = false;
  if (buscado != null) {
    const objetivo = buscado;
    const copia = args.escalera.copias.find((c) => c.workoutId === objetivo);
    if (copia) {
      esCopiaPropia = true;
      buscado = copia.parentWorkoutId;
    }
  }
  const idx =
    buscado != null ? peldanos.findIndex((p) => p.workoutId === buscado) : -1;
  return {
    peldano: idx >= 0 ? idx + 1 : null,
    total,
    hardness: idx >= 0 ? peldanos[idx]!.hardness : null,
    estado,
    esCopiaPropia,
    peldanos,
  };
}

/* -------------------------------------------------------------------------- */
/* Dureza en la escala del coach                                              */
/* -------------------------------------------------------------------------- */

/**
 * `workouts.hardness` vive en [0,1]; el coach lee la dureza en su escala 1-10
 * (la misma de `hardnessToRung`, lib/workouts/hardness.ts — "esto es un peldaño
 * ~7"). Aquí NO se redondea a entero: un decimal es lo que deja ver que dos
 * peldaños contiguos se separan, que es justo el punto de la vista.
 */
export function durezaEnEscalaDelCoach(
  hardness: number | null | undefined,
): number | null {
  if (hardness == null || !Number.isFinite(hardness)) return null;
  const clamped = Math.min(1, Math.max(0, hardness));
  return Math.round((clamped * 9 + 1) * 10) / 10;
}

/** "4,2" — coma decimal, que es como el entrenador escribe los números. */
export function formatearDureza(hardness: number | null | undefined): string {
  const v = durezaEnEscalaDelCoach(hardness);
  if (v == null) return "—";
  return formatNumber(v, 1);
}

/* -------------------------------------------------------------------------- */
/* B) La trayectoria a lo largo del plan                                      */
/* -------------------------------------------------------------------------- */

/** Una aparición de la celda en el plan: una sesión, en su semana. */
export interface ParadaDeTrayectoria {
  assignmentId: string;
  microcycleId: string;
  /** Nº de semana DEL PLAN, 1-based y cronológico. */
  semana: number;
  scheduledDate: string;
  workoutId: number;
  /** Posición en la escalera (1..total). `null` = el entreno no está en ella. */
  peldano: number | null;
  hardness: number | null;
  esCopiaPropia: boolean;
}

export interface CoordenadaDeCelda {
  disciplina: string;
  zona: string | null;
  objetivo: string | null;
  nivelN: number | null;
}

export interface TrayectoriaDeCelda extends CoordenadaDeCelda {
  blockId: number;
  estado: Exclude<EstadoDeCelda, "sin_celda">;
  /** La escalera completa de la celda, ordenada. */
  peldanos: PeldanoDeCelda[];
  /** Las apariciones en el plan, en orden cronológico. */
  paradas: ParadaDeTrayectoria[];
  /** Peldaños DISTINTOS que el plan llega a usar de esta celda. */
  peldanosUsados: number;
  /**
   * true si la última parada está en un peldaño MÁS ALTO que la primera. No es
   * lo mismo que "tiene escalera": una celda con 9 peldaños que el plan sirve
   * siempre en el 1 no progresa, y eso también hay que poder verlo.
   */
  progresa: boolean;
}

/**
 * Una coordenada que el plan PIDIÓ y la biblioteca no tiene. Sale de las
 * asignaciones que el motor marcó como generadas: o adaptó la zona vecina
 * ("GENERADO: adaptado de Zx para Zy") o generó la sesión entera
 * ("GENERADO: sesión nueva de <disciplina> en Zx").
 */
export interface CoordenadaSinCelda {
  disciplina: string | null;
  zona: string | null;
  sesiones: number;
  /** Semanas del plan en las que sale, ordenadas y sin repetir. */
  semanas: number[];
  /** `adaptada` = se sirvió una zona vecina; `generada` = la escribió el motor. */
  motivo: "adaptada" | "generada";
}

export interface TrayectoriaDelPlan {
  celdas: TrayectoriaDeCelda[];
  sinCelda: CoordenadaSinCelda[];
  /** Nº de semanas del plan recorridas (para el eje de la vista). */
  semanas: number;
}

/* --- parseo de los marcadores del motor ----------------------------------- */

const RE_ADAPTADA = /^.{0,40}?adaptado de (\S+) para (Z\d)/u;
const RE_GENERADA = /sesión nueva de (\S+) en (Z\d)/u;

const DISCIPLINA_POR_ETIQUETA: Readonly<Record<string, string>> = {
  natación: "natacion",
  natacion: "natacion",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

/**
 * Lee la coordenada que el motor PEDÍA de la nota que él mismo escribe en
 * `custom_description`. Es la única señal persistida: `workout_assignments` no
 * guarda la zona pedida en ninguna columna. Ante un texto que no encaja
 * devuelve `null` en el campo que no se pueda afirmar, en vez de inventarlo —
 * la fila se sigue contando como "sin celda", que es el hecho seguro.
 */
export function leerCoordenadaPedida(
  custom_description: string | null | undefined,
  disciplinaServida: string | null,
): {
  disciplina: string | null;
  zona: string | null;
  motivo: "adaptada" | "generada";
} | null {
  const texto = custom_description ?? "";
  if (!texto.startsWith(GENERATED_MARKER)) return null;
  if (texto.startsWith(GENERATED_NEW_MARKER)) {
    const m = RE_GENERADA.exec(texto);
    const etiqueta = m?.[1]?.trim().toLowerCase() ?? null;
    return {
      disciplina:
        etiqueta != null ? (DISCIPLINA_POR_ETIQUETA[etiqueta] ?? null) : null,
      zona: m?.[2] ?? null,
      motivo: "generada",
    };
  }
  const m = RE_ADAPTADA.exec(texto);
  return {
    disciplina: disciplinaServida,
    zona: m?.[2] ?? null,
    motivo: "adaptada",
  };
}

/* --- recorrido del plan ---------------------------------------------------- */

interface EntrenoDeCatalogo {
  workoutId: number;
  blockId: number;
  disciplina: string;
  zona: string | null;
  objetivo: string | null;
  nivelN: number | null;
}

/**
 * Los entrenos de catálogo que una asignación entrega. Casi siempre uno (el
 * motor siembra `workout_id` directo), pero una asignación basada en SESIÓN
 * compuesta entrega uno por segmento PRINCIPAL — y cada uno es una parada de la
 * escalera de SU celda. Calentamiento y vuelta a la calma quedan fuera a
 * propósito: no son peldaños de nada.
 */
function entrenosDeCatalogo(a: AssignmentRow): EntrenoDeCatalogo[] {
  const salida: EntrenoDeCatalogo[] = [];
  const push = (w: NonNullable<AssignmentRow["workout"]>) => {
    if (!w.block) return;
    salida.push({
      workoutId: w.id,
      blockId: w.block.id,
      disciplina: w.block.disc_code,
      zona: w.block.zone_code ?? null,
      objetivo: w.block.obj_name ?? null,
      nivelN: w.block.level_n ?? null,
    });
  };
  if (a.workout) push(a.workout);
  for (const seg of a.session?.segments ?? []) {
    if (seg.segment_kind !== "main") continue;
    if (seg.workout) push(seg.workout);
  }
  return salida;
}

/** Lo único del bloque que la trayectoria usa: sus semanas con sus asignaciones. */
export type BloqueConSemanas = Pick<MesocycleRow, "microcycles">;

/** Semanas del plan, cronológicas: `microcycle_id -> nº de semana` (1-based). */
export function semanasDelPlan(
  mesocycles: readonly BloqueConSemanas[],
): Map<string, number> {
  const micros = mesocycles
    .flatMap((m) => m.microcycles)
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  const mapa = new Map<string, number>();
  micros.forEach((mc, i) => {
    if (!mapa.has(mc.id)) mapa.set(mc.id, i + 1);
  });
  return mapa;
}

/** Todas las celdas que unas semanas referencian (para pedirle las escaleras a la BD). */
export function celdasDeSemanas(semanas: readonly Pick<MicrocycleRow, "assignments">[]): number[] {
  const ids = new Set<number>();
  for (const mc of semanas) {
    for (const a of mc.assignments) {
      for (const e of entrenosDeCatalogo(a)) ids.add(e.blockId);
    }
  }
  return [...ids].sort((x, y) => x - y);
}

/** Todas las celdas que el plan referencia (para pedirle las escaleras a la BD). */
export function celdasDelPlan(mesocycles: readonly BloqueConSemanas[]): number[] {
  return celdasDeSemanas(mesocycles.flatMap((meso) => meso.microcycles));
}

const ORDEN_DISCIPLINA: Readonly<Record<string, number>> = {
  natacion: 0,
  ciclismo: 1,
  carrera: 2,
};

function ordenDisciplina(code: string | null): number {
  return code != null ? (ORDEN_DISCIPLINA[code] ?? 9) : 9;
}

function ordenZona(zona: string | null): number {
  if (zona == null) return 99;
  const n = Number.parseInt(zona.replace(/^Z/i, ""), 10);
  return Number.isFinite(n) ? n : 99;
}

/**
 * Construye la trayectoria del plan entero. PURA: recibe lo que el plan ya
 * tiene (mesociclos con sus asignaciones) más las escaleras de las celdas que
 * referencia — UNA consulta por plan, nunca una por sesión.
 */
export function construirTrayectoriaDelPlan(args: {
  mesocycles: readonly BloqueConSemanas[];
  escaleras: EscalerasPorCelda;
}): TrayectoriaDelPlan {
  const semanaPorMicro = semanasDelPlan(args.mesocycles);

  const sesiones: Array<{ assignment: AssignmentRow; semana: number }> = [];
  for (const meso of args.mesocycles) {
    for (const mc of meso.microcycles) {
      const semana = semanaPorMicro.get(mc.id) ?? 0;
      for (const a of mc.assignments) sesiones.push({ assignment: a, semana });
    }
  }
  sesiones.sort(
    (a, b) =>
      a.semana - b.semana ||
      a.assignment.scheduled_date.localeCompare(b.assignment.scheduled_date),
  );

  const porCelda = new Map<
    number,
    { coord: CoordenadaDeCelda; paradas: ParadaDeTrayectoria[] }
  >();
  const sinCelda = new Map<string, CoordenadaSinCelda>();

  for (const { assignment: a, semana } of sesiones) {
    const entrenos = entrenosDeCatalogo(a);

    // GENERADA / ADAPTADA: la coordenada que el plan pidió NO existe en la
    // biblioteca. Se anota aparte — y la sesión adaptada sigue apareciendo
    // además como parada de la celda que SÍ la sirvió (es un peldaño real de
    // esa otra celda; el motor lo eligió con su escalera).
    const pedida = leerCoordenadaPedida(
      a.custom_description,
      entrenos[0]?.disciplina ?? null,
    );
    if (pedida) {
      const clave = `${pedida.disciplina ?? "?"}|${pedida.zona ?? "?"}|${pedida.motivo}`;
      const prev = sinCelda.get(clave);
      if (prev) {
        prev.sesiones += 1;
        if (!prev.semanas.includes(semana)) prev.semanas.push(semana);
      } else {
        sinCelda.set(clave, {
          disciplina: pedida.disciplina,
          zona: pedida.zona,
          sesiones: 1,
          semanas: [semana],
          motivo: pedida.motivo,
        });
      }
    }

    for (const e of entrenos) {
      const escalera = args.escaleras.get(e.blockId);
      const pos = situarEnLaEscalera({
        escalera,
        zona: e.zona,
        workoutId: e.workoutId,
      });
      let entrada = porCelda.get(e.blockId);
      if (!entrada) {
        entrada = {
          coord: {
            disciplina: e.disciplina,
            zona: e.zona,
            objetivo: e.objetivo,
            nivelN: e.nivelN,
          },
          paradas: [],
        };
        porCelda.set(e.blockId, entrada);
      }
      entrada.paradas.push({
        assignmentId: a.id,
        microcycleId: a.microcycle_id,
        semana,
        scheduledDate: a.scheduled_date,
        workoutId: e.workoutId,
        peldano: pos?.peldano ?? null,
        hardness: pos?.hardness ?? null,
        esCopiaPropia: pos?.esCopiaPropia ?? false,
      });
    }
  }

  const celdas: TrayectoriaDeCelda[] = [];
  for (const [blockId, entrada] of porCelda) {
    const escalera = args.escaleras.get(blockId);
    const peldanos = escalera ? ordenarPeldanos(escalera.peldanos) : [];
    const conPeldano = entrada.paradas.filter((p) => p.peldano != null);
    const primero = conPeldano[0]?.peldano ?? null;
    const ultimo = conPeldano[conPeldano.length - 1]?.peldano ?? null;
    celdas.push({
      ...entrada.coord,
      blockId,
      estado: estadoDeLaCelda({
        zona: entrada.coord.zona,
        numeroDePeldanos: peldanos.length,
      }),
      peldanos,
      paradas: entrada.paradas,
      peldanosUsados: new Set(conPeldano.map((p) => p.peldano)).size,
      progresa: primero != null && ultimo != null && ultimo > primero,
    });
  }

  celdas.sort(
    (a, b) =>
      ordenDisciplina(a.disciplina) - ordenDisciplina(b.disciplina) ||
      ordenZona(a.zona) - ordenZona(b.zona) ||
      (a.nivelN ?? 0) - (b.nivelN ?? 0) ||
      (a.objetivo ?? "").localeCompare(b.objetivo ?? "") ||
      a.blockId - b.blockId,
  );

  const sinCeldaList = [...sinCelda.values()]
    .map((c) => ({ ...c, semanas: [...c.semanas].sort((x, y) => x - y) }))
    .sort(
      (a, b) =>
        ordenDisciplina(a.disciplina) - ordenDisciplina(b.disciplina) ||
        ordenZona(a.zona) - ordenZona(b.zona) ||
        a.motivo.localeCompare(b.motivo),
    );

  return { celdas, sinCelda: sinCeldaList, semanas: semanaPorMicro.size };
}

/* -------------------------------------------------------------------------- */
/* Cuentas por SESIÓN (lo que el aviso de cabecera necesita)                   */
/* -------------------------------------------------------------------------- */

export interface SesionesPorEstado {
  /** Sesiones servidas por celdas con ≥2 peldaños. */
  escalera: number;
  /** Sesiones en celdas planas de Z1/Z2: rodajes, NO es una carencia. */
  planasPorDiseno: number;
  /** Sesiones en celdas planas de Z3 para arriba: ESTE es el hueco. */
  planasPorCarencia: number;
}

/**
 * Las mismas celdas que pinta la pestaña «Progresiones», contadas en SESIONES.
 *
 * Existe por una contradicción medida en pantalla: la cabecera del plan
 * avisaba de «30 sesiones de carga usan bloques SIN escalera» y, un clic más
 * allá, esa misma pestaña declaraba 28 de ellas «Un peldaño (por diseño) — Z1 y
 * Z2 no llevan escalera: son rodajes, la dosis la pone la semana». El coach
 * veía una alarma y, al ir a mirarla, que estaba bien.
 *
 * La distinción ya vivía aquí (`estadoDeLaCelda`); lo que faltaba era que el
 * aviso la USARA en vez de contar en bruto. Al derivarse de esta función, las
 * dos superficies no pueden volver a discrepar: son la misma cuenta.
 */
export function contarSesionesPorEstado(
  t: TrayectoriaDelPlan,
): SesionesPorEstado {
  const cuenta: SesionesPorEstado = {
    escalera: 0,
    planasPorDiseno: 0,
    planasPorCarencia: 0,
  };
  for (const c of t.celdas) {
    const n = c.paradas.length;
    if (c.estado === "escalera") cuenta.escalera += n;
    else if (c.estado === "plana_por_diseno") cuenta.planasPorDiseno += n;
    else if (c.estado === "plana_por_carencia") cuenta.planasPorCarencia += n;
  }
  return cuenta;
}

/* -------------------------------------------------------------------------- */
/* Agrupado por disciplina (lo que la pantalla pinta)                          */
/* -------------------------------------------------------------------------- */

export interface GrupoDeDisciplina {
  disciplina: string;
  celdas: TrayectoriaDeCelda[];
  sinCelda: CoordenadaSinCelda[];
  /** Cuentas para la línea de resumen del grupo. */
  conEscalera: number;
  planasPorDiseno: number;
  planasPorCarencia: number;
}

/**
 * Agrupa por DISCIPLINA porque es donde el patrón se lee de un vistazo:
 * "carrera progresa, nado y bici no" es exactamente la frase que el coach
 * necesita poder decir mirando esta pantalla.
 */
export function agruparPorDisciplina(
  t: TrayectoriaDelPlan,
): GrupoDeDisciplina[] {
  const grupos = new Map<string, GrupoDeDisciplina>();
  const dame = (disciplina: string): GrupoDeDisciplina => {
    let g = grupos.get(disciplina);
    if (!g) {
      g = {
        disciplina,
        celdas: [],
        sinCelda: [],
        conEscalera: 0,
        planasPorDiseno: 0,
        planasPorCarencia: 0,
      };
      grupos.set(disciplina, g);
    }
    return g;
  };
  for (const c of t.celdas) {
    const g = dame(c.disciplina);
    g.celdas.push(c);
    if (c.estado === "escalera") g.conEscalera += 1;
    else if (c.estado === "plana_por_diseno") g.planasPorDiseno += 1;
    else g.planasPorCarencia += 1;
  }
  for (const s of t.sinCelda) dame(s.disciplina ?? "otras").sinCelda.push(s);
  return [...grupos.values()].sort(
    (a, b) => ordenDisciplina(a.disciplina) - ordenDisciplina(b.disciplina),
  );
}
