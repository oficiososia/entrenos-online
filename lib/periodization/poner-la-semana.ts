/**
 * poner-la-semana.ts — «PONER LA SEMANA», lo puro: de la mini semana de un
 * bloque (sesiones tipo: QUÉ y CUÁNDO, sin entreno) a lo que se escribiría en
 * UNA semana concreta de ese bloque. Fase F3 de
 * docs/specs/mini-semana-mesociclo/propuesta.md (§5.2, decisión 15: la semana
 * que él elija; el resto del bloque lo lleva «Duplicar y progresar», que ya
 * existe). Lo pidió el entrenador el 19-oct-2026.
 *
 * NO HAY REGLA DE ELECCIÓN PROPIA. Para cada sesión tipo se hace lo que hace el
 * «＋» del día (`sugeridor-de-huecos.ts`, `celdaASuNivel` / `peldanoDeSuSemana`
 * / `largaDeSuBiblioteca`): la celda (disciplina, zona) A SU NIVEL con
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
 *       decide su orden de la biblioteca, no la mini semana. El gimnasio NO se
 *       pone aquí (`gimnasio`): lo siembra la fuerza (`assign-strength-sessions`).
 *
 * ── LAS DURACIONES: EL PUNTO DE ENGANCHE ────────────────────────────────────
 * Hoy: la de la sesión tipo si la trae; si no, `null` y manda lo que ya hace el
 * camino existente (la medida del entreno de su biblioteca). El reparto de las
 * horas del bloque entre las sesiones sin duración (decisión 4 y §5.8) es de
 * otra fase (`mini-semana-horas.ts`, F5): cuando exista, se pasa como
 * `EntradaDePoner.duracionDe` y nada más cambia. La activación de la víspera se
 * recorta siempre a `VISPERA_ACTIVACION_TOPE_MIN`.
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
import { isDateLived, isWeekLived } from "./plan-temporal-state";
import { claveDelNivel, escaleraDelNivel } from "./progresion-por-orden";
import { proyectarFila, type MotivoDeProyeccion, type SemanaDestino } from "./proyectar-semana";
import { resolveCatalogWorkout, type CatalogBlockRow } from "./resolve-catalog-workout";
import { shiftIso } from "./utils";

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
}

export interface ResumenDePoner {
  poner: number;
  intencion: number;
  omitidas: number;
  /** Cuántas omitidas por cada motivo (solo las que salen). */
  porMotivo: Partial<Record<MotivoDeOmision, number>>;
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
  catalogo: {
    index: readonly CatalogBlockRow[];
    disciplinaIdPorCodigo: ReadonlyMap<string, number>;
    /** Clave `disciplina|Zx` → `zones.id`. */
    zonaIdPorCodigo: ReadonlyMap<string, number>;
    nivelIdPorN: ReadonlyMap<number, number>;
    nivelNPorId: ReadonlyMap<number, number>;
  };
  /** Nivel N por disciplina (sin entrada = no declarado: decide la regla del motor). */
  niveles: Partial<Record<string, number>>;
  /** Lo que eligió él en la tabla de peldaños: sesión tipo → entreno de SU escalera. */
  elecciones?: ReadonlyMap<string, number>;
  /**
   * PUNTO DE ENGANCHE de las horas (F5, decisión 4 / §5.8): la duración de
   * cada sesión tipo si el reparto de las horas del bloque la decide. Sin él,
   * la que trae la sesión (o `null`: la del entreno).
   */
  duracionDe?: (s: SesionTipo) => number | null;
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

type Hallado = { block: CatalogBlockRow; zona: string };

/**
 * La celda (disciplina, zona) a su nivel — `resolveCatalogWorkout`, la regla de
 * nivel del motor — probando las zonas de la sesión en su orden. `null` = no
 * hay entreno suyo. Misma llamada que `celdaASuNivel` del sugeridor.
 */
function celdaASuNivel(
  e: EntradaDePoner,
  disciplina: string,
  zonas: readonly string[],
  excluir: ReadonlySet<number>,
  semilla: number,
): Hallado | null {
  const discId = e.catalogo.disciplinaIdPorCodigo.get(disciplina);
  if (discId == null) return null;
  const n = e.niveles[disciplina];
  const levelId = n != null ? (e.catalogo.nivelIdPorN.get(n) ?? null) : null;
  for (const zona of zonas) {
    const zonaId = e.catalogo.zonaIdPorCodigo.get(`${disciplina}|${zona}`);
    if (zonaId == null) continue;
    const base = resolveCatalogWorkout([...e.catalogo.index], discId, zonaId, levelId, null, semilla, excluir);
    if (base && !excluir.has(base.workoutId)) return { block: base, zona };
  }
  return null;
}

/**
 * La sesión LARGA de su biblioteca: entre sus entrenos de las zonas de la
 * sesión, a su nivel (sin él, el más alto por debajo; si tampoco, el más bajo
 * por encima), la ESCALERA más larga (duración de su peldaño más largo; luego
 * TSS; luego la clave: determinista). Misma elección que `largaDeSuBiblioteca`
 * del sugeridor.
 */
function largaDeSuBiblioteca(
  e: EntradaDePoner,
  disciplina: string,
  zonas: readonly string[],
  excluir: ReadonlySet<number>,
): Hallado | null {
  const discId = e.catalogo.disciplinaIdPorCodigo.get(disciplina);
  if (discId == null) return null;
  const candidatas = e.catalogo.index.filter(
    (r) => r.disciplineId === discId && zonas.includes(r.zoneCode) && !excluir.has(r.workoutId),
  );
  if (candidatas.length === 0) return null;
  const nDe = (r: CatalogBlockRow) => e.catalogo.nivelNPorId.get(r.levelId) ?? null;
  const n = e.niveles[disciplina];
  let delNivel = candidatas;
  if (n != null) {
    const niveles = [...new Set(candidatas.map(nDe).filter((x): x is number => x != null))];
    const debajo = niveles.filter((x) => x <= n).sort((a, b) => b - a);
    const encima = niveles.filter((x) => x > n).sort((a, b) => a - b);
    const elegido = debajo[0] ?? encima[0];
    if (elegido != null) delNivel = candidatas.filter((r) => nDe(r) === elegido);
  }
  const porEscalera = new Map<string, { base: CatalogBlockRow; dur: number; tss: number }>();
  for (const r of delNivel) {
    const k = claveDelNivel(r) ?? `w:${r.workoutId}`;
    const dur = r.targetDurationS ?? 0;
    const tss = r.estimatedTss ?? 0;
    const cur = porEscalera.get(k);
    porEscalera.set(k, cur ? { base: cur.base, dur: Math.max(cur.dur, dur), tss: Math.max(cur.tss, tss) } : { base: r, dur, tss });
  }
  const [mejor] = [...porEscalera.entries()].sort(
    (a, b) => b[1].dur - a[1].dur || b[1].tss - a[1].tss || a[0].localeCompare(b[0]),
  );
  return mejor ? { block: mejor[1].base, zona: mejor[1].base.zoneCode } : null;
}

/**
 * El peldaño de ESA semana del bloque, desde el primero de su escalera y por SU
 * orden (`proyectarFila`): lo mismo que escribe «Duplicar y progresar» y que
 * enseña el «＋». Una elección suya (de su escalera) manda.
 */
function peldanoDeSuSemana(e: EntradaDePoner, base: CatalogBlockRow, sesionId: string) {
  const escalera = escaleraDelNivel(e.catalogo.index, base.workoutId);
  const primero = escalera[0]?.workoutId ?? base.workoutId;
  const elegido = e.elecciones?.get(sesionId);
  const proy = proyectarFila({
    sourceId: sesionId,
    workoutId: primero,
    index: e.catalogo.index,
    semana: e.semana,
    elegido: elegido != null && escalera.some((r) => r.workoutId === elegido) ? elegido : null,
  });
  const workoutId = proy.workoutIdDestino ?? base.workoutId;
  return {
    workoutId,
    escalera: proy.escalera,
    claveEscalera: escalera[0] ? claveDelNivel(escalera[0]) : null,
    motivo: proy.motivo,
    peldano: proy.peldanoDestino,
    total: proy.totalPeldanos,
    zona: e.catalogo.index.find((r) => r.workoutId === workoutId)?.zoneCode ?? base.zoneCode,
  };
}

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
    const hallado =
      s.tipo === "larga"
        ? largaDeSuBiblioteca(e, s.disciplina, zonas, excluir)
        : celdaASuNivel(e, s.disciplina, zonas, excluir, semilla);
    if (!hallado) return intencion("sin_entreno");

    const p = peldanoDeSuSemana(e, hallado.block, s.id);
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
  const out: ResumenDePoner = { poner: 0, intencion: 0, omitidas: 0, porMotivo: {} };
  for (const l of lineas) {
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
