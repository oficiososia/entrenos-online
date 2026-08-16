"use server";

/**
 * EL AGENTE DE CALENTAMIENTOS — las actions, finas, para una pieza del catálogo.
 *
 * Patrón de `docs/ESTRUCTURA.md`: `app/` enruta y valida el borde; `lib/`
 * decide. Aquí no hay ni una regla de doctrina ni un prompt: viven en
 * `lib/ai/swim/warmup-understanding.ts`, `lib/ai/swim/warmup-modification.ts` y
 * `lib/library/warmup-checks.ts`, que son puros y testeables sin request.
 *
 * MODO PROPUESTA: CERO escrituras en el catálogo. Ni `workout_sessions`, ni
 * `session_segments`, ni el `default_warmup_session_id` de nadie. Lo único que
 * se escribe en toda la cadena es `ai_usage` (registro de coste). Guardar es
 * otra acción y la dispara el entrenador.
 *
 * Los avisos y los rechazos viajan TAL CUAL hasta la respuesta. Una
 * modificación `rechazada` llega con su motivo y con su texto: el entrenador
 * tiene que poder VER lo que se ha rechazado y por qué — esconderlo sería
 * decidir por él.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  entenderCalentamiento,
  type ResultadoEntender,
} from "@/lib/ai/swim/warmup-understanding";
import {
  modificarCalentamiento,
  CLAVES_INSTRUCCION,
  type ResultadoModificacion,
} from "@/lib/ai/swim/warmup-modification";
import {
  cargarPiezaDeCalentamiento,
  type PiezaDeCalentamiento,
} from "@/lib/ai/swim/warmup-piece-source";

export type EntenderPiezaResult =
  | { ok: true; pieza: PiezaDeCalentamiento; lectura: ResultadoEntender }
  | { ok: false; error: string };

export type ModificarPiezaResult =
  | {
      ok: true;
      pieza: PiezaDeCalentamiento;
      lectura: ResultadoEntender;
      modificacion: ResultadoModificacion;
    }
  | { ok: false; error: string };

const contextoSchema = {
  piece_id: z.string().uuid(),
  /** Zona del principal al que precede: manda sobre la activación. */
  main_zone: z.string().max(12).nullish(),
  /** Volumen (m) del principal: sin él no hay banda de tamaño contra la que medir. */
  main_volume_m: z.number().int().positive().max(30_000).nullish(),
  level_n: z.number().int().min(1).max(10).nullish(),
  pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
  /** Lo que viene detrás en su sesión, si se conoce (contexto de frontera). */
  texto_posterior: z.string().max(4000).nullish(),
};

const entenderSchema = z.object(contextoSchema);
const modificarSchema = z.object({
  ...contextoSchema,
  instruccion: z.enum(CLAVES_INSTRUCCION),
  /** El foco nuevo, o el nivel destino. Obligatorio para algunas instrucciones. */
  argumento: z.string().max(200).nullish(),
});

export type EntenderPiezaInput = z.input<typeof entenderSchema>;
export type ModificarPiezaInput = z.input<typeof modificarSchema>;

/**
 * Lee una pieza de calentamiento del catálogo Y LA ENTIENDE ENTERA (una llamada
 * al modelo). No la modifica ni la guarda.
 */
export async function entenderCalentamientoDePieza(
  input: EntenderPiezaInput,
): Promise<EntenderPiezaResult> {
  await requireUser();

  const parsed = entenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = await createClient();
  const { pieza, error } = await cargarPiezaDeCalentamiento(supabase, parsed.data.piece_id);
  if (!pieza) return { ok: false, error: error ?? "No se ha podido leer la pieza." };

  try {
    const lectura = await entenderCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      mainZone: parsed.data.main_zone ?? null,
      textoPosterior: parsed.data.texto_posterior ?? null,
      poolLengthM: parsed.data.pool_length_m,
      levelN: parsed.data.level_n ?? null,
    });
    return { ok: true, pieza, lectura };
  } catch (err) {
    // Un fallo del modelo es un fallo REAL y se dice como tal: devolver una
    // lectura vacía se leería como "esta pieza no tiene nada dentro".
    console.error("[entenderCalentamientoDePieza]", err);
    return {
      ok: false,
      error: `No se ha podido entender el calentamiento: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}

/**
 * Entiende la pieza y DESPUÉS la modifica (dos llamadas al modelo, en ese
 * orden: es lo que pidió el entrenador). Devuelve las dos cosas, más las
 * verificaciones deterministas de la modificación.
 */
export async function modificarCalentamientoDePieza(
  input: ModificarPiezaInput,
): Promise<ModificarPiezaResult> {
  await requireUser();

  const parsed = modificarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const d = parsed.data;

  const supabase = await createClient();
  const { pieza, error } = await cargarPiezaDeCalentamiento(supabase, d.piece_id);
  if (!pieza) return { ok: false, error: error ?? "No se ha podido leer la pieza." };

  try {
    const lectura = await entenderCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      mainZone: d.main_zone ?? null,
      textoPosterior: d.texto_posterior ?? null,
      poolLengthM: d.pool_length_m,
      levelN: d.level_n ?? null,
    });

    const modificacion = await modificarCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      lectura: lectura.lectura,
      instruccion: { clave: d.instruccion, argumento: d.argumento ?? null },
      mainZone: d.main_zone ?? null,
      mainVolumeM: d.main_volume_m ?? null,
      levelN: d.level_n ?? null,
      poolLengthM: d.pool_length_m,
    });

    return { ok: true, pieza, lectura, modificacion };
  } catch (err) {
    console.error("[modificarCalentamientoDePieza]", err);
    return {
      ok: false,
      error: `No se ha podido modificar el calentamiento: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}
