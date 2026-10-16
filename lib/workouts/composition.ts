/**
 * COMPOSICIONES: leer una serie que no es "N piezas iguales".
 *
 * Quién lo llama: el piso de descanso (`piso-descanso.ts`, que usa la rejilla
 * derivada) y la verificación de columnas de los generadores del catálogo
 * (`verificar-columna.ts`). Hasta el 15-oct esto también CONSTRUÍA casillas
 * compuestas para la matriz aritmética (`buildComposition`,
 * `compositionTemplate`, `formatComposition`); se retiraron con ella. Queda
 * la lectura, y la firma de una forma (`firmaDeForma`), que es la clave del
 * veto de «Descartar» en la rejilla derivada (`lib/library/vetos-de-forma.ts`).
 *
 * ── Por qué hace falta ──────────────────────────────────────────────────────
 * Una casilla de una sola forma (`14x100`, `4x350`) no puede representar lo
 * que el entrenador escribe de verdad. Metiendo dos entrenos suyos como
 * semilla, el 2026-08-14:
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
 * la zona, con su volumen y su continuidad.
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
function tramosDeComposicion(parts: readonly CompositionPart[]): number[] {
  const out: number[] = [];
  for (const p of parts) {
    for (let i = 0; i < p.reps; i++) out.push(p.piece);
  }
  return out;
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

/* ========================================================================== */
/* LA FIRMA DE UNA FORMA — la clave del veto de una forma                       */
/* ========================================================================== */

/** Cuántas recuperaciones lleva, expandiendo los `repeat` (`3x(… R=200Z1)` son tres). */
function contarRecuperaciones(steps: readonly Step[], veces = 1): number {
  let n = 0;
  for (const s of steps) {
    if (s.type === "rest" && ((s.distance_m ?? 0) > 0 || (s.duration_s ?? 0) > 0)) n += veces;
    if (s.children) n += contarRecuperaciones(s.children, veces * (s.type === "repeat" ? (s.reps ?? 1) : 1));
  }
  return n;
}

/**
 * FIRMA DE FORMA de una sesión ya leída: `volumen|reps x pieza + …|b{series}|r{recuperaciones}`
 * en la zona. Es la clave de `rejected_cell_shapes` (migración
 * `20260824145441_formas_vetadas.sql`): «Descartar» una derivada veta su FORMA
 * en ese nivel, no su texto.
 *
 * Restaurada el 16-oct del `firmaDeForma` que vivía en el generador IA de
 * casillas (retirado el 15-oct con la matriz aritmética), con la MISMA
 * semántica: lleva la estructura (cuántas series enganchadas —cada trozo de
 * primer nivel que no es descanso cuenta aparte, su regla— y cuántas
 * recuperaciones) pero NO el tamaño del descanso ni la salida, para que mover
 * el recupero no fabrique una forma «nueva» que esquive el veto. Un cambio: la
 * pieza se mide en la unidad de la sesión (`unidad`), así que también firma
 * las de tiempo de bici y carrera; la vieja leía siempre metros y en tiempo
 * devolvía `null`. La sesión la lee quien llama (`leerSesion`), y aquí no se
 * vuelve a parsear.
 *
 * `null` = no se puede firmar (no hay piezas en la zona): eso no se veta.
 */
export function firmaDeForma(
  structure: WorkoutStructure | null | undefined,
  zone: string,
  unidad: UnidadDePieza,
): string | null {
  const comp = readComposition(structure, zone, unidad);
  if (!comp || !structure) return null;
  const series = Math.max(1, structure.steps.filter((s) => s.type !== "rest").length);
  return `${comp.volume}|${comp.parts.map((p) => `${p.reps}x${p.piece}`).join("+")}|b${series}|r${contarRecuperaciones(structure.steps)}`;
}
