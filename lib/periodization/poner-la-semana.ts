/**
 * poner-la-semana.ts — «PONER LA SEMANA», lo puro: de la mini semana de un
 * bloque (sesiones tipo: QUÉ y CUÁNDO, sin entreno) a lo que se escribiría en
 * UNA semana concreta de ese bloque. Fase F3 de
 * docs/specs/mini-semana-mesociclo/propuesta.md (§5.2, decisión 15: la semana
 * que él elija; el resto del bloque lo lleva «Duplicar y progresar», que ya
 * existe). Lo pidió el entrenador el 19-oct-2026.
 *
 * NO HAY REGLA DE ELECCIÓN PROPIA. Para cada sesión tipo se hace lo que hace el
 * «＋» del día, con las MISMAS funciones (`celda-a-su-nivel.ts`: `celdaASuNivel`,
 * `peldanoDeSuSemana`, `largaDeSuBiblioteca`, que el sugeridor también llama):
 * la celda (disciplina, zona) A SU NIVEL con
 * `resolveCatalogWorkout` y el peldaño de ESA semana del bloque con
 * `proyectarFila` (el mismo que «Duplicar y progresar»). Lo enseñado en el
 * resumen y lo escrito salen de la MISMA función (`planDePonerLaSemana`).
 *
 * ── LAS CINCO GUARDAS (todas innegociables, decisiones I1-I5) ────────────────
 *  I2 · NUNCA en semanas ni días ya vividos (`vivida`: el día de antes de hoy)
 *       y nunca encima de lo que ya hay: un día con una sesión de ESA disciplina
 *       se salta (`ya_hay`) — por eso pulsarlo dos veces no duplica nada.
 *  I3 · Mandan, por encima de la mini semana: los días que no entrena
 *       (`no_entrena`), los sin piscina para el nado (`sin_piscina`), el día de
 *       una carrera (`dia_de_carrera`), su víspera —solo una activación suave,
 *       corta, `VISPERA_*` de doctrina-dia-de-carrera.ts— y los días de
 *       transición «baja volumen e intensidad» (nada por encima de Z2).
 *  I5 · NUNCA se inventa un entreno: si no hay uno suyo para esa sesión (sin
 *       nivel en esa zona, o una `series` sin zona puesta), queda como
 *       INTENCIÓN con su título («Nado · larga · Z2»); desde ahí, «Pide un
 *       entreno». En el grupo la intención se escribe como hueco sin entreno;
 *       en el atleta no hay dónde dejarla y se queda en el resumen.
 *  I1/I4 · Lo suyo (día, deporte, tipo, zona, duración) manda; el peldaño lo
 *       decide su orden de la biblioteca, no la mini semana. Con «Repite»
 *       (`repetir`), el de la semana anterior del bloque en vez de avanzar. El gimnasio NO se
 *       pone aquí (`gimnasio`): lo siembra la fuerza (`assign-strength-sessions`).
 *
 * ── LAS DURACIONES ──────────────────────────────────────────────────────────
 * La de la sesión tipo si la trae; si no, `EntradaDePoner.duracionDe` (el
 * reparto de las horas del bloque, `horas-de-poner-la-semana.ts` →
 * `repartirLasHoras`, que `poner-la-semana-queries.ts` resuelve por semana:
 * las que fijó él mandan). Sin él, `null` y manda la medida del entreno de su
 * biblioteca. La activación de la víspera se recorta siempre a
 * `VISPERA_ACTIVACION_TOPE_MIN`.
 *
 * PURO: sin BD, sin reloj (el «hoy» entra), sin LLM. Lo carga
 * `poner-la-semana-queries.ts`; lo llaman las acciones de
 * `app/(app)/periodization/poner-la-semana-actions.ts` y, por ellas, el botón
 * del panel de la mini semana.
 */

import {
  VISPERA_ACTIVACION_TOPE_MIN,
  cabeEnDiaDeTransicionSuave,
  esActivacionDeVispera,
} from "./doctrina-dia-de-carrera";
import {
  textoDeLaSesion,
  zonasEfectivas,
  type DisciplinaDeLaMiniSemana,
  type SesionTipo,
  type TipoDeSesion,
} from "./mini-semana";
import { zonasEnOrdenDelMotor } from "./motor-de-la-mini-semana";
import { isDateLived, isWeekLived } from "./plan-temporal-state";
import { celdaASuNivel, largaDeSuBiblioteca, peldanoDeSuSemana, type CatalogoDeCeldas } from "./celda-a-su-nivel";
import { semanaQueRepite, type MotivoDeProyeccion, type SemanaDestino } from "./proyectar-semana";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import { shiftIso } from "./utils";
import { adaptarLasSesiones, type EntradaDeAdaptarSesiones, type LineaPorLesion } from "@/lib/athletes/lesiones/por-lesion";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

/** Por qué una sesión tipo NO se pone. Vocabulario cerrado. */
export type MotivoDeOmision =
  | "vivida"
  | "no_entrena"
  | "sin_piscina"
  | "dia_de_carrera"
  | "vispera"
  | "transicion"
  | "ya_hay"
  | "gimnasio";

/** Por qué una sesión tipo queda como intención (sin entreno). */
export type MotivoDeIntencion = "sin_zona" | "sin_entreno";

/** Etiquetas CORTAS (la pantalla no lleva frases): lo que pinta el resumen. */
export const ETIQUETA_DEL_MOTIVO: Record<MotivoDeOmision | MotivoDeIntencion, string> = {
  vivida: "pasado",
  no_entrena: "no entrena",
  sin_piscina: "sin piscina",
  dia_de_carrera: "carrera",
  vispera: "víspera",
  transicion: "transición",
  ya_hay: "ya hay",
  gimnasio: "fuerza",
  sin_zona: "sin zona",
  sin_entreno: "sin entreno",
};

export type EstadoDeLaLinea = "poner" | "intencion" | "omitida";

/** Una sesión tipo, resuelta para esa semana. */
export interface LineaDePoner {
  sesionId: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  orden: number;
  /** `YYYY-MM-DD` de ese día en la semana elegida. */
  fecha: string;
  disciplina: DisciplinaDeLaMiniSemana;
  tipo: TipoDeSesion;
  /** «Nado · larga · Z2 · 1h30»: el título de la intención y lo que se enseña. */
  texto: string;
  estado: EstadoDeLaLinea;
  /** `MotivoDeOmision` si `omitida`; `MotivoDeIntencion` si `intencion`; si no, `null`. */
  motivo: MotivoDeOmision | MotivoDeIntencion | null;
  /** El entreno de su biblioteca (solo `poner`). */
  workoutId: number | null;
  /** Sus peldaños de ese nivel, en SU orden (lo que ofrece el selector). */
  escalera: number[];
  /** Clave de su escalera (`claveDelNivel`): la de `EscalerasParaElegir`. */
  claveEscalera: string | null;
  /** Por qué ese peldaño (`proyectarFila`). */
  motivoDelPeldano: MotivoDeProyeccion | null;
  peldano: number | null;
  totalPeldanos: number;
  /** Zona del entreno puesto. */
  zona: string | null;
  /** Duración que se escribe (`planned_duration_s` / `duracion_pedida_s`); `null` = la del entreno. */
  duracionS: number | null;
  /**
   * La lesión cambia esta sesión (solo en el plan de un ATLETA y solo las que
   * se ponen): lo adaptado, su porqué y lo que él decide. Lo que se escribe es
   * su `resultado` (null = por decidir: no se escribe). Gestión de lesiones L3.
   */
  porLesion?: LineaPorLesion;
}

export interface ResumenDePoner {
  poner: number;
  intencion: number;
  omitidas: number;
  /** Cuántas omitidas por cada motivo (solo las que salen). */
  porMotivo: Partial<Record<MotivoDeOmision, number>>;
  /** De las que se ponen, cuántas cambia la lesión y cuántas están por decidir (no se escriben). */
  porLesion: number;
  porLesionPorDecidir: number;
  /** De las que cambia la lesión, cuántas se quitan (no se escriben). */
  porLesionQuitadas: number;
}

/** La semana elegida y todo lo que el plan sabe de ella. */
export interface EntradaDePoner {
  sesiones: readonly SesionTipo[];
  /** Lunes de la semana elegida. */
  weekStart: string;
  /** Su sitio en el bloque (descarga, fase, semana del bloque): sin `pasosDesdeLaBase`. */
  semana: SemanaDestino;
  /** «Hoy» `YYYY-MM-DD`. */
  hoy: string;
  /** Días 1..7 en que entrena; `null` = todos. */
  diasEntrenables: readonly number[] | null;
  /** Días 1..7 con piscina; `null` = todos. */
  diasDePiscina: readonly number[] | null;
  /** Lo de las carreras en esta semana (`reserva-dia-de-carrera.ts`); `null` = nada. */
  reserva: {
    diasReservados: readonly number[];
    diasBlindados: readonly number[];
    diasSoloSuaves: readonly number[];
  } | null;
  /** Lo que ya hay (día × disciplina) en la semana, de cualquier origen. */
  yaPuesto: ReadonlyArray<{ dia: number; disciplina: string | null }>;
  catalogo: CatalogoDeCeldas & { index: readonly CatalogBlockRow[] };
  /** Nivel N por disciplina (sin entrada = no declarado: decide la regla del motor). */
  niveles: Partial<Record<string, number>>;
  /** Lo que eligió él en la tabla de peldaños: sesión tipo → entreno de SU escalera. */
  elecciones?: ReadonlyMap<string, number>;
  /**
   * «Repite»: cada sesión toma el peldaño de la semana anterior del bloque en
   * vez de avanzar uno (`semanaQueRepite`, decisión del 22-oct-2026). Ausente
   * o `false` = avanza, como siempre.
   */
  repetir?: boolean;
  /**
   * La duración de cada sesión tipo según el reparto de las horas de la semana
   * (F5, decisión 4 / §5.8; `horas-de-poner-la-semana.ts`). Sin él, la que trae
   * la sesión (o `null`: la del entreno).
   */
  duracionDe?: (s: SesionTipo) => number | null;
  /**
   * Sus lesiones (plan de un ATLETA): lo que se pone pasa DESPUÉS por
   * `adaptarLasSesiones` con la etapa prevista de esa fecha. El peldaño ya está
   * elegido (criterio único): la lesión solo cambia lo elegido. Ausente = nada.
   */
  lesion?: Omit<EntradaDeAdaptarSesiones, "sesiones" | "yaPuesto">;
}

/* -------------------------------------------------------------------------- */
/* Buscar el entreno de una sesión tipo                                        */
/* -------------------------------------------------------------------------- */

/**
 * Semilla de variedad por posición de la sesión en la semana: la misma que usa
 * el «＋» (`weekInBlock + 53 + i·37`), para que dos sesiones de la misma celda
 * no caigan en el mismo entreno.
 */
const SEMILLA_BASE = 53;
const SEMILLA_PASO = 37;

/* -------------------------------------------------------------------------- */
/* La entrada                                                                  */
/* -------------------------------------------------------------------------- */

/** El orden en que se recorren: día y orden (determinista). */
function enOrden(sesiones: readonly SesionTipo[]): SesionTipo[] {
  return [...sesiones].sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));
}

/**
 * Qué se haría con cada sesión tipo en la semana elegida. PURA y determinista:
 * mismos datos → mismas líneas, en el mismo orden (día y orden de la mini
 * semana). Es lo que enseña el resumen y lo que escribe `ponerLaSemana`.
 */
export function planDePonerLaSemana(e: EntradaDePoner): LineaDePoner[] {
  const lineas = lineasSinLesion(e);
  if (!e.lesion) return lineas;
  const porLesion = adaptarLasSesiones({
    ...e.lesion,
    sesiones: lineas
      .filter((l) => l.estado === "poner")
      .map((l) => ({
        clave: l.sesionId,
        fecha: l.fecha,
        disciplina: l.disciplina,
        zona: l.zona,
        tipo: l.tipo,
        duracionS: l.duracionS,
        workoutId: l.workoutId,
        titulo: l.texto,
        peldano: l.peldano,
      })),
    yaPuesto: e.yaPuesto.map((p) => ({ fecha: shiftIso(e.weekStart, p.dia - 1), disciplina: p.disciplina, zona: null })),
  });
  return lineas.map((l) => (porLesion.has(l.sesionId) ? { ...l, porLesion: porLesion.get(l.sesionId)! } : l));
}

function lineasSinLesion(e: EntradaDePoner): LineaDePoner[] {
  const semanaVivida = isWeekLived(e.weekStart, e.hoy);
  const entrena = e.diasEntrenables ? new Set(e.diasEntrenables) : null;
  const piscina = e.diasDePiscina ? new Set(e.diasDePiscina) : null;
  const reservados = new Set(e.reserva?.diasReservados ?? []);
  const blindados = new Set(e.reserva?.diasBlindados ?? []);
  const suaves = new Set(e.reserva?.diasSoloSuaves ?? []);
  const hayYa = new Set(e.yaPuesto.map((p) => `${p.dia}|${p.disciplina ?? ""}`));
  const excluir = new Set<number>();
  const enVispera = new Map<number, number>();
  const sesionesDeVispera = (d: number) => enVispera.get(d) ?? 0;
  // Multi-zona: el orden de zonas que el motor le daría (misma regla de reparto).
  const ordenDelMotor = zonasEnOrdenDelMotor(e.sesiones);
  // «Repite»: el peldaño de la semana anterior del bloque.
  const semanaDelPeldano = e.repetir ? semanaQueRepite(e.semana) : e.semana;

  return enOrden(e.sesiones).map((s, i): LineaDePoner => {
    const fecha = shiftIso(e.weekStart, s.dia - 1);
    const zonas = zonasEfectivas(s);
    const duracionPropia = e.duracionDe ? e.duracionDe(s) : s.duracionS;
    const base: LineaDePoner = {
      sesionId: s.id,
      dia: s.dia,
      orden: s.orden,
      fecha,
      disciplina: s.disciplina,
      tipo: s.tipo,
      texto: textoDeLaSesion(s),
      estado: "omitida",
      motivo: null,
      workoutId: null,
      escalera: [],
      claveEscalera: null,
      motivoDelPeldano: null,
      peldano: null,
      totalPeldanos: 0,
      zona: null,
      duracionS: duracionPropia,
    };
    const omitir = (motivo: MotivoDeOmision): LineaDePoner => ({ ...base, estado: "omitida", motivo });

    // I2 — lo vivido no se toca.
    if (semanaVivida || isDateLived(fecha, e.hoy)) return omitir("vivida");
    // I3 — los días del atleta, la piscina y el día de la carrera.
    if (entrena && !entrena.has(s.dia)) return omitir("no_entrena");
    if (reservados.has(s.dia)) return omitir("dia_de_carrera");
    if (s.disciplina === "natacion" && piscina && !piscina.has(s.dia)) return omitir("sin_piscina");
    // El gimnasio lo siembra la fuerza (otro motor, otra dosis).
    if (s.disciplina === "gimnasio") return omitir("gimnasio");
    // I3 — la víspera: UNA activación suave y corta, nada más.
    let duracionS = duracionPropia;
    if (blindados.has(s.dia)) {
      const activacion = s.tipo !== "larga" && s.tipo !== "series" && zonas.length > 0 && zonas.every((z) => esActivacionDeVispera(z, false));
      if (!activacion || sesionesDeVispera(s.dia) >= 1) return omitir("vispera");
      const tope = VISPERA_ACTIVACION_TOPE_MIN * 60;
      duracionS = duracionPropia == null ? tope : Math.min(duracionPropia, tope);
    }
    // I3 — la transición suave: nada por encima de Z2 (una `series` sin zona no cabe).
    if (suaves.has(s.dia)) {
      const caben = s.tipo !== "series" && zonas.length > 0 && zonas.every((z) => cabeEnDiaDeTransicionSuave(z));
      if (!caben) return omitir("transicion");
    }
    // I2 — no se pisa nada: un día con una sesión de esa disciplina se salta.
    if (hayYa.has(`${s.dia}|${s.disciplina}`)) return omitir("ya_hay");

    // I5 — sin zona no hay celda que buscar; sin entreno suyo, no se inventa.
    const intencion = (motivo: MotivoDeIntencion): LineaDePoner => ({ ...base, estado: "intencion", motivo, duracionS });
    if (zonas.length === 0) return intencion("sin_zona");
    const semilla = e.semana.weekInBlock + SEMILLA_BASE + i * SEMILLA_PASO;
    // Prueba sus zonas en el orden del motor y toma la primera con entreno suyo.
    const zonasAProbar = zonas.length > 1 ? (ordenDelMotor.get(s.id) ?? zonas) : zonas;
    let hallado: ReturnType<typeof celdaASuNivel> = null;
    if (s.tipo === "larga") {
      for (const z of zonasAProbar) {
        hallado = largaDeSuBiblioteca(e.catalogo.index, e.catalogo, e.niveles, s.disciplina, [z], excluir);
        if (hallado) break;
      }
    } else {
      hallado = celdaASuNivel(e.catalogo.index, e.catalogo, e.niveles, s.disciplina, zonasAProbar, excluir, semilla);
    }
    if (!hallado) return intencion("sin_entreno");

    const p = peldanoDeSuSemana(e.catalogo.index, semanaDelPeldano, hallado.block, s.id, e.elecciones?.get(s.id));
    excluir.add(hallado.block.workoutId);
    excluir.add(p.workoutId);
    if (blindados.has(s.dia)) enVispera.set(s.dia, sesionesDeVispera(s.dia) + 1);
    return {
      ...base,
      estado: "poner",
      motivo: null,
      workoutId: p.workoutId,
      escalera: p.escalera,
      claveEscalera: p.claveEscalera,
      motivoDelPeldano: p.motivo,
      peldano: p.peldano,
      totalPeldanos: p.total,
      zona: p.zona || hallado.zona,
      duracionS,
    };
  });
}

/** El pie del resumen: cuántas se ponen, cuántas quedan como intención y por qué se omiten las demás. PURA. */
export function resumenDePoner(lineas: readonly LineaDePoner[]): ResumenDePoner {
  const out: ResumenDePoner = { poner: 0, intencion: 0, omitidas: 0, porMotivo: {}, porLesion: 0, porLesionPorDecidir: 0, porLesionQuitadas: 0 };
  for (const l of lineas) {
    if (l.porLesion) {
      out.porLesion += 1;
      if (!l.porLesion.resultado) out.porLesionPorDecidir += 1;
      else if (l.porLesion.resultado.tipo === "quitar") out.porLesionQuitadas += 1;
    }
    if (l.estado === "poner") out.poner += 1;
    else if (l.estado === "intencion") out.intencion += 1;
    else {
      out.omitidas += 1;
      const m = l.motivo as MotivoDeOmision;
      out.porMotivo[m] = (out.porMotivo[m] ?? 0) + 1;
    }
  }
  return out;
}
