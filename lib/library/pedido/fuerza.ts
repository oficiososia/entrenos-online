/**
 * fuerza.ts — la SESIÓN DE FUERZA de «Pide un entreno», que sale del CÓDIGO y
 * no de la IA. PURA y apta para el navegador. Un concepto, un sitio: aquí no
 * se escribe ninguna dosis; se llama a lo que ya decide la sesión de gimnasio
 * del plan.
 *
 *   · Sin plantilla («gimnasio», «fuerza»): `buildStrengthSessionPlan`
 *     (lib/strength/session-plan.ts) con la FASE DE FUERZA del bloque y el
 *     PELDAÑO de la semana, el que da `strengthStepForWeek`
 *     (lib/periodization/strength-volume.ts): la posición de la semana en el
 *     bloque y, en la DESCARGA, el primer peldaño (decisión del entrenador,
 *     19-oct-2026; en mantenimiento no se baja). Es la misma cuenta que
 *     `assignStrengthSessions` y que al pegar una semana.
 *   · Con plantilla por nombre («core», «autocargas», «potencia», «gomas»):
 *     `buildComplementarySession` (lib/strength/plantillas-complementarias.ts),
 *     tal cual; no dependen de fase ni de peldaño.
 *
 * LA CARGA SIGUE EN %1RM («~80% 1RM»), como en el plan: NO existe 1RM medido
 * por atleta en ninguna parte, así que no se dan kilos (pendiente en
 * docs/PENDIENTES.md). Sin bloque (el pedido no viene de un hueco de un plan),
 * lo más conservador del motor: adaptación anatómica y primer peldaño
 * (`sinBloque`), como cuando `training_phases` no responde.
 *
 * Quién lo llama: `pedir.ts` (`proponerFuerza`), que lo sirve a la acción
 * `proponerFuerza` de `app/(app)/library/pedido-actions.ts`.
 */

import { strengthStepForWeek } from "@/lib/periodization/strength-volume";
import { buildComplementarySession } from "@/lib/strength/plantillas-complementarias";
import { buildStrengthSessionPlan, formatStrengthItem, strengthPhaseLabel } from "@/lib/strength/session-plan";
import type { StrengthPhase } from "@/lib/strength/catalog";
import type { PedidoDeFuerza } from "./leer-pedido";

/** El bloque en el que cae la sesión, en lo que la fuerza necesita. */
export interface BloqueDeFuerza {
  /** Fase de fuerza del mesociclo (`strengthPhaseForMotorPhase`). */
  fase: StrengthPhase;
  /** Semana del bloque, 1-based (la posición de la semana). */
  semana: number;
  /** ¿Semana de descarga? */
  descarga: boolean;
}

/** Sin bloque: lo más conservador del motor (adaptación anatómica, primer peldaño). */
export const BLOQUE_DE_FUERZA_POR_DEFECTO: BloqueDeFuerza = { fase: "aa", semana: 1, descarga: false };

export interface PropuestaDeFuerza {
  /** Una plantilla complementaria por nombre, o la sesión de la fase. */
  tipo: "plantilla" | "sesion";
  /** «Fuerza máxima · semana 2 · peldaño 2», «Core», … */
  etiqueta: string;
  /** Lo que va en `custom_description`: `4 x 6 (12) ~75% 1RM. R:25"/3m00`. */
  titulo: string;
  /** `Trabajo en circuito: Cargada, Press de banca, …` */
  descripcion: string;
  /** Una línea por ejercicio, con su dosis (`formatStrengthItem`). */
  lineas: string[];
  /** Solo las plantillas traen la duración de su TrainingPeaks. */
  duracionS: number | null;
  /** `true` si no había bloque y se usó el de por defecto. */
  sinBloque: boolean;
}

/** La sesión de fuerza que pide el pedido, calculada con el motor del plan. */
export function propuestaDeFuerza(fuerza: PedidoDeFuerza, bloque: BloqueDeFuerza | null): PropuestaDeFuerza {
  const sinBloque = bloque == null;
  const b = bloque ?? BLOQUE_DE_FUERZA_POR_DEFECTO;

  if (fuerza.plantilla) {
    const p = buildComplementarySession(fuerza.plantilla);
    return {
      tipo: "plantilla",
      etiqueta: p.title,
      titulo: p.title,
      descripcion: p.description,
      lineas: p.items.map(formatStrengthItem),
      duracionS: p.durationS,
      sinBloque,
    };
  }

  const semanaIdx = Math.max(0, Math.floor(b.semana) - 1);
  const peldano = strengthStepForWeek(semanaIdx, { deload: b.descarga, mantenimiento: b.fase === "mantenimiento" });
  const plan = buildStrengthSessionPlan(b.fase, { stepIndex: peldano, rotationWeek: semanaIdx, sessionIndexInWeek: 0 });
  return {
    tipo: "sesion",
    etiqueta: `${strengthPhaseLabel(b.fase)} · semana ${b.semana}${b.descarga ? " (descarga)" : ""} · peldaño ${plan.stepIndex + 1}`,
    titulo: plan.title,
    descripcion: plan.description,
    lineas: plan.items.map(formatStrengthItem),
    duracionS: null,
    sinBloque,
  };
}
