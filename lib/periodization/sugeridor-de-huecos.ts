/**
 * sugeridor-de-huecos.ts — QUÉ PONER EN ESTE HUECO, de SU biblioteca, por
 * REGLAS. Sin LLM: instantáneo, gratis y determinista (mismo hueco y mismos
 * datos → mismas sugerencias, en el mismo orden). PURO: no lee la base ni el
 * reloj; el cargador (`sugeridor-de-huecos-datos.ts`) le trae todo.
 *
 * Lo pide el «＋» de un día en la vista de semanas
 * (components/periodization/panel-del-hueco.tsx): 2-5 entrenos por
 * disciplina (natación, carrera, bici, fuerza), cada uno con su POR QUÉ en
 * ETIQUETAS cortas («martes pasado», «Foto 1/2», «otra familia», «peldaño 2 de
 * 10»…), nunca en frases: la pantalla del iPad no lleva texto explicativo
 * (decisión del dueño, 16-oct). El entrenador pone, descarta o ignora; nada se
 * escribe sin su clic.
 *
 * ── NO ES UN MOTOR NUEVO: REUTILIZA LOS QUE YA HAY ──────────────────────────
 *  · El peldaño lo decide `proyectarFila` (proyectar-semana.ts), lo MISMO que
 *    «Duplicar y progresar»: arranca del peldaño que puso él y avanza por SU
 *    orden de la biblioteca (progresion-por-orden.ts): al final de su escalera
 *    repite el último y en la descarga baja uno.
 *  · Los pasos entre la semana anterior y esta los cuenta
 *    `pasosRelativosDesdeLaBase` (duplicate-week.ts): +1 dentro del bloque y
 *    REINICIO al entrar en uno nuevo (decisión del entrenador, 12-oct).
 *  · La celda a su nivel la resuelve `resolveCatalogWorkout`
 *    (resolve-catalog-workout.ts), con la regla de nivel del entrenador
 *    (nivel exacto → inferiores → +1), la misma que usa el motor.
 *  · Lo que la semana PIDE sale de la Foto (`microcycle_zone_distribution`),
 *    que ya calcula el motor por fase y tipo de semana (carga/descarga).
 *
 * ── LAS REGLAS (en orden de peso) ────────────────────────────────────────────
 *  (M) `mini_semana` — LA MINI SEMANA DEL BLOQUE MANDA (19-oct-2026, decisión
 *      del entrenador; docs/specs/mini-semana-mesociclo/propuesta.md §5.3). Si
 *      el bloque de esta semana tiene mini semana propia y ese día tiene
 *      sesiones tipo de esa disciplina, se sugieren PRIMERO esas: su zona (las
 *      suyas o las de su tipo por defecto, `zonasEfectivas`), con la celda a
 *      su nivel y el peldaño de su semana (el camino de `celdaASuNivel`); la
 *      `larga`, su larga de la biblioteca (`largaDeSuBiblioteca`). Etiqueta
 *      «mini semana». «Sin carga» en el mapa y el tope de la descarga mandan
 *      sobre ella. EN ESE BLOQUE la regla (S) NO se evalúa (sus pines saldrían
 *      de esta misma mini semana: contaría dos veces) y la (0) no repite una
 *      zona que (M) ya trae. Un bloque sin mini semana propia sigue con (S).
 *  (0) `mapa_del_bloque` — EL MAPA MANDA (decisión del entrenador, 18-oct-2026:
 *      «conectar los dos sistemas»). Si la casilla del mapa de temporada del
 *      bloque de esta semana, para esa disciplina, tiene zona(s) de foco, se
 *      sugieren PRIMERO sus entrenos de esa zona, con la celda a su nivel y el
 *      peldaño de su semana: el mismo camino que (b) (`celdaASuNivel`). Una
 *      por zona («Z5,Z7» → dos), etiqueta «mapa: Z5». Si la casilla dice «sin
 *      carga», NINGUNA regla sugiere calidad (zona ≥ Z3) en esa disciplina. En
 *      descarga, lo de siempre: el foco solo se sugiere si no pasa de
 *      `zonaMaxEnDescarga`. Sin casilla (o sin leerla), todo como antes. La
 *      casilla la lee el cargador (`leerCasillas`) y la traduce
 *      `casillasParaElSugeridor`.
 *  (S) LA SEMANA TIPO — SOLO EN LOS BLOQUES SIN MINI SEMANA (decisión del
 *      entrenador, 18-oct-2026): el día de la
 *      larga y los de calidad de cada disciplina, de las preferencias del
 *      plan (`periodization_day_preferences`: la del grupo se edita en su
 *      pestaña Grupo; la del atleta es la de su plan). La lee el cargador
 *      (`cargarSemanaTipoDelDia`) y la traduce `diaDeLaSemanaTipo`.
 *      · DÍA DE CALIDAD de esa disciplina: la calidad (zona ≥ Z3) sube
 *        `puntosDiaDeCalidad`, con la etiqueta «día de calidad». Lo del mapa
 *        sube lo mismo aunque no sea calidad: el mapa sigue mandando. Si
 *        ninguna regla trae calidad, se propone una de la zona de calidad de
 *        su semana pasada (o de `zonasDeCalidadPorDefecto`). «Sin carga» en
 *        el mapa y el tope de la descarga mandan sobre esto.
 *      · DÍA DE LA LARGA: su sesión larga en Z1-Z2 (`zonasDeLarga`) de su
 *        biblioteca —la escalera más larga a su nivel, con el peldaño de su
 *        semana— a `puntosDiaDeLarga` (debajo del mapa), etiqueta «día de
 *        larga». Si lo que tenía ese día la semana pasada ya era Z1-Z2, esa
 *        es su larga: sube ella y no se propone otra.
 *      Sin preferencias (o sin leerlas), todo como antes. En el registro de
 *      decisiones va como `fase_y_semana` (su CHECK no admite otra regla).
 *  (a) `semana_anterior` — lo que tenía ESE MISMO DÍA la semana pasada, en su
 *      misma familia, con el peldaño que toca esta semana (+1 dentro del
 *      bloque; mismo peldaño al empezar bloque; baja en descarga). Vale para
 *      cualquier sesión: catálogo, sesión de biblioteca o fuerza (que se
 *      re-dosifica con la semana del bloque, como al duplicar).
 *  (b) `fase_y_semana` — las zonas que la Foto pide ESTA semana para esa
 *      disciplina y que aún no están puestas, cada una con la celda a su nivel
 *      y el peldaño de su semana del bloque. Sin Foto, las zonas de su semana
 *      pasada; sin ninguna de las dos, las de `zonasPorDefecto` (y en
 *      descarga nunca por encima de `zonaMaxEnDescarga`).
 *  (c) `nivel` — el nivel del atleta en esa disciplina
 *      (athlete_discipline_levels) elige la celda en (b) y rellena con otras
 *      familias de su nivel si faltan sugerencias. Si lo que tenía la semana
 *      pasada es de OTRO nivel, se dice — el salto de nivel lo decide él.
 *  (d) `historial` — no propone nada por sí sola: SUBE lo que él suele poner y
 *      HUNDE (al final, nunca oculto) lo que descarta repetidamente en esa
 *      fase, contado del registro de decisiones (`sugerencias_decisiones`).
 *      Sin el registro (migración sin aplicar), no pesa nada.
 *
 * ── LOS PARÁMETROS SON SUYOS ────────────────────────────────────────────────
 * Todos los números viven en `PARAMETROS_SUGERIDOR` y se pueden pasar por
 * llamada. No son doctrina recalibrada aquí: son el arranque, a ajustar con lo
 * que diga el registro.
 */

import { collectFamilyRungs } from "./assign-catalog-workouts";
import type { PlanPhase } from "./discipline-volume";
import {
  opcionesDePasoDeFuerzaDeLaSemana,
  proyectarFila,
  tituloDeDosisDeFuerza,
  type SemanaDestino,
} from "./proyectar-semana";
import { resolveCatalogWorkout, type CatalogBlockRow } from "./resolve-catalog-workout";
import { zoneNumber } from "@/lib/zones";
import { ZONA_MINIMA_DE_CALIDAD } from "./mapa-temporada/casilla-deducida";
import type { TiposDeBloque } from "./mapa-temporada/tipos";
import { zonasDeFoco } from "./mapa-temporada/zonas-de-foco";
import type { DayPreferenceItem } from "./day-preferences";
import type { ZoneCode } from "@/lib/library/types";
import { zonasEfectivas, type SesionTipo } from "./mini-semana";
import { claveDelNivel } from "./progresion-por-orden";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

export type DisciplinaSugerible = "natacion" | "carrera" | "ciclismo" | "fuerza";

export interface ParametrosSugeridor {
  /** Disciplinas que se ofrecen, en este orden (las del mismo día pasado van primero). */
  disciplinas: DisciplinaSugerible[];
  /** Tope de sugerencias por disciplina. */
  maxPorDisciplina: number;
  /** Mínimo al que se intenta llegar rellenando con la regla de nivel. */
  minPorDisciplina: number;
  /** Peso de base de cada regla. La (0), la del mapa, por encima de todas. */
  puntosMapaDelBloque: number;
  /** (M) La mini semana del bloque, por encima del mapa. A calibrar con él. */
  puntosMiniSemana: number;
  puntosSemanaAnterior: number;
  puntosFotoDeLaSemana: number;
  puntosNivel: number;
  /** (d) cuánto sube cada vez que la puso en esa fase, y hasta cuántas cuenta. */
  puntosPorPuesta: number;
  topePuestas: number;
  /** (d) cuánto baja cada descarte en esa fase. */
  puntosPorDescarte: number;
  /** (d) a partir de cuántos descartes en esa fase se dice «lo descartas a menudo». */
  descartesParaHundir: number;
  /** Zona más alta que se propone en semana de descarga SIN Foto que lo diga. */
  zonaMaxEnDescarga: number;
  /** Zonas de arranque sin Foto ni semana pasada (la primera manda). */
  zonasPorDefecto: string[];
  /** Zonas que la regla de nivel usa para rellenar en semana de carga. */
  zonasDeRelleno: string[];
  /** Zona más baja que es CALIDAD: lo que «sin carga» en el mapa no deja sugerir. */
  zonaMinimaDeCalidad: number;
  /** (S) Cuánto sube la calidad (y lo del mapa) en un día de calidad de la semana tipo. */
  puntosDiaDeCalidad: number;
  /** (S) Zonas de calidad a proponer en su día si no hay ninguna de su semana pasada. */
  zonasDeCalidadPorDefecto: string[];
  /** (S) Puntos de su sesión larga en el día de la larga (debajo del mapa). */
  puntosDiaDeLarga: number;
  /** (S) Zonas de la sesión larga, en orden de preferencia. */
  zonasDeLarga: string[];
}

export const PARAMETROS_SUGERIDOR: ParametrosSugeridor = {
  disciplinas: ["natacion", "carrera", "ciclismo", "fuerza"],
  maxPorDisciplina: 5,
  minPorDisciplina: 2,
  puntosMapaDelBloque: 120,
  puntosMiniSemana: 130,
  puntosSemanaAnterior: 100,
  puntosFotoDeLaSemana: 70,
  puntosNivel: 40,
  puntosPorPuesta: 8,
  topePuestas: 5,
  puntosPorDescarte: 15,
  descartesParaHundir: 3,
  zonaMaxEnDescarga: 2,
  zonasPorDefecto: ["Z2", "Z1"],
  zonasDeRelleno: ["Z2", "Z1", "Z3"],
  zonaMinimaDeCalidad: ZONA_MINIMA_DE_CALIDAD,
  puntosDiaDeCalidad: 40,
  zonasDeCalidadPorDefecto: ["Z4", "Z3"],
  puntosDiaDeLarga: 110,
  zonasDeLarga: ["Z2", "Z1"],
};

/* -------------------------------------------------------------------------- */
/* El contexto (lo trae el cargador)                                           */
/* -------------------------------------------------------------------------- */

/** La semana del hueco, situada en su bloque — mismo cálculo que «Duplicar». */
export interface SemanaDelHueco {
  deload: boolean;
  phase: PlanPhase;
  loadWeeksInBlock: number;
  weekInBlock: number;
  /** Semanas del bloque (carga y descarga); sin dato, ausente. */
  weeksInBlock?: number;
  /** `pasosRelativosDesdeLaBase(semanaAnterior → esta)`: 1 dentro del bloque, reinicio al cambiar. */
  pasosDesdeLaAnterior: number;
  mismoBloqueQueLaAnterior: boolean;
  /** `training_phases.code` del bloque (clave del historial). */
  faseCodigo: string;
  /** Nombre legible de la fase («Base», «Específico»…). */
  faseNombre: string;
}

/** Una sesión ya puesta (esta semana o la anterior). */
export interface SesionPuesta {
  id: string;
  fecha: string;
  /** Código de disciplina del catálogo; `null` = libre sin disciplina. */
  disciplina: string | null;
  workoutId: number | null;
  zona: string | null;
  esFuerza: boolean;
  /** Título legible (para decir «tu rodaje del martes»). */
  titulo: string;
}

/** Una casilla de la Foto de esta semana: cuántas sesiones pide de (disciplina, zona). */
export interface CasillaDeLaFoto {
  disciplina: string;
  zona: string;
  sesiones: number;
}

/** La casilla del mapa de temporada de una disciplina, en lo que al sugeridor le importa. */
export interface CasillaDelMapaParaSugerir {
  /** Sus zonas de foco, de Z1 a Z8 (vacío = ninguna). */
  zonas: string[];
  /** «sin carga, solo rodajes»: no se sugiere calidad. */
  sinCarga: boolean;
}

export type CasillasDelMapa = Partial<Record<Exclude<DisciplinaSugerible, "fuerza">, CasillaDelMapaParaSugerir>>;

/**
 * Las casillas del bloque (`TiposDeBloque`, leídas con `leerCasillas`) → lo
 * que usa la regla (0). Solo las que dicen zona o «sin carga». PURA.
 */
export function casillasParaElSugeridor(tipos: TiposDeBloque | null | undefined): CasillasDelMapa | null {
  if (!tipos) return null;
  const out: CasillasDelMapa = {};
  for (const d of ["natacion", "ciclismo", "carrera"] as const) {
    const c = tipos[d];
    if (!c) continue;
    const zonas = zonasDeFoco(c.zona_foco);
    const sinCarga = c.carga === "sin_carga";
    if (zonas.length > 0 || sinCarga) out[d] = { zonas, sinCarga };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Lo que la semana tipo dice de ESTE día para una disciplina. */
export interface PapelDelDia {
  larga: boolean;
  calidad: boolean;
}

export type DiaDeLaSemanaTipo = Partial<Record<Exclude<DisciplinaSugerible, "fuerza">, PapelDelDia>>;

/**
 * Las preferencias del plan (`DayPreferenceItem`, día 1 = lunes … 7 =
 * domingo) → el papel de `dia` para cada disciplina. `null` si el día no es
 * de larga ni de calidad de ninguna. PURA.
 */
export function diaDeLaSemanaTipo(prefs: readonly DayPreferenceItem[], dia: number): DiaDeLaSemanaTipo | null {
  const out: DiaDeLaSemanaTipo = {};
  for (const p of prefs) {
    if (p.dayOfWeek !== dia) continue;
    const d = p.disciplineCode;
    if (d !== "natacion" && d !== "ciclismo" && d !== "carrera") continue;
    const papel = out[d] ?? { larga: false, calidad: false };
    if (p.slotKind === "larga") papel.larga = true;
    if (p.slotKind === "calidad") papel.calidad = true;
    out[d] = papel;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export interface HistorialDeFamilia {
  puestas: number;
  descartadas: number;
}

export interface ContextoDelHueco {
  /** Día del hueco, `YYYY-MM-DD`. */
  fecha: string;
  /** «lunes», «martes»… (para el porqué). */
  diaNombre: string;
  semana: SemanaDelHueco;
  /** Lo que había ESE MISMO DÍA la semana anterior. */
  anteriorMismoDia: SesionPuesta[];
  /** La semana anterior entera (para las zonas cuando no hay Foto). */
  anteriorSemana: SesionPuesta[];
  /** Lo que ya hay esta semana (para no repetir y descontar de la Foto). */
  estaSemana: SesionPuesta[];
  /** La Foto de esta semana. `null` = la semana no tiene rejilla. */
  rejilla: CasillaDeLaFoto[] | null;
  /** Nivel N del atleta por código de disciplina (sin entrada = no declarado). */
  niveles: Partial<Record<string, number>>;
  /** Índice del catálogo (`loadCatalogIndex`). */
  index: readonly CatalogBlockRow[];
  /** Traducciones del catálogo (ids ↔ códigos). */
  catalogo: {
    disciplinaIdPorCodigo: ReadonlyMap<string, number>;
    /** Clave `disciplina|Zx` → `zones.id` (las zonas son POR disciplina en la BD). */
    zonaIdPorCodigo: ReadonlyMap<string, number>;
    nivelIdPorN: ReadonlyMap<number, number>;
    nivelNPorId: ReadonlyMap<number, number>;
  };
  /** Clave `fase|disciplina|familia` → lo que hizo con ella. Vacío sin registro. */
  historial: ReadonlyMap<string, HistorialDeFamilia>;
  /**
   * La casilla del mapa de temporada del bloque de esta semana, por
   * disciplina (regla 0). `null`/ausente = sin casilla o no se pudo leer:
   * todo como antes.
   */
  mapaDelBloque?: CasillasDelMapa | null;
  /**
   * Qué es este día en la semana tipo del plan, por disciplina (regla S).
   * `null`/ausente = sin preferencias o no se pudieron leer: todo como antes.
   */
  semanaTipo?: DiaDeLaSemanaTipo | null;
  /**
   * Las sesiones tipo de ESTE día en la mini semana PROPIA del bloque (regla
   * M), en su orden. `null`/ausente = el bloque no tiene mini semana propia
   * (rige `semanaTipo`); `[]` = la tiene y ese día no hay nada. Con ella
   * puesta, la regla (S) no se evalúa.
   */
  miniSemanaDelDia?: readonly SesionTipo[] | null;
}

/* -------------------------------------------------------------------------- */
/* La salida                                                                   */
/* -------------------------------------------------------------------------- */

export type ReglaSugerencia = "mini_semana" | "mapa_del_bloque" | "semana_anterior" | "fase_y_semana" | "nivel";

/**
 * Una etiqueta del porqué: dos o tres palabras o un número, nunca una frase.
 * `aviso` = algo que mirar (otro nivel, sin nivel, lo descartas a menudo).
 */
export interface EtiquetaDeSugerencia {
  texto: string;
  aviso: boolean;
}

export interface Sugerencia {
  /** Estable entre llamadas con los mismos datos. */
  clave: string;
  disciplina: DisciplinaSugerible;
  regla: ReglaSugerencia;
  /** Por qué esto, aquí: en etiquetas cortas, en el orden en que se pintan. */
  etiquetas: EtiquetaDeSugerencia[];
  puntos: number;
  /** «Poner» = asignar este entreno del catálogo. */
  workoutId: number | null;
  /**
   * «Poner» = copiar ESTA sesión de la semana anterior al hueco, con el
   * peldaño que toca (el mismo camino que «Duplicar y progresar»). Solo regla (a).
   */
  copiarDe: string | null;
  /** Familia para el registro y la regla (d). `null` = texto libre. */
  familia: string | null;
  zona: string | null;
  /** Nivel N del entreno sugerido (`null` si no es de catálogo). */
  nivel: number | null;
  peldano: { de: number | null; a: number | null; total: number } | null;
  /** Título para lo que no es de catálogo (fuerza, sesión, libre). */
  titulo: string | null;
}

export interface SugerenciasPorDisciplina {
  disciplina: DisciplinaSugerible;
  sugerencias: Sugerencia[];
  /**
   * Una etiqueta cuando no hay ninguna y la cuenta («0 sugerencias») no basta
   * para saber por qué: la fuerza solo sale del mismo día de la semana pasada.
   * `null` en todo lo demás.
   */
  nota: string | null;
}

/* -------------------------------------------------------------------------- */
/* Utilidades                                                                  */
/* -------------------------------------------------------------------------- */

function aSugerible(s: SesionPuesta): DisciplinaSugerible | null {
  if (s.esFuerza) return "fuerza";
  if (s.disciplina === "natacion" || s.disciplina === "carrera" || s.disciplina === "ciclismo") {
    return s.disciplina;
  }
  return null;
}

/** Clave de familia: la escalera del catálogo, o el propio entreno si no tiene. */
export function familiaDe(block: CatalogBlockRow | undefined, workoutId: number | null): string | null {
  if (block?.familyId) return `fam:${block.familyId}`;
  if (workoutId != null) return `w:${workoutId}`;
  return null;
}

export function claveDeHistorial(faseCodigo: string, disciplina: string, familia: string): string {
  return `${faseCodigo}|${disciplina}|${familia}`;
}

function semanaDestino(semana: SemanaDelHueco, pasos?: number): SemanaDestino {
  return {
    deload: semana.deload,
    phase: semana.phase,
    loadWeeksInBlock: semana.loadWeeksInBlock,
    weekInBlock: semana.weekInBlock,
    ...(pasos != null ? { pasosDesdeLaBase: pasos } : {}),
  };
}

function peldanoTexto(de: number | null, a: number | null, total: number): string {
  if (a == null || total < 2) return "";
  if (de != null && de !== a) return `peldaño ${de}→${a} de ${total}`;
  return `peldaño ${a} de ${total}`;
}

const dato = (texto: string): EtiquetaDeSugerencia => ({ texto, aviso: false });

/** ¿Es calidad (zona ≥ `zonaMinimaDeCalidad`)? */
function esCalidad(zona: string | null, p: ParametrosSugeridor): boolean {
  return (zoneNumber(zona) ?? 0) >= p.zonaMinimaDeCalidad;
}

/** ¿Dice el mapa «sin carga» para esta disciplina? Entonces no se sugiere calidad. */
function sinCargaEnElMapa(ctx: ContextoDelHueco, disciplina: DisciplinaSugerible): boolean {
  return disciplina !== "fuerza" && ctx.mapaDelBloque?.[disciplina]?.sinCarga === true;
}
const aviso = (texto: string): EtiquetaDeSugerencia => ({ texto, aviso: true });

/** Las etiquetas no vacías, en orden. */
function etiquetas(...xs: Array<EtiquetaDeSugerencia | "" | null | false>): EtiquetaDeSugerencia[] {
  return xs.filter((x): x is EtiquetaDeSugerencia => !!x && x.texto !== "");
}

/* -------------------------------------------------------------------------- */
/* (a) la semana anterior                                                      */
/* -------------------------------------------------------------------------- */

function reglaSemanaAnterior(ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia[] {
  const out: Sugerencia[] = [];
  // «martes pasado»: de dónde sale, la primera etiqueta de toda la regla (a).
  const origen = dato(`${ctx.diaNombre} pasado`);
  for (const s of ctx.anteriorMismoDia) {
    const disciplina = aSugerible(s);
    if (!disciplina) continue;

    if (s.esFuerza) {
      const titulo = `Fuerza · ${tituloDeDosisDeFuerza(ctx.semana.weekInBlock, opcionesDePasoDeFuerzaDeLaSemana(ctx.semana))}`;
      out.push({
        clave: `semana_anterior:${s.id}`,
        disciplina,
        regla: "semana_anterior",
        // La dosis ya va en el título; aquí, la semana del bloque que la manda.
        etiquetas: etiquetas(origen, dato(`semana ${ctx.semana.weekInBlock} del bloque`)),
        puntos: p.puntosSemanaAnterior,
        workoutId: null,
        copiarDe: s.id,
        familia: "fuerza",
        zona: null,
        nivel: null,
        peldano: null,
        titulo,
      });
      continue;
    }

    if (s.workoutId == null) {
      out.push({
        clave: `semana_anterior:${s.id}`,
        disciplina,
        regla: "semana_anterior",
        etiquetas: etiquetas(origen, dato("igual")),
        puntos: p.puntosSemanaAnterior,
        workoutId: null,
        copiarDe: s.id,
        familia: null,
        zona: s.zona,
        nivel: null,
        peldano: null,
        titulo: s.titulo,
      });
      continue;
    }

    const proy = proyectarFila({
      sourceId: s.id,
      workoutId: s.workoutId,
      index: ctx.index,
      // La MISMA proyección que escribe «Poner» (`copiarSesionConProgresion`):
      // lo que se enseña aquí es exactamente lo que se escribe.
      semana: semanaDestino(ctx.semana, ctx.semana.pasosDesdeLaAnterior),
    });
    const destinoId = proy.workoutIdDestino ?? s.workoutId;
    const block = ctx.index.find((r) => r.workoutId === destinoId);
    const nivel = block ? (ctx.catalogo.nivelNPorId.get(block.levelId) ?? null) : null;
    const pel = dato(peldanoTexto(proy.peldanoOrigen, proy.peldanoDestino, proy.totalPeldanos));

    // El motivo, en una o dos palabras; el peldaño (de → a de total) ya dice
    // si sube, se queda o es el último.
    let motivo: EtiquetaDeSugerencia | null;
    switch (proy.motivo) {
      case "descarga":
        motivo = dato("descarga");
        break;
      case "base":
        motivo = ctx.semana.mismoBloqueQueLaAnterior ? null : dato("bloque nuevo");
        break;
      case "sube":
        motivo = null;
        break;
      case "repite_fin_de_escalera":
        motivo = proy.totalPeldanos > 1 ? null : dato("igual");
        break;
      default:
        // repite_por_diseno, repite_sin_suyos y cualquier otro: tal cual.
        motivo = dato("igual");
    }

    // (c) Si lo que tenía es de OTRO nivel que el suyo, se dice — no se cambia.
    const nivelAtleta = s.disciplina ? ctx.niveles[s.disciplina] : undefined;
    const otroNivel = nivel != null && nivelAtleta != null && nivel !== nivelAtleta;

    out.push({
      clave: `semana_anterior:${s.id}`,
      disciplina,
      regla: "semana_anterior",
      etiquetas: etiquetas(origen, motivo, pel, otroNivel && aviso(`su nivel N${nivelAtleta}`)),
      puntos: p.puntosSemanaAnterior,
      workoutId: destinoId,
      copiarDe: s.id,
      familia: familiaDe(block, destinoId),
      zona: block?.zoneCode ?? s.zona,
      nivel,
      peldano: proy.totalPeldanos > 0
        ? { de: proy.peldanoOrigen, a: proy.peldanoDestino, total: proy.totalPeldanos }
        : null,
      titulo: null,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* (b)+(c) lo que pide la semana, a su nivel                                   */
/* -------------------------------------------------------------------------- */

interface ZonaPedida {
  zona: string;
  /**
   * De dónde sale la zona: «Foto 1/2» (llevas 1 de las 2 que pide), «semana
   * pasada» (sin Foto, la zona de su semana pasada) o «por defecto». La fase
   * y la semana del bloque NO van aquí: las dice la cabecera del panel.
   */
  origen: EtiquetaDeSugerencia;
}

/** Las zonas que esta semana pide para `disciplina`, con de dónde sale cada una. */
function zonasQuePideLaSemana(
  ctx: ContextoDelHueco,
  disciplina: string,
  p: ParametrosSugeridor,
): ZonaPedida[] {
  if (ctx.rejilla) {
    const puestas = new Map<string, number>();
    for (const s of ctx.estaSemana) {
      if (s.disciplina === disciplina && s.zona) puestas.set(s.zona, (puestas.get(s.zona) ?? 0) + 1);
    }
    return ctx.rejilla
      .filter((c) => c.disciplina === disciplina && c.sesiones > 0)
      .map((c) => ({ c, llevas: puestas.get(c.zona) ?? 0 }))
      .filter((x) => x.c.sesiones > x.llevas)
      .sort((a, b) => b.c.sesiones - b.llevas - (a.c.sesiones - a.llevas) || a.c.zona.localeCompare(b.c.zona))
      .map(({ c, llevas }) => ({ zona: c.zona, origen: dato(`Foto ${llevas}/${c.sesiones}`) }));
  }

  const tope = (z: string) => !ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga;
  const deLaPasada = new Map<string, number>();
  for (const s of ctx.anteriorSemana) {
    if (s.disciplina === disciplina && s.zona && tope(s.zona)) {
      deLaPasada.set(s.zona, (deLaPasada.get(s.zona) ?? 0) + 1);
    }
  }
  if (deLaPasada.size > 0) {
    return [...deLaPasada.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([zona]) => ({ zona, origen: dato("semana pasada") }));
  }
  return p.zonasPorDefecto.filter(tope).map((zona) => ({ zona, origen: dato("por defecto") }));
}

/**
 * La celda a su nivel para (disciplina, zona) y el peldaño que toca a esta
 * semana del bloque (desde el primer peldaño, como siembra el motor).
 * `excluir` = workouts que no se quieren (ya puestos, ya sugeridos).
 */
function celdaASuNivel(
  ctx: ContextoDelHueco,
  disciplina: string,
  zona: string,
  excluir: ReadonlySet<number>,
  familiasExcluidas: ReadonlySet<string>,
  semilla: number,
): { block: CatalogBlockRow; peldano: Sugerencia["peldano"] } | null {
  const discId = ctx.catalogo.disciplinaIdPorCodigo.get(disciplina);
  const zonaId = ctx.catalogo.zonaIdPorCodigo.get(`${disciplina}|${zona}`);
  if (discId == null || zonaId == null) return null;
  const n = ctx.niveles[disciplina];
  const levelId = n != null ? (ctx.catalogo.nivelIdPorN.get(n) ?? null) : null;

  // Excluir familias enteras ya sugeridas: la variedad es de FAMILIA, no de peldaño.
  const excluidos = new Set<number>(excluir);
  for (const r of ctx.index) {
    const f = familiaDe(r, r.workoutId);
    if (f && familiasExcluidas.has(f)) excluidos.add(r.workoutId);
  }
  const base = resolveCatalogWorkout([...ctx.index], discId, zonaId, levelId, null, semilla, excluidos);
  if (!base || excluidos.has(base.workoutId)) return null;
  return peldanoDeSuSemana(ctx, base, excluir);
}

/**
 * El peldaño de la familia de `base` que toca a esta semana del bloque (desde
 * el primero, como siembra el motor). `null` si ese peldaño está excluido.
 */
function peldanoDeSuSemana(
  ctx: ContextoDelHueco,
  base: CatalogBlockRow,
  excluir: ReadonlySet<number>,
): { block: CatalogBlockRow; peldano: Sugerencia["peldano"] } | null {
  const rungs = collectFamilyRungs(ctx.index, base).sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
  if (rungs.length < 2) {
    return { block: base, peldano: rungs.length === 1 ? { de: null, a: 1, total: 1 } : null };
  }
  const proy = proyectarFila({
    sourceId: `celda:${base.workoutId}`,
    workoutId: rungs[0]!.workoutId,
    index: ctx.index,
    semana: semanaDestino(ctx.semana),
  });
  const elegido = ctx.index.find((r) => r.workoutId === proy.workoutIdDestino) ?? base;
  if (excluir.has(elegido.workoutId)) return null;
  return {
    block: elegido,
    peldano: { de: null, a: proy.peldanoDestino, total: proy.totalPeldanos },
  };
}

/**
 * (S) Su sesión LARGA de `disciplina` en su biblioteca: entre sus entrenos de
 * `zonasDeLarga` a su nivel (sin ese nivel, el más alto por debajo; si
 * tampoco, el más bajo por encima; sin nivel declarado, cualquiera), la
 * ESCALERA más larga (duración de su peldaño más largo; desempate por TSS y
 * por la clave: determinista), con el peldaño de su semana.
 */
function largaDeSuBiblioteca(
  ctx: ContextoDelHueco,
  disciplina: string,
  excluir: ReadonlySet<number>,
  familiasExcluidas: ReadonlySet<string>,
  p: ParametrosSugeridor,
): { block: CatalogBlockRow; peldano: Sugerencia["peldano"] } | null {
  const discId = ctx.catalogo.disciplinaIdPorCodigo.get(disciplina);
  if (discId == null) return null;
  const candidatas = ctx.index.filter((r) => {
    if (r.disciplineId !== discId || !p.zonasDeLarga.includes(r.zoneCode) || excluir.has(r.workoutId)) return false;
    const f = familiaDe(r, r.workoutId);
    return !(f && familiasExcluidas.has(f));
  });
  if (candidatas.length === 0) return null;

  const nDe = (r: CatalogBlockRow) => ctx.catalogo.nivelNPorId.get(r.levelId) ?? null;
  const n = ctx.niveles[disciplina];
  let delNivel = candidatas;
  if (n != null) {
    const niveles = [...new Set(candidatas.map(nDe).filter((x): x is number => x != null))];
    const debajo = niveles.filter((x) => x <= n).sort((a, b) => b - a);
    const encima = niveles.filter((x) => x > n).sort((a, b) => a - b);
    const elegido = debajo[0] ?? encima[0];
    if (elegido != null) delNivel = candidatas.filter((r) => nDe(r) === elegido);
  }

  // Por ESCALERA de su nivel (la misma clave con la que `proyectarFila` sube
  // de peldaño: coordenada × nivel), no por familia suelta.
  const porFamilia = new Map<string, { base: CatalogBlockRow; dur: number; tss: number }>();
  for (const r of delNivel) {
    const f = claveDelNivel(r) ?? familiaDe(r, r.workoutId) ?? `w:${r.workoutId}`;
    const dur = r.targetDurationS ?? 0;
    const tss = r.estimatedTss ?? 0;
    const cur = porFamilia.get(f);
    porFamilia.set(f, cur ? { base: cur.base, dur: Math.max(cur.dur, dur), tss: Math.max(cur.tss, tss) } : { base: r, dur, tss });
  }
  const [mejor] = [...porFamilia.entries()].sort(
    (a, b) => b[1].dur - a[1].dur || b[1].tss - a[1].tss || a[0].localeCompare(b[0]),
  );
  return mejor ? peldanoDeSuSemana(ctx, mejor[1].base, excluir) : null;
}

/** ¿Es una zona de la sesión larga (Z1-Z2 por defecto)? */
function esDeLarga(zona: string | null, p: ParametrosSugeridor): boolean {
  return zona != null && p.zonasDeLarga.includes(zona);
}

function reglaFaseYNivel(
  ctx: ContextoDelHueco,
  disciplina: Exclude<DisciplinaSugerible, "fuerza">,
  yaSugeridos: readonly Sugerencia[],
  p: ParametrosSugeridor,
): Sugerencia[] {
  const out: Sugerencia[] = [];
  const excluir = new Set<number>();
  for (const s of ctx.estaSemana) if (s.workoutId != null && s.fecha === ctx.fecha) excluir.add(s.workoutId);
  const familias = new Set<string>();
  for (const s of yaSugeridos) {
    if (s.workoutId != null) excluir.add(s.workoutId);
    if (s.familia) familias.add(s.familia);
  }
  const nivelAtleta = ctx.niveles[disciplina];
  // Sin nivel declarado, el nivel lo elige la regla del motor: se avisa.
  const sinNivel = nivelAtleta == null && aviso("sin nivel");

  const empujar = (
    zona: string,
    regla: ReglaSugerencia,
    origen: EtiquetaDeSugerencia[],
    puntos: number,
    semilla: number,
  ): boolean => {
    const r = celdaASuNivel(ctx, disciplina, zona, excluir, familias, semilla);
    if (!r) return false;
    const familia = familiaDe(r.block, r.block.workoutId);
    const nivel = ctx.catalogo.nivelNPorId.get(r.block.levelId) ?? null;
    const pel = r.peldano ? dato(peldanoTexto(r.peldano.de, r.peldano.a, r.peldano.total)) : null;
    // El nivel del entreno ya lo pinta su insignia (N8). Si NO es el suyo (la
    // regla de nivel del motor cae a uno inferior cuando su nivel no tiene
    // otra familia), se avisa con el suyo: nunca «a su nivel» sobre un
    // entreno de otro nivel.
    const otroNivel = nivel != null && nivelAtleta != null && nivel !== nivelAtleta;
    out.push({
      clave: `${regla}:${r.block.workoutId}`,
      disciplina,
      regla,
      etiquetas: etiquetas(
        ...origen,
        regla === "nivel" && nivelAtleta != null && !otroNivel && dato("a su nivel"),
        pel,
        otroNivel && aviso(`su nivel N${nivelAtleta}`),
        sinNivel,
      ),
      puntos,
      workoutId: r.block.workoutId,
      copiarDe: null,
      familia,
      zona: r.block.zoneCode || zona,
      nivel,
      peldano: r.peldano,
      titulo: null,
    });
    excluir.add(r.block.workoutId);
    if (familia) familias.add(familia);
    return true;
  };

  /** Su sesión larga de la biblioteca como sugerencia; devuelve su zona si la puso. */
  const ponerLarga = (
    clave: string,
    regla: ReglaSugerencia,
    origen: EtiquetaDeSugerencia[],
    puntos: number,
    pp: ParametrosSugeridor,
  ): string | null => {
    const r = largaDeSuBiblioteca(ctx, disciplina, excluir, familias, pp);
    if (!r) return null;
    const familia = familiaDe(r.block, r.block.workoutId);
    const nivel = ctx.catalogo.nivelNPorId.get(r.block.levelId) ?? null;
    const otroNivel = nivel != null && nivelAtleta != null && nivel !== nivelAtleta;
    out.push({
      clave: `${clave}:${r.block.workoutId}`,
      disciplina,
      regla,
      etiquetas: etiquetas(
        ...origen,
        r.peldano ? dato(peldanoTexto(r.peldano.de, r.peldano.a, r.peldano.total)) : null,
        otroNivel && aviso(`su nivel N${nivelAtleta}`),
        sinNivel,
      ),
      puntos,
      workoutId: r.block.workoutId,
      copiarDe: null,
      familia,
      zona: r.block.zoneCode,
      nivel,
      peldano: r.peldano,
      titulo: null,
    });
    excluir.add(r.block.workoutId);
    if (familia) familias.add(familia);
    return r.block.zoneCode;
  };

  // «sin carga» en el mapa: ninguna regla sugiere calidad en esta disciplina.
  const sinCarga = sinCargaEnElMapa(ctx, disciplina);
  const permitida = (z: string) => !sinCarga || !esCalidad(z, p);

  // (M) la mini semana del bloque manda: cada sesión tipo de este día y de
  // esta disciplina, con su zona, la celda a su nivel y el peldaño de su
  // semana. La `larga` es su larga de la biblioteca. «Sin carga» y el tope de
  // la descarga mandan sobre ella.
  const zonasDeM = new Set<string>();
  (ctx.miniSemanaDelDia ?? [])
    .filter((x) => x.disciplina === disciplina)
    .forEach((ses, k) => {
      const origen = [
        dato("mini semana"),
        ses.caracter ? dato(ses.caracter === "especifico" ? "específico" : "base") : null,
      ].filter((x): x is EtiquetaDeSugerencia => x != null);
      const puntos = p.puntosMiniSemana - k * 2;
      const efectivas = zonasEfectivas(ses);
      const admitida = (z: string) => permitida(z) && (!ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga);
      if (ses.tipo === "larga") {
        const zl = efectivas.filter(admitida);
        if (zl.length === 0) return;
        // Lo de este día la semana pasada ya es su larga: sube ella (`aplicarMiniSemana`).
        if (yaSugeridos.some((x) => x.regla === "semana_anterior" && x.zona != null && zl.includes(x.zona as ZoneCode))) return;
        const r = ponerLarga(`mini_semana:larga:${ses.id}`, "mini_semana", origen, puntos, { ...p, zonasDeLarga: zl });
        if (r) zonasDeM.add(r);
        return;
      }
      // `series` sin zona aún: la de calidad de su semana pasada o la de por defecto.
      const deLaPasada = ctx.anteriorSemana
        .filter((x) => x.disciplina === disciplina && x.zona != null && esCalidad(x.zona, p))
        .map((x) => x.zona as string)
        .sort();
      const candidatas =
        efectivas.length > 0 ? efectivas : [...new Set([...deLaPasada, ...p.zonasDeCalidadPorDefecto])];
      const zonas = candidatas.filter(admitida);
      for (const [i, z] of zonas.entries()) {
        // Lo de este día la semana pasada ya es de esa zona: sube ello (`aplicarMiniSemana`).
        if (yaSugeridos.some((x) => x.regla === "semana_anterior" && x.zona === z)) {
          zonasDeM.add(z);
          continue;
        }
        const puesta = empujar(z, "mini_semana", origen, puntos - i, ctx.semana.weekInBlock + 401 + k * 29 + i * 7);
        if (puesta) zonasDeM.add(z);
        // Sin zona escrita, con una basta.
        if (puesta && efectivas.length === 0) break;
      }
    });

  // (0) el mapa manda: una por zona de foco de su casilla, con la celda a su
  // nivel y el peldaño de su semana (el mismo camino que (b)). En descarga, lo
  // de siempre: nada por encima de `zonaMaxEnDescarga`.
  const casilla = ctx.mapaDelBloque?.[disciplina];
  if (casilla && !sinCarga) {
    casilla.zonas
      .filter((z) => !zonasDeM.has(z))
      .filter((z) => !ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga)
      .forEach((z, i) => {
        empujar(z, "mapa_del_bloque", [dato(`mapa: ${z}`)], p.puntosMapaDelBloque - i, ctx.semana.weekInBlock + 53 + i * 37);
      });
  }

  // (S) el día de la LARGA — SOLO en un bloque sin mini semana: su sesión
  // larga en Z1-Z2, salvo que lo de ese día la semana pasada ya lo fuera
  // (entonces es su larga y sube ella, `aplicarSemanaTipo`).
  const papel = ctx.miniSemanaDelDia ? undefined : ctx.semanaTipo?.[disciplina];
  if (papel?.larga && !yaSugeridos.some((s) => esDeLarga(s.zona, p))) {
    // En el registro es «lo que pide la semana»; la etiqueta dice de dónde sale.
    ponerLarga("fase_y_semana:larga", "fase_y_semana", [dato("día de larga")], p.puntosDiaDeLarga, p);
  }

  // (b) lo que pide la semana: una por zona pedida; si sobra hueco, una
  // segunda familia de la primera zona (la que más falta).
  const pedidas = zonasQuePideLaSemana(ctx, disciplina, p).filter((z) => permitida(z.zona));
  pedidas.forEach((z, i) => {
    empujar(z.zona, "fase_y_semana", [z.origen], p.puntosFotoDeLaSemana - i, ctx.semana.weekInBlock + i * 37);
  });
  if (pedidas[0] && yaSugeridos.length + out.length < p.maxPorDisciplina) {
    empujar(
      pedidas[0].zona,
      "fase_y_semana",
      [pedidas[0].origen, dato("otra familia")],
      p.puntosFotoDeLaSemana - pedidas.length,
      ctx.semana.weekInBlock + 101,
    );
  }

  // (S) el día de CALIDAD sin ninguna calidad a la vista: una de la zona de
  // calidad de su semana pasada (o la de por defecto). «Sin carga» y el tope
  // de la descarga mandan sobre esto.
  if (papel?.calidad && ![...yaSugeridos, ...out].some((s) => esCalidad(s.zona, p))) {
    const deLaPasada = ctx.anteriorSemana
      .filter((s) => s.disciplina === disciplina && s.zona != null && esCalidad(s.zona, p))
      .map((s) => s.zona as string)
      .sort();
    const zonas = [...new Set([...deLaPasada, ...p.zonasDeCalidadPorDefecto])].filter(
      (z) => permitida(z) && (!ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga),
    );
    for (const [i, z] of zonas.entries()) {
      if (empujar(z, "fase_y_semana", [], p.puntosFotoDeLaSemana - 1, ctx.semana.weekInBlock + 307 + i * 17)) break;
    }
  }

  // (c) relleno a su nivel hasta el mínimo.
  const zonasRelleno = p.zonasDeRelleno.filter(
    (z) => (!ctx.semana.deload || (zoneNumber(z) ?? 99) <= p.zonaMaxEnDescarga) && permitida(z),
  );
  let intento = 0;
  while (yaSugeridos.length + out.length < p.minPorDisciplina && intento < zonasRelleno.length * 2) {
    const zona = zonasRelleno[intento % zonasRelleno.length]!;
    // La zona y el nivel ya los pintan sus insignias; la descarga, la cabecera.
    empujar(zona, "nivel", [], p.puntosNivel - intento, ctx.semana.weekInBlock + 211 + intento * 13);
    intento += 1;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* (d) el historial                                                            */
/* -------------------------------------------------------------------------- */

/**
 * (S) La semana tipo sobre lo ya sugerido. Día de CALIDAD: la calidad sube, y
 * lo del mapa también (el mapa sigue mandando), con «día de calidad» solo en
 * lo que es calidad. Día de la LARGA: lo que tenía ese día la semana pasada
 * en Z1-Z2 es su larga y sube a `puntosDiaDeLarga`, con «día de larga».
 */
function aplicarSemanaTipo(s: Sugerencia, ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia {
  if (s.disciplina === "fuerza") return s;
  // En un bloque con mini semana la regla (S) no se evalúa (cuenta dos veces).
  const papel = ctx.miniSemanaDelDia ? undefined : ctx.semanaTipo?.[s.disciplina];
  if (!papel) return s;
  let puntos = s.puntos;
  const mas: EtiquetaDeSugerencia[] = [];
  if (papel.calidad) {
    const calidad = esCalidad(s.zona, p);
    if (calidad || s.regla === "mapa_del_bloque") puntos += p.puntosDiaDeCalidad;
    if (calidad) mas.push(dato("día de calidad"));
  }
  if (papel.larga && s.regla === "semana_anterior" && esDeLarga(s.zona, p)) {
    puntos = Math.max(puntos, p.puntosDiaDeLarga);
    mas.push(dato("día de larga"));
  }
  if (puntos === s.puntos && mas.length === 0) return s;
  // La etiqueta del día va primero: es lo que la hace subir.
  return { ...s, puntos, etiquetas: [...mas, ...s.etiquetas] };
}

/**
 * (M) La mini semana sobre lo ya sugerido: lo que tenía ESTE día la semana
 * pasada, si es de una zona que la mini semana pide ese día (o, en una sesión
 * de series sin zona aún, cualquier calidad), ES su sesión de la mini semana:
 * sube a `puntosMiniSemana` con «mini semana» — no se propone otra al lado.
 */
function aplicarMiniSemana(s: Sugerencia, ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia {
  if (s.disciplina === "fuerza" || s.regla !== "semana_anterior" || !ctx.miniSemanaDelDia) return s;
  const cubre = ctx.miniSemanaDelDia.some((x) => {
    if (x.disciplina !== s.disciplina) return false;
    if (x.tipo === "series" && x.zonas.length === 0) return esCalidad(s.zona, p);
    if (x.tipo === "larga") return s.zona != null && zonasEfectivas(x).includes(s.zona as ZoneCode) && esDeLarga(s.zona, p);
    return s.zona != null && zonasEfectivas(x).includes(s.zona as ZoneCode);
  });
  if (!cubre) return s;
  return { ...s, puntos: Math.max(s.puntos, p.puntosMiniSemana), etiquetas: [dato("mini semana"), ...s.etiquetas] };
}

function aplicarHistorial(s: Sugerencia, ctx: ContextoDelHueco, p: ParametrosSugeridor): Sugerencia {
  if (!s.familia) return s;
  const h = ctx.historial.get(claveDeHistorial(ctx.semana.faseCodigo, s.disciplina, s.familia));
  if (!h) return s;
  // Contado en esta fase (la de la cabecera): «puesto 2×», «descartado 3×».
  let puntos = s.puntos;
  const mas: EtiquetaDeSugerencia[] = [];
  if (h.puestas > 0) {
    puntos += Math.min(h.puestas, p.topePuestas) * p.puntosPorPuesta;
    mas.push(dato(`puesto ${h.puestas}×`));
  }
  if (h.descartadas > 0) {
    puntos -= h.descartadas * p.puntosPorDescarte;
    if (h.descartadas >= p.descartesParaHundir) {
      // Al final, nunca oculto: él decide si lo vuelve a querer.
      puntos -= 1000;
      mas.push(aviso(`descartado ${h.descartadas}×`));
    }
  }
  return { ...s, puntos, etiquetas: [...s.etiquetas, ...mas] };
}

/* -------------------------------------------------------------------------- */
/* La entrada                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Las sugerencias para el hueco, por disciplina. Determinista: mismo contexto
 * → mismas sugerencias en el mismo orden (desempate por la clave).
 */
export function sugerirParaElHueco(
  ctx: ContextoDelHueco,
  parametros: Partial<ParametrosSugeridor> = {},
): SugerenciasPorDisciplina[] {
  const p: ParametrosSugeridor = { ...PARAMETROS_SUGERIDOR, ...parametros };
  const anterior = reglaSemanaAnterior(ctx, p);

  // Las disciplinas que tenía ESE día van primero: es lo que más probablemente busca.
  const delDia = new Set(anterior.map((s) => s.disciplina));
  const orden = [
    ...p.disciplinas.filter((d) => delDia.has(d)),
    ...p.disciplinas.filter((d) => !delDia.has(d)),
  ];

  return orden.map((disciplina) => {
    // «sin carga» en el mapa: tampoco la calidad de la semana pasada.
    const sinCarga = sinCargaEnElMapa(ctx, disciplina);
    const deAqui = anterior.filter((s) => s.disciplina === disciplina && !(sinCarga && esCalidad(s.zona, p)));
    const resto = disciplina === "fuerza" ? [] : reglaFaseYNivel(ctx, disciplina, deAqui, p);
    const todas = [...deAqui, ...resto]
      .map((s) => aplicarMiniSemana(s, ctx, p))
      .map((s) => aplicarSemanaTipo(s, ctx, p))
      .map((s) => aplicarHistorial(s, ctx, p))
      .sort((a, b) => b.puntos - a.puntos || a.clave.localeCompare(b.clave))
      .slice(0, p.maxPorDisciplina);

    // La cuenta («0 sugerencias», «1 sugerencia») ya dice cuántas hay; solo la
    // fuerza vacía lleva su porqué, porque sale ÚNICAMENTE del mismo día pasado.
    const nota = todas.length === 0 && disciplina === "fuerza" ? `sin fuerza el ${ctx.diaNombre} pasado` : null;
    return { disciplina, sugerencias: todas, nota };
  });
}
