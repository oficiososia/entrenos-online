/**
 * COMPOSICIONES: casillas de la matriz que no son "N piezas iguales".
 *
 * ── Por qué hace falta ──────────────────────────────────────────────────────
 * `lib/workouts/cell-matrix.ts` sabe construir casillas de una sola forma
 * (`14x100`, `4x350`). Sirve para una celda simple, pero **no puede
 * representar lo que el entrenador escribe de verdad**. Metiendo dos entrenos
 * suyos como semilla, el 2026-08-14:
 *
 *     9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"                (dos tamaños)
 *     2x200Z4 r=15" · 2x300Z4 r=20" · 2x400Z4 r=25"         (pirámide)
 *
 * ...salieron **las dos matrices IDÉNTICAS**, porque las dos miden 1800 m en Z4
 * y el esqueleto solo veía el total. Entraban distintos y salían iguales. Y
 * ninguna de las dos matrices contenía su propia semilla: el entreno no cabía
 * en la rejilla generada para él.
 *
 * No es un caso raro: medido sobre 2.974 filas de origen documentado, **la
 * transición compuesta es la categoría MÁS grande del catálogo (38,6%)**. La
 * forma más frecuente del entrenador es justo la que la casilla no sabía decir.
 *
 * ── El modelo ───────────────────────────────────────────────────────────────
 * Una composición es una lista ordenada de PARTES, cada una `reps × pieza` en
 * la zona. De la semilla se extrae una PLANTILLA con dos vectores adimensionales:
 *
 *   · `shares`      — qué fracción del volumen aporta cada parte.
 *   · `pieceRatios` — el tamaño de pieza de cada parte relativo a la MÁS LARGA.
 *
 * Ambos son invariantes de la forma, no del tamaño: la pirámide `2x200+2x300+
 * 2x400` tiene ratios [0,50 · 0,75 · 1,00] y sigue teniéndolos a 1800 m o a
 * 2250 m. Eso es lo que permite mover los dos ejes sin perder la identidad del
 * entreno:
 *
 *   · EJE VOLUMEN     — mismos ratios, más metros.
 *   · EJE CONTINUIDAD — las piezas crecen todas a la vez (por sus ratios)
 *                       manteniendo el volumen: la rampa se ABRE y el trabajo
 *                       queda repartido en menos trozos.
 *
 * ── La coordenada de FILA (cambiada el 2026-08-15) ──────────────────────────
 * Era «pieza más larga / volumen». Sobre las composiciones esa medida NO
 * separa: `3x100 + 12x25` y `6x100` son 600 m con un trozo máximo de 100, o
 * sea la MISMA fila, aunque el primero sea el extremo fraccionado de su
 * escalera y el segundo el continuo. Ahora es `1 / piezas efectivas`, que sí
 * ve el reparto y coincide con la anterior cuando las piezas son iguales. La
 * fórmula, la medición que la motivó y por qué `hardness.continuity` NO cambia
 * con ella están en `lib/workouts/hardness.ts` (`effectivePieces` /
 * `shapeContinuity`), que es el ÚNICO sitio donde se calcula: aquí solo se
 * llama. Había cuatro copias de la fórmula vieja repartidas por el repo y esa
 * es precisamente la avería que no se puede repetir.
 */

import { sameContinuity } from "@/lib/workouts/cell-matrix";
import { shapeContinuity } from "@/lib/workouts/hardness";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/**
 * En qué se mide la PIEZA de una composición. Es la unidad dominante de la
 * celda, la misma que devuelve `measureHardness(...).unit`.
 *
 * ── El agujero que esto tapa (medido 2026-08-16) ────────────────────────────
 * Este lector exigía `distance_m` en cada pieza, así que **el ciclismo entero
 * era ilegible**: la bici va por TIEMPO. Los bloques 21 y 22 de ciclismo·Z4 —
 * `16x1' PZ4 en llano. R':1'PZ1` … `15x2'`, diez peldaños suyos por bloque—
 * salían de la matriz con «ninguno de sus 10 peldaños deja leer las series por
 * distancia». No era falta de datos: `measureHardness` mide esos mismos
 * entrenos sin problema porque SÍ maneja la unidad `s`. Era falta de
 * construcción en este fichero.
 */
export type UnidadDePieza = "m" | "s";

/** Una sub-serie: `reps × piece` en la zona objetivo. */
export interface CompositionPart {
  reps: number;
  /** Metros o segundos, según la `UnidadDePieza` con la que se leyó. */
  piece: number;
  /** Recupero intra-serie leído de la semilla, si lo había (`r=15"`). */
  restSeconds?: number;
  /**
   * SALIDA de natación (`c/2'30"`). No es lo mismo que `restSeconds`: la salida
   * incluye el tiempo de nado, y el descanso real es la salida menos lo que
   * cuesta la pieza. Pero **es el mando con el que él apuesta el descanso en
   * natación**, así que sin leerla no se puede comprobar si una columna usa el
   * recupero como dial de escalado — que es una de las reglas que su doctrina
   * prohíbe y que nadie estaba verificando.
   */
  sendOffSeconds?: number;
}

export interface Composition {
  parts: CompositionPart[];
  volume: number;
  /**
   * La coordenada de FILA = `shapeContinuity` de sus trozos (1 / piezas
   * efectivas). Con piezas iguales vale 1/n, igual que la medida anterior.
   */
  continuity: number;
}

/**
 * Los trozos de una composición, uno por repetición: `3x100 + 2x50` son
 * [100,100,100,50,50]. Es lo que `shapeContinuity` mide, y expandirlo aquí
 * —en vez de reimplementar la suma de cuadrados— es lo que mantiene UNA sola
 * fórmula en el repo.
 */
export function tramosDeComposicion(parts: readonly CompositionPart[]): number[] {
  const out: number[] = [];
  for (const p of parts) {
    for (let i = 0; i < p.reps; i++) out.push(p.piece);
  }
  return out;
}

/**
 * La forma, sin el tamaño. `shares` y `pieceRatios` suman/normalizan de modo
 * que la misma plantilla vale para cualquier volumen.
 */
export interface CompositionTemplate {
  /** Fracción del volumen que aporta cada parte. Suma 1. */
  shares: number[];
  /** Pieza de cada parte relativa a la más larga. El máximo es 1. */
  pieceRatios: number[];
  /** Recuperos de la semilla, para que el generador imite su criterio. */
  restSeconds: Array<number | undefined>;
  /**
   * La semilla lleva las MISMAS repeticiones en todas sus partes. Es parte de
   * la forma, no una casualidad: su pirámide es `2x200 · 2x300 · 2x400`, con
   * dos en cada tramo. Sin esto, el generador devolvía `1x250 · 2x375 · 2x500`
   * y `4x75 · 6x125 · 5x150` — sumaban el volumen pedido pero ya no eran su
   * pirámide.
   */
  equalReps: boolean;
}

/**
 * Lee la composición de una estructura parseada: cada `repeat` de nivel
 * superior cuyo hijo trabaje en la zona es una parte, y un `interval` suelto en
 * zona es una parte de una repetición. Los `rest` entre partes (sus `R=100Z1`)
 * NO son partes: son la costura, y no cuentan para el volumen en zona.
 */
export function readComposition(
  structure: WorkoutStructure | null | undefined,
  zone: string,
  /**
   * La unidad de la CELDA. La pone quien llama porque es él quien la sabe, y
   * sale de un solo sitio en todo el repo: `measureHardness(...).unit`
   * (`dominantUnit` en `hardness.ts`). Reimplementar aquí la elección de unidad
   * sería la segunda copia de una regla que ya divergió una vez.
   *
   * El defecto es `"m"` A PROPÓSITO: los llamantes de fuera de la matriz
   * (`verificar-columna.ts`, `piso-descanso.ts`) leían metros y no se les cambia
   * el comportamiento de tapadillo. Lo que sí queda dicho: **`verificarColumna`
   * sigue ciega a las celdas de tiempo** — sus `piezas`/`descansos` salen vacíos
   * en bici. No es de este arreglo, pero tampoco es un detalle que se descubra
   * tarde.
   */
  unidad: UnidadDePieza = "m",
): Composition | null {
  if (!structure?.steps?.length) return null;
  const zoneUpper = zone.toUpperCase();
  const parts: CompositionPart[] = [];
  /** La dosis de la pieza en la unidad de la celda. 0 = no la tiene. */
  const dosis = (s: Step): number => (unidad === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0));

  /**
   * HERENCIA DE ZONA, y el límite honesto de este lector.
   *
   * Medido el 2026-08-14 sobre 350 entrenos suyos de natación medibles:
   *
   * | regla | leídos | volumen que cuadra con `measureHardness` |
   * |---|---|---|
   * | exigir zona en TODA pieza | 53% | — (138 entrenos perdidos, 46,8%) |
   * | heredar solo si NINGUNA declara zona | **100%** | **96,3%** |
   * | heredar en toda pieza sin zona | 100% | peor, y SOBRECUENTA |
   *
   * La tercera parece la más generosa y es la peligrosa: lee
   * `2x(4x50 c/2 Z8 + 400)` como 1.200 m de Z8 cuando son 400 — el `400`
   * suelto no es una repetición de Z8, es rodaje. `hardness.ts` sí lo
   * distingue, con `canInheritZone` y `collectMuteRecovery` (un tramo mucho
   * mayor que las piezas etiquetadas cae a recuperación).
   *
   * **No se reimplementa aquí a propósito.** Tener dos copias de una regla de
   * doctrina que divergen en silencio es el fallo más caro de este código. Se
   * usa la regla conservadora: los 13 entrenos que quedan (3,7%) leen MENOS
   * volumen del real, nunca más. Subcontar deja una casilla fuera de su
   * columna, que se ve; sobrecontar mete rodaje en la dosis de trabajo, que no
   * se ve. Cuando haga falta cerrar ese 3,7%, el camino es EXPONER el aplanado
   * de `hardness.ts` y consumirlo, no copiarlo.
   */
  const declaraZona = (steps: readonly Step[]): boolean =>
    steps.some(
      (s) =>
        (s.type !== "rest" && typeof s.target?.zone === "string") ||
        (s.children ? declaraZona(s.children) : false),
    );
  const hereda = !declaraZona(structure.steps);

  const enZona = (s: Step): boolean => {
    if (s.type === "rest") return false;
    const z = s.target?.zone;
    if (typeof z === "string") return z.toUpperCase() === zoneUpper;
    return hereda;
  };

  /**
   * Recorre un nodo acumulando el multiplicador de los `repeat` que lo
   * envuelven. `2x(1x75 c/5' + 4x25/5")` son DOS partes —2x75 y 8x25—, no una
   * ni ninguna: el anidamiento multiplica, no oculta.
   */
  const visitar = (steps: readonly Step[], factor: number): void => {
    for (const s of steps) {
      if (s.children && s.children.length > 0) {
        const reps = s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1;
        visitar(s.children, factor * reps);
        continue;
      }
      const amount = dosis(s);
      if (!enZona(s) || amount <= 0) continue;

      // El descanso de esta pieza es el `rest` que la sigue dentro de su mismo
      // grupo; se busca en el nivel donde está, no en el de arriba. El descanso
      // se mide SIEMPRE en segundos, vaya la pieza en metros o en segundos.
      const idx = steps.indexOf(s);
      const siguiente = steps[idx + 1];
      const restSeconds =
        siguiente?.type === "rest" && typeof siguiente.duration_s === "number"
          ? siguiente.duration_s
          : undefined;
      const sendOffSeconds = typeof s.send_off_s === "number" && s.send_off_s > 0 ? s.send_off_s : undefined;

      // Piezas idénticas y contiguas se funden en una sola parte: `2x(1x200)`
      // es `2x200`, no dos partes de una repetición.
      const ultima = parts[parts.length - 1];
      if (
        ultima &&
        ultima.piece === amount &&
        ultima.restSeconds === restSeconds &&
        ultima.sendOffSeconds === sendOffSeconds
      ) {
        ultima.reps += factor;
      } else {
        parts.push({ reps: factor, piece: amount, restSeconds, sendOffSeconds });
      }
    }
  };

  visitar(structure.steps, 1);

  if (parts.length === 0) return null;
  const volume = parts.reduce((s, p) => s + p.reps * p.piece, 0);
  if (volume <= 0) return null;
  return { parts, volume, continuity: shapeContinuity(tramosDeComposicion(parts)) };
}

/** Extrae la plantilla adimensional de una composición. */
export function compositionTemplate(comp: Composition): CompositionTemplate {
  const longest = Math.max(...comp.parts.map((p) => p.piece));
  return {
    shares: comp.parts.map((p) => (p.reps * p.piece) / comp.volume),
    pieceRatios: comp.parts.map((p) => p.piece / longest),
    restSeconds: comp.parts.map((p) => p.restSeconds),
    equalReps: comp.parts.length > 1 && new Set(comp.parts.map((p) => p.reps)).size === 1,
  };
}

export interface BuildCompositionOpts {
  quantum: number;
  minPiece: number;
  maxPiece?: number;
  /** Doctrina §2.2: menos de 30 repeticiones en TODO el entreno, no por parte. */
  maxTotalReps?: number;
  /**
   * Distancias de repetición PERMITIDAS, en la unidad de la celda (metros en
   * natación, segundos en bici). Cuando se pasa, toda pieza se ajusta a la más
   * cercana de esta lista en vez de a cualquier múltiplo del quantum.
   *
   * Existe porque un mínimo numérico no basta: con `minPiece: 50` el generador
   * soltó un `4x75Z4` en el tramo bajo de una pirámide, y **75 no es una
   * distancia que el entrenador escriba en Z4**. Medido sobre sus entrenos
   * reales de natación, su Z4 se construye sobre 50, 100 y 200 (y 300/400 de
   * forma puntual), mientras que el 75 lo usa en Z5, Z6, Z7 y Z8. El vocabulario
   * de distancias es POR ZONA, no un umbral global — así que se le pasa medido,
   * no adivinado.
   */
  allowedPieces?: readonly number[];
}

/** La distancia permitida más cercana a `v` (o `v` si no hay lista). */
function snapPiece(v: number, allowed: readonly number[] | undefined, quantum: number): number {
  if (!allowed || allowed.length === 0) return Math.round(v / quantum) * quantum;
  let best = allowed[0]!;
  let bestGap = Math.abs(v - best);
  for (const a of allowed) {
    const gap = Math.abs(v - a);
    if (gap < bestGap) {
      bestGap = gap;
      best = a;
    }
  }
  return best;
}

const DEFAULT_MAX_TOTAL_REPS = 29;

/**
 * Construye una composición con la FORMA de la plantilla, el volumen pedido y
 * la continuidad pedida.
 *
 * El volumen tiene que cuadrar EXACTO —es la invariante de la columna—, así que
 * las piezas se derivan de los ratios y luego se buscan las repeticiones que
 * suman justo. Con 2-4 partes y menos de 30 repeticiones el espacio es pequeño:
 * se recorren las k-1 primeras y la última se despeja, que es exacto y rápido.
 *
 * Devuelve `null` si esa combinación de forma, volumen y continuidad no existe
 * — y eso es una respuesta, no un fallo: la casilla se queda vacía y se dice,
 * en vez de rellenarse con algo que no es lo que se pidió.
 */
export function buildComposition(
  template: CompositionTemplate,
  volume: number,
  targetContinuity: number,
  opts: BuildCompositionOpts,
): Composition | null {
  const { quantum, minPiece } = opts;
  const maxPiece = opts.maxPiece ?? volume;
  const maxTotalReps = opts.maxTotalReps ?? DEFAULT_MAX_TOTAL_REPS;
  const k = template.pieceRatios.length;
  if (k === 0 || volume <= 0) return null;

  // La pieza más larga sale de la continuidad pedida. Pero fijarla a un único
  // valor deja el sistema sin solución con demasiada frecuencia: a 2250 m con
  // continuidad 0,25 las piezas salen [275, 400, 550] y `275a + 400b + 550c =
  // 2250` no tiene solución entera, así que la casilla se perdía por
  // aritmética, no por doctrina.
  //
  // ── Cómo se busca (reescrito el 2026-08-15) ─────────────────────────────
  // Antes se probaban DOS escalones de `quantum` a cada lado de una pieza larga
  // "ideal" `L = continuidad × volumen`. Con la coordenada de fila nueva ese
  // ideal ya no es ese —ver abajo— y, sobre todo, la ventana era el sitio
  // equivocado donde poner el criterio: lo que decide si una casilla vale es si
  // CAE EN SU FILA, no si su pieza larga quedó cerca de una estimación.
  //
  // Ahora se recorre TODA la pieza larga legal (de `minPiece` a `maxPiece`, en
  // pasos de `quantum` — como mucho unas decenas de candidatas) y se descarta
  // sin contemplaciones la que se sale de la banda de la fila, con la MISMA
  // tolerancia que usa el verificador (`CONTINUITY_MATCH_RATIO`, ±15%
  // relativo). Así:
  //   · desaparece un número mágico que decidía en silencio qué casillas
  //     existían;
  //   · `buildComposition` NO PUEDE devolver una casilla de otra fila. Antes
  //     podía, y esa es exactamente la avería que `verifyCompositionText`
  //     acababa de empezar a cazar aguas abajo: mejor no fabricarla.
  // `null` sigue siendo una respuesta legítima: esa forma, a ese volumen, en esa
  // fila, no existe. Se dice y la casilla se queda en blanco.
  //
  // Y POR QUÉ NO BASTABA MOVER EL CENTRO. Con la coordenada nueva —1/piezas
  // efectivas, ver `hardness.shapeContinuity`— la relación con la pieza larga
  // `L` sigue siendo cerrada mientras el reparto siga la plantilla: si cada
  // parte aporta `share_i` del volumen con piezas `ratio_i · L`, entonces
  //
  //     coordenada = Σ(share_i · ratio_i) · L / volumen = f · L / volumen
  //
  // o sea `L = continuidad · volumen / f`. Con UNA sola parte f=1 y eso es
  // exactamente el `L = c · V` de antes; con una rampa f < 1, y la pieza larga
  // tiene que ser MAYOR para llegar a la misma fila. Con la pirámide suya
  // (0,50 · 0,75 · 1,00) sale f = 0,806: un 24% de desplazamiento, más que la
  // ventana entera de ±2 escalones que había. Recorrerlo todo evita depender de
  // que ese cálculo sea exacto cuando el redondeo a piscina lo deforma.

  let mejor: CompositionPart[] | null = null;
  let mejorError = Infinity;

  const primera = Math.max(quantum, Math.ceil(minPiece / quantum) * quantum);
  const ultima = Math.floor(Math.min(maxPiece, volume) / quantum) * quantum;
  for (let longest = primera; longest <= ultima; longest += quantum) {
    const pieces = template.pieceRatios.map((r) =>
      Math.max(minPiece, Math.min(maxPiece, snapPiece(r * longest, opts.allowedPieces, quantum))),
    );
    // Si el redondeo ha aplastado la rampa a piezas todas iguales, esto ya no
    // es la forma de la semilla: es una serie simple disfrazada.
    if (k > 1 && new Set(pieces).size === 1 && new Set(template.pieceRatios).size > 1) continue;

    buscarReps(pieces);
  }

  if (!mejor) return null;
  const parts = mejor as CompositionPart[];
  const vol = parts.reduce((s, p) => s + p.reps * p.piece, 0);
  return { parts, volume: vol, continuity: shapeContinuity(tramosDeComposicion(parts)) };

  function buscarReps(pieces: number[]) {
  const repsIdeales = template.shares.map((s, i) => (s * volume) / pieces[i]!);

  /**
   * Penalización por alejarse de la fila pedida, EXACTA — y `null` si se sale
   * de la banda, que significa DESCARTAR.
   *
   * Antes se estimaba antes de conocer las repeticiones (`pieza larga /
   * volumen`), que con la coordenada nueva ya no basta: 1/piezas efectivas
   * depende también de cuántas repeticiones lleva cada parte. Se calcula aquí,
   * donde ya se sabe, y con la MISMA tolerancia que aplica el verificador — si
   * se generase con una vara y se juzgara con otra, la mitad de las casillas
   * nacerían ya rechazadas.
   */
  const penalDe = (reps: readonly number[]): number | null => {
    const partes = reps.map((r, i) => ({ reps: r, piece: pieces[i]! }));
    const real = shapeContinuity(tramosDeComposicion(partes));
    if (!sameContinuity(real, targetContinuity)) return null;
    return Math.abs(real - targetContinuity) / Math.max(targetContinuity, 1e-9);
  };

  const recorrer = (idx: number, acumulado: number, elegidas: number[]) => {
    if (idx === k - 1) {
      const resto = volume - acumulado;
      if (resto <= 0 || resto % pieces[k - 1]! !== 0) return;
      const ultima = resto / pieces[k - 1]!;
      if (ultima < 1) return;
      const reps = [...elegidas, ultima];
      const total = reps.reduce((a, b) => a + b, 0);
      if (total > maxTotalReps) return;
      // Error de FORMA: cuánto se desvía el reparto de volumen del de la
      // plantilla. Es lo que distingue conservar la pirámide de deshacerla.
      // Se le suma la penalización por continuidad de este juego de piezas.
      // Si la semilla lleva las mismas repeticiones en todas sus partes, eso
      // es forma y se penaliza romperlo. Penalización FUERTE (×0,5 por unidad
      // de dispersión) para que gane siempre sobre una mejora marginal del
      // reparto: entre `2x250·2x375·2x500` y `1x250·2x375·2x500` la primera es
      // su pirámide y la segunda no, aunque la segunda cuadre mejor el volumen.
      const penal = penalDe(reps);
      if (penal === null) return; // fuera de su fila: no es esta casilla
      const dispersión = template.equalReps ? Math.max(...reps) - Math.min(...reps) : 0;
      const error =
        reps.reduce(
          (acc, r, i) => acc + Math.abs((r * pieces[i]!) / volume - template.shares[i]!),
          0,
        ) +
        penal +
        dispersión * 0.5;
      if (error < mejorError) {
        mejorError = error;
        mejor = reps.map((r, i) => ({
          reps: r,
          piece: pieces[i]!,
          restSeconds: template.restSeconds[i],
        }));
      }
      return;
    }
    // Alrededor del reparto ideal, no desde 1: acota el espacio y mantiene la
    // forma cerca de la de la semilla.
    const centro = Math.max(1, Math.round(repsIdeales[idx]!));
    for (let r = Math.max(1, centro - 4); r <= centro + 4; r++) {
      const nuevo = acumulado + r * pieces[idx]!;
      if (nuevo >= volume) break;
      recorrer(idx + 1, nuevo, [...elegidas, r]);
    }
  };

  if (k === 1) {
    if (volume % pieces[0]! !== 0) return;
    const reps = volume / pieces[0]!;
    if (reps < 1 || reps > maxTotalReps) return;
    const penal = penalDe([reps]);
    if (penal !== null && penal < mejorError) {
      mejorError = penal;
      mejor = [{ reps, piece: pieces[0]!, restSeconds: template.restSeconds[0] }];
    }
    return;
  }
  recorrer(0, 0, []);
  }
}


/** Notación del entrenador para una composición: partes unidas por ` · `. */
export function formatComposition(
  comp: Composition,
  zone: string,
  setRecovery = "R=100Z1",
): string {
  return comp.parts
    .map((p) => `${p.reps}x${p.piece}${zone}${p.restSeconds ? ` r=${p.restSeconds}"` : ""}`)
    .join(` · ${setRecovery} · `);
}
