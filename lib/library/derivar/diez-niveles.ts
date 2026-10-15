/**
 * EL PLAN DE «GENERAR PARA LOS DIEZ» — puro, sin base.
 *
 * Qué hace: desde un peldaño suyo en el nivel k, encadena la −vol de cada nivel
 * hacia abajo (k−1 … 1) y la +vol hacia arriba (k+1 … 10), con el MISMO motor
 * que pinta la rejilla (`derivarPeldano`), y dice qué haría en cada nivel con
 * el sitio de ese peldaño (su `variation_index`). Diseño:
 * `docs/specs/rejilla-derivada/propuesta.md` §6 y §7 P8; sustituye, para este
 * camino, el núcleo de `propagateFamily` (`resolveWithRule`, que escalaba la
 * estructura y dejaba la notación en BLANCO): aquí siempre hay notación, la
 * suya cambiada en números, y no hace falta `scaling_rule`.
 *
 * Las reglas de cada sitio (su respuesta del 15-oct, §8.4):
 *  · un peldaño SUYO (`esPeldanoDelEntrenador`) se respeta, y la cadena sigue
 *    desde el suyo — su escalera manda sobre la derivada;
 *  · un candado (nivel o peldaño) se respeta;
 *  · un sitio vacío se escribe; uno con una derivada nuestra
 *    (`machine_composed`) se rehace;
 *  · uno con un peldaño de máquina de antes (`machine_generated`, `unknown`)
 *    NO se pisa: él pidió que lo de máquina se ARCHIVE al sustituirlo, y la
 *    tabla `workouts` no tiene archivo (ni `deleted_at` ni `is_archived`,
 *    buscado el 15-oct). Se devuelve como «ocupado» con el ocupante, para que
 *    quien llame lo enseñe; sustituirlo es otra decisión (una migración suya).
 *
 * Quién lo llama: `lib/library/generar-diez-niveles.ts` (escribe) y sus tests.
 */

import { esPeldanoDelEntrenador } from "@/lib/library/version-lineage";
import { OPERADORES, type Operador } from "@/lib/workouts/operadores";
import { derivarPeldano, dondeLoEscribe, type ContextoDeCelda } from "@/lib/library/derivar-nivel";

export type AccionDeNivel =
  /** El nivel donde él lo escribió. */
  | "semilla"
  /** Sitio vacío: se escribe la derivada. */
  | "escribir"
  /** Había una derivada nuestra (`machine_composed`): se rehace. */
  | "regenerar"
  /** Hay un peldaño suyo: se respeta y la cadena sigue desde el suyo. */
  | "suyo"
  /** Nivel o peldaño con candado. */
  | "bloqueado"
  /** Un peldaño de máquina de antes, o sin notación: no se pisa (§8.4, sin archivo). */
  | "ocupado_maquina"
  /** Ninguna derivada sobrevive a los rechazos: la cadena se corta aquí. */
  | "sin_derivada";

export interface Ocupante {
  workout_id: number;
  texto: string;
  source: string | null;
  peldano_locked?: boolean;
}

export interface NivelPlaneado {
  nivel: number;
  accion: AccionDeNivel;
  /** Lo que habría en ese sitio: la derivada, o el suyo. `null` si se cortó. */
  texto: string | null;
  operador: Operador | null;
  coincide_con: { nivel: number; variation_index: number } | null;
  ocupante: Ocupante | null;
}

export interface SemillaDiezNiveles {
  nivel: number;
  variation_index: number;
  texto: string;
  workout_id: number | null;
}

/** Qué hay en el sitio (nivel, `variation_index` de la semilla). */
export type Ocupacion = (nivel: number) => { ocupante: Ocupante | null; nivelBloqueado: boolean };

/**
 * El plan de los diez niveles. `ocupacion` dice qué hay en cada sitio; el
 * contexto trae la celda (su columna, su tabla de salidas, su oráculo).
 */
export function planearDiezNiveles(
  ctx: ContextoDeCelda,
  semilla: SemillaDiezNiveles,
  ocupacion: Ocupacion,
): NivelPlaneado[] {
  const plan = new Map<number, NivelPlaneado>();
  plan.set(semilla.nivel, {
    nivel: semilla.nivel,
    accion: "semilla",
    texto: semilla.texto,
    operador: null,
    coincide_con: null,
    ocupante: null,
  });

  for (const sentido of [-1, 1] as const) {
    let previo = semilla.texto;
    let roto = false;
    for (let j = semilla.nivel + sentido; j >= 1 && j <= 10; j += sentido) {
      const { ocupante, nivelBloqueado } = ocupacion(j);
      // SUYO = lo que respeta la bajada (`esPeldanoDelEntrenador`) menos
      // `unknown`: su respuesta del 15-oct (§8.4) pone `unknown` con lo de
      // máquina. No cambia lo que se escribe —ni uno ni otro se pisan—, sí desde
      // dónde sigue la cadena.
      const suyo =
        ocupante !== null &&
        ocupante.source !== "unknown" &&
        esPeldanoDelEntrenador({ description: ocupante.texto, source: ocupante.source });
      if (ocupante && suyo) {
        plan.set(j, { nivel: j, accion: "suyo", texto: ocupante.texto, operador: null, coincide_con: null, ocupante });
        previo = ocupante.texto;
        roto = false;
        continue;
      }
      // SU MESETA: si en esta columna él dejó el peldaño IGUAL entre estos dos
      // niveles (el 37 % de sus pasos), la cadena también. Solo con su historia
      // de ESTE `variation_index`; un peldaño nuevo no tiene mesetas que copiar.
      const suPaso = ctx.medida.transiciones.find(
        (t) => t.variation_index === semilla.variation_index && t.nivel === Math.max(j, j - sentido),
      )?.explicacion;
      const meseta = suPaso?.tipo === "igual";
      // Y si en ese paso él bajó por DENSIDAD (abrir la salida, más
      // recuperación), la cadena también: es «la que él usó para bajar ESTE
      // peldaño» (§2.2, criterio (1)). Sin historia, siempre la −vol / +vol.
      const porDensidad = suPaso?.tipo === "operador" && OPERADORES[suPaso.operador].eje === "densidad";
      const columna = porDensidad
        ? sentido < 0
          ? "menos_dens"
          : "mas_dens"
        : sentido < 0
          ? "menos_vol"
          : "mas_vol";
      const d = roto
        ? undefined
        : meseta
          ? {
              texto: previo,
              operador: null,
              coincide_con: dondeLoEscribe(ctx, previo, j, semilla.variation_index),
            }
          : derivarPeldano(ctx, {
              texto: previo,
              nivel: j - sentido,
              variation_index: semilla.variation_index,
              workout_id: semilla.workout_id,
            })[columna][0];
      if (!d) {
        roto = true;
        plan.set(j, { nivel: j, accion: "sin_derivada", texto: null, operador: null, coincide_con: null, ocupante });
        continue;
      }
      const accion: AccionDeNivel =
        nivelBloqueado || ocupante?.peldano_locked
          ? "bloqueado"
          : !ocupante
            ? "escribir"
            : ocupante.source === "machine_composed"
              ? "regenerar"
              : "ocupado_maquina";
      plan.set(j, { nivel: j, accion, texto: d.texto, operador: d.operador, coincide_con: d.coincide_con, ocupante });
      previo = d.texto;
    }
  }
  return [...plan.values()].sort((a, b) => a.nivel - b.nivel);
}
