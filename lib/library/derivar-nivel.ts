/**
 * DERIVAR UN NIVEL — de cada peldaño suyo, sus versiones más fáciles y más
 * difíciles, sacadas de SU estructura y con SUS números.
 *
 * Qué hace: para un nivel de una celda devuelve, peldaño a peldaño y en SU
 * orden, las derivadas de cada columna de la rejilla: −vol · −dens · (tuyo) ·
 * +dens · +vol (su respuesta del 15-oct, layout A). Cada derivada sale de UN
 * operador (`lib/workouts/operadores.ts`) aplicado a su texto, con el número
 * nuevo elegido de su columna, de su vocabulario o de su grano, y la salida de
 * SU tabla. Nada se reparte en metros y nada se escribe en la base: esto es
 * para pintar y para elegir. Diseño: `docs/specs/rejilla-derivada/
 * propuesta.md` §2.2 y §3; tablas comprobadas a mano en el §4.
 *
 * Quién lo llama: la pantalla del nivel (P6, otra tanda) y la cadena de los
 * diez niveles (`derivar/diez-niveles.ts`, P8 y P7), que pide la −vol hacia
 * abajo y la +vol hacia arriba apuntando al volumen de cada nivel
 * (`PeldanoADerivar.objetivo`). El selector de planificación NO la llama: lee
 * su escalera con `escaleraDelNivel` (progresion-por-orden.ts); el contrato
 * `leerNivelParaSelector` (P9) se retiró el 15-oct por duplicarlo.
 *
 * ── CUÁL VA EN LA CASILLA (§2.2) ────────────────────────────────────────────
 * Cada columna devuelve TODAS las derivadas válidas, ordenadas; la primera es
 * la de la casilla y el resto se enseñan al tocar. El orden:
 *   (1) la que él usó para bajar ESTE `variation_index`: su paso de este nivel
 *       al de abajo y, si ése no sirve, los de los niveles más cercanos de la
 *       misma columna (en +vol, el inverso). Medido: sin esa segunda mirada el
 *       #2 de natación·Z6·habilidad N10 sube por la larga (200→250) y él, en su
 *       columna, sube las repeticiones del 100 (§4: `5x100Z6 C/1’45`);
 *   (2) la mecánica que más usa en las transiciones de la celda (el oráculo);
 *   (3) (b) antes que (a), como `escalado-nivel`;
 *   (4) el menor |ΔV|.
 *
 * ── RECHAZOS (mudos: la casilla queda en blanco) ─────────────────────────────
 * no se lee o cambia algo no tocado (lo garantiza `reescribir`) · ≥30
 * repeticiones · un tramo por encima del tope continuo de la zona (o del más
 * largo que él escribe en la celda, si es mayor) · una distancia que no es
 * múltiplo de 25 en el agua · una recuperación bajo el piso · n = 1 con
 * recuperación detrás · volumen por encima del presupuesto del nivel de arriba ·
 * |ΔV| > 1/3 por paso · diagonal con |ΔV| > 15 % (a calibrar). Todos los
 * umbrales son PARÁMETROS (`OpcionesDeDerivacion`), nunca constantes enterradas.
 */

import { REPETICIONES_MAXIMAS, claveDeTramoSeguido, tramoSeguido, tramosSobreElTope } from "@/lib/workouts/ley-dura";
import { pisoDescansoDeCelda } from "@/lib/workouts/piso-descanso";
import {
  GRANO_DE_DOSIS_M,
  GRANO_DE_DOSIS_S,
  GRANO_DE_DESCANSO_S,
  SUS_DOSIS_EN_TIEMPO,
  descansoEnSuRejilla,
  dosisEnSuRejilla,
  granoDeDosis,
  pasoDePiscina,
} from "@/lib/workouts/grano";
import {
  OPERADORES,
  cambiarDosis,
  cambiarDosisDeTodas,
  cambiarRecuperacion,
  cambiarReps,
  cambiarRepsDeTodas,
  cambiarRepsYDosis,
  cambiarSalida,
  cambiarVueltas,
  quitarUltimaSerie,
  type Aplicado,
  type DosisNueva,
  type Mecanica,
  type Operador,
} from "@/lib/workouts/operadores";
import {
  leerSesion,
  normalizarTexto,
  reescribir,
  type CambioPedido,
  type PiezaLeida,
  type SesionLeida,
} from "@/lib/workouts/sesion-leida";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { REGLAS_POR_DEFECTO, alternativasDeDensidad, alternativasDeVolumen } from "@/lib/library/derivar/variantes";
import { SOURCE_FAMILY, asWorkoutSource, esDelEntrenador, type SourceFamily } from "@/lib/library/version-lineage";
import { escalon, peldanosDelNivel, type CeldaDerivable } from "@/lib/library/derivar/celda";
import { frecuenciasDeCelda, medirCelda, type Explicacion, type MedidaDeCelda } from "@/lib/library/derivar/oraculo";
import { RITMO_DE_SALIDA, salidaPlausible, tablaDeSalidas, type TablaDeSalidas } from "@/lib/library/derivar/tabla-de-salidas";

/* ========================================================================== */
/* El contrato                                                                  */
/* ========================================================================== */

/** Las cuatro columnas que no son «tuyo». */
export type Columna = "menos_vol" | "menos_dens" | "mas_dens" | "mas_vol";
export const COLUMNAS: readonly Columna[] = ["menos_vol", "menos_dens", "mas_dens", "mas_vol"];

/** Una derivada (contrato del §6). */
export interface Derivada {
  texto: string;
  operador: Operador;
  de_workout_id: number | null;
  /** El peldaño SUYO con el mismo texto (normalizado), si lo hay: «N9·#1». */
  coincide_con: { nivel: number; variation_index: number } | null;
  /** No la escribe él en la celda. */
  nueva: boolean;
  /** Volumen de trabajo, en la unidad de la sesión. */
  volumen: number;
  unidad: "m" | "s";
  /** El nivel al que corresponde (−vol: el de abajo; +vol: el de arriba; densidad: el mismo). */
  nivel_destino: number;
}

/** Una fila de la rejilla: un peldaño suyo (o de máquina) y sus derivadas. */
export interface FilaDerivada {
  workout_id: number;
  variation_index: number;
  texto: string;
  procedencia: SourceFamily;
  derivadas: Record<Columna, Derivada[]>;
}

/** Los parámetros de doctrina. Todos tienen valor por defecto; ninguno está enterrado. */
export interface OpcionesDeDerivacion {
  /**
   * §8.1, su respuesta del 15-oct: en una escalera de zonas (`10’PZ4; 7’ prog;
   * 5’PZ5; 3’PZ6; 1’all out`) se facilita/endurece «todas en proporción» —cada
   * pieza a su valor más cercano; la que está en el tope de su columna se
   * queda—. Es un parámetro: `la_mas_dura` o `la_mas_larga` tocan una sola.
   */
  escalera?: "todas" | "la_mas_dura" | "la_mas_larga";
  /** |ΔV| máximo por paso (fracción). Defecto 1/3. */
  saltoMaximo?: number;
  /** |ΔV| máximo de la diagonal (trocear/concentrar). Defecto 0,15 (a calibrar). */
  diagonalMaxima?: number;
  /** Escalón cuando la celda no trae `zone_volume_*`. Defecto 0,10. */
  pasoPorDefecto?: number;
  /**
   * LA PISCINA de natación (17-oct, decisión del entrenador: «hay que tener en
   * cuenta para qué piscina se planifica, de 25 o 50»). Con 50 toda distancia
   * derivada es múltiplo de 50; con 25, de 25. Sin decirla, la que ya usa la
   * celda: 50 si TODAS las distancias de sus peldaños suyos van de 50 en 50
   * (`pasoDePiscina`, grano.ts), si no 25. Fuera del agua no hace nada.
   */
  piscina?: 25 | 50;
  /** Repeticiones máximas (<30 SIEMPRE). Defecto `REPETICIONES_MAXIMAS` (la ley dura). */
  repsMaximas?: number;
  /**
   * Solo en la cadena hacia un volumen (`PeldanoADerivar.objetivo`): el grano
   * entra como dosis cuando su número de la celda queda a más de esta fracción
   * del que pide el objetivo para esa pieza. Defecto 0,25. Medido con su
   * columna escondida (15-oct, 32 columnas): ofrecer SIEMPRE el grano bajaba
   * los textos exactos de 89 a 61 de 288 (el grano acierta el volumen, pero él
   * escribe SUS números); no ofrecerlo nunca dejaba 31 niveles sin derivada
   * (en ciclismo·Z6 lo más cercano a 18’ por debajo es su 10’, −44 %); con
   * 0,20 → 99, con 0,25 → 101, con 0,34 → 93.
   */
  lejosDeSuNumero?: number;
  /**
   * El ritmo (s/100 m) que se cree para una salida `C/`: fuera de él no entra
   * en su tabla ni se ofrece una derivada. Defecto `RITMO_DE_SALIDA`
   * (40–360 s/100); ver su cabecera en `tabla-de-salidas.ts`.
   */
  ritmoDeSalida?: { min: number; max: number };
  /**
   * EL GRANO SUYO de una dosis nueva cuando ni su columna ni su vocabulario
   * tienen el número: el mayor grano que divide TODAS sus dosis de esa zona y
   * de esa magnitud (entre objetivo/`banda` y objetivo×`banda`), si hay al
   * menos `minimo`. Medido el 16-oct: en carrera·Z4·progresión sus continuos
   * largos son 35’·40’·45’·50’·55’ (de 5’ en 5’) y la +vol de su 55’ salía
   * «61’» con el grano general de 1’; con el suyo, 60’. Defecto banda 2,
   * mínimo 3. Sin bastantes dosis suyas en la celda, en tiempo y fuera del
   * agua se miden las de su disciplina·zona (`SUS_DOSIS_EN_TIEMPO`): las de la
   * banda o, si no llegan al mínimo, las `minimo` más cercanas en proporción.
   * Medido el 16-oct: ciclismo·Z4·mantenimiento solo tiene 60" y 120" y su
   * `16x1’` bajaba a `14x55"`; sus dosis de bici en Z4 son minutos enteros.
   * Sin ninguna de las dos, el grano general (`grano.ts`).
   */
  granoSuyo?: { banda: number; minimo: number };
}

/** Los valores por defecto de la doctrina del motor: los lee también la salud (`saltoMaximo`). */
export const OPCIONES_POR_DEFECTO: Readonly<Required<Omit<OpcionesDeDerivacion, "piscina">>> = {
  escalera: "todas",
  saltoMaximo: 1 / 3,
  diagonalMaxima: 0.15,
  pasoPorDefecto: 0.1,
  repsMaximas: REPETICIONES_MAXIMAS,
  lejosDeSuNumero: 0.25,
  ritmoDeSalida: RITMO_DE_SALIDA,
  granoSuyo: { banda: 2, minimo: 3 },
};

/* ========================================================================== */
/* El contexto de una celda (se calcula una vez)                                */
/* ========================================================================== */

export interface ContextoDeCelda {
  celda: CeldaDerivable;
  opciones: Required<Omit<OpcionesDeDerivacion, "piscina">>;
  /** La piscina que manda en el agua (`OpcionesDeDerivacion.piscina`): 25 o 50. */
  piscina: 25 | 50;
  medida: MedidaDeCelda;
  /** Mecánicas de la más usada a la menos (criterio (2)). */
  orden: Mecanica[];
  tabla: TablaDeSalidas;
  /** Sus peldaños leídos, por `nivel|vi`. */
  suyos: Map<string, SesionLeida>;
  /** Su texto normalizado → dónde lo escribe. */
  porTexto: Map<string, Array<{ nivel: number; variation_index: number }>>;
  /** Sus dosis de trabajo en la celda, por unidad y zona (`m|Z6`). */
  vocabulario: Map<string, number[]>;
  /**
   * El tramo más largo que él escribe, por zona y unidad (`Z6|m`, su pieza más
   * larga) y, de la zona de la celda, su tramo seguido más largo
   * (`Z6|m|seguido`). Es la tolerancia de la ley dura
   * (`OpcionesDeLey.tramoMasLargo`): la rejilla y «Pide un entreno» la pasan.
   */
  tramoMasLargo: Map<string, number>;
}

const k = (nivel: number, vi: number) => `${nivel}|${vi}`;

/** Lee la celda una vez: sus peldaños, su tabla de salidas, su oráculo. */
export function contextoDeCelda(celda: CeldaDerivable, opciones: OpcionesDeDerivacion = {}): ContextoDeCelda {
  const medida = medirCelda(celda);
  const { piscina: piscinaDicha, ...demas } = opciones;
  const opcionesCompletas = { ...OPCIONES_POR_DEFECTO, ...demas };
  const suyos = new Map<string, SesionLeida>();
  const porTexto = new Map<string, Array<{ nivel: number; variation_index: number }>>();
  const vocabulario = new Map<string, Set<number>>();
  const tramoMasLargo = new Map<string, number>();
  for (const p of celda.peldanos) {
    if (!esDelEntrenador(p.source)) continue;
    const norm = normalizarTexto(p.texto);
    if (!porTexto.has(norm)) porTexto.set(norm, []);
    porTexto.get(norm)!.push({ nivel: p.nivel, variation_index: p.variation_index });
    const s = leerSesion(p.texto, celda.disciplina, { zonaDeCelda: celda.zona });
    if (!s) continue;
    suyos.set(k(p.nivel, p.variation_index), s);
    for (const pz of s.piezas) {
      if (!pz.trabajo) continue;
      const zona = (pz.zona ?? celda.zona).toUpperCase();
      for (const clave of [`${pz.unidad}|${zona}`, `${pz.unidad}|*`]) {
        if (!vocabulario.has(clave)) vocabulario.set(clave, new Set());
        vocabulario.get(clave)!.add(pz.valor);
      }
      const t = `${zona}|${pz.unidad}`;
      tramoMasLargo.set(t, Math.max(tramoMasLargo.get(t) ?? 0, pz.valor));
    }
    const seguido = tramoSeguido(s.structure, celda.zona);
    if (seguido) {
      const t = claveDeTramoSeguido(celda.zona, seguido.unidad);
      tramoMasLargo.set(t, Math.max(tramoMasLargo.get(t) ?? 0, seguido.valor));
    }
  }
  // La piscina: la dicha, o la que ya usa la celda (50 solo si TODA distancia
  // suya va de 50 en 50). Fuera del agua no se mira.
  const piscina: 25 | 50 =
    piscinaDicha ??
    (celda.disciplina === "natacion"
      ? pasoDePiscina(
          [...suyos.values()].flatMap((x) => x.piezas.filter((pz) => pz.unidad === "m").map((pz) => pz.valor)),
        )
      : 25);
  return {
    celda,
    opciones: opcionesCompletas,
    piscina,
    medida,
    orden: frecuenciasDeCelda(medida),
    tabla: tablaDeSalidas(celda, opcionesCompletas.ritmoDeSalida),
    suyos,
    porTexto,
    vocabulario: new Map([...vocabulario].map(([c, s]) => [c, [...s].sort((a, b) => a - b)])),
    tramoMasLargo,
  };
}

/* ========================================================================== */
/* Elegir un número                                                             */
/* ========================================================================== */

/** ¿Es la misma pieza? Mismo orden, mismo tipo, misma unidad y misma zona. */
function mismaPieza(a: PiezaLeida, b: PiezaLeida): boolean {
  return a.indice === b.indice && a.tipo === b.tipo && a.unidad === b.unidad && a.zona === b.zona;
}

/** Los valores de ESA pieza en su columna (mismo `variation_index`, otros niveles). */
function valoresDeColumna(ctx: ContextoDeCelda, vi: number, nivel: number, pieza: PiezaLeida): number[] {
  const out = new Set<number>();
  for (let n = 1; n <= 10; n++) {
    if (n === nivel) continue;
    const s = ctx.suyos.get(k(n, vi));
    const p = s?.piezas.find((x) => mismaPieza(x, pieza));
    if (p) out.add(p.valor);
  }
  return [...out].sort((a, b) => a - b);
}

/** Los granos que se prueban como «el suyo», de menor a mayor. */
const GRANOS_CANDIDATOS: Readonly<Record<"m" | "s", readonly number[]>> = {
  s: [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800],
  m: [25, 50, 100, 250, 500, 1000, 2000, 5000],
};

/** El mayor candidato que divide todos esos valores. */
function mayorGranoComun(valores: readonly number[], unidad: "m" | "s"): number | null {
  let g: number | null = null;
  for (const c of GRANOS_CANDIDATOS[unidad]) if (valores.every((v) => v % c === 0)) g = c;
  return g;
}

/**
 * SUS DOSIS DE ESA MAGNITUD en esa zona: la muestra con la que `granoSuyo`
 * mide su grano. Las de la banda (objetivo/`banda`…objetivo×`banda`) de la
 * celda si hay al menos `minimo`; si no, las de su disciplina·zona
 * (`SUS_DOSIS_EN_TIEMPO`, solo en tiempo y fuera del agua) más las de la
 * celda: las de la banda o, si no llegan, las `minimo` más cercanas en
 * proporción (`enBanda: false`). `null` si no hay bastantes en ninguna.
 * Exportada para «Pide un entreno» (`lib/library/pedido/dosis.ts`), que lleva
 * la pieza de la IA a la más cercana de las de la banda.
 */
export function susDosisDeEsaMagnitud(
  ctx: ContextoDeCelda,
  pieza: PiezaLeida,
  objetivo: number,
): { valores: number[]; enBanda: boolean } | null {
  const { banda, minimo } = ctx.opciones.granoSuyo;
  const zona = (pieza.zona ?? ctx.celda.zona).toUpperCase();
  const enBanda = (v: number) => v >= objetivo / banda && v <= objetivo * banda;
  const deLaCelda = ctx.vocabulario.get(`${pieza.unidad}|${zona}`) ?? [];
  const suyas = deLaCelda.filter(enBanda);
  if (suyas.length >= minimo) return { valores: suyas, enBanda: true };
  // La disciplina·zona: su vocabulario medido más el de la celda.
  const corpus = pieza.unidad === "s" ? SUS_DOSIS_EN_TIEMPO[ctx.celda.disciplina]?.[zona] : undefined;
  if (!corpus) return null;
  const todas = [...new Set([...corpus, ...deLaCelda])];
  if (todas.length < minimo) return null;
  const banda2 = todas.filter(enBanda);
  if (banda2.length >= minimo) return { valores: banda2, enBanda: true };
  const lejania = (v: number) => Math.abs(Math.log(v / objetivo));
  return { valores: [...todas].sort((a, b) => lejania(a) - lejania(b) || a - b).slice(0, minimo), enBanda: false };
}

/**
 * EL GRANO QUE ÉL USA para dosis de esa magnitud en esa zona (ver
 * `OpcionesDeDerivacion.granoSuyo`): el mayor candidato que divide todas sus
 * dosis de esa magnitud (`susDosisDeEsaMagnitud`). `null` si no hay bastantes
 * en ninguna.
 */
export function granoSuyo(ctx: ContextoDeCelda, pieza: PiezaLeida, objetivo: number): number | null {
  const muestra = susDosisDeEsaMagnitud(ctx, pieza, objetivo);
  return muestra ? mayorGranoComun(muestra.valores, pieza.unidad) : null;
}

/**
 * El grano SUYO para una dosis nueva de ese tamaño, si manda: lo hay y no es
 * más fino que el general (ni que la piscina). `null` = el general.
 */
export function granoQueManda(ctx: ContextoDeCelda, pieza: PiezaLeida, objetivo: number): number | null {
  const enAgua = pieza.unidad === "m" && ctx.celda.disciplina === "natacion";
  const general = enAgua ? ctx.piscina : granoDeDosis(objetivo, pieza.unidad === "m" ? GRANO_DE_DOSIS_M : GRANO_DE_DOSIS_S);
  const suyo = granoSuyo(ctx, pieza, objetivo);
  return suyo != null && suyo >= general ? suyo : null;
}

/**
 * EL REDONDEO A SU GRANO de una dosis de la magnitud de `objetivo`: el grano
 * suyo si manda (`granoQueManda`), la piscina en el agua y si no la rejilla
 * general (`dosisEnSuRejilla`). Exportado para «Pide un entreno»
 * (`lib/library/pedido/dosis.ts`); `porGrano` lo usa igual.
 */
export function redondeoDeSuGrano(
  ctx: ContextoDeCelda,
  pieza: PiezaLeida,
  objetivo: number,
): (v: number, modo: "techo" | "suelo" | "cercana") => number {
  const enAgua = pieza.unidad === "m" && ctx.celda.disciplina === "natacion";
  const g = granoQueManda(ctx, pieza, objetivo);
  return (v, modo) => {
    const f = modo === "techo" ? Math.ceil : modo === "suelo" ? Math.floor : Math.round;
    if (g != null) return Math.max(g, f(v / g - (modo === "techo" ? 1e-9 : 0)) * g);
    return enAgua
      ? Math.max(ctx.piscina, f(v / ctx.piscina) * ctx.piscina)
      : dosisEnSuRejilla(v, pieza.unidad === "m" ? GRANO_DE_DOSIS_M : GRANO_DE_DOSIS_S, modo);
  };
}

/**
 * El grano de una dosis nueva, más allá del original, cerca del objetivo. Si
 * en SU grano no hay ninguna (el 1’ de bici en Z4 no baja a 55": su grano ahí
 * es el minuto), no hay (b): la cadena baja por (a), quitando repeticiones,
 * que es lo que él hace.
 */
function porGrano(ctx: ContextoDeCelda, pieza: PiezaLeida, objetivo: number, sentido: 1 | -1): number | null {
  const redondear = redondeoDeSuGrano(ctx, pieza, objetivo);
  let v = redondear(objetivo, "cercana");
  if (sentido < 0 && v >= pieza.valor) v = redondear(pieza.valor - 1, "suelo");
  if (sentido > 0 && v <= pieza.valor) v = redondear(pieza.valor + 1, "techo");
  if (sentido < 0 ? v >= pieza.valor : v <= pieza.valor) return null;
  return v > 0 ? v : null;
}

/**
 * LA DOSIS NUEVA (§2.2): el valor más cercano a `dosis × escalón`, más allá
 * del original, de (i) esa pieza en su columna, (ii) su vocabulario de la
 * celda, (iii) el grano. `soloColumna` es la regla de `bajarTodas`: la pieza
 * que está en el tope de su columna se queda.
 */
export function elegirDosis(
  ctx: ContextoDeCelda,
  vi: number | null,
  nivel: number,
  pieza: PiezaLeida,
  objetivo: number,
  sentido: 1 | -1,
  soloColumna = false,
): number | null {
  const masAlla = (v: number) => (sentido < 0 ? v < pieza.valor : v > pieza.valor);
  const cercano = (xs: number[]) =>
    xs.length === 0 ? null : xs.reduce((a, b) => (Math.abs(b - objetivo) < Math.abs(a - objetivo) ? b : a));
  const columna = vi != null ? valoresDeColumna(ctx, vi, nivel, pieza).filter(masAlla) : [];
  if (columna.length > 0) return cercano(columna);
  if (soloColumna) return null;
  const zona = (pieza.zona ?? ctx.celda.zona).toUpperCase();
  const vocab = (ctx.vocabulario.get(`${pieza.unidad}|${zona}`) ?? ctx.vocabulario.get(`${pieza.unidad}|*`) ?? []).filter(masAlla);
  if (vocab.length > 0) return cercano(vocab);
  return porGrano(ctx, pieza, objetivo, sentido);
}

/** La rejilla de su recuperación en tiempo: 5" por debajo de 2’, 30" desde ahí. */
function siguienteRecuperacion(segundos: number, sentido: 1 | -1): number | null {
  const { fino, grueso, umbral } = GRANO_DE_DESCANSO_S;
  if (sentido > 0) return segundos < umbral ? Math.min(umbral, segundos + fino) : segundos + grueso;
  const v = segundos > umbral ? Math.max(umbral, segundos - grueso) : segundos - fino;
  return v > 0 ? v : null;
}

/* ========================================================================== */
/* Rechazos                                                                     */
/* ========================================================================== */

function recorrer(steps: readonly Step[], f: (s: Step, padre: Step | null) => void, padre: Step | null = null) {
  for (const s of steps) {
    f(s, padre);
    if (s.children) recorrer(s.children, f, s);
  }
}

/** El volumen del peldaño suyo más grande de un nivel, en esa unidad. */
function techoDelNivel(ctx: ContextoDeCelda, nivel: number, unidad: "m" | "s"): number | null {
  let max: number | null = null;
  for (const [clave, s] of ctx.suyos) {
    if (Number(clave.split("|")[0]) !== nivel || s.unidad !== unidad) continue;
    max = Math.max(max ?? 0, s.volumen);
  }
  return max;
}

/** El volumen del peldaño suyo más pequeño de un nivel, en esa unidad (el espejo de `techoDelNivel`). */
function sueloDelNivel(ctx: ContextoDeCelda, nivel: number, unidad: "m" | "s"): number | null {
  let min: number | null = null;
  for (const [clave, s] of ctx.suyos) {
    if (Number(clave.split("|")[0]) !== nivel || s.unidad !== unidad || s.volumen <= 0) continue;
    min = Math.min(min ?? Number.POSITIVE_INFINITY, s.volumen);
  }
  return min;
}

/**
 * ¿CABE ESTE VOLUMEN EN EL NIVEL? — su decisión del 15-oct (2): las versiones
 * más fáciles y más difíciles se guardan en el MISMO nivel, como variantes
 * suyas, así que no pueden pasar del peldaño suyo más grande del nivel de
 * arriba ni quedarse por debajo del más pequeño del de abajo (el más cercano
 * que tenga alguno suyo). Es la
 * comprobación de `rechazo` («pasa del volumen del nivel de arriba») con su
 * espejo, y vale también para la +vol, que `rechazo` no mide así porque la
 * cadena de los diez niveles la lleva HACIA arriba. La usan la rejilla antes
 * de ofrecer (`rejilla-derivada.ts`) y la acción de guardar antes de escribir.
 * `null` = cabe; si no, por qué (para decírselo).
 */
export function fueraDelNivel(
  ctx: ContextoDeCelda,
  nivel: number,
  volumen: number,
  unidad: "m" | "s",
): { motivo: "arriba" | "abajo"; limite: number; nivel: number } | null {
  // El vecino que manda es el MÁS CERCANO con algún peldaño suyo en esa unidad:
  // si el de arriba (o el de abajo) no tiene ninguno, se mira el siguiente. N10
  // no tiene techo y N1 no tiene suelo.
  for (let n = nivel + 1; n <= 10; n++) {
    const techo = techoDelNivel(ctx, n, unidad);
    if (techo == null) continue;
    if (volumen > techo + 1e-9) return { motivo: "arriba", limite: techo, nivel: n };
    break;
  }
  for (let n = nivel - 1; n >= 1; n--) {
    const suelo = sueloDelNivel(ctx, n, unidad);
    if (suelo == null) continue;
    if (volumen < suelo - 1e-9) return { motivo: "abajo", limite: suelo, nivel: n };
    break;
  }
  return null;
}

/** Por qué una derivada no vale (o `null` si vale). */
function rechazo(
  ctx: ContextoDeCelda,
  origen: SesionLeida,
  c: Aplicado,
  columna: Columna,
  destino: number,
): string | null {
  const o = ctx.opciones;
  const st: WorkoutStructure = c.structure;
  if (c.unidad !== origen.unidad) return "cambia la unidad";
  if (c.repsTotales > o.repsMaximas) return `${c.repsTotales} repeticiones: <30 siempre`;

  const dv = origen.volumen > 0 ? (c.volumen - origen.volumen) / origen.volumen : 0;
  if (columna === "menos_vol" && !(c.volumen < origen.volumen)) return "no baja el volumen";
  if (columna === "mas_vol" && !(c.volumen > origen.volumen)) return "no sube el volumen";
  if (Math.abs(dv) > o.saltoMaximo + 1e-9) return `|ΔV| ${Math.round(dv * 100)} % > ${Math.round(o.saltoMaximo * 100)} %`;
  const ficha = OPERADORES[c.operador];
  if (ficha.mecanica === "diagonal" && Math.abs(dv) > o.diagonalMaxima + 1e-9) return `diagonal con ΔV ${Math.round(dv * 100)} %`;

  // El nivel de arriba: una derivada que se queda en su nivel o baja no pasa
  // del peldaño suyo más grande del nivel siguiente (natación·Z4: un N7 de 1800
  // sobre un N8 de 1650). La +vol va HACIA arriba y no se mide así: la de su
  // pirámide de N7 es su N10·#5 (§4). Medido el 15-oct: NO vale el
  // `zone_volume_*` del bloque como techo — esa pirámide suma 26’ en un nivel
  // de 16’ de zona.
  if (columna !== "mas_vol") {
    const techo = techoDelNivel(ctx, destino + 1, c.unidad);
    if (techo != null && c.volumen > techo) return "pasa del volumen del nivel de arriba";
  }

  // El tramo continuo es el de la ley dura (`tramosSobreElTope`, la única
  // copia), con la tolerancia de su tramo más largo en la celda. La ley ENTERA
  // (`violacionesDeLeyDura`) no se llama aquí a propósito: la rejilla deriva
  // DE sus peldaños, y sus reglas de descanso (dos descansos seguidos, la R=
  // entre series) rechazan hoy cientos de peldaños SUYOS (censo del 16-oct),
  // así que vaciarían sus casillas. Lo de abajo es lo propio de este motor: el
  // tope de repeticiones como parámetro (`repsMaximas`), el piso con la
  // excepción de las recuperaciones de su original y la salida plausible.
  // `"pieza"`: la rejilla mide pieza a pieza (por qué, en `tramosSobreElTope`).
  const tramos = tramosSobreElTope(st, ctx.celda.disciplina, ctx.celda.zona, { tramoMasLargo: ctx.tramoMasLargo }, "pieza");
  if (tramos.length > 0) return tramos[0]!;

  let motivo: string | null = null;
  const piso = pisoDescansoDeCelda(ctx.celda.disciplina, ctx.celda.zona);
  recorrer(st.steps, (s, padre) => {
    if (motivo) return;
    if ((s.type === "interval" || s.type === "ramp") && ctx.celda.disciplina === "natacion" && s.distance_m !== undefined) {
      if (s.distance_m % ctx.piscina !== 0) motivo = `no es múltiplo de ${ctx.piscina}`;
    }
    if (s.type === "repeat" && s.reps === 1 && s.children?.some((x) => x.type === "rest")) {
      motivo = "n = 1 con recuperación detrás";
    }
    // Una salida que no se cree para su pieza (35 MINUTOS para un 25): fuera.
    if (
      (s.type === "interval" || s.type === "ramp") &&
      s.distance_m !== undefined &&
      s.send_off_s !== undefined &&
      !salidaPlausible(s.distance_m, s.send_off_s, o.ritmoDeSalida)
    ) {
      motivo = `salida de ${s.send_off_s} s para ${s.distance_m} m`;
    }
    if (s.type === "rest" && piso != null && s.duration_s !== undefined && s.duration_s < piso && padre) {
      const enElOriginal = JSON.stringify(origen.structure).includes(`"duration_s":${s.duration_s}`);
      if (!enElOriginal) motivo = "recuperación bajo el piso";
    }
  });
  return motivo;
}

/* ========================================================================== */
/* Generar candidatas                                                           */
/* ========================================================================== */

interface Candidata extends Aplicado {
  columna: Columna;
  destino: number;
}

/**
 * En −vol y +vol el peldaño cambia de NIVEL: las salidas que no ha tocado el
 * operador pasan a las suyas del nivel de llegada (su tabla), si escribe una
 * sola. Es lo que él hace (`C/1’15` en N4-N6 → `C/1’30` en N3).
 */
function salidasAlNivel(ctx: ContextoDeCelda, a: Aplicado, destino: number, origen: SesionLeida): Aplicado {
  const s = leerSesion(a.texto, origen.disciplina, { zonaDeCelda: origen.zonaDeCelda });
  if (!s) return a;
  const cambios: CambioPedido[] = [];
  for (const p of s.piezas) {
    if (!p.salida || p.salidaValor == null || p.unidad !== "m") continue;
    const tocada = a.pieza === p.indice;
    if (tocada) continue;
    const suya = ctx.tabla.unicaEnNivel(p.valor, p.zona, destino);
    if (suya != null && suya !== p.salidaValor && !cambios.some((c) => c.numero === p.salida)) {
      cambios.push({ numero: p.salida, valor: suya });
    }
  }
  if (cambios.length === 0) return a;
  const r = reescribir(s, cambios);
  return r ? { ...r, operador: a.operador, pieza: a.pieza } : a;
}

/** Los operadores que cambian la DOSIS de las piezas: la (b) y la diagonal. */
const CAMBIAN_DOSIS: ReadonlySet<Operador> = new Set([
  "bajarDosis",
  "subirDosis",
  "bajarTodas",
  "subirTodas",
  "trocear",
  "concentrar",
]);

/**
 * EL DESCANSO VA AL COMPÁS DE LA PIEZA (decisión del entrenador, 17-oct-2026:
 * «el descanso debería ir en comparación al volumen… que sea igualitario»; «si
 * lo pone el entrenador, tú mantienes el porcentaje para los demás niveles»,
 * SIN tope por zona: una serie de 10’ de bici puede necesitar mucho). Si una
 * derivada acorta o alarga una pieza EN TIEMPO (la (b) o la diagonal), su `r=`
 * en tiempo cambia en la misma proporción, en la rejilla de descansos:
 * `3x6’ r=4’` → `3x3’ r=2’`, no `3x3’ r=4’`. La relación trabajo:descanso que
 * escribió él se mantiene en todos los niveles. Cambia lo que hacían sus
 * escaleras (descanso fijo), y por eso los tests de columna escondida bajan:
 * es la decisión, no una regresión. Base: docs/investigacion/
 * descanso-entre-series-evidencia.md. No se tocan la `r=` en metros, la `R=`
 * entre series (salen `fijo`) ni las piezas en metros, que van en salida.
 */
function recuperacionAlCompas(a: Aplicado, origen: SesionLeida): Aplicado {
  if (!CAMBIAN_DOSIS.has(a.operador)) return a;
  const s = leerSesion(a.texto, origen.disciplina, { zonaDeCelda: origen.zonaDeCelda });
  if (!s || s.piezas.length !== origen.piezas.length) return a;
  const cambios: CambioPedido[] = [];
  for (const p of s.piezas) {
    const antes = origen.piezas[p.indice];
    const r = p.recuperacion;
    if (!antes || !p.trabajo || p.unidad !== "s" || antes.unidad !== "s") continue;
    if (!r || r.fijo || r.campo !== "duration_s" || !(antes.valor > 0) || antes.valor === p.valor) continue;
    if (antes.recuperacion?.valor !== r.valor) continue; // ya la movió el operador
    const nueva = descansoEnSuRejilla((r.valor * p.valor) / antes.valor);
    if (nueva > 0 && nueva !== r.valor && !cambios.some((c) => c.numero === r)) cambios.push({ numero: r, valor: nueva });
  }
  if (cambios.length === 0) return a;
  const r = reescribir(s, cambios);
  return r ? { ...r, operador: a.operador, pieza: a.pieza } : a;
}

/** La salida de una pieza tras cambiarle la dosis: la SUYA, o `undefined` si no hace falta. */
function salidaPara(ctx: ContextoDeCelda, pieza: PiezaLeida, dosis: number, nivel: number, vi: number | null): number | null | undefined {
  if (pieza.salidaValor == null) return undefined; // no lleva salida: nada que poner
  return ctx.tabla.salidaParaPieza(dosis, pieza.zona, nivel, vi); // null = no la escribe: no se ofrece
}

function esEscaleraDeZonas(s: SesionLeida): boolean {
  const sueltas = s.structure.steps.filter((x) => x.type === "interval" || x.type === "ramp");
  if (sueltas.length < 3 || sueltas.length !== s.structure.steps.filter((x) => x.type !== "rest").length) return false;
  return new Set(s.piezas.map((p) => p.zona)).size >= 2;
}

function candidatasDeVolumen(
  ctx: ContextoDeCelda,
  s: SesionLeida,
  nivel: number,
  vi: number | null,
  sentido: 1 | -1,
  objetivo?: number,
): Candidata[] {
  const columna: Columna = sentido < 0 ? "menos_vol" : "mas_vol";
  const destino = nivel + sentido;
  // Con un volumen objetivo en el sentido de la columna (la cadena de los diez
  // niveles), el escalón es el que lleva a ESE volumen; sin él, el del bloque.
  const pedido =
    objetivo != null && objetivo > 0 && s.volumen > 0 && Math.sign(objetivo - s.volumen) === sentido
      ? objetivo / s.volumen
      : null;
  const e =
    pedido ??
    (sentido < 0
      ? (escalon(ctx.celda, nivel, nivel - 1) ?? 1 - ctx.opciones.pasoPorDefecto)
      : (escalon(ctx.celda, nivel, nivel + 1) ??
        (() => {
          const abajo = escalon(ctx.celda, nivel, nivel - 1);
          return abajo ? 1 / abajo : 1 + ctx.opciones.pasoPorDefecto;
        })()));
  const out: Array<Aplicado | null> = [];
  const trabajo = s.piezas.filter((p) => p.trabajo);

  // (a) repeticiones de una pieza, y de todas a la vez.
  const nuevasReps = new Map<number, number>();
  for (const p of trabajo) {
    if (!p.reps) continue;
    const n = sentido < 0 ? Math.min(p.repsValor - 1, Math.max(1, Math.round(p.repsValor * e))) : Math.max(p.repsValor + 1, Math.round(p.repsValor * e));
    if (n >= 1) {
      out.push(cambiarReps(s, p, n));
      nuevasReps.set(p.indice, n);
    }
  }
  if (nuevasReps.size >= 2) out.push(cambiarRepsDeTodas(s, nuevasReps));
  // (a) vueltas.
  if (s.vueltas) out.push(cambiarVueltas(s, s.vueltas.valor + sentido));
  // En la cadena hacia un volumen (`pedido`), además de su número de la celda
  // se prueba el del GRANO: su vocabulario puede no tener nada cerca del
  // objetivo (en ciclismo·Z6 lo más cercano por debajo de 18’ es 10’, −44 %, y
  // el salto se rechaza) y la cadena se cortaba. Elige luego la cadena, por
  // volumen; la rejilla (sin `pedido`) no cambia.
  const dosisPosibles = (p: PiezaLeida, soloColumna: boolean): number[] => {
    const objetivoPieza = p.valor * e;
    const suya = elegirDosis(ctx, vi, nivel, p, objetivoPieza, sentido, soloColumna);
    const lejos = suya == null || Math.abs(suya - objetivoPieza) / objetivoPieza > ctx.opciones.lejosDeSuNumero;
    const grano = pedido != null && lejos ? porGrano(ctx, p, objetivoPieza, sentido) : null;
    return [...new Set([suya, grano].filter((v): v is number => v != null))];
  };
  // (b) la dosis de una pieza (con SU salida si la lleva).
  for (const p of trabajo) {
    if (!p.dosis) continue;
    for (const dosis of dosisPosibles(p, false)) {
      const salida = salidaPara(ctx, p, dosis, destino, vi);
      if (salida === null) continue; // §8.5: sin salida suya, no se ofrece
      out.push(cambiarDosis(s, p, dosis, salida));
    }
  }
  // (b) todas en proporción: cada pieza a su valor de columna; la del tope se
  // queda. En la cadena, sin columna (un peldaño nuevo no la tiene), cada pieza
  // a su número de la celda o a su grano: su §8.1, «todas en proporción».
  const todasEn = (soloColumna: boolean, cual: 0 | 1) => {
    const todas = new Map<number, DosisNueva>();
    for (const p of trabajo) {
      if (!p.dosis) continue;
      const opciones = dosisPosibles(p, soloColumna);
      const dosis = opciones[Math.min(cual, opciones.length - 1)];
      if (dosis == null) continue;
      const salida = salidaPara(ctx, p, dosis, destino, vi);
      if (salida === null) continue;
      todas.set(p.indice, { dosis, salida });
    }
    if (todas.size >= 2) out.push(cambiarDosisDeTodas(s, todas));
    return todas.size;
  };
  if (todasEn(true, 0) < 2 && pedido != null) {
    todasEn(false, 0);
    todasEn(false, 1);
  }
  // La última de una cadena de piezas sueltas.
  if (sentido < 0) out.push(quitarUltimaSerie(s));

  return out
    .filter((a): a is Aplicado => a !== null)
    .map((a) => ({ ...salidasAlNivel(ctx, recuperacionAlCompas(a, s), destino, s), columna, destino }));
}

function candidatasDeDensidad(
  ctx: ContextoDeCelda,
  s: SesionLeida,
  nivel: number,
  vi: number | null,
  sentido: 1 | -1, // −1 = −dens (más fácil), +1 = +dens
): Candidata[] {
  const columna: Columna = sentido < 0 ? "menos_dens" : "mas_dens";
  const out: Array<Aplicado | null> = [];
  for (const p of s.piezas.filter((x) => x.trabajo)) {
    // La diagonal: n±1 repeticiones, pieza = ceil_grano(V/n'). Concentrar puede
    // llegar a n' = 1 (su 2x25’ → 1x50’) y ahí lo para el rechazo «n = 1 con
    // recuperación detrás», que es lo que dice el §4 para su #8.
    if (p.reps && p.dosis) {
      const n = p.repsValor - sentido;
      if (n >= 1) {
        const v = (p.repsValor * p.valor) / n;
        const enAgua = p.unidad === "m" && ctx.celda.disciplina === "natacion";
        // En SU grano si lo hay (16x1’ de bici en Z4 no se trocea en 1’05").
        const g = granoQueManda(ctx, p, v);
        const dosis =
          g != null
            ? Math.max(g, Math.ceil(v / g - 1e-9) * g)
            : enAgua
              ? Math.ceil(v / ctx.piscina - 1e-9) * ctx.piscina
              : dosisEnSuRejilla(v, p.unidad === "m" ? GRANO_DE_DOSIS_M : GRANO_DE_DOSIS_S, "techo");
        const salida = dosis === p.valor ? undefined : salidaPara(ctx, p, dosis, nivel, vi);
        if (salida !== null) out.push(cambiarRepsYDosis(s, p, n, dosis, salida));
      }
    }
    // La salida: su siguiente salida para esa pieza en la celda.
    if (p.salida && p.salidaValor != null) {
      const suyas = ctx.tabla.deLaPieza(p.valor, p.zona);
      const siguiente = sentido < 0 ? suyas.find((x) => x > p.salidaValor!) : [...suyas].reverse().find((x) => x < p.salidaValor!);
      if (siguiente != null) out.push(cambiarSalida(s, p, siguiente));
    }
    // La recuperación en tiempo, en su rejilla.
    if (p.recuperacion && !p.recuperacion.fijo && p.recuperacion.campo === "duration_s") {
      const v = siguienteRecuperacion(p.recuperacion.valor, sentido < 0 ? 1 : -1);
      if (v != null) out.push(cambiarRecuperacion(s, p, v));
    }
  }
  // Una misma `r=` que mide varias piezas (`10+8+6+4+2’ r=3’`): una sola candidata.
  const vistas = new Set<string>();
  return out
    .filter((a): a is Aplicado => a !== null)
    .map((a) => recuperacionAlCompas(a, s))
    .filter((a) => (vistas.has(a.texto) ? false : (vistas.add(a.texto), true)))
    .map((a) => ({ ...a, columna, destino: nivel }));
}

/**
 * LA DENSIDAD, CON EL GENERADOR NUEVO (su decisión del 20-dic, fase 1: solo
 * −dens y +dens; −vol y +vol siguen con el motor de arriba hasta que vea diez
 * casillas suyas). Densidad = descanso por unidad de trabajo con el volumen
 * igual (±5 %): primero mover los descansos en tiempo (×0,75 / ×1,25, `r=` y
 * `R=`), luego juntar (+dens) o partir (−dens) repeticiones en redondo
 * (`lib/library/derivar/variantes.ts`, con su validador). Detrás, solo la
 * SALIDA del motor de arriba (`C/` en el agua: también es densidad y no cambia
 * el volumen). La diagonal vieja (trocear/concentrar con redondeo hacia
 * arriba: `10x500 r=1' → 11x500 r=1'`, +10 % de volumen) ya no entra.
 */
function candidatasDeDensidadNuevas(
  ctx: ContextoDeCelda,
  s: SesionLeida,
  nivel: number,
  vi: number | null,
  sentido: 1 | -1,
): Candidata[] {
  const columna: Columna = sentido < 0 ? "menos_dens" : "mas_dens";
  const { validas } = alternativasDeDensidad(s.texto, ctx.celda.disciplina, ctx.celda.zona, columna, {
    ...REGLAS_POR_DEFECTO,
    piscina: ctx.piscina,
    repsMaximas: ctx.opciones.repsMaximas,
  });
  // Juntar o partir escribe dosis NUEVAS: van a su grano (`enSuGrano`).
  const nuevas: Candidata[] = [];
  for (const v of validas) {
    if (v.via !== "descansos" && !enSuGrano(ctx, s, v.texto)) continue;
    const p = parseWorkoutDescription(v.texto, ctx.celda.disciplina);
    if (!p.structure || p.status === "unparsed") continue;
    const operador: Operador =
      v.via === "descansos" ? (sentido < 0 ? "masRecup" : "menosRecup") : v.via === "juntar" ? "concentrar" : "trocear";
    nuevas.push({
      texto: v.texto,
      structure: p.structure,
      status: p.status === "parsed" ? "parsed" : "partial",
      volumen: v.medida.volumen,
      unidad: v.medida.unidad,
      repsTotales: summarizeWorkload(p.structure).total_reps,
      operador,
      pieza: null,
      columna,
      destino: nivel,
    });
  }
  const salidas = candidatasDeDensidad(ctx, s, nivel, vi, sentido).filter(
    (c) => OPERADORES[c.operador].mecanica === "salida",
  );
  return [...nuevas, ...salidas];
}

/**
 * ¿Las dosis NUEVAS de `texto` (las que no estaban en `s`) van a su grano, el
 * de la celda o el general (`redondeoDeSuGrano`)? Si no, no entran: `10x700 →
 * 5x1400` en carrera (él escribe 1500, no 1400), `2x5' → 4x2'30` en bici Z3
 * (minutos enteros), `13x2' → 13x1'45` en bici Z4 (de 2' en 2').
 */
function enSuGrano(ctx: ContextoDeCelda, s: SesionLeida, texto: string): boolean {
  const antes = new Set(s.piezas.map((pz) => `${pz.unidad}|${pz.valor}`));
  const leida = leerSesion(texto, ctx.celda.disciplina, { zonaDeCelda: ctx.celda.zona });
  if (!leida) return false;
  return leida.piezas.every(
    (pz) => !pz.trabajo || antes.has(`${pz.unidad}|${pz.valor}`) || redondeoDeSuGrano(ctx, pz, pz.valor)(pz.valor, "cercana") === pz.valor,
  );
}

/**
 * EL VOLUMEN, CON EL GENERADOR NUEVO (su decisión del 21-dic, fase 2: −vol y
 * +vol pasan al mismo generador que la densidad, tras ver las diez casillas de
 * `docs/progresiones-10-casillas.md`). Volumen de trabajo ±12 % (banda 5–15 %),
 * repeticiones antes que distancias, distancias redondas, el descanso en
 * proporción para que la densidad no cambie más del 12 % y la zona nunca
 * (`lib/library/derivar/variantes.ts`, con su validador). Es lo que pinta la
 * rejilla. La cadena de los diez niveles, que apunta a un volumen por nivel
 * (`objetivo`) o sigue el paso suyo de la celda (`cadena`), sigue con
 * `candidatasDeVolumen`.
 */
function candidatasDeVolumenNuevas(ctx: ContextoDeCelda, s: SesionLeida, nivel: number, sentido: 1 | -1): Candidata[] {
  const columna: Columna = sentido < 0 ? "menos_vol" : "mas_vol";
  const { validas } = alternativasDeVolumen(s.texto, ctx.celda.disciplina, ctx.celda.zona, columna, {
    ...REGLAS_POR_DEFECTO,
    piscina: ctx.piscina,
    repsMaximas: ctx.opciones.repsMaximas,
    granoDe: (pz, valor) => granoQueManda(ctx, pz, valor),
  });
  const out: Candidata[] = [];
  for (const v of validas) {
    if (!enSuGrano(ctx, s, v.texto)) continue;
    const p = parseWorkoutDescription(v.texto, ctx.celda.disciplina);
    if (!p.structure || p.status === "unparsed") continue;
    out.push({
      texto: v.texto,
      structure: p.structure,
      status: p.status === "parsed" ? "parsed" : "partial",
      volumen: v.medida.volumen,
      unidad: v.medida.unidad,
      repsTotales: summarizeWorkload(p.structure).total_reps,
      operador: sentido < 0 ? "bajarTodas" : "subirTodas",
      pieza: null,
      columna,
      destino: nivel + sentido,
    });
  }
  return out;
}

/* ========================================================================== */
/* Ordenar                                                                      */
/* ========================================================================== */

/** Lo que él hizo con ESTE peldaño, de su nivel hacia fuera (criterio (1)). */
function suHistoria(ctx: ContextoDeCelda, vi: number | null, nivel: number): Explicacion[] {
  if (vi == null) return [];
  return ctx.medida.transiciones
    .filter((t) => t.variation_index === vi && t.explicacion.tipo === "operador")
    .sort((a, b) => Math.abs(a.nivel - nivel) - Math.abs(b.nivel - nivel) || b.nivel - a.nivel)
    .map((t) => t.explicacion);
}

function ordenar(ctx: ContextoDeCelda, s: SesionLeida, cs: Candidata[], historia: Explicacion[], columna: Columna): Candidata[] {
  const subir = columna === "mas_vol" || columna === "mas_dens";
  const esperado = historia.flatMap((h) =>
    h.tipo === "operador" ? [{ operador: subir ? (OPERADORES[h.operador].inverso ?? h.operador) : h.operador, pieza: h.pieza }] : [],
  );
  const escalera = (columna === "menos_vol" || columna === "mas_vol") && esEscaleraDeZonas(s) ? ctx.opciones.escalera : null;
  const piezaPreferida =
    escalera === "la_mas_dura"
      ? [...s.piezas].sort((a, b) => (b.zona ?? "").localeCompare(a.zona ?? ""))[0]?.indice
      : escalera === "la_mas_larga"
        ? [...s.piezas].sort((a, b) => b.valor - a.valor)[0]?.indice
        : undefined;
  const rango1 = (c: Candidata) => {
    if (escalera === "todas" && (c.operador === "bajarTodas" || c.operador === "subirTodas")) return -1;
    if (piezaPreferida !== undefined && c.pieza === piezaPreferida && OPERADORES[c.operador].mecanica === "b") return -1;
    const i = esperado.findIndex((e) => e.operador === c.operador && (e.pieza === null || e.pieza === c.pieza));
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  };
  const rango2 = (c: Candidata) => ctx.orden.indexOf(OPERADORES[c.operador].mecanica);
  const dv = (c: Candidata) => Math.abs(c.volumen - s.volumen);
  return [...cs].sort((a, b) => rango1(a) - rango1(b) || rango2(a) - rango2(b) || dv(a) - dv(b));
}

/** El peldaño suyo con ese texto, el más cercano al nivel de destino («N9·#1»). */
export function dondeLoEscribe(ctx: ContextoDeCelda, texto: string, destino: number, vi: number | null) {
  const donde = ctx.porTexto.get(normalizarTexto(texto));
  if (!donde || donde.length === 0) return null;
  return [...donde].sort(
    (a, b) =>
      Math.abs(a.nivel - destino) - Math.abs(b.nivel - destino) ||
      Number(b.variation_index === vi) - Number(a.variation_index === vi) ||
      b.nivel - a.nivel,
  )[0]!;
}

/* ========================================================================== */
/* La API                                                                       */
/* ========================================================================== */

export interface PeldanoADerivar {
  texto: string;
  nivel: number;
  /** Su `variation_index` (su columna); `null` si el texto no está guardado. */
  variation_index: number | null;
  workout_id: number | null;
  /**
   * Volumen al que apuntar en la −vol (si es menor que el suyo) o en la +vol
   * (si es mayor), en la unidad de la sesión. Lo pasa la cadena de los diez
   * niveles (`diez-niveles.ts`): el volumen de ESE nivel. Sin él, el escalón
   * del bloque (`zone_volume_*`), como pinta la rejilla.
   */
  objetivo?: number;
  /**
   * La cadena de los diez niveles pide el paso que él usó en la celda (su
   * historia), no las variantes de la rejilla: con `true` la −vol y la +vol
   * salen del motor de la cadena (`candidatasDeVolumen`) aunque no haya
   * `objetivo`.
   */
  cadena?: boolean;
}

/**
 * Las derivadas de UN peldaño (guardado o no), por columna, ordenadas: la
 * primera es la de la casilla. Columnas vacías = ninguna derivada sobrevive a
 * los rechazos (la casilla queda en blanco).
 */
export function derivarPeldano(
  ctx: ContextoDeCelda,
  p: PeldanoADerivar,
  /**
   * Si se pasa, se rellena con POR QUÉ cada columna se queda vacía, en palabras
   * para él (`porQueNoHay`). La pantalla del bloque lo enseña en la casilla
   * vacía en vez de dejarla muda (fase 7). No cambia lo que se deriva.
   */
  porQueVacia?: Partial<Record<Columna, string>>,
): Record<Columna, Derivada[]> {
  const vacio: Record<Columna, Derivada[]> = { menos_vol: [], menos_dens: [], mas_dens: [], mas_vol: [] };
  const s = leerSesion(p.texto, ctx.celda.disciplina, { zonaDeCelda: ctx.celda.zona });
  if (!s || s.dosisSinMedir || s.volumen <= 0) {
    if (porQueVacia) for (const col of COLUMNAS) porQueVacia[col] = "No lo leo: no tengo de dónde sacar versiones.";
    return vacio;
  }
  // Hacia abajo manda su paso de ESTE nivel al de abajo (k → k−1); hacia
  // arriba, su paso del de arriba a éste (k+1 → k), invertido.
  const historiaAbajo = suHistoria(ctx, p.variation_index, p.nivel);
  const historiaArriba = suHistoria(ctx, p.variation_index, p.nivel + 1);
  const origen = normalizarTexto(p.texto);
  const haciaUnVolumen = p.cadena === true || p.objetivo != null;

  const columnas: Record<Columna, Candidata[]> = {
    menos_vol: haciaUnVolumen ? candidatasDeVolumen(ctx, s, p.nivel, p.variation_index, -1, p.objetivo) : candidatasDeVolumenNuevas(ctx, s, p.nivel, -1),
    mas_vol: haciaUnVolumen ? candidatasDeVolumen(ctx, s, p.nivel, p.variation_index, 1, p.objetivo) : candidatasDeVolumenNuevas(ctx, s, p.nivel, 1),
    menos_dens: candidatasDeDensidadNuevas(ctx, s, p.nivel, p.variation_index, -1),
    mas_dens: candidatasDeDensidadNuevas(ctx, s, p.nivel, p.variation_index, 1),
  };
  const out = { ...vacio };
  for (const col of COLUMNAS) {
    const motivos = columnas[col].map((c) => rechazo(ctx, s, c, col, c.destino));
    const validas = columnas[col].filter((_, i) => motivos[i] === null);
    if (porQueVacia && validas.length === 0) {
      const destino = col === "menos_vol" ? p.nivel - 1 : col === "mas_vol" ? p.nivel + 1 : p.nivel;
      porQueVacia[col] = porQueNoHay(col, destino, motivos.find((m): m is string => m !== null) ?? null, ctx.celda.zona);
    }
    const vistos = new Set<string>([origen]);
    const historia = col === "mas_vol" || col === "mas_dens" ? historiaArriba : historiaAbajo;
    // Lo del generador nuevo ya viene en su orden (la densidad siempre; el
    // volumen fuera de la cadena): no se reordena por su historia.
    const delGenerador = col === "menos_dens" || col === "mas_dens" || !haciaUnVolumen;
    const enOrden = delGenerador ? validas : ordenar(ctx, s, validas, historia, col);
    for (const c of enOrden) {
      const norm = normalizarTexto(c.texto);
      if (vistos.has(norm)) continue; // por TEXTO, nunca por firma: la firma ignora el descanso
      vistos.add(norm);
      const coincide = dondeLoEscribe(ctx, c.texto, c.destino, p.variation_index);
      out[col].push({
        texto: c.texto,
        operador: c.operador,
        de_workout_id: p.workout_id,
        coincide_con: coincide,
        nueva: coincide === null,
        volumen: c.volumen,
        unidad: c.unidad,
        nivel_destino: c.destino,
      });
    }
  }
  return out;
}

/**
 * POR QUÉ UNA COLUMNA SE QUEDA VACÍA, en palabras suyas. Traduce el primer
 * rechazo del motor (`rechazo`, que habla para los tests) a una frase corta
 * para la casilla vacía de la pantalla del bloque. `motivo === null` = el
 * peldaño no tiene nada que mover en esa columna.
 */
export function porQueNoHay(columna: Columna, destinoPedido: number, motivo: string | null, zona: string): string {
  // Por encima de N10 (o por debajo de N1) se habla del nivel donde está.
  const destino = Math.min(10, Math.max(1, destinoPedido));
  if (motivo === null) {
    return columna === "menos_dens" || columna === "mas_dens"
      ? "No hay descanso ni salida que mover."
      : "No hay repeticiones ni distancias que cambiar.";
  }
  if (motivo.startsWith("tramo")) return `No cabe en N${destino}: pasaría del tope de ${zona}.`;
  if (motivo === "pasa del volumen del nivel de arriba") return `No cabe en N${destino}: pasaría del volumen de N${destino + 1}.`;
  if (motivo.includes("repeticiones")) return "Pasaría de 30 repeticiones.";
  if (motivo.startsWith("|ΔV|") || motivo.startsWith("diagonal")) return "El salto de volumen sería demasiado grande.";
  if (motivo.startsWith("no es múltiplo")) return `No sale en múltiplos de ${motivo.replace(/\D+/g, "")} m.`;
  if (motivo === "recuperación bajo el piso") return `El descanso bajaría del mínimo de ${zona}.`;
  if (motivo.startsWith("salida de")) return "No sale con una salida creíble.";
  if (motivo.startsWith("n = 1")) return "Quedaría una sola repetición.";
  return "Ninguna versión cumple tus reglas.";
}

/**
 * EL NIVEL: sus peldaños en SU orden (los de máquina también, con su
 * procedencia) y las derivadas de cada uno (§3, layout A).
 */
export function derivarNivel(
  celda: CeldaDerivable,
  nivel: number,
  opciones: OpcionesDeDerivacion = {},
  ctx: ContextoDeCelda = contextoDeCelda(celda, opciones),
): FilaDerivada[] {
  return peldanosDelNivel(celda, nivel).map((p) => ({
    workout_id: p.workout_id,
    variation_index: p.variation_index,
    texto: p.texto,
    procedencia: SOURCE_FAMILY[asWorkoutSource(p.source)],
    derivadas: derivarPeldano(ctx, {
      texto: p.texto,
      nivel,
      variation_index: p.variation_index,
      workout_id: p.workout_id,
    }),
  }));
}
