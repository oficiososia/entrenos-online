/**
 * LAS ANCLAS DE UNA CELDA: lo que sus propios peldaños dicen sobre cómo se
 * escribe ahí.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«Los entrenos no son correctos… no siguen la estructura que tienen los otros
 * peldaños. Si te fijas, todo son series de 25 en lo generado por IA.»* (él,
 * 2026-08-21)
 *
 * El diagnóstico de `scripts/eval/_calidad-casillas.md` señala la causa: **la
 * forma no la pone el modelo, la pone la aritmética** (`validShapes` enumera
 * `repeticiones × trozo`), y al modelo su prompt le PROHÍBE tocarla. Soltarle
 * la forma es la mitad del arreglo. La otra mitad es ésta: **soltarla sin
 * inventar**. «Libre» no puede querer decir «lo que se le ocurra al modelo»,
 * porque entonces la casilla vuelve a no ser suya.
 *
 * Así que la referencia no son reglas escritas por nadie: son SUS PELDAÑOS de
 * esa misma celda, leídos con el mismo parser con el que se verifica lo
 * generado.
 *
 * ── EL ANCLA DURA, MEDIDA ───────────────────────────────────────────────────
 * Dentro de una celda, **la misma pieza lleva la misma salida el 81,3% de las
 * veces**, y la salida dominante tiene una cuota media del **96,1%** (medido
 * sobre 128 grupos celda×pieza con al menos dos apariciones,
 * `scripts/eval/_calidad-salida-por-pieza.ts`). En la celda del caso —natación ·
 * Z6 · mantenimiento · N10— eso son `C/30"` para los 25, `C/1'` para los 50 y
 * `C/1'45` para los 100, **en los diez peldaños sin una excepción**.
 *
 * Es decir: la salida NO hay que inventarla ni juzgarla. **Es una tabla, y sale
 * de él.** Este módulo la extrae; el generador la pone como suelo y deja que el
 * modelo componga por encima.
 *
 * ── DÓNDE VA CADA DESCANSO (orden suya, 2026-08-21) ─────────────────────────
 * *«Cada descanso en su sitio: salida en TIEMPO dentro de la serie (`C/30"`),
 * recuperación en METROS entre bloques (`R=200Z1`). Sin excepción en Z6.»*
 * Medido: en natación Z6 el descanso entre bloques va en distancia el **100%**
 * de las veces (63 de 63) y dentro de la serie manda el ciclo en tiempo. Aquí
 * se lee dónde está cada uno para poder decir si una casilla lo respeta.
 *
 * ── ESTE MÓDULO ES PURO ─────────────────────────────────────────────────────
 * Recibe textos suyos, los parsea y los mide. No lee la base, no llama al
 * modelo y no escribe. Así el ancla se puede probar sin red y el generador solo
 * tiene que consumirla.
 */

import { readComposition } from "@/lib/workouts/composition";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* Su notación de tiempo                                                       */
/* ========================================================================== */

/**
 * Segundos en SU notación: `30"`, `1'`, `1'45`.
 *
 * Sin comillas de cierre tras los segundos en el caso mixto porque así lo
 * escribe él (`C/1’45`, 458 veces en el catálogo de natación). Y el apóstrofo
 * que se EMITE es el recto: el tipográfico `’` domina en lo que él tecleó (957
 * contra 20), pero el parser lee los dos y emitir el recto evita que un
 * copia-pega meta U+2019 donde no toca.
 */
export function notacionDeTiempo(segundos: number): string {
  const s = Math.round(segundos);
  if (s < 60) return `${s}"`;
  const min = Math.floor(s / 60);
  const resto = s % 60;
  return resto === 0 ? `${min}'` : `${min}'${String(resto).padStart(2, "0")}`;
}

/* ========================================================================== */
/* Leer UNA forma                                                              */
/* ========================================================================== */

/** Un peldaño suyo tal como llega de la celda. */
export interface PeldanoSuyo {
  texto: string;
  /** `variation_index`, si se conoce. Solo para poder nombrarlo en pantalla. */
  indice?: number | null;
}

/**
 * Una forma LEÍDA: la casilla reducida a lo que se puede comparar. Vale igual
 * para un peldaño suyo que para una casilla recién generada — y ésa es la
 * gracia: la vara con la que se mide lo generado es la misma con la que se leyó
 * lo suyo.
 */
export interface FormaLeida {
  texto: string;
  /** Volumen EN LA ZONA de la celda, en su unidad. */
  volumen: number;
  /** La coordenada de fila: `1 / piezas efectivas` (`shapeContinuity`). */
  continuidad: number;
  unidad: "m" | "s";
  /**
   * SERIES ENGANCHADAS: grupos de trabajo de primer nivel. **Cada trozo cuenta
   * aparte, haya recuperación en medio o no** — regla suya, preguntada con la
   * notación delante.
   *
   *   `1x100 + 16x50` .......................... DOS
   *   `6x50 R=150 + 12x25 R=100 + 6x50` ........ TRES
   *   `3x(100 + 2x50 + 4x25)R=200Z1` ........... UNA (un `repeat`, tres piezas)
   *
   * Es el eje en el que él escribe **1,38 de media en Z6** (76% una, 9% dos,
   * 14% tres) y la rejilla escribía siempre 1.
   *
   * NO se deriva de `readComposition`, que aplana el multiplicador del
   * `repeat`: de `3x(100 + 2x50 + 4x25)` devuelve tres partes, y son tres
   * PIEZAS dentro de una sola serie.
   */
  bloques: number;
  /** Los tamaños de pieza en zona, distintos, en orden de aparición. */
  piezas: number[];
  /** Las salidas (`c/…`) distintas, en segundos. */
  salidas: number[];
  /** Los pares pieza→salida tal como aparecen, para poder contrastar la tabla. */
  paresPiezaSalida: Array<{ pieza: number; salida: number }>;
  /** Las recuperaciones escritas en DISTANCIA (`R=200Z1`), expandiendo repeats. */
  recuperacionesEnDistancia: number[];
  /** Las recuperaciones escritas en TIEMPO (`r=15"`), expandiendo repeats. */
  recuperacionesEnTiempo: number[];
  /** Repeticiones totales en zona. La ley dura exige menos de 30. */
  repeticiones: number;
}

/** Recorre expandiendo los `repeat`: `3x(… R=200Z1)` son TRES recuperaciones. */
function* recorrer(steps: readonly Step[], veces = 1): Generator<{ s: Step; veces: number }> {
  for (const s of steps) {
    yield { s, veces };
    if (s.children) yield* recorrer(s.children, veces * (s.type === "repeat" ? (s.reps ?? 1) : 1));
  }
}

/**
 * LEE una forma. `null` cuando el texto no parsea o no es medible en la zona —
 * y eso NO se sirve como «no tiene piezas»: quien llama lo cuenta aparte
 * (`ilegibles`).
 */
export function leerForma(
  texto: string,
  discipline: DisciplineCode,
  zone: string,
  ritmoZonaSegPor100?: number | null,
): FormaLeida | null {
  const parsed = parseWorkoutDescription(texto, discipline);
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) return null;
  const st = parsed.structure as WorkoutStructure;
  const m = measureHardness(st, {
    targetZone: zone,
    swimPaceSecondsPer100: ritmoZonaSegPor100 ?? undefined,
  });
  if (!m.measurable) return null;
  const unidad = m.unit ?? "m";
  const comp = readComposition(st, zone, unidad);
  if (!comp) return null;

  // LAS SERIES ENGANCHADAS son los grupos de trabajo de primer nivel: todo lo
  // que no es un `rest` en `steps`. **Cada trozo cuenta aparte, haya
  // recuperación en medio o no.**
  //
  //   `1x100Z6 + 16x50Z6`                        → DOS series
  //   `6x50 R=150 + 12x25 R=100 + 6x50`          → TRES
  //   `3x(100 + 2x50 + 4x25)R=200Z1`             → UNA (un `repeat`, tres piezas)
  //
  // ── LA REGLA ES SUYA, Y AQUÍ SE INTENTÓ CAMBIAR ────────────────────────────
  // Esta versión exigió durante un rato que hubiera una recuperación en medio
  // para contar dos, con el argumento de que `1x100 + 16x50` son «dos grupos
  // pegados, o sea uno». Preguntado con esa notación exacta, él contestó **«son
  // dos series»**. Y la lección importa más que el número: **qué cuenta como una
  // serie en su notación es doctrina suya, no criterio de quien programa.**
  // Cambiarla porque parece tener más sentido le recalibra la doctrina por la
  // espalda — y de paso movía su reparto de Z6 de 76/9/14 a un 91/3/6 que no es
  // el suyo.
  //
  // Lo que sí distingue `18x50` de `3x(6x50)R=200Z1` —que con esta regla son los
  // dos UNA serie— es el número de recuperaciones, y eso vive en `firmaDeForma`.
  const bloques = st.steps.filter((s) => s.type !== "rest").length;

  const zonaAlta = zone.toUpperCase();
  const paresPiezaSalida: Array<{ pieza: number; salida: number }> = [];
  const piezas: number[] = [];
  const salidas: number[] = [];
  const recuperacionesEnDistancia: number[] = [];
  const recuperacionesEnTiempo: number[] = [];

  // La zona se hereda igual que en `readComposition`: si NINGUNA pieza declara
  // zona, se asume que todas son de la de la celda. Reimplementar la regla
  // completa aquí sería la copia que este repo ya pagó cara una vez, así que se
  // usa la conservadora y se dice.
  const declara = (steps: readonly Step[]): boolean =>
    steps.some(
      (s) =>
        (s.type !== "rest" && typeof s.target?.zone === "string") ||
        (s.children ? declara(s.children) : false),
    );
  const hereda = !declara(st.steps);
  const enZona = (s: Step): boolean => {
    if (s.type === "rest") return false;
    const z = s.target?.zone;
    return typeof z === "string" ? z.toUpperCase() === zonaAlta : hereda;
  };

  const recorridoSalidas = (steps: readonly Step[], heredada: number | null): void => {
    for (const s of steps) {
      const salida = typeof s.send_off_s === "number" && s.send_off_s > 0 ? s.send_off_s : heredada;
      const dosis = unidad === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0);
      if (s.type === "interval" && dosis > 0 && enZona(s)) {
        if (!piezas.includes(dosis)) piezas.push(dosis);
        if (salida !== null) {
          paresPiezaSalida.push({ pieza: dosis, salida });
          if (!salidas.includes(salida)) salidas.push(salida);
        }
      }
      if (s.children) recorridoSalidas(s.children, salida);
    }
  };
  recorridoSalidas(st.steps, null);

  for (const { s, veces } of recorrer(st.steps)) {
    if (s.type !== "rest") continue;
    if (typeof s.distance_m === "number" && s.distance_m > 0) {
      for (let i = 0; i < veces; i++) recuperacionesEnDistancia.push(s.distance_m);
    } else if (typeof s.duration_s === "number" && s.duration_s > 0) {
      for (let i = 0; i < veces; i++) recuperacionesEnTiempo.push(s.duration_s);
    }
  }

  return {
    texto: texto.trim(),
    volumen: comp.volume,
    continuidad: comp.continuity,
    unidad,
    bloques: Math.max(1, bloques),
    piezas,
    salidas,
    paresPiezaSalida,
    recuperacionesEnDistancia,
    recuperacionesEnTiempo,
    repeticiones: comp.parts.reduce((acc, p) => acc + p.reps, 0),
  };
}

/* ========================================================================== */
/* Las anclas de la celda                                                      */
/* ========================================================================== */

/** Qué salida lleva una pieza en ESTA celda, y con cuánta autoridad. */
export interface SalidaDePieza {
  pieza: number;
  /** La salida dominante, en segundos. */
  salida: number;
  /** Cuota de la dominante sobre sus apariciones (0..1). */
  cuota: number;
  apariciones: number;
  /** Las otras salidas que él escribe para esa pieza, si las hay. */
  otras: Array<{ salida: number; veces: number }>;
}

/** Un valor de `R=` que él escribe entre bloques, con cuántas veces. */
export interface RecuperacionSuya {
  cantidad: number;
  /** `m` = distancia (su norma en natación entre bloques), `s` = tiempo. */
  unidad: "m" | "s";
  veces: number;
}

export interface AnclasDeCelda {
  unidad: "m" | "s";
  /** Cuántos peldaños suyos se han podido leer, y cuántos no. */
  leidos: number;
  ilegibles: number;
  /** SU vocabulario de piezas en esta celda, de más a menos frecuente. */
  vocabulario: Array<{ pieza: number; veces: number }>;
  /** LA TABLA. Ordenada de pieza más larga a más corta, como él las escribe. */
  salidaPorPieza: SalidaDePieza[];
  /** Los `R=` que él escribe, de más a menos frecuente. */
  recuperaciones: RecuperacionSuya[];
  /** Sus formas leídas — el few-shot. En el orden en que él las escribió. */
  formas: FormaLeida[];
  /** Piezas distintas por peldaño (su 1,88 en Z6). `null` si no hay lectura. */
  mediaPiezas: number | null;
  /** Bloques encadenados por peldaño (su 1,38 en Z6). */
  mediaBloques: number | null;
  /** Fracción de sus peldaños con MÁS de una pieza (su 68,8% en Z6). */
  conMasDeUnaPieza: number | null;
  /** Fracción de sus peldaños que escriben la salida con `c/`. */
  conSalida: number | null;
  /** Dónde pone él el descanso entre bloques: `distancia`, `tiempo` o `null`. */
  descansoEntreBloques: "distancia" | "tiempo" | null;
}

/** Anclas vacías: la celda no tiene peldaños suyos legibles. Se dice, no se finge. */
export function anclasVacias(unidad: "m" | "s"): AnclasDeCelda {
  return {
    unidad,
    leidos: 0,
    ilegibles: 0,
    vocabulario: [],
    salidaPorPieza: [],
    recuperaciones: [],
    formas: [],
    mediaPiezas: null,
    mediaBloques: null,
    conMasDeUnaPieza: null,
    conSalida: null,
    descansoEntreBloques: null,
  };
}

/**
 * LAS ANCLAS DE ESTA CELDA, sacadas de sus peldaños.
 *
 * Todo lo que devuelve sale de contar sobre lo que él escribió. No hay ni un
 * valor por defecto, ni un número de doctrina metido a mano: si él no lo
 * escribió, aquí sale vacío y quien llama tiene que decidir qué hacer sin ello
 * —nunca rellenarlo con una invención.
 */
export function anclasDeCelda(
  peldanos: readonly PeldanoSuyo[],
  discipline: DisciplineCode,
  zone: string,
  ritmoZonaSegPor100?: number | null,
): AnclasDeCelda {
  const formas: FormaLeida[] = [];
  let ilegibles = 0;
  for (const p of peldanos) {
    const texto = p.texto.trim();
    if (texto.length === 0) continue;
    const f = leerForma(texto, discipline, zone, ritmoZonaSegPor100);
    if (f === null) ilegibles++;
    else formas.push(f);
  }
  const unidad = formas[0]?.unidad ?? (discipline === "natacion" ? "m" : "s");
  if (formas.length === 0) return { ...anclasVacias(unidad), ilegibles };

  // ── Vocabulario de piezas ────────────────────────────────────────────────
  const vecesPieza = new Map<number, number>();
  for (const f of formas) {
    for (const { pieza } of f.paresPiezaSalida) vecesPieza.set(pieza, (vecesPieza.get(pieza) ?? 0) + 1);
    // Una pieza sin salida escrita también es vocabulario suyo.
    for (const p of f.piezas) if (!vecesPieza.has(p)) vecesPieza.set(p, 0);
  }
  const vocabulario = [...vecesPieza.entries()]
    .map(([p, veces]) => ({ pieza: p, veces }))
    .sort((a, b) => b.veces - a.veces || b.pieza - a.pieza);

  // ── La tabla pieza → salida ──────────────────────────────────────────────
  const porPieza = new Map<number, Map<number, number>>();
  for (const f of formas) {
    for (const { pieza: p, salida } of f.paresPiezaSalida) {
      let m = porPieza.get(p);
      if (!m) porPieza.set(p, (m = new Map()));
      m.set(salida, (m.get(salida) ?? 0) + 1);
    }
  }
  const salidaPorPieza: SalidaDePieza[] = [...porPieza.entries()]
    .map(([p, m]) => {
      const orden = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      const apariciones = orden.reduce((acc, [, n]) => acc + n, 0);
      const [salida, veces] = orden[0]!;
      return {
        pieza: p,
        salida,
        cuota: apariciones > 0 ? veces / apariciones : 0,
        apariciones,
        otras: orden.slice(1).map(([s, n]) => ({ salida: s, veces: n })),
      };
    })
    .sort((a, b) => b.pieza - a.pieza);

  // ── Las recuperaciones entre bloques ─────────────────────────────────────
  const vecesRecDist = new Map<number, number>();
  const vecesRecTiempo = new Map<number, number>();
  for (const f of formas) {
    for (const r of f.recuperacionesEnDistancia) vecesRecDist.set(r, (vecesRecDist.get(r) ?? 0) + 1);
    for (const r of f.recuperacionesEnTiempo) vecesRecTiempo.set(r, (vecesRecTiempo.get(r) ?? 0) + 1);
  }
  const totalDist = [...vecesRecDist.values()].reduce((a, b) => a + b, 0);
  const totalTiempo = [...vecesRecTiempo.values()].reduce((a, b) => a + b, 0);
  const recuperaciones: RecuperacionSuya[] = [
    ...[...vecesRecDist.entries()].map(([cantidad, veces]) => ({ cantidad, unidad: "m" as const, veces })),
    ...[...vecesRecTiempo.entries()].map(([cantidad, veces]) => ({ cantidad, unidad: "s" as const, veces })),
  ].sort((a, b) => b.veces - a.veces || a.cantidad - b.cantidad);

  const n = formas.length;
  return {
    unidad,
    leidos: n,
    ilegibles,
    vocabulario,
    salidaPorPieza,
    recuperaciones,
    formas,
    mediaPiezas: formas.reduce((acc, f) => acc + f.piezas.length, 0) / n,
    mediaBloques: formas.reduce((acc, f) => acc + f.bloques, 0) / n,
    conMasDeUnaPieza: formas.filter((f) => f.piezas.length > 1).length / n,
    conSalida: formas.filter((f) => f.salidas.length > 0).length / n,
    descansoEntreBloques:
      totalDist === 0 && totalTiempo === 0 ? null : totalDist >= totalTiempo ? "distancia" : "tiempo",
  };
}

/* ========================================================================== */
/* EL REPARTO DE SERIES ENGANCHADAS                                           */
/* ========================================================================== */

/**
 * SU VOCABULARIO, QUE NO ES EL DEL CÓDIGO. Lo que él llama **serie enganchada**
 * es lo que aquí se llama `bloques`: cada grupo de trabajo de primer nivel,
 * **cuente o no con una recuperación en medio** (`1x100 + 16x50` son DOS).
 * Y ojo con las otras dos, que están cruzadas: su **celda** es la CASILLA de la
 * rejilla, y su **bloque** es la FAMILIA (`workout_blocks`). En pantalla se
 * escriben sus palabras; en el código, las del código, y cada sitio dice a cuál
 * se refiere.
 */

/**
 * CUÁNTOS PELDAÑOS HACEN FALTA para medirle el reparto a una celda.
 *
 * Cinco, y el número tiene un porqué que se puede discutir: con menos, la cola
 * de la distribución no se ve. Él escribe tres series enganchadas el **14%** de
 * las veces en Z6; con 4 peldaños la resolución mínima es del 25%, así que un
 * 14% real sale como 0% o como 25%, nunca como lo que es. Con 5 la resolución
 * es del 20% — sigue siendo gruesa, y por eso el reparto dice SIEMPRE de cuántos
 * peldaños sale.
 *
 * Por debajo de este número NO se inventa nada: se usa el reparto de la ZONA y
 * se dice que viene de ahí (`RepartoDeSeries.de`).
 */
export const MIN_PELDANOS_PARA_REPARTO = 5;

export interface RepartoDeSeries {
  /** Fracción de peldaños por número de series enganchadas: `1 → 0,76`, `3 → 0,14`. */
  fracciones: Map<number, number>;
  /** Sobre cuántos peldaños se ha contado. */
  muestras: number;
  /** De dónde sale: de esta celda, o de la zona porque la celda no daba. */
  de: "celda" | "zona" | "ninguno";
  /** En su idioma, para el prompt y para pantalla. */
  procedencia: string;
}

/** Cuenta el reparto de series enganchadas de un conjunto de formas ya leídas. */
function contarReparto(formas: readonly FormaLeida[]): Map<number, number> {
  const veces = new Map<number, number>();
  for (const f of formas) veces.set(f.bloques, (veces.get(f.bloques) ?? 0) + 1);
  const total = formas.length;
  const out = new Map<number, number>();
  for (const [n, v] of [...veces.entries()].sort((a, b) => a[0] - b[0])) {
    out.set(n, v / total);
  }
  return out;
}

function fraseDeReparto(fracciones: Map<number, number>): string {
  return [...fracciones.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, f]) => `${n} ${n === 1 ? "serie" : "series"} el ${Math.round(f * 100)}%`)
    .join(", ");
}

/**
 * EL REPARTO DE SERIES ENGANCHADAS de una celda — o el de su zona si la celda
 * no tiene peldaños suficientes.
 *
 * ── Por qué un REPARTO y no una media (orden suya, 2026-08-21) ─────────────
 * *«Es un reparto, no una media: si copias 1,6 a todas las celdas no sale
 * ninguna de tres, y él las escribe el 14% de las veces.»* Una media de 1,6
 * redondea a 2 en todas las casillas y borra a la vez las de una sola serie
 * (el 76%) y las de tres (el 14%). El reparto conserva las dos colas.
 *
 * `deLaZona` es el respaldo y NO se mezcla con el de la celda: o manda uno o
 * manda el otro, y se dice cuál. Promediar los dos daría un número que no
 * escribe nadie.
 */
export function repartoDeSeries(
  deLaCelda: readonly FormaLeida[],
  deLaZona: readonly FormaLeida[] = [],
): RepartoDeSeries {
  if (deLaCelda.length >= MIN_PELDANOS_PARA_REPARTO) {
    const fracciones = contarReparto(deLaCelda);
    return {
      fracciones,
      muestras: deLaCelda.length,
      de: "celda",
      procedencia: `contado en tus ${deLaCelda.length} peldaños de esta celda: ${fraseDeReparto(fracciones)}`,
    };
  }
  if (deLaZona.length >= MIN_PELDANOS_PARA_REPARTO) {
    const fracciones = contarReparto(deLaZona);
    return {
      fracciones,
      muestras: deLaZona.length,
      de: "zona",
      procedencia:
        `esta celda solo tiene ${deLaCelda.length} peldaño${deLaCelda.length === 1 ? "" : "s"} y hacen falta ` +
        `${MIN_PELDANOS_PARA_REPARTO} para medirle el reparto, así que va el de la ZONA ` +
        `(${deLaZona.length} peldaños): ${fraseDeReparto(fracciones)}`,
    };
  }
  return {
    fracciones: new Map(),
    muestras: deLaCelda.length + deLaZona.length,
    de: "ninguno",
    procedencia:
      `no hay peldaños suficientes ni en esta celda (${deLaCelda.length}) ni en la zona (${deLaZona.length}) ` +
      `para medir cuántas series enganchas: no se pide ninguna en concreto`,
  };
}

/**
 * CUÁNTAS CASILLAS DE ESTA TANDA LLEVAN 1, 2 Y 3 SERIES, repartidas con su
 * proporción.
 *
 * Se calcula aquí y se le DA al modelo, en vez de enseñarle la distribución y
 * confiar: una tanda escribe la columna entera de una vez, así que el reparto se
 * puede garantizar en vez de esperarlo. Cuál de las casillas se lleva cada
 * número lo elige él, que es quien ve las formas.
 *
 * Reparto por RESTOS MAYORES: primero los enteros, y los sitios que sobran a las
 * fracciones con mayor resto. Con 9 casillas y su 76/9/14 salen 7 de una serie,
 * 1 de dos y 1 de tres — que es lo que él escribe.
 */
export function seriesPedidasPorCasilla(
  reparto: RepartoDeSeries,
  casillas: number,
): Map<number, number> {
  const out = new Map<number, number>();
  if (casillas <= 0 || reparto.fracciones.size === 0) return out;

  const crudos = [...reparto.fracciones.entries()].map(([n, f]) => ({ n, exacto: f * casillas }));
  let repartidas = 0;
  for (const c of crudos) {
    const entero = Math.floor(c.exacto);
    if (entero > 0) out.set(c.n, entero);
    repartidas += entero;
  }
  const restos = crudos
    .map((c) => ({ n: c.n, resto: c.exacto - Math.floor(c.exacto) }))
    .sort((a, b) => b.resto - a.resto || a.n - b.n);
  let i = 0;
  while (repartidas < casillas && restos.length > 0) {
    const r = restos[i % restos.length]!;
    out.set(r.n, (out.get(r.n) ?? 0) + 1);
    repartidas++;
    i++;
  }
  return out;
}

/** La orden de reparto, escrita como la leería él. Vacía si no hay reparto. */
export function frasesDelReparto(reparto: RepartoDeSeries, casillas: number): string {
  const pedidas = seriesPedidasPorCasilla(reparto, casillas);
  if (pedidas.size === 0) return "";
  const trozos = [...pedidas.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, cuantas]) => `**${cuantas}** con ${n} ${n === 1 ? "serie enganchada" : "series enganchadas"}`);
  return (
    `De las ${casillas} casillas: ${trozos.join(", ")}. ` +
    `Tú eliges cuáles, pero el reparto se cumple — no es una sugerencia. ` +
    `(${reparto.procedencia}.)`
  );
}

/** La salida que él escribe para esa pieza en esta celda. `null` = no la escribe. */
export function salidaSuyaDePieza(anclas: AnclasDeCelda, pieza: number): SalidaDePieza | null {
  return anclas.salidaPorPieza.find((s) => s.pieza === pieza) ?? null;
}

/* ========================================================================== */
/* ¿ES DE SU FAMILIA? — lo que se MARCA, no lo que se rechaza                 */
/* ========================================================================== */

/**
 * En qué se aparta una casilla de lo que él escribe en ESTA celda.
 *
 * ── ESTO NO RECHAZA NADA, Y ES A PROPÓSITO ─────────────────────────────────
 * Doctrina suya: *«pueden ser diferentes a lo que el entrenador prescribe
 * siempre, y cuando sea como la familia la idea es que empiece a haber
 * variedad»*, *«no hay que ser tan estrictos»*. Lo innegociable —volumen, fila,
 * piso de descanso, ley dura— vive en el verificador del generador. Aquí se
 * mide **la distancia a su familia**, que es información para que juzgue él
 * leyendo, no un veto.
 */
export interface VeredictoDeFamilia {
  /** Piezas que él NO escribe en esta celda. El `12x75` que pegó es esto. */
  piezasFuera: number[];
  /** Salidas que no coinciden con SU tabla para esa pieza. */
  salidasFuera: Array<{ pieza: number; escrita: number; suya: number; cuota: number }>;
  /** Piezas sin salida escrita, habiendo tabla para ellas. */
  piezasSinSalida: number[];
  /**
   * El descanso está donde él no lo pone. Frases en su idioma, ya redactadas.
   * Vacío = cada descanso en su sitio.
   */
  descansoFueraDeSitio: string[];
  /** Cuántas piezas distintas tiene la casilla (su media en Z6 es 1,88). */
  piezas: number;
  /** Cuántos bloques encadena (su media en Z6 es 1,38). */
  bloques: number;
  /** true si la casilla es UN bloque de UNA pieza sin salida: la casilla plana. */
  plana: boolean;
}

/**
 * Contrasta una forma ya leída contra las anclas de su celda.
 *
 * Con anclas vacías devuelve un veredicto sin hallazgos —no se puede acusar a
 * una casilla de salirse de un vocabulario que no existe— y quien llama tiene
 * que saber que ahí no se ha comprobado nada. Por eso `AnclasDeCelda.leidos`
 * viaja siempre al lado.
 */
export function veredictoDeFamilia(forma: FormaLeida, anclas: AnclasDeCelda): VeredictoDeFamilia {
  const piezasFuera =
    anclas.vocabulario.length === 0
      ? []
      : forma.piezas.filter((p) => !anclas.vocabulario.some((v) => v.pieza === p));

  const salidasFuera: VeredictoDeFamilia["salidasFuera"] = [];
  const vistas = new Set<string>();
  for (const { pieza, salida } of forma.paresPiezaSalida) {
    const suya = salidaSuyaDePieza(anclas, pieza);
    if (!suya || suya.salida === salida) continue;
    const clave = `${pieza}:${salida}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    salidasFuera.push({ pieza, escrita: salida, suya: suya.salida, cuota: suya.cuota });
  }

  const conSalida = new Set(forma.paresPiezaSalida.map((p) => p.pieza));
  const piezasSinSalida =
    anclas.salidaPorPieza.length === 0
      ? []
      : forma.piezas.filter((p) => !conSalida.has(p) && salidaSuyaDePieza(anclas, p) !== null);

  // ── DÓNDE VA CADA DESCANSO. Su orden, tal cual ───────────────────────────
  const descansoFueraDeSitio: string[] = [];
  if (anclas.descansoEntreBloques === "distancia") {
    if (forma.recuperacionesEnTiempo.length > 0) {
      descansoFueraDeSitio.push(
        `la recuperación entre bloques va en tiempo (${forma.recuperacionesEnTiempo
          .map((r) => `r=${notacionDeTiempo(r)}`)
          .join(", ")}) y tú la escribes en metros (R=…Z1)`,
      );
    }
    if (forma.bloques > 1 && forma.recuperacionesEnDistancia.length === 0) {
      descansoFueraDeSitio.push(
        `encadena ${forma.bloques} bloques y no escribe ninguna recuperación entre ellos`,
      );
    }
  }
  if (anclas.conSalida !== null && anclas.conSalida >= 0.5 && forma.salidas.length === 0) {
    descansoFueraDeSitio.push(
      `dentro de la serie no hay salida (c/…): tú mandas ahí con el ciclo en tiempo`,
    );
  }

  return {
    piezasFuera,
    salidasFuera,
    piezasSinSalida,
    descansoFueraDeSitio,
    piezas: forma.piezas.length,
    bloques: forma.bloques,
    plana: forma.bloques === 1 && forma.piezas.length <= 1 && forma.salidas.length === 0,
  };
}

/* ========================================================================== */
/* Las anclas, escritas para el modelo                                         */
/* ========================================================================== */

/** `4x50` · `6x8'` — una pieza en su unidad. */
function piezaEnTexto(valor: number, unidad: "m" | "s"): string {
  return unidad === "s" ? notacionDeTiempo(valor) : String(valor);
}

/**
 * LAS ANCLAS, EN EL IDIOMA DEL PROMPT.
 *
 * Se escriben como HECHOS CONTADOS («en esta celda escribes…, 10 de 10 veces»),
 * no como órdenes. La diferencia importa: una orden inventada por mí el modelo
 * la obedece igual de bien que una suya, y entonces ya no se sabe de quién es
 * la casilla. Un hecho contado se puede comprobar contra el catálogo.
 *
 * Devuelve cadena vacía cuando no hay anclas — y el generador tiene que
 * decirlo, no seguir como si las hubiera.
 */
export function anclasParaElPrompt(anclas: AnclasDeCelda, zone: string): string {
  if (anclas.leidos === 0) return "";
  const u = anclas.unidad;
  const l: string[] = [];

  l.push(`## Cómo escribe ÉL en esta celda (contado sobre sus ${anclas.leidos} peldaños)`);

  if (anclas.vocabulario.length > 0) {
    l.push(
      `- Las piezas que usa aquí: ${anclas.vocabulario.map((v) => piezaEnTexto(v.pieza, u)).join(" · ")}. ` +
        `**No metas otras.** Si una pieza distinta te resolviera la casilla, es señal de que la casilla es de otra fila.`,
    );
  }

  if (anclas.salidaPorPieza.length > 0) {
    l.push(
      `- **LA SALIDA DE CADA PIEZA NO SE DECIDE: ES SUYA Y ESTÁ CONTADA.** ` +
        anclas.salidaPorPieza
          .map(
            (s) =>
              `${piezaEnTexto(s.pieza, u)} → C/${notacionDeTiempo(s.salida)} ` +
              `(${Math.round(s.cuota * 100)}% de sus ${s.apariciones} apariciones)`,
          )
          .join(" · ") +
        `. Úsalas TAL CUAL. Cambiar una salida no es variedad: es escribir otra celda.`,
    );
  }

  if (anclas.recuperaciones.length > 0) {
    l.push(
      `- Entre bloques recupera con: ${anclas.recuperaciones
        .map(
          (r) =>
            (r.unidad === "m" ? `R=${r.cantidad}Z1` : `r=${notacionDeTiempo(r.cantidad)}`) + ` (${r.veces}×)`,
        )
        .join(" · ")}.`,
    );
  }
  if (anclas.descansoEntreBloques === "distancia") {
    l.push(
      `- **Cada descanso en su sitio**: dentro de la serie manda el CICLO y va en TIEMPO (\`C/30"\`); ` +
        `entre bloques va una recuperación NADADA y va en METROS (\`R=200Z1\`). Sin excepción.`,
    );
  }

  if (anclas.mediaPiezas !== null && anclas.mediaBloques !== null) {
    l.push(
      `- Sus peldaños de esta celda tienen **${anclas.mediaPiezas.toFixed(2)} piezas distintas de media** ` +
        `(${Math.round((anclas.conMasDeUnaPieza ?? 0) * 100)}% llevan más de una) y ` +
        `**${anclas.mediaBloques.toFixed(2)} bloques encadenados**. ` +
        `Una casilla de una sola pieza repetida N veces casi nunca es suya.`,
    );
  }

  l.push("");
  l.push(`## Sus peldaños de esta celda, medidos (COPIA SU GRAMÁTICA, no su forma)`);
  l.push(
    `Cada uno con lo que mide: volumen en ${zone} y en cuántos trozos efectivos queda repartido ` +
      `(la coordenada de fila). Fíjate en que dos peldaños con el MISMO reparto pueden tener formas muy ` +
      `distintas — ahí está la variedad que se busca.`,
  );
  for (const f of anclas.formas) {
    l.push(
      `- \`${f.texto}\` → ${f.volumen}${u === "m" ? " m" : " s"}, reparto ${f.continuidad.toFixed(4)}, ` +
        `${f.bloques} bloque${f.bloques === 1 ? "" : "s"}, ` +
        `${f.piezas.length} pieza${f.piezas.length === 1 ? "" : "s"}`,
    );
  }
  return l.join("\n");
}
