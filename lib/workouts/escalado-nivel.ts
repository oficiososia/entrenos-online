/**
 * ESCALADO DE NIVEL — bajar (o subir) un contenido de entreno a otro peldaño.
 *
 * AGNÓSTICO DEL TIPO DE CONTENIDO, y eso es el punto. Ampliación dictada por el
 * entrenador el 2026-08-14:
 *
 *   «calentamientos y no solo calentamientos, sino también ésta es la forma de
 *    adaptar también los bloques fuertes. Luego ya dentro del nivel podemos usar
 *    otras técnicas para crecer, como lo que hablamos siempre de 2x14 a 3x10»
 *
 * Este módulo NO sabe si lo que recibe es un calentamiento, una vuelta a la
 * calma o una serie principal — y no debe saberlo. Si viviera dentro del
 * dominio de calentamientos, el día que haya que escalar un bloque principal
 * alguien escribiría una segunda copia de estas dos mecánicas, y este proyecto
 * ya ha pagado ese precio (el piso del calentamiento estaba a 300 en un sitio y
 * a 400 en otro, divergiendo en silencio).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LAS DOS MECÁNICAS, literales de su doctrina (`COLUMN_SYSTEM`,
 * `lib/ai/catalog-generators.ts`, destiladas de dos años de su histórico):
 *
 *   «DOS MECÁNICAS, y SOLO dos, para bajar un escalón. Elige UNA por escalón:
 *    (a) QUITAR una serie/repetición entera: "10x400Z4" → "9x400Z4".
 *    (b) BAJAR LOS METROS de las series en proporción: "10x400Z4" → "10x300Z4".
 *    No inventes una tercera.»
 *
 * (a) = `quitar_series`   ·   (b) = `bajar_dosis`
 *
 * UNA POR ESCALÓN: este módulo aplica una o la otra, nunca las dos a la vez.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * LO QUE **NO** ES ESTE MÓDULO: crecer DENTRO de un nivel (`2x14'` → `3x10'`,
 * añadir una pieza y acortar las demás). Eso no es escalado de nivel, vive en la
 * matriz de la celda y mezclarlo aquí es exactamente lo que tuvo confundido este
 * diseño. Si te hace falta, no está aquí.
 *
 * SIGUIENTE PASO NATURAL (no hecho aquí, es otro encargo): `COLUMN_SYSTEM` le
 * pide HOY al LLM que aplique estas dos mecánicas para generar N1..N9 desde el
 * N10, y nadie comprueba que lo haga — esa columna produce rampas suaves que
 * violan sus tres reglas sin que salte nada. Con este módulo, ese prompt puede
 * dejar de PEDIRLO y pasar a COMPROBARLO.
 */

import type { DisciplineCode } from "./parser";
import { parseWorkoutDescription } from "./parser";
import { pasoDePiscina, redondearAPiscina } from "./grano";
import { bajarTodasEnProporcion } from "./operadores";
import { redondearAMinutos } from "./rescale-notation";
import type { Step, WorkoutStructure } from "./structure";

/**
 * LA (b) EN PROPORCIÓN, sobre el operador único (`bajarTodasEnProporcion`,
 * `lib/workouts/operadores.ts`). Desde el 2026-10-15 hay UNA (b): la misma que
 * deriva los niveles de una celda (docs/specs/rejilla-derivada/propuesta.md P4).
 *
 * Lo que cambia respecto a la de antes (`reescalarMetros`, retirado el 15-oct,
 * y `reescalarDuraciones`): **las recuperaciones ya no se reescalan**, y una
 * pieza EN SALIDA no cambia de distancia sin su salida para la nueva (aquí no
 * hay celda ni tabla: se recurre a la (a)). Aquélla
 * bajaba también la `r=100Z1` y la `R=200Z1` (×0,875 → `r=75Z1 … R=175Z1`) y él
 * no las mueve nunca al bajar (§8.2, su respuesta del 15-oct: fijas).
 *
 * El redondeo es el de siempre: la piscina (50 si el entreno va de 50 en 50 y,
 * si con 50 no hay escalón, 25 con el empate hacia abajo) y el minuto en
 * tiempo, hacia abajo en un empate al bajar.
 */
function bajarEnProporcion(
  texto: string,
  factor: number,
  discipline: DisciplineCode,
): { texto: string; cantidad: number } | null {
  const bajando = factor < 1;
  const visto: { preferido: 25 | 50 | null } = { preferido: null };
  const conPaso = (paso: 25 | 50 | null, empateAbajo: boolean) =>
    bajarTodasEnProporcion(texto, factor, discipline, (v, unidad, todas) => {
      if (unidad === "s") return redondearAMinutos(v, 60, bajando);
      visto.preferido ??= pasoDePiscina(todas.filter((x) => x.unidad === "m").map((x) => x.valor));
      return redondearAPiscina(v, paso ?? visto.preferido, empateAbajo);
    });
  const primera = conPaso(null, false);
  if (primera || visto.preferido !== 50) return primera;
  // Si con el paso preferido (50) no hubo escalón, el de 25 —la regla dura—
  // con el empate hacia abajo al bajar. Ver `pasoDePiscina`.
  return conPaso(25, bajando);
}

/* ========================================================================== */
/* Vocabulario                                                                 */
/* ========================================================================== */

/** Las dos mecánicas de su doctrina. No hay una tercera. */
export type Mecanica = "quitar_series" | "bajar_dosis";

/**
 * Qué mecánica intentar primero.
 *
 * ⚠️ PARÁMETRO DE DOCTRINA — lo calibra el entrenador, no el agente.
 *
 * MEDIDO el 2026-08-14 sobre sus 12 coordenadas de natación con los 10 niveles
 * escritos (`workouts.description`, variación 1):
 *
 *   · Series fraccionadas (`NxM`) → usa (a), cambiar REPETICIONES:
 *       Z3·activar      6x100 → 7x100 → … → 14x100   (distancia fija)
 *       Z6·activar      3x(5x50) → … → 3x(10x50)
 *       Z7·genérico     2x(3x50) → … → 2x(10x50)
 *   · Bloques continuos (un solo número) → usa (b) por fuerza:
 *       Z1·progresión   2400m → … → 4800m
 *       Z4·habilidad     475m → … → 1900m
 *   · Y (b) TAMBIÉN en series, a saltos gruesos:
 *       Z6·habilidad    100Z6 → 150Z6 → 200Z6   ·   6x25 → 6x50
 *
 * O sea: usa las dos, y la señal no basta para deducir una regla única — sobre
 * todo porque en CALENTAMIENTOS no hay dato ninguno (sus piezas se sembraron con
 * `level_id` NULL, no hay escalera que medir). Lo que sí hay es su palabra sobre
 * este caso exacto, 2026-08-14: «por el ejemplo ese de 8x75 en vez de 8x100 es
 * una buena forma de reescalarlo».
 *
 * Por eso el defecto es `"auto"` = intentar (b) y recurrir a (a) — (b) conserva
 * TODAS las series que él escribió, solo más pequeñas, mientras que (a) borra
 * contenido entero. Ante la duda, la mecánica menos destructiva. Cambiarlo es
 * una línea.
 */
export type PreferenciaMecanica = "auto" | Mecanica;

/** Una serie/tramo escalable. El llamante no dice qué ES, solo cuánto mide. */
export interface SerieEscalable {
  /** Notación del entrenador. NUNCA se reimprime; solo se le cambian números. */
  texto: string;
  /** Metros (natación) o segundos (bici/carrera). */
  cantidad: number;
  /**
   * No se puede QUITAR con la mecánica (a). Sí puede encogerse con la (b).
   * El llamante decide qué proteger (p.ej. la primera serie —el "soltar"— o la
   * activación que la zona del principal exige).
   */
  inamovible?: boolean;
}

export interface PeticionEscalado {
  series: readonly SerieEscalable[];
  /** Cantidad a la que se apunta. */
  objetivo: number;
  /** Rango aceptado. Fuera de él es cuando merece la pena mover algo. */
  banda: { min: number; max: number };
  measure: "meters" | "seconds";
  discipline: DisciplineCode;
  preferencia?: PreferenciaMecanica;
}

export interface SerieEscalada {
  /** Índice en el array de ENTRADA. Los llamantes casan por aquí, no por posición. */
  index: number;
  texto: string;
  cantidad: number;
  /** true si a esta serie se le cambiaron los números (mecánica (b)). */
  reescalada: boolean;
}

export interface ResultadoEscalado {
  mecanica: Mecanica | "ninguna";
  series: SerieEscalada[];
  /** Índices de entrada que NO se sirven (solo con la mecánica (a)). */
  descartados: number[];
  totalOriginal: number;
  total: number;
  dentroDeBanda: boolean;
  /** Por qué salió así — para poder explicarlo en pantalla y en los tests. */
  motivo: string;
}

/* ========================================================================== */
/* Zona pico — para el guardarraíl de "saltos finos"                           */
/* ========================================================================== */

function zonaPico(structure: WorkoutStructure | null): number | null {
  if (!structure) return null;
  let pico: number | null = null;
  const mirar = (z: string | null | undefined) => {
    if (!z) return;
    const nums = z.match(/\d+/g);
    if (!nums) return;
    const n = Math.max(...nums.map(Number));
    if (pico === null || n > pico) pico = n;
  };
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      const st = s as Step & { children?: Step[]; target?: { zone?: string } };
      if (st.children) visit(st.children);
      mirar(st.target?.zone);
    }
  };
  visit(structure.steps);
  return pico;
}

/** Zona pico de un conjunto de textos. `null` si ninguno la declara. */
export function zonaPicoDeTextos(
  textos: readonly string[],
  discipline: DisciplineCode,
): number | null {
  let pico: number | null = null;
  for (const t of textos) {
    const z = zonaPico(parseWorkoutDescription(t, discipline).structure);
    if (z !== null && (pico === null || z > pico)) pico = z;
  }
  return pico;
}

/**
 * Cambio relativo por debajo del cual bajar la dosis NO es un escalón sino
 * ruido, salvo en alta intensidad.
 *
 * Doctrina suya: «SALTOS FINOS SOLO EN ALTA INTENSIDAD. Bajar solo 25 o 75 m es
 * un escalón real únicamente en series CORTAS por encima de Z4: "8x50Z6" →
 * "8x25Z6" sí es un escalón. En series largas o suaves ("10x400Z2") quitar 25 m
 * es ruido, no un escalón: ahí se quita una repetición entera (mecánica (a))».
 */
export const CAMBIO_MINIMO_RELATIVO = 0.1;

/** Zona a partir de la cual un salto fino sí cuenta como escalón. */
export const ZONA_SALTO_FINO = 5;

/**
 * Fracción MÍNIMA del volumen que la mecánica (b) tiene que poder tocar para
 * que aplicarla sea honesto.
 *
 * Si de una pieza de 1.200 m solo se puede reescalar la serie de 300, bajar esa
 * y dejar la de 900 intacta no es "bajar los metros de las series": es
 * descompensar la pieza. Medido en su catálogo, ese caso existe — la serie
 * grande suele llevar dentro su propia composición (`12x75 … 25Z1-25Z2-25Z1`),
 * que es justo lo que hace que no se pueda tocar con garantías. Cuando pasa, se
 * cede a la mecánica (a).
 */
export const COBERTURA_MINIMA_BAJAR_DOSIS = 0.5;

/* ========================================================================== */
/* El escalado                                                                 */
/* ========================================================================== */

const suma = (xs: readonly { cantidad: number }[]) =>
  xs.reduce((acc, s) => acc + (s.cantidad > 0 ? s.cantidad : 0), 0);

/**
 * Escala un contenido al peldaño pedido aplicando UNA de las dos mecánicas.
 *
 * Orden con `"auto"`: se intenta (b) `bajar_dosis` y, si no se puede o no basta,
 * (a) `quitar_series`. Nunca las dos.
 */
export function escalarANivel(peticion: PeticionEscalado): ResultadoEscalado {
  const { series, objetivo, banda, measure, discipline } = peticion;
  const preferencia: PreferenciaMecanica = peticion.preferencia ?? "auto";

  const entrada: SerieEscalada[] = series.map((s, index) => ({
    index,
    texto: s.texto,
    cantidad: s.cantidad,
    reescalada: false,
  }));
  const totalOriginal = suma(entrada);

  const sinTocar = (motivo: string): ResultadoEscalado => ({
    mecanica: "ninguna",
    series: entrada,
    descartados: [],
    totalOriginal,
    total: totalOriginal,
    dentroDeBanda: totalOriginal >= banda.min && totalOriginal <= banda.max,
    motivo,
  });

  if (entrada.length === 0) return sinTocar("no hay series");
  if (!(totalOriginal > 0) || !(objetivo > 0)) return sinTocar("sin cantidades válidas");
  if (totalOriginal >= banda.min && totalOriginal <= banda.max) {
    return sinTocar("ya está dentro de la banda");
  }

  const intentos: Mecanica[] =
    preferencia === "auto"
      ? ["bajar_dosis", "quitar_series"]
      : preferencia === "bajar_dosis"
        ? ["bajar_dosis", "quitar_series"]
        : ["quitar_series", "bajar_dosis"];

  let mejor: ResultadoEscalado | null = null;
  for (const mecanica of intentos) {
    const r =
      mecanica === "bajar_dosis"
        ? bajarDosis(entrada, objetivo, banda, measure, discipline, totalOriginal)
        : quitarSeries(entrada, series, objetivo, banda, totalOriginal);
    if (r === null) continue;
    if (r.dentroDeBanda) return r; // una mecánica, y ésta vale: se para aquí
    if (mejor === null || Math.abs(r.total - objetivo) < Math.abs(mejor.total - objetivo)) {
      mejor = r;
    }
  }

  return mejor ?? sinTocar("ninguna mecánica pudo mover esto");
}

/* --- (b) bajar la dosis ---------------------------------------------------- */

function bajarDosis(
  entrada: readonly SerieEscalada[],
  objetivo: number,
  banda: { min: number; max: number },
  measure: "meters" | "seconds",
  discipline: DisciplineCode,
  totalOriginal: number,
): ResultadoEscalado | null {
  const factor = objetivo / totalOriginal;
  if (!(factor > 0)) return null;

  // SOLO PARA BAJAR. Su doctrina de (b) habla de «bajar un escalón», y para
  // CRECER su mecanismo es otro y lo dijo con todas las letras: «un
  // calentamiento grande se hace añadiendo series». Subir los metros de una
  // repetición no la agranda: la convierte en otro ejercicio — un `6x25` de
  // técnica escalado ×5 sale `6x125`, que ya no es el mismo trabajo. Añadir
  // series no se puede hacer desde aquí (habría que inventar contenido suyo),
  // así que cuando la pieza se queda corta se sirve entera y se avisa.
  if (factor >= 1) return null;

  // GUARDARRAÍL DE SALTOS FINOS. Un cambio pequeño solo es un escalón real en
  // alta intensidad; en series largas o suaves es ruido y toca la mecánica (a).
  if (Math.abs(1 - factor) < CAMBIO_MINIMO_RELATIVO) {
    const pico = zonaPicoDeTextos(entrada.map((s) => s.texto), discipline);
    if (pico === null || pico < ZONA_SALTO_FINO) return null;
  }

  const salida: SerieEscalada[] = [];
  let algunaCambio = false;

  for (const s of entrada) {
    const r = bajarEnProporcion(s.texto, factor, discipline);
    if (r === null) {
      // Esta serie no se puede tocar con garantías: se sirve tal cual. No
      // invalida la mecánica — se ha bajado la dosis donde se podía, y lo que
      // no, sale intacto. Nunca se inventa una reescritura.
      salida.push({ ...s, reescalada: false });
      continue;
    }
    salida.push({ index: s.index, texto: r.texto, cantidad: r.cantidad, reescalada: true });
    algunaCambio = true;
  }

  if (!algunaCambio) return null;

  // ¿Se ha podido tocar lo suficiente como para que esto sea (b) de verdad?
  const volumenTocado = entrada
    .filter((s) => salida.find((o) => o.index === s.index)?.reescalada)
    .reduce((acc, s) => acc + s.cantidad, 0);
  if (volumenTocado / totalOriginal < COBERTURA_MINIMA_BAJAR_DOSIS) return null;

  const total = suma(salida);
  const reescaladas = salida.filter((s) => s.reescalada).length;
  return {
    mecanica: "bajar_dosis",
    series: salida,
    descartados: [],
    totalOriginal,
    total,
    dentroDeBanda: total >= banda.min && total <= banda.max,
    motivo:
      reescaladas === salida.length
        ? `bajada la dosis de las ${reescaladas} series`
        : `bajada la dosis de ${reescaladas} de ${salida.length} series (el resto no se puede tocar con garantías)`,
  };
}

/* --- (a) quitar series ----------------------------------------------------- */

function quitarSeries(
  entrada: readonly SerieEscalada[],
  original: readonly SerieEscalable[],
  objetivo: number,
  banda: { min: number; max: number },
  totalOriginal: number,
): ResultadoEscalado | null {
  // Solo se quitan series MOVIBLES, y por el final: las últimas que escribió.
  const movibles = entrada.filter((s) => !original[s.index]!.inamovible);
  if (movibles.length === 0) return null;

  let actual = [...entrada];
  const descartados: number[] = [];
  for (let i = movibles.length - 1; i >= 0; i -= 1) {
    const cand = movibles[i]!;
    const total = suma(actual);
    if (total <= objetivo) break;
    const sinEsta = actual.filter((s) => s.index !== cand.index);
    if (sinEsta.length === 0) break; // nunca dejar el contenido vacío
    // Solo se quita si ACERCA al objetivo.
    if (Math.abs(suma(sinEsta) - objetivo) >= Math.abs(total - objetivo)) break;
    actual = sinEsta;
    descartados.push(cand.index);
  }

  if (descartados.length === 0) return null;

  const total = suma(actual);
  return {
    mecanica: "quitar_series",
    series: actual,
    descartados,
    totalOriginal,
    total,
    dentroDeBanda: total >= banda.min && total <= banda.max,
    motivo: `quitada${descartados.length === 1 ? "" : "s"} ${descartados.length} serie${descartados.length === 1 ? "" : "s"}`,
  };
}
