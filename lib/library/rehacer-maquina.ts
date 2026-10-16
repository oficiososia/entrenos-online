/**
 * REHACER LOS PELDAÑOS DE MÁQUINA de una celda desde su peldaño de arriba (P7
 * de `docs/specs/rejilla-derivada/propuesta.md`, §5).
 *
 * Qué hace: lee la celda, calcula con `planearRehacer` (derivar/maquina.ts) el
 * texto de cada peldaño de máquina que tiene uno SUYO más arriba en la misma
 * posición —bajando con la cadena de los diez niveles desde su peldaño más
 * bajo de arriba— y, al escribir, lo reescribe EN SU SITIO (mismo id, mismo
 * `variation_index`, origen `machine_generated`) archivando antes lo que había
 * (`sustituir-peldano.ts` → `peldanos_sustituidos`).
 *
 * Lo que no hace, a propósito:
 *  · tocar uno EN USO (lo referencia alguna `workout_assignments`; el 15-oct,
 *    4 peldaños de natación·Z1·progresión con 9 sesiones): se devuelve «en uso»;
 *  · tocar lo suyo ni lo que tiene candado;
 *  · rehacer los de las celdas sin nada suyo (112 el 15-oct): esperan a que
 *    escriba uno (§5);
 *  · escribir sin la tabla del archivo: «Falta aplicar la migración de
 *    peldaños sustituidos», antes de tocar nada.
 * Un fallo a medias deshace lo ya escrito.
 *
 * Quién lo llama: `app/(app)/library/rehacer-maquina-actions.ts`.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { leerCeldaDerivable, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import { planearRehacer, type PlanDeRehacer } from "@/lib/library/derivar/maquina";
import { esDeMaquina } from "@/lib/library/version-lineage";
import { sitioEnElNivel } from "@/lib/library/segundo-bloque";
import {
  comprobarArchivo,
  deshacerSustituciones,
  peldanosEnUso,
  sustitucionSchema,
  sustituirEnSuSitio,
  type Sustitucion,
} from "@/lib/library/sustituir-peldano";

type Db = SupabaseClient<Database>;

export type ResultadoPlanRehacer = { ok: true; data: PlanDeRehacer } | { ok: false; error: string };

/** La vista previa: qué se rehace, qué está en uso y qué espera. No escribe nada. */
export async function previsualizarRehacer(supabase: Db, coord: CoordenadaDeCelda): Promise<ResultadoPlanRehacer> {
  const celda = await leerCeldaDerivable(supabase, coord);
  if (!celda.ok) return celda;
  const maquina = celda.data.peldanos.filter((p) => esDeMaquina(p.source)).map((p) => p.workout_id);
  const uso = await peldanosEnUso(supabase, maquina);
  if (!uso.ok) return uso;
  const bloqueados = new Set(celda.data.niveles.filter((n) => n.level_locked).map((n) => n.nivel));
  return { ok: true, data: planearRehacer(contextoDeCelda(celda.data), celda.data, uso.data, bloqueados) };
}

export interface RehacerHecho {
  zona: string;
  hechas: Sustitucion[];
  /** Los que no se han tocado y por qué (en uso, candado, sin derivada, igual). */
  saltados: Array<{ workout_id: number; nivel: number; variation_index: number; estado: string }>;
}

export type ResultadoRehacer =
  | { ok: true; data: RehacerHecho }
  | { ok: false; error: string; deshecho?: boolean };

/**
 * Rehace en su sitio los peldaños de máquina pedidos (`workoutIds`; sin ellos,
 * todos los que la vista previa daría por «rehacer»). Vuelve a calcular el plan
 * en el momento de escribir: lo que se escribe es lo de ahora, no lo de la
 * vista previa.
 */
export async function rehacerMaquina(
  supabase: Db,
  userId: string,
  coord: CoordenadaDeCelda,
  workoutIds?: readonly number[],
): Promise<ResultadoRehacer> {
  const archivo = await comprobarArchivo(supabase);
  if (!archivo.ok) return archivo;
  const plan = await previsualizarRehacer(supabase, coord);
  if (!plan.ok) return plan;

  const pedidos = workoutIds ? new Set(workoutIds) : null;
  const elegidos = plan.data.rehacer.filter((p) => !pedidos || pedidos.has(p.workout_id));
  const saltados: RehacerHecho["saltados"] = elegidos
    .filter((p) => p.estado !== "rehacer")
    .map((p) => ({ workout_id: p.workout_id, nivel: p.nivel, variation_index: p.variation_index, estado: p.estado }));
  if (pedidos) {
    for (const id of pedidos) {
      if (!elegidos.some((p) => p.workout_id === id)) saltados.push({ workout_id: id, nivel: 0, variation_index: 0, estado: "no_rehacible" });
    }
  }

  const hechas: Sustitucion[] = [];
  for (const p of elegidos) {
    if (p.estado !== "rehacer" || !p.despues) continue;
    // El plan habla en números del NIVEL (#11… el segundo bloque): el sitio es
    // su bloque y su `variation_index` dentro (segundo-bloque.ts).
    const sitio = sitioEnElNivel(p.variation_index);
    const r = await sustituirEnSuSitio(
      supabase,
      userId,
      coord,
      { workout_id: p.workout_id, nivel: p.nivel, variation_index: sitio.variation_index, bloque_n: sitio.bloque_n },
      p.despues,
      "machine_generated",
    );
    if (!r.ok) {
      if (r.motivo === "en_uso" || r.motivo === "suyo" || r.motivo === "duplicado") {
        // Cambió entre la lectura y la escritura, o ese texto ya es otro
        // peldaño del nivel (sin duplicados): se salta y se dice.
        saltados.push({ workout_id: p.workout_id, nivel: p.nivel, variation_index: p.variation_index, estado: r.motivo });
        continue;
      }
      const d = await deshacerSustituciones(supabase, hechas, coord.zone_code);
      return {
        ok: false,
        error: d.ok ? `N${p.nivel}: ${r.error} No ha quedado nada escrito.` : `N${p.nivel}: ${r.error} Y al deshacer: ${d.error}`,
        deshecho: d.ok,
      };
    }
    hechas.push(r.data);
  }
  return { ok: true, data: { zona: coord.zone_code, hechas, saltados } };
}

/** El «Deshacer» de rehacer, tal como vuelve del cliente. */
export const deshacerRehacerSchema = z.object({
  zona: z.string().regex(/^Z[1-8]$/),
  hechas: z.array(sustitucionSchema).max(100),
});

export async function deshacerRehacer(
  supabase: Db,
  token: z.output<typeof deshacerRehacerSchema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deshacerSustituciones(supabase, token.hechas, token.zona);
}
