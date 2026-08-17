"use server";

/**
 * QUÉ PASA SI ESCRIBO AQUÍ. **Solo lee.**
 *
 * El entrenador de ojos nuevos lo dijo así: «no sé qué pasa cuando cambio
 * algo… por eso no voy a tocar nada; una biblioteca que da miedo tocar es una
 * biblioteca muerta». Esto es lo que se le enseña ANTES de guardar una casilla
 * de la rejilla, y por eso vive en su propia acción de LECTURA: guardar ya
 * tiene la suya (`upsertCatalogCell`) y no debe medir nada por su cuenta.
 *
 * Tres preguntas, tres respuestas:
 *   1. ¿Puede escribir aquí?          → la celda es suya, o es del catálogo base.
 *   2. ¿Baja a los demás niveles?     → ¿está dicho cómo cambia de nivel a nivel?
 *   3. ¿A quién le cambia el entreno? → cuántos hay ya puestos en el calendario.
 *
 * NO ESCRIBE NADA. Ni marca, ni prepara, ni deja rastro: abrir el editor de una
 * casilla no puede tocar el catálogo, y por eso la medición no comparte fichero
 * con las acciones que sí escriben.
 *
 * Lo que NO se contesta desde aquí: en qué nivel ancla la propagación y qué
 * niveles existen ya. Eso lo sabe `getAdaptPreview`
 * (`app/(app)/library/adapt-levels-actions.ts`) y se le pregunta a él — la
 * pantalla llama a los dos en paralelo. Copiarlo aquí sería tener dos
 * mediciones del mismo nivel ancla que pueden divergir, que es exactamente el
 * defecto que este repositorio ya pagó con las dos tolerancias de volumen.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ImpactoResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ImpactoDeEscribirCelda {
  /** El entrenador puede escribir en esta celda. */
  puedesEscribir: boolean;
  /**
   * Cuando NO puede, por qué — en castellano y concreto. `null` cuando sí.
   * Un botón apagado sin motivo es un botón roto.
   */
  motivo: string | null;
  /**
   * Está dicho cuánto cambia este entreno de un nivel al siguiente, así que al
   * guardar en el nivel del entrenador el resto de niveles se rehacen solos.
   *
   * Sale de `workout_families.scaling_rule`: es la MISMA condición que hace
   * abortar a `propagateFamily` (ver `NO_SCALING_RULE_MESSAGE`). Se lee antes
   * para poder DECIRLO en la pantalla en vez de dejar que el guardado se quede
   * a medias sin explicar por qué.
   */
  sabeBajarDeNivel: boolean;
  /**
   * Entrenos ya puestos en el calendario de algún atleta que salen de ESTE
   * nivel de la celda.
   *
   * `null` = la consulta falló. NO es lo mismo que cero, y la pantalla lo dice
   * distinto: «no se ha podido mirar el calendario» no es «no lo usa nadie».
   */
  enElCalendario: number | null;
  /** Los mismos, pero de los OTROS niveles de esta celda. `null` = falló. */
  enElCalendarioOtrosNiveles: number | null;
  /**
   * La fecha más próxima que queda por delante entre todos ellos (ISO
   * `YYYY-MM-DD`), o `null` si no queda ninguna (o si la consulta falló).
   */
  proximaFecha: string | null;
}

const entradaSchema = z.object({
  /** `workout_blocks.id` de la celda-nivel que se va a escribir. */
  block_id: z.number().int().positive(),
});

export type MedirImpactoInput = z.input<typeof entradaSchema>;

/**
 * Mide lo que pasaría al escribir en la celda a la que pertenece `block_id`.
 *
 * Los fallos de consulta se distinguen de la ausencia de datos, uno a uno: el
 * calendario que no se ha podido leer viaja como `null` y el que está vacío
 * como `0`. Servir un fallo como «no hay datos» es el defecto catalogado de
 * esta casa (12 instancias) y aquí sería especialmente caro: le diría al
 * entrenador que no toca a nadie justo cuando no se sabe.
 */
export async function medirImpactoDeEscribirCelda(
  input: MedirImpactoInput,
): Promise<ImpactoResult<ImpactoDeEscribirCelda>> {
  const user = await requireUser();
  const parsed = entradaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  try {
    const supabase = await createClient();

    const { data: bloque, error } = await supabase
      .from("workout_blocks")
      .select("id, owner_user_id, discipline_id, zone_id, objective_id, level_id")
      .eq("id", parsed.data.block_id)
      .maybeSingle();

    if (error) {
      console.error("[medirImpactoDeEscribirCelda] fallo leyendo el bloque:", error);
      return { ok: false, error: "No se ha podido leer esta celda. La consulta falló." };
    }
    if (!bloque) {
      return { ok: false, error: `No existe (o no es visible) la celda ${parsed.data.block_id}.` };
    }

    // ¿Es suya? El catálogo base (sin dueño) se lee pero no se escribe encima:
    // es el mismo criterio que ya usa la ficha del bloque para el selector de
    // calentamiento (`readOnly={isCanonical}`).
    const puedesEscribir = bloque.owner_user_id === user.id;
    const motivo = puedesEscribir
      ? null
      : bloque.owner_user_id === null
        ? "Este entreno viene del catálogo base y no es tuyo, así que desde aquí solo se mira."
        : "Este entreno es de otra persona.";

    const coordenada = {
      discipline_id: bloque.discipline_id,
      zone_id: bloque.zone_id,
      objective_id: bloque.objective_id,
    };

    const [familia, hermanos] = await Promise.all([
      supabase
        .from("workout_families")
        .select("scaling_rule")
        .eq("discipline_id", coordenada.discipline_id)
        .eq("zone_id", coordenada.zone_id)
        .eq("objective_id", coordenada.objective_id)
        .eq("owner_user_id", user.id)
        .maybeSingle(),
      // Los bloques de ESTA MISMA celda en todos los niveles. Es el alcance
      // real de lo que se toca al bajar de nivel.
      supabase
        .from("workout_blocks")
        .select("id, level_id")
        .eq("discipline_id", coordenada.discipline_id)
        .eq("zone_id", coordenada.zone_id)
        .eq("objective_id", coordenada.objective_id)
        .eq("owner_user_id", user.id),
    ]);

    if (familia.error) {
      console.error("[medirImpactoDeEscribirCelda] fallo leyendo la familia:", familia.error);
    }
    const sabeBajarDeNivel = familia.data?.scaling_rule != null;

    const calendario = await contarEnElCalendario(
      supabase,
      hermanos.error ? null : (hermanos.data ?? []),
      bloque.level_id,
    );

    return {
      ok: true,
      data: { puedesEscribir, motivo, sabeBajarDeNivel, ...calendario },
    };
  } catch (err) {
    console.error("[medirImpactoDeEscribirCelda]", err);
    return { ok: false, error: "No se ha podido medir qué pasa al escribir aquí." };
  }
}

/* -------------------------------------------------------------------------- */
/* El calendario: quién tiene ya puesto un entreno de esta celda               */
/* -------------------------------------------------------------------------- */

/**
 * Cuenta las citas del calendario (`workout_assignments`) que apuntan a
 * entrenos de esta celda, separando el nivel que se va a escribir de los demás.
 *
 * `bloques === null` significa que la consulta de los bloques hermanos falló:
 * entonces TODO viaja como `null` y no como cero. La cuenta se hace sobre los
 * `workouts` de esos bloques porque una cita apunta al entreno
 * (`workout_assignments.workout_id`), no a la celda.
 */
async function contarEnElCalendario(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bloques: Array<{ id: number; level_id: number }> | null,
  levelIdDeEsteNivel: number,
): Promise<Pick<
  ImpactoDeEscribirCelda,
  "enElCalendario" | "enElCalendarioOtrosNiveles" | "proximaFecha"
>> {
  const noSeSabe = {
    enElCalendario: null,
    enElCalendarioOtrosNiveles: null,
    proximaFecha: null,
  } as const;

  if (bloques === null) return noSeSabe;
  if (bloques.length === 0) {
    return { enElCalendario: 0, enElCalendarioOtrosNiveles: 0, proximaFecha: null };
  }

  const nivelPorBloque = new Map(bloques.map((b) => [b.id, b.level_id]));

  const { data: entrenos, error: errEntrenos } = await supabase
    .from("workouts")
    .select("id, block_id")
    .in(
      "block_id",
      bloques.map((b) => b.id),
    );
  if (errEntrenos) {
    console.error("[medirImpactoDeEscribirCelda] fallo leyendo los entrenos:", errEntrenos);
    return noSeSabe;
  }
  if (!entrenos || entrenos.length === 0) {
    return { enElCalendario: 0, enElCalendarioOtrosNiveles: 0, proximaFecha: null };
  }

  const bloquePorEntreno = new Map(entrenos.map((w) => [w.id, w.block_id]));

  const { data: citas, error: errCitas } = await supabase
    .from("workout_assignments")
    .select("workout_id, scheduled_date")
    .in(
      "workout_id",
      entrenos.map((w) => w.id),
    );
  if (errCitas) {
    console.error("[medirImpactoDeEscribirCelda] fallo leyendo el calendario:", errCitas);
    return noSeSabe;
  }

  const hoy = new Date().toISOString().slice(0, 10);
  let aqui = 0;
  let otros = 0;
  let proxima: string | null = null;

  for (const cita of citas ?? []) {
    if (cita.workout_id === null) continue;
    const blockId = bloquePorEntreno.get(cita.workout_id);
    if (blockId === undefined) continue;
    if (nivelPorBloque.get(blockId) === levelIdDeEsteNivel) aqui += 1;
    else otros += 1;
    // Solo lo que queda por delante: un entreno de marzo ya se hizo, y avisar
    // de él sería asustar por algo que no va a cambiarle a nadie.
    const fecha = cita.scheduled_date;
    if (typeof fecha === "string" && fecha >= hoy && (proxima === null || fecha < proxima)) {
      proxima = fecha;
    }
  }

  return { enElCalendario: aqui, enElCalendarioOtrosNiveles: otros, proximaFecha: proxima };
}
