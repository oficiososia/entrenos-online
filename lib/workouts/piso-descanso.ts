/**
 * EL PISO DE DESCANSO DE UNA CELDA, aplicado a composiciones. Módulo HOJA.
 *
 * ── Por qué es un fichero propio y no parte del generador ───────────────────
 * Estos ayudantes nacieron dentro de `lib/ai/cell-matrix-generator.ts`, y ahí
 * solo los alcanzaban los arneses de eval: la RUTA VIVA de la matriz
 * (`lib/library/matriz-celda.ts` → server action → pantalla) no podía
 * importarlos sin arrastrar el SDK de IA, el RAG y el registro de coste.
 * Resultado medido (escéptico del flujo, 2026-08-15): el piso estaba
 * «calculado y comprobado dentro de un banco de pruebas» y la app seguía sin
 * ejecutarlo — el patrón exacto de la regla que existe y nadie aplica.
 *
 * Al vivir aquí —solo depende de `session-validity` (la tabla del piso y el
 * guardarraíl de la salida), del lector de composiciones y del parser— hay UNA
 * definición. Hoy lo llama la rejilla derivada (`lib/library/derivar-nivel.ts`,
 * su rechazo «recuperación bajo el piso»); el generador y la matriz donde nació
 * se retiraron el 15-oct.
 *
 * ── Las DOS notaciones del descanso, y por qué una estaba ciega ─────────────
 * Él escribe el descanso de dos maneras: recupero explícito (`r=8"`) y SALIDA
 * (`c/55"`, send-off). La salida NO es descanso: es tiempo de CICLO, y el
 * descanso real es lo que sobra tras nadar la pieza. `partesBajoPiso` solo ve
 * la primera; sin la segunda, un `10x100Z3 c/55"` pasaba con cero avisos y
 * descanso real NEGATIVO — medido por el escéptico, con el agravante de que el
 * prompt del generador autoriza expresamente escribir toda la matriz con `c/`.
 * `salidasBajoPiso` cierra esa mitad usando `checkSendOffRestFloor`, que ya
 * existía y avisaba por escrito de este error exacto.
 */

import {
  checkSendOffRestFloor,
  zoneRestFloorSeconds,
  type SendOffRestCheck,
} from "@/lib/ai/swim/session-validity";
import { readComposition, type Composition } from "@/lib/workouts/composition";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/**
 * Piso de descanso (s) de una celda del catálogo. **Única entrada** de todo el
 * catálogo a este parámetro: delega en `zoneRestFloorSeconds`
 * (`lib/ai/swim/session-validity.ts`), que es donde vive la tabla y donde el
 * entrenador la calibra.
 *
 * `null` = esa disciplina no tiene piso medido. El piso es de natación: el 5 s
 * genérico es el reloj de la piscina, y para bici/carrera no hay número
 * investigado. Devolver `null` (y saltarse la comprobación, diciéndolo) es lo
 * honesto; inventar un 5 s para bici sería exactamente lo que la nota de
 * `ZONE_REST_FLOOR_S` prohíbe.
 */
export function pisoDescansoDeCelda(discipline: DisciplineCode, zone: string): number | null {
  if (discipline !== "natacion") return null;
  return zoneRestFloorSeconds(zone);
}

/** Una parte cuyo recupero explícito cae por debajo del piso de su zona. */
export interface DescansoBajoPiso {
  /** 1-based, dentro de la composición. */
  parte: number;
  reps: number;
  piece: number;
  restSeconds: number;
}

/** Las partes de una composición cuyo recupero EXPLÍCITO queda por debajo de `piso`. */
export function partesBajoPiso(comp: Composition, piso: number): DescansoBajoPiso[] {
  const out: DescansoBajoPiso[] = [];
  comp.parts.forEach((p, i) => {
    if (p.restSeconds != null && p.restSeconds < piso) {
      out.push({ parte: i + 1, reps: p.reps, piece: p.piece, restSeconds: p.restSeconds });
    }
  });
  return out;
}

/** El resultado de pasar el piso por las SALIDAS (`c/…`) de una composición. */
export interface SalidasBajoPiso {
  /**
   * Partes con salida cuyo descanso REAL derivado queda por debajo del piso.
   * Cada una lleva el veredicto completo del guardarraíl, con su `reason` en
   * castellano listo para enseñar.
   */
  violaciones: Array<{
    parte: number;
    reps: number;
    piece: number;
    sendOffSeconds: number;
    check: SendOffRestCheck;
  }>;
  /**
   * true cuando la composición TIENE salidas pero no hay ritmo con el que
   * despejar el descanso. Un guardarraíl que no puede saberlo tiene que
   * DECIRLO, no aprobar: `checkSendOffRestFloor` devuelve `"unknown"` en ese
   * caso, y quien pinte avisos debe convertir este flag en uno visible —
   * callarlo es exactamente el «aprueba por defecto» que ese módulo prohíbe.
   */
  sinRitmo: boolean;
}

/**
 * Pasa el piso de la zona por las SALIDAS de una composición.
 *
 * `ritmoSegPor100` es el ritmo de la ZONA para el nivel de la celda, en
 * segundos por 100 m (`zonePaceSecondsPer100`, o el del atleta si se tiene).
 * Con `null` no se puede despejar el descanso: las salidas quedan SIN
 * comprobar y `sinRitmo` lo declara.
 */
export function salidasBajoPiso(
  comp: Composition,
  discipline: DisciplineCode,
  zone: string,
  ritmoSegPor100: number | null,
): SalidasBajoPiso {
  const out: SalidasBajoPiso = { violaciones: [], sinRitmo: false };
  if (pisoDescansoDeCelda(discipline, zone) === null) return out;

  comp.parts.forEach((p, i) => {
    if (p.sendOffSeconds == null || p.sendOffSeconds <= 0) return;
    const check = checkSendOffRestFloor({
      sendOffS: p.sendOffSeconds,
      repDistanceM: p.piece,
      zone,
      zonePaceSecondsPer100: ritmoSegPor100,
    });
    if (check.verdict === "below_floor") {
      out.violaciones.push({
        parte: i + 1,
        reps: p.reps,
        piece: p.piece,
        sendOffSeconds: p.sendOffSeconds,
        check,
      });
    } else if (check.verdict === "unknown") {
      out.sinRitmo = true;
    }
  });
  return out;
}

/** El piso de una zona, desmentido por los entrenos que el entrenador escribe de verdad. */
export interface PisoDesmentido {
  /** El piso vigente (el de `pisoDescansoDeCelda`). */
  piso: number;
  /** El recupero MÁS CORTO que él mismo escribe por debajo del piso. */
  menor: number;
  /** Cómo lo escribe, para poder citarlo: `18x50 r=8"`. */
  ejemplo: string;
  /** El texto suyo del que sale. */
  fuente: string;
}

/**
 * ¿Alguno de los textos DEL ENTRENADOR incumple el piso de esta zona?
 *
 * Medido: con el piso a 10 s, el modelo reescribió el `18x50Z4 r=8"` **del
 * propio entrenador** (workout 3578) como `r=10"`. Un invariante que corrige al
 * entrenador o está mal calibrado o no es un invariante. Cuando la referencia
 * suya de la celda cae por debajo del piso, el hallazgo deja de ser «la casilla
 * está mal» y pasa a ser «el parámetro está por encima de lo que él escribe» —
 * información, no error. `menor` impide que sea barra libre: se perdona hasta
 * donde llega SU práctica, no más abajo.
 */
export function pisoDesmentidoPorElEntrenador(
  textos: readonly string[],
  discipline: DisciplineCode,
  zone: string,
): PisoDesmentido | null {
  const piso = pisoDescansoDeCelda(discipline, zone);
  if (piso === null) return null;

  let mejor: PisoDesmentido | null = null;
  for (const texto of textos) {
    const parsed = parseWorkoutDescription(texto, discipline);
    if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) continue;
    const comp = readComposition(parsed.structure as WorkoutStructure, zone);
    if (!comp) continue;
    for (const p of partesBajoPiso(comp, piso)) {
      if (mejor === null || p.restSeconds < mejor.menor) {
        mejor = {
          piso,
          menor: p.restSeconds,
          ejemplo: `${p.reps}x${p.piece} r=${p.restSeconds}"`,
          fuente: texto,
        };
      }
    }
  }
  return mejor;
}
