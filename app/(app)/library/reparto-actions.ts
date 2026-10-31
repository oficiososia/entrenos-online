"use server";

/**
 * APLICAR EL REPARTO — la ÚNICA escritura de todo el camino.
 *
 * Proponer y mirar (`lib/library/reparto-queries.ts` +
 * `lib/library/reparto-calentamientos.ts`) no tocan la base de datos. Aquí sí,
 * y solo cuando el entrenador ha pulsado el botón habiendo leído a cuántos
 * bloques afecta.
 *
 * NO ESCRIBE POR SU CUENTA: cada asociación se delega en
 * `updateBlockWarmupCooldown`, que es quien tiene las comprobaciones de
 * propiedad y la decisión sobre los canónicos. Duplicar aquí ese `update` sería
 * la segunda versión de la misma regla — el fallo que este proyecto persigue.
 *
 * SI UNA FILA FALLA, LAS DEMÁS NO SE PIERDEN. No hay transacción y no se finge
 * que la haya: se devuelve cuántas entraron y cuáles no, con su motivo. Un
 * «algo falló» que borra el trabajo de las otras 339 sería peor que el fallo.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";

export type RepartoResult =
  | { ok: true; data: RepartoAplicado }
  | { ok: false; error: string };

export interface RepartoAplicado {
  /** Bloques que quedaron asociados. */
  aplicados: number;
  /** Los que no, con el motivo tal cual lo devolvió la asociación. */
  fallos: Array<{ blockId: number; error: string }>;
}

/**
 * Tope de filas por tanda.
 *
 * No es una restricción de producto: es la red que evita que un bug de la
 * pantalla (o un doble clic) mande miles de filas a una acción sin transacción.
 * El catálogo entero son ~500 bloques; 600 deja margen y sigue siendo un número
 * que cabe en una sola tanda.
 */
const MAX_FILAS = 600;

const asignacionSchema = z.object({
  blockId: z.number().int().positive(),
  /** `null` = quitarle la pieza que tiene. */
  sessionId: z.union([z.string().uuid(), z.null()]),
});

const aplicarSchema = z.object({
  kind: z.enum(["warmup", "cooldown"]),
  asignaciones: z
    .array(asignacionSchema)
    .min(1, "No has marcado ningún bloque.")
    .max(MAX_FILAS, `No se pueden repartir más de ${MAX_FILAS} bloques de una vez.`),
});

export type AplicarRepartoInput = z.input<typeof aplicarSchema>;

/** Cuántas asociaciones se lanzan a la vez. Ver el comentario de `aplicarReparto`. */
const TANDA = 12;

/**
 * Asocia la pieza elegida a cada bloque de la lista.
 *
 * En tandas y no de una en una porque la lista puede traer cientos de filas y
 * cada asociación son dos viajes a la base (leer el bloque + escribirlo):
 * secuencialmente, 340 bloques serían minutos con la pantalla esperando. En
 * tandas pequeñas —no todas a la vez— para no abrir cientos de conexiones
 * simultáneas contra el mismo pool.
 */
export async function aplicarReparto(
  input: AplicarRepartoInput,
): Promise<RepartoResult> {
  await requireCoach();

  const parsed = aplicarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { kind, asignaciones } = parsed.data;

  // Un mismo bloque dos veces en la lista sería una carrera contra sí mismo: se
  // queda la última, que es lo que el entrenador ve en pantalla.
  const porBloque = new Map<number, string | null>();
  for (const a of asignaciones) porBloque.set(a.blockId, a.sessionId);
  const filas = [...porBloque.entries()].map(([blockId, sessionId]) => ({
    blockId,
    sessionId,
  }));

  const fallos: Array<{ blockId: number; error: string }> = [];
  let aplicados = 0;

  for (let i = 0; i < filas.length; i += TANDA) {
    const tanda = filas.slice(i, i + TANDA);
    const resultados = await Promise.all(
      tanda.map(async (f) => {
        try {
          const res = await updateBlockWarmupCooldown({
            blockId: f.blockId,
            ...(kind === "warmup"
              ? { default_warmup_session_id: f.sessionId }
              : { default_cooldown_session_id: f.sessionId }),
          });
          return { blockId: f.blockId, res };
        } catch (err) {
          // Una excepción de red no puede llevarse por delante la tanda entera
          // ni salir como «no hay datos»: se convierte en un fallo con nombre.
          return {
            blockId: f.blockId,
            res: {
              ok: false as const,
              error: err instanceof Error ? err.message : "Error inesperado al guardar.",
            },
          };
        }
      }),
    );
    for (const r of resultados) {
      if (r.res.ok) aplicados += 1;
      else fallos.push({ blockId: r.blockId, error: r.res.error });
    }
  }

  return { ok: true, data: { aplicados, fallos } };
}
