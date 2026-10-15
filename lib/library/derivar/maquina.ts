/**
 * LOS PELDAÑOS DE MÁQUINA DE UNA CELDA — la marca y qué se puede hacer con
 * cada uno (P7 de `docs/specs/rejilla-derivada/propuesta.md`, §5). Puro, sin BD.
 *
 * Qué hace:
 *  · `estadoDeMaquina(peldaño, celda)`: si lleva la marca «máquina»
 *    (`esDeMaquina`, version-lineage.ts, la única definición) y en cuál de los
 *    casos del §5 cae. La pantalla del nivel pinta la marca con esto.
 *  · `planearRehacer(ctx, celda, enUso)`: para los que tienen un peldaño SUYO
 *    más arriba en el mismo `variation_index`, el texto que saldría bajando con
 *    la cadena de los diez niveles (`planearDiezNiveles`, la misma que «generar
 *    para los diez») desde su peldaño suyo MÁS BAJO de arriba. Los que alguna
 *    sesión puesta referencia salen «en uso» y no se rehacen; los de las celdas
 *    sin nada suyo esperan (§5: «no se puede como está pedido»).
 *
 * Los casos del §5 (cifras del SELECT del 15-oct, 417 de máquina):
 *   rehacer (uno suyo más arriba, misma posición) ........ 151
 *   otro_suyo_en_el_nivel (solo suyos de otra posición) .. 152
 *   sin_nada_suyo (la celda no tiene nada suyo) .......... 112
 *   suyo_por_debajo (el suyo está debajo) ................   2
 * Solo el primero se rehace aquí; los demás se marcan y esperan.
 *
 * Quién lo llama: `lib/library/rehacer-maquina.ts` (vista previa y escritura)
 * y la pantalla del nivel (la marca).
 */

import { esDeMaquina, esDelEntrenador } from "@/lib/library/version-lineage";
import { normalizarTexto } from "@/lib/workouts/sesion-leida";
import type { Operador } from "@/lib/workouts/operadores";
import type { ContextoDeCelda } from "@/lib/library/derivar-nivel";
import type { CeldaDerivable, PeldanoDeCelda } from "./celda";
import { planearDiezNiveles, type Ocupacion } from "./diez-niveles";

export type CasoDeMaquina = "rehacer" | "otro_suyo_en_el_nivel" | "sin_nada_suyo" | "suyo_por_debajo" | "suyo_en_otra_columna";

export interface EstadoDeMaquina {
  /** La marca «máquina»: no lo escribió él. */
  maquina: boolean;
  /** Solo si es de máquina: qué se puede hacer con él (§5). */
  caso: CasoDeMaquina | null;
  /** En «rehacer»: su peldaño más bajo por encima, en la misma posición, desde el que se baja. */
  desde: { workout_id: number; nivel: number; variation_index: number } | null;
}

const suyoConTexto = (p: Pick<PeldanoDeCelda, "source" | "texto">) => esDelEntrenador(p.source) && p.texto.trim().length > 0;

/** La marca y el caso de un peldaño de la celda. */
export function estadoDeMaquina(
  p: Pick<PeldanoDeCelda, "workout_id" | "nivel" | "variation_index" | "source">,
  celda: CeldaDerivable,
): EstadoDeMaquina {
  if (!esDeMaquina(p.source)) return { maquina: false, caso: null, desde: null };
  const suyos = celda.peldanos.filter(suyoConTexto);
  const arriba = suyos
    .filter((s) => s.variation_index === p.variation_index && s.nivel > p.nivel)
    .sort((a, b) => a.nivel - b.nivel)[0];
  if (arriba) {
    return {
      maquina: true,
      caso: "rehacer",
      desde: { workout_id: arriba.workout_id, nivel: arriba.nivel, variation_index: arriba.variation_index },
    };
  }
  const caso: CasoDeMaquina = suyos.some((s) => s.nivel === p.nivel)
    ? "otro_suyo_en_el_nivel"
    : suyos.length === 0
      ? "sin_nada_suyo"
      : suyos.some((s) => s.variation_index === p.variation_index && s.nivel < p.nivel)
        ? "suyo_por_debajo"
        : "suyo_en_otra_columna";
  return { maquina: true, caso, desde: null };
}

/** Qué pasa con un peldaño de máquina al rehacer. */
export type EstadoAlRehacer =
  /** Se reescribe en su sitio con `despues`. */
  | "rehacer"
  /** Alguna sesión puesta lo referencia: no se toca. */
  | "en_uso"
  /** Con candado (él o su nivel): no se toca. */
  | "bloqueado"
  /** La cadena no llega con ninguna derivada válida. */
  | "sin_derivada"
  /** Lo que saldría es lo que ya hay. */
  | "igual";

export interface PeldanoARehacer {
  workout_id: number;
  nivel: number;
  variation_index: number;
  antes: string;
  despues: string | null;
  operador: Operador | null;
  /** Volumen al que apuntaba la cadena en ese nivel, y el que sale. */
  objetivo: number | null;
  volumen: number | null;
  desde: { workout_id: number; nivel: number };
  estado: EstadoAlRehacer;
}

export interface PlanDeRehacer {
  rehacer: PeldanoARehacer[];
  /** Los de máquina que no tienen un suyo encima en su posición: se marcan y esperan. */
  esperan: Array<{ workout_id: number; nivel: number; variation_index: number; texto: string; caso: CasoDeMaquina }>;
}

/**
 * El plan de rehacer los de máquina de una celda. `enUso` = los `workout_id`
 * que alguna `workout_assignments` referencia; `bloqueados` = niveles con
 * `level_locked`.
 */
type PeldanoConCandado = PeldanoDeCelda & { peldano_locked?: boolean };

export function planearRehacer(
  ctx: ContextoDeCelda,
  celda: Omit<CeldaDerivable, "peldanos"> & { peldanos: PeldanoConCandado[] },
  enUso: ReadonlySet<number>,
  nivelesBloqueados: ReadonlySet<number> = new Set(),
): PlanDeRehacer {
  const rehacer: PeldanoARehacer[] = [];
  const esperan: PlanDeRehacer["esperan"] = [];
  const porSemilla = new Map<number, PeldanoConCandado[]>();
  for (const p of celda.peldanos) {
    const e = estadoDeMaquina(p, celda);
    if (!e.maquina) continue;
    if (e.caso !== "rehacer" || !e.desde) {
      esperan.push({ workout_id: p.workout_id, nivel: p.nivel, variation_index: p.variation_index, texto: p.texto, caso: e.caso! });
      continue;
    }
    if (!porSemilla.has(e.desde.workout_id)) porSemilla.set(e.desde.workout_id, []);
    porSemilla.get(e.desde.workout_id)!.push(p);
  }

  for (const [semillaId, objetivos] of porSemilla) {
    const semilla = celda.peldanos.find((p) => p.workout_id === semillaId)!;
    const ocupacion: Ocupacion = (nivel) => {
      const p = celda.peldanos.find((x) => x.nivel === nivel && x.variation_index === semilla.variation_index) ?? null;
      return {
        ocupante: p ? { workout_id: p.workout_id, texto: p.texto, source: p.source, peldano_locked: p.peldano_locked } : null,
        nivelBloqueado: nivelesBloqueados.has(nivel),
      };
    };
    const plan = planearDiezNiveles(
      ctx,
      { nivel: semilla.nivel, variation_index: semilla.variation_index, texto: semilla.texto, workout_id: semilla.workout_id },
      ocupacion,
      { sobreMaquina: "sustituir" },
    );
    for (const p of objetivos) {
      const n = plan.find((x) => x.nivel === p.nivel)!;
      const estado: EstadoAlRehacer = enUso.has(p.workout_id)
        ? "en_uso"
        : n.accion === "bloqueado"
          ? "bloqueado"
          : !n.texto || n.accion === "sin_derivada"
            ? "sin_derivada"
            : normalizarTexto(n.texto) === normalizarTexto(p.texto)
              ? "igual"
              : "rehacer";
      rehacer.push({
        workout_id: p.workout_id,
        nivel: p.nivel,
        variation_index: p.variation_index,
        antes: p.texto,
        despues: n.texto,
        operador: n.operador,
        objetivo: n.objetivo,
        volumen: n.volumen,
        desde: { workout_id: semilla.workout_id, nivel: semilla.nivel },
        estado,
      });
    }
  }
  rehacer.sort((a, b) => a.variation_index - b.variation_index || b.nivel - a.nivel);
  esperan.sort((a, b) => a.nivel - b.nivel || a.variation_index - b.variation_index);
  return { rehacer, esperan };
}
