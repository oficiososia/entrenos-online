/**
 * borrador-schema.ts — La validación de BORDE del borrador del mapa de
 * temporada cuando cruza de la pantalla al servidor (las server actions del
 * plan del grupo). Solo forma y rangos; las reglas (semanas, deportes que
 * entran) están en `erroresDelBorrador` (borrador.ts), que se aplica después.
 *
 * Incluye la descarga (`descargas.ts`): el patrón de cada bloque, la
 * profundidad de su descarga (`factor_descarga`, 0,60-0,95,
 * `factor-de-descarga.ts`) y las semanas
 * puestas a mano en carga, descarga o ENTRADA. Hasta el 17-oct-2026 no estaban
 * aquí y zod las quitaba al cruzar: lo que él ponía en la fila «Tipo» o en el
 * pop-up del bloque no llegaba a guardarse. Y las horas de una semana suelta
 * puestas a mano (`horas_a_mano`, 0-40 por lunes, `horas-a-mano.ts`). Y la
 * subida por semana de carga del plan (`subida_por_semana`, 0-0,15,
 * `rampa-del-ciclo.ts`).
 */

import { z } from "zod";

import { TRAINING_PHASE_CODES } from "@/lib/periodization/phase-map";
import { STRENGTH_PHASES } from "@/lib/strength/catalog";
import { VALID_ZONE_CODES } from "@/lib/library/types";
import { NOTA_MAX, OBJETIVO_MAX, SEMANAS_MAX, type BorradorDelMapa } from "./borrador";
import { PATRONES_DE_DESCARGA, type SemanaAMano } from "./descargas";
import { SUELO_FACTOR_DESCARGA, TECHO_FACTOR_DESCARGA } from "@/lib/periodization/factor-de-descarga";
import { SUELO_HORAS_A_MANO, TECHO_HORAS_A_MANO } from "@/lib/periodization/horas-a-mano";
import { SUELO_SUBIDA_POR_SEMANA, TECHO_SUBIDA_POR_SEMANA } from "@/lib/periodization/rampa-del-ciclo";

const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida.");
const NOTA = z.string().max(NOTA_MAX).nullable().optional();
const ZONA = z.enum(VALID_ZONE_CODES as [string, ...string[]]);
const SEMANAS_A_MANO = ["CARGA", "REC", "ENTRADA"] as const satisfies readonly SemanaAMano[];

const casillaDeResistencia = z
  .object({
    fase: z.enum(TRAINING_PHASE_CODES).nullable().optional(),
    // Una zona («Z5») o varias (["Z5", "Z7"], `zonas-de-foco.ts`).
    zona_foco: z.union([ZONA, z.array(ZONA).max(VALID_ZONE_CODES.length)]).nullable().optional(),
    carga: z.enum(["normal", "sin_carga"]).nullable().optional(),
    nota: NOTA,
  })
  .nullable()
  .optional();

const casillaDeFuerza = z
  .object({ fase: z.enum(STRENGTH_PHASES).nullable().optional(), nota: NOTA })
  .nullable()
  .optional();

export const borradorSchema = z.object({
  inicio: FECHA,
  bloques: z
    .array(
      z.object({
        clave: z.string().min(1).max(120),
        id: z.string().uuid().nullable(),
        semanas: z.number().int().min(1).max(SEMANAS_MAX),
        objetivo: z.string().max(OBJETIVO_MAX).nullable(),
        horas_semana: z.number().min(0).max(40).nullable(),
        fase_sugerida: z.enum(TRAINING_PHASE_CODES).nullable(),
        patron: z.enum(PATRONES_DE_DESCARGA).nullable().optional(),
        factor_descarga: z.number().min(SUELO_FACTOR_DESCARGA).max(TECHO_FACTOR_DESCARGA).nullable().optional(),
        tipos: z.object({
          natacion: casillaDeResistencia,
          ciclismo: casillaDeResistencia,
          carrera: casillaDeResistencia,
          gimnasio: casillaDeFuerza,
        }),
      }),
    )
    .min(1, "El plan necesita al menos un bloque.")
    .max(SEMANAS_MAX),
  semanas_a_mano: z
    .record(FECHA, z.enum(SEMANAS_A_MANO))
    .refine((r) => Object.keys(r).length <= SEMANAS_MAX, "Demasiadas semanas a mano.")
    .optional(),
  horas_a_mano: z
    .record(
      FECHA,
      z
        .number()
        .min(SUELO_HORAS_A_MANO, `Las horas de una semana van de ${SUELO_HORAS_A_MANO} a ${TECHO_HORAS_A_MANO}.`)
        .max(TECHO_HORAS_A_MANO, `Las horas de una semana van de ${SUELO_HORAS_A_MANO} a ${TECHO_HORAS_A_MANO}.`),
    )
    .refine((r) => Object.keys(r).length <= SEMANAS_MAX, "Demasiadas semanas con horas a mano.")
    .optional(),
  subida_por_semana: z
    .number()
    .min(SUELO_SUBIDA_POR_SEMANA, "La subida por semana va de 0 a 15 %.")
    .max(TECHO_SUBIDA_POR_SEMANA, "La subida por semana va de 0 a 15 %.")
    .nullable()
    .optional(),
});

/**
 * Valida el borrador que llega del navegador. Conserva la diferencia entre
 * «ausente» (en blanco) y `null` (no entra) de cada casilla: zod deja fuera
 * las claves ausentes y mantiene los `null`.
 */
export function parsearBorrador(v: unknown): { ok: true; borrador: BorradorDelMapa } | { ok: false; error: string } {
  const r = borradorSchema.safeParse(v);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Borrador no válido." };
  return { ok: true, borrador: r.data as BorradorDelMapa };
}
