/**
 * plan-del-atleta.ts — Las reglas PROPIAS del plan de un atleta al cambiar
 * sus bloques desde el mapa de temporada, encima del plan de cambios común
 * (`planificarCambios`, cambios-de-bloques.ts). Puro: sin BD.
 *
 * Reglas del entrenador (14-oct-2026) y dónde se cumplen:
 *   · NUNCA pisa lo tocado a mano. Los entrenos (`workout_assignments`)
 *     cuelgan de las semanas, y las semanas se conservan al mover límites: los
 *     entrenos se quedan en su día, hechos o editados. Quitar una semana con
 *     entrenos ya es un bloqueo de `planificarCambios` (sus «huecos» son los
 *     entrenos). Lo nuevo aquí: quitar un BLOQUE que tiene algo fijado a mano
 *     fuera de su casilla (modo, limitador, «ajustado») también se bloquea —
 *     al quitarlo se perdería y «Deshacer» no lo devuelve;
 *   · si el plan VIENE DEL PLAN DE UN GRUPO (`group_plan_id`), se avisa y no se
 *     escribe sin que él lo confirme (`confirmarVinculo`). El vínculo NO se
 *     rompe: sus semanas siguen siendo las mismas y lo del grupo le sigue
 *     llegando por fecha; solo dejan de coincidir los bloques.
 *
 * Lo llaman `plan-del-atleta-escritura.ts` y `plan-del-atleta.test.ts`.
 */

import { formatShortDate } from "@/lib/periodization/utils";
import type { PlanDeCambios } from "./cambios-de-bloques";
import type { BloqueAMano, PlanDelAtletaEnElMapa, VinculoConElGrupo } from "./fuente-del-atleta";

export interface RevisionDelAtleta {
  frases: string[];
  bloqueos: string[];
  /** ¿Hace falta que confirme porque el plan viene del de un grupo? */
  confirmarVinculo: boolean;
}

function queTieneAMano(m: BloqueAMano): string {
  const partes: string[] = [];
  if (m.modo) partes.push(`su modo («${m.modo}»)`);
  if (m.limitador) partes.push(`su limitador («${m.limitador}»)`);
  if (m.ajustado && partes.length === 0) partes.push("sus ajustes");
  return partes.join(" y ");
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** El texto del vínculo con el grupo. */
export function fraseDelVinculo(v: VinculoConElGrupo): string {
  const plan = v.planDelGrupoNombre ? `«${v.planDelGrupoNombre}»` : "del grupo";
  const grupo = v.grupoNombre ? ` (${v.grupoNombre})` : "";
  return `Este plan viene del plan del grupo ${plan}${grupo}: sus bloques dejarán de coincidir con los del grupo. El vínculo se mantiene y lo que pongas en el grupo le sigue llegando por fecha.`;
}

/** Las reglas del atleta sobre un plan de cambios ya calculado. PURA. */
export function revisarCambiosDelAtleta(
  plan: Pick<PlanDelAtletaEnElMapa, "guardado" | "bloquesAMano" | "entrenos" | "hechos" | "aMano" | "vinculo">,
  cambios: PlanDeCambios,
): RevisionDelAtleta {
  const frases: string[] = [];
  const bloqueos: string[] = [];

  for (const id of cambios.bloquesQueSeQuitan) {
    const m = plan.bloquesAMano[id];
    if (!m) continue;
    const x = plan.guardado.bloques.find((b) => b.id === id);
    const nombre = x?.objetivo?.trim() || (x ? `el bloque del ${formatShortDate(x.inicio)}` : "un bloque");
    bloqueos.push(
      `«${nombre}» tiene a mano ${queTieneAMano(m)} y saldría del plan: une ese bloque con el siguiente (así se queda él) o mueve el límite, o quítalo antes en Objetivos de los bloques.`,
    );
  }

  if (!cambios.sinCambios && plan.entrenos > 0) {
    const detalle = [
      plan.hechos > 0 ? plural(plan.hechos, "hecho", "hechos") : null,
      plan.aMano > 0 ? plural(plan.aMano, "tocado a mano", "tocados a mano") : null,
    ].filter(Boolean);
    frases.push(
      `${plan.entrenos === 1 ? "El entreno ya puesto" : `Los ${plan.entrenos} entrenos ya puestos`}${
        detalle.length > 0 ? ` (${detalle.join(", ")})` : ""
      } ${plan.entrenos === 1 ? "se queda" : "se quedan"} en su día: no se cambia ni se borra ninguno.`,
    );
  }

  const confirmarVinculo = !cambios.sinCambios && plan.vinculo != null;
  if (confirmarVinculo && plan.vinculo) frases.push(fraseDelVinculo(plan.vinculo));

  return { frases, bloqueos, confirmarVinculo };
}
