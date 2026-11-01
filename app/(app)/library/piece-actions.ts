"use server";

/**
 * EDITAR Y DUPLICAR UNA PIEZA CON SUS N SERIES.
 *
 * Contraparte de escritura de `/library/piezas/[sessionId]`
 * (`lib/library/piece-queries.ts` es la lectura).
 *
 * DOS CAMINOS DE ESCRITURA, Y LOS ELIGE EL DUEÑO DE LA FILA:
 *
 *  1. **La pieza es SUYA** (`owner_user_id = auth.uid()`) → se escribe directo:
 *     `workout_sessions_owner_update` y `session_segments_owner_write` la dejan.
 *
 *  2. **La pieza es del CATÁLOGO COMPARTIDO** (`owner_user_id IS NULL`) → RLS
 *     dice que no, y desde el 2026-08-30 se pasa por la puerta
 *     `guardar_series_de_pieza_compartida` (migración 20260830183744), una
 *     función `security definer` que solo sabe escribir las series de la pieza
 *     más su nombre, sus notas y su duración estimada. Decisión suya, literal:
 *     *«Este de solo lectura, quítalo.»*
 *     Hasta ese día la ficha enseñaba la lista sin controles y ofrecía duplicar,
 *     porque la única alternativa habría sido un formulario que RLS rechaza
 *     devolviendo **200 con cero filas** — el error servido como éxito.
 *     `duplicatePiece` NO desaparece: sigue siendo el camino cuando quiere
 *     probar algo sin tocar la que usan los bloques.
 *
 * A CUÁNTOS BLOQUES AFECTA — la cifra viaja hasta la base de datos. Medido el
 * 2026-08-30 sobre los 502 bloques: 84 de las 112 piezas no cuelgan de ninguno,
 * la mediana de las que sí es 7, y **dos piezas de bici/carrera cuelgan de 309 y
 * 310 bloques**. Como el mismo botón puede cambiar cero bloques o 310, la
 * pantalla enseña el número y lo manda con el guardado: la función lo compara
 * con el real y rechaza la llamada si no coinciden. Avisar deja de ser una
 * promesa pintada y pasa a ser una condición comprobada.
 *
 * **`UNIQUE (session_id, position)`.** Reordenar actualizando posiciones en
 * sitio choca con ese índice a mitad de camino (mover la 2 a la 1 colisiona con
 * la 1 que aún existe). Y supabase-js no tiene transacciones ni UPDATE con
 * expresión (`position = position + 100`). Por eso el guardado es
 * BORRAR-Y-REINSERTAR el conjunto entero. En el camino 1 eso obliga a guardar
 * una foto previa en memoria de Node y reinsertarla si el INSERT falla; en el
 * camino 2 no hace falta, porque dentro de la función es UNA transacción de
 * verdad. Nada apunta a `session_segments.id` (verificado: cero FKs entrantes),
 * así que regenerar los ids no rompe nada.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { readPieceProvenance } from "@/lib/library/piece-provenance";
import { borrarPiezaPropia } from "@/lib/library/piece-delete-core";
import {
  checkSeriesOrder,
  SWIM_ROLES,
} from "@/lib/library/piece-series-order";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Esquemas                                                                    */
/* -------------------------------------------------------------------------- */

const SEGMENT_KINDS = [
  "warmup",
  "main",
  "cooldown",
  "transition",
  "free",
] as const;

const seriesSchema = z.object({
  /** Notación de la serie. Es lo único obligatorio de una serie. */
  text: z
    .string()
    .trim()
    .min(1, "Una serie no puede estar vacía")
    .max(4000, "Esa serie es demasiado larga"),
  segment_kind: z.enum(SEGMENT_KINDS),
  duration_seconds: z.number().int().positive().nullable().optional(),
  volume_meters: z.number().int().positive().nullable().optional(),
  swim_role: z.enum(SWIM_ROLES).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const savePieceSeriesSchema = z.object({
  session_id: z.string().uuid("Id de pieza no válido"),
  // 3..160, las MISMAS cotas que las dos puertas de la base de datos
  // (`renombrar_pieza_de_calentamiento` y `guardar_series_de_pieza_compartida`).
  // Antes el mínimo aquí era 1 y allí 3: dos reglas para lo mismo divergen sin
  // que nadie lo note, y el que perdía era el coach viendo un error del motor
  // en vez del aviso del formulario.
  name: z
    .string()
    .trim()
    .min(3, "El nombre tiene que medir al menos 3 caracteres")
    .max(160, "El nombre es demasiado largo"),
  notes: z.string().max(4000).nullable().optional(),
  series: z
    .array(seriesSchema)
    .min(1, "Una pieza necesita al menos una serie")
    .max(20, "Veinte series es el techo: eso ya es una sesión, no una pieza"),
  /**
   * Cuántos bloques usaban esta pieza SEGÚN LA PANTALLA cuando se abrió. Viaja
   * hasta la función de la base de datos, que lo compara con el real: si otra
   * sesión ha colgado o descolgado la pieza mientras tanto, el guardado se
   * rechaza en vez de cambiar un número de bloques que él no ha visto.
   */
  used_by_count: z.number().int().min(0),
});

export type SavePieceSeriesInput = z.input<typeof savePieceSeriesSchema>;

export interface SavePieceSeriesData {
  /** Cuántas series quedaron guardadas. */
  series_count: number;
  /**
   * Avisos de doctrina (activación la última, nunca tres). NO bloquean: se
   * devuelven para que la pantalla los repita después de guardar, porque es
   * decisión suya romperlos.
   */
  warnings: string[];
}

/* -------------------------------------------------------------------------- */
/* savePieceSeries                                                             */
/* -------------------------------------------------------------------------- */

export async function savePieceSeries(
  input: SavePieceSeriesInput,
): Promise<ActionResult<SavePieceSeriesData>> {
  const user = await requireCoach();

  const parsed = savePieceSeriesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    };
  }
  const { session_id, name, notes, series, used_by_count } = parsed.data;

  const supabase = await createClient();

  // ── 1. ¿De quién es la pieza? Decide el camino (ver cabecera). El guard se
  //      comprueba ANTES de escribir y con mensaje propio: si se dejara fallar a
  //      RLS, el UPDATE devolvería 0 filas SIN error y el coach vería "guardado"
  //      sobre algo que no se guardó.
  const { data: sess, error: sessErr } = await supabase
    .from("workout_sessions")
    .select("id, owner_user_id, total_duration_estimate_s")
    .eq("id", session_id)
    .maybeSingle();

  if (sessErr) {
    console.error("[savePieceSeries] lectura de la pieza:", sessErr);
    return { ok: false, error: "No se pudo leer la pieza. Inténtalo de nuevo." };
  }
  if (!sess) {
    return { ok: false, error: "Esa pieza no existe (o no la puedes ver)." };
  }

  const warnings = checkSeriesOrder(
    series.map((s) => ({ swimRole: s.swim_role ?? null })),
  ).map((w) => w.message);

  /* ── CAMINO 2 · la pieza es del catálogo compartido ───────────────────────
   * Todo el guardado ocurre DENTRO de la función: validación, conservación de
   * los campos que el formulario no manda, borrado, reinserción y cabecera, en
   * una sola transacción. Aquí no queda nada que orquestar, y por eso este
   * camino no necesita la foto previa del otro. */
  if (sess.owner_user_id === null) {
    const { data: guardadas, error: rpcErr } = await supabase.rpc(
      "guardar_series_de_pieza_compartida",
      {
        p_session_id: session_id,
        p_nombre: name,
        p_notas: notes ?? null,
        p_series: series.map((s) => ({
          texto: s.text,
          segment_kind: s.segment_kind,
          duration_seconds: s.duration_seconds ?? null,
          volume_meters: s.volume_meters ?? null,
          swim_role: s.swim_role ?? null,
        })),
        p_bloques_esperados: used_by_count,
      },
    );

    if (rpcErr) {
      console.error("[savePieceSeries] puerta de pieza compartida:", rpcErr);
      // Los mensajes de la función están escritos PARA ÉL y en su idioma
      // («Esta pieza la usan ahora 6 bloques…»): sustituirlos por un genérico
      // le quitaría justo el dato que necesita para decidir.
      return {
        ok: false,
        error: rpcErr.message || "No se pudieron guardar las series.",
      };
    }
    // `null` = la fila existe pero no es una pieza del catálogo compartido de
    // las que esta puerta acepta. No se ha escrito nada, y decirlo importa.
    if (guardadas == null) {
      return {
        ok: false,
        error:
          "Esta pieza no es de las que se pueden editar desde aquí. Duplícala y edita tu copia.",
      };
    }

    updateTag(`library:templates:${user.id}`);
    updateTag(`library:sessions:${user.id}`);
    revalidatePath("/library", "page");
    revalidatePath(`/library/piezas/${session_id}`, "page");
    return { ok: true, series_count: guardadas as number, warnings };
  }

  /* ── CAMINO 1 · la pieza es suya ──────────────────────────────────────── */
  if (sess.owner_user_id !== user.id) {
    return { ok: false, error: "Esta pieza no es tuya." };
  }

  // ── 2. Foto previa, para poder devolverla si el INSERT falla.
  const { data: before, error: beforeErr } = await supabase
    .from("session_segments")
    .select(
      "id, session_id, position, segment_kind, workout_id, custom_description, duration_seconds, volume_meters, notes, swim_role, discipline_id",
    )
    .eq("session_id", session_id)
    .order("position", { ascending: true });

  if (beforeErr) {
    console.error("[savePieceSeries] foto previa:", beforeErr);
    return {
      ok: false,
      error: "No se pudieron leer las series actuales. No se ha cambiado nada.",
    };
  }
  const snapshot = before ?? [];

  // ── 3. Borrar y reinsertar (ver cabecera: UNIQUE (session_id, position)).
  const { error: delErr } = await supabase
    .from("session_segments")
    .delete()
    .eq("session_id", session_id);

  if (delErr) {
    console.error("[savePieceSeries] borrado:", delErr);
    return {
      ok: false,
      error: "No se pudieron reemplazar las series. No se ha cambiado nada.",
    };
  }

  /* GUARDAR NO PUEDE REDUCIR EN SILENCIO LO QUE HAY GUARDADO.
   *
   * Esto es un DELETE + INSERT, así que todo lo que no se reinserte se pierde.
   * El editor solo maneja cinco campos (texto, tipo, rol, metros, minutos), y
   * la fila tiene tres más que él nunca envía: `workout_id` (la referencia al
   * entreno del catálogo, que el detalle SÍ pinta como "Entreno #N"), `notes`
   * de la serie y `discipline_id` (el segmento de otra disciplina en un brick).
   * Antes se reinsertaban como `null` / se omitían: cualquier guardado, aunque
   * solo cambiara una coma del texto, los borraba sin decir nada.
   *
   * Hoy en BD ninguna pieza de calentamiento usa esos tres campos (verificado:
   * 0 filas), así que la pérdida era LATENTE — pero latente no es inofensivo:
   * en cuanto una serie apunte a un entreno, el primer guardado la desengancha.
   * Se conservan desde la foto previa, casando por POSICIÓN, que es la
   * identidad estable de una serie a ojos del editor (reordenar arrastra el
   * campo con la serie, que es lo que el coach espera al mover una fila).
   */
  const previaPorPosicion = new Map(snapshot.map((r) => [r.position, r]));
  const rows = series.map((s, i) => {
    const previa = previaPorPosicion.get(i + 1);
    return {
      session_id,
      position: i + 1,
      segment_kind: s.segment_kind,
      workout_id: previa?.workout_id ?? null,
      custom_description: s.text,
      duration_seconds: s.duration_seconds ?? null,
      volume_meters: s.volume_meters ?? null,
      notes: s.notes ?? previa?.notes ?? null,
      swim_role: s.swim_role ?? null,
      discipline_id: previa?.discipline_id ?? null,
    };
  });

  const { error: insErr } = await supabase.from("session_segments").insert(rows);

  if (insErr) {
    console.error("[savePieceSeries] inserción:", insErr);
    // Devolver la foto previa. Si ESTO también falla no hay nada más que
    // hacer desde aquí, pero queda el error en el log con los datos perdidos.
    if (snapshot.length > 0) {
      const { error: restoreErr } = await supabase
        .from("session_segments")
        .insert(snapshot);
      if (restoreErr) {
        console.error(
          "[savePieceSeries] RESTAURACIÓN FALLIDA — series perdidas:",
          restoreErr,
          JSON.stringify(snapshot),
        );
        return {
          ok: false,
          error:
            "Error grave al guardar: no se pudieron escribir las series nuevas NI recuperar las anteriores. Revisa la pieza antes de seguir.",
        };
      }
    }
    return {
      ok: false,
      error: "No se pudieron guardar las series. Se han dejado como estaban.",
    };
  }

  // ── 4. Cabecera de la pieza. La duración total solo se recalcula si alguna
  //      serie la declara: en natación el volumen va en metros y la duración es
  //      NULL — machacarla con un 0 borraría el estimado que ya hubiera.
  const declaredDurations = rows
    .map((r) => r.duration_seconds)
    .filter((v): v is number => v != null);
  const totalDuration =
    declaredDurations.length > 0
      ? declaredDurations.reduce((a, b) => a + b, 0)
      : sess.total_duration_estimate_s;

  const { error: updErr } = await supabase
    .from("workout_sessions")
    .update({
      name,
      notes: notes ?? null,
      total_duration_estimate_s: totalDuration,
    })
    .eq("id", session_id);

  if (updErr) {
    // Las series YA están guardadas: no se tira el guardado por la cabecera.
    console.error("[savePieceSeries] cabecera (no fatal):", updErr);
  }

  updateTag(`library:templates:${user.id}`);
  updateTag(`library:sessions:${user.id}`);
  revalidatePath("/library", "page");
  revalidatePath(`/library/piezas/${session_id}`, "page");

  return { ok: true, series_count: rows.length, warnings };
}

/* -------------------------------------------------------------------------- */
/* duplicatePiece                                                              */
/* -------------------------------------------------------------------------- */

const duplicatePieceSchema = z.object({
  session_id: z.string().uuid("Id de pieza no válido"),
});

export type DuplicatePieceInput = z.input<typeof duplicatePieceSchema>;

/**
 * Copia una pieza (cabecera + TODAS sus series, en orden) a nombre del coach.
 *
 * Es lo que convierte una pieza canónica en algo modificable sin tocar la de
 * producción: el original se queda exactamente como está, y la copia nace
 * `owner_user_id = auth.uid()` — o sea, editable por RLS.
 *
 * Las series que referencian un `workout` del catálogo se copian POR REFERENCIA
 * (el mismo `workout_id`), no se duplica el entreno: la copia apunta al mismo
 * peldaño, que es lo que significa reutilizarlo.
 */
export async function duplicatePiece(
  input: DuplicatePieceInput,
): Promise<ActionResult<{ session_id: string }>> {
  const user = await requireCoach();

  const parsed = duplicatePieceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Id de pieza no válido." };
  }
  const { session_id } = parsed.data;

  const supabase = await createClient();

  const { data: src, error: srcErr } = await supabase
    .from("workout_sessions")
    .select(
      "id, name, kind, piece_kind, notes, discipline_id, level_id, total_duration_estimate_s, size_band, level_min, level_max",
    )
    .eq("id", session_id)
    .maybeSingle();

  if (srcErr) {
    console.error("[duplicatePiece] lectura:", srcErr);
    return { ok: false, error: "No se pudo leer la pieza que quieres copiar." };
  }
  if (!src) return { ok: false, error: "Esa pieza no existe (o no la puedes ver)." };

  const { data: segs, error: segsErr } = await supabase
    .from("session_segments")
    .select(
      "position, segment_kind, workout_id, custom_description, duration_seconds, volume_meters, notes, swim_role, discipline_id",
    )
    .eq("session_id", session_id)
    .order("position", { ascending: true });

  if (segsErr) {
    console.error("[duplicatePiece] series:", segsErr);
    return { ok: false, error: "No se pudieron leer las series de la pieza." };
  }
  if (!segs || segs.length === 0) {
    return { ok: false, error: "Esa pieza no tiene ninguna serie que copiar." };
  }

  // La nota de la copia lleva SU PROPIO marcador y cita la procedencia del
  // original SIN su marcador: si se copiara el `[recompuesto-historico-…]` tal
  // cual, la copia se presentaría como el calentamiento original del entrenador
  // aunque él la reescriba entera (ver `readPieceProvenance`, rama "copia").
  const srcProvenance = readPieceProvenance(src.notes, null);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const copyMarker = `[copia-de-${session_id.slice(0, 8)}-${stamp}]`;
  const notes = [
    `${copyMarker} Copia de «${src.name}». El original sigue intacto.`,
    srcProvenance.detail
      ? `Procedencia del original: ${srcProvenance.detail}`
      : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  const { data: copyRow, error: copyErr } = await supabase
    .from("workout_sessions")
    .insert({
      name: `${src.name} (copia)`.slice(0, 160),
      kind: src.kind,
      piece_kind: src.piece_kind,
      owner_user_id: user.id,
      discipline_id: src.discipline_id,
      level_id: src.level_id,
      total_duration_estimate_s: src.total_duration_estimate_s,
      // `size_band` solo es válido con piece_kind preparation|warmup
      // (CHECK workout_sessions_piece_axes_check); al conservar ambos, se
      // conserva la validez.
      size_band: src.size_band,
      level_min: src.level_min,
      level_max: src.level_max,
      // `historical_uses` NO se copia: él no escribió la copia N veces.
      historical_uses: null,
      notes,
    })
    .select("id")
    .single();

  if (copyErr || !copyRow) {
    console.error("[duplicatePiece] inserción de la cabecera:", copyErr);
    return { ok: false, error: "No se pudo crear la copia." };
  }

  const { error: segInsErr } = await supabase.from("session_segments").insert(
    segs.map((s, i) => ({
      session_id: copyRow.id,
      position: i + 1,
      segment_kind: s.segment_kind,
      workout_id: s.workout_id,
      custom_description: s.custom_description,
      duration_seconds: s.duration_seconds,
      volume_meters: s.volume_meters,
      notes: s.notes,
      swim_role: s.swim_role,
      discipline_id: s.discipline_id,
    })),
  );

  if (segInsErr) {
    console.error("[duplicatePiece] inserción de series:", segInsErr);
    // Sin series la copia es una cáscara: se retira antes de devolver el error.
    await supabase.from("workout_sessions").delete().eq("id", copyRow.id);
    return {
      ok: false,
      error: "No se pudieron copiar las series. No se ha creado nada.",
    };
  }

  updateTag(`library:templates:${user.id}`);
  updateTag(`library:sessions:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, session_id: copyRow.id };
}

/* -------------------------------------------------------------------------- */
/* borrarPieza                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Borra una pieza o sesión PROPIA de la biblioteca (nunca lo compartido, ni lo
 * que algo usa). La lógica y sus guardas, en `lib/library/piece-delete-core.ts`.
 */
export async function borrarPieza(
  sessionId: string,
): Promise<ActionResult<{ nombre: string }>> {
  const user = await requireCoach();
  const id = z.string().uuid("Id de pieza no válido").safeParse(sessionId);
  if (!id.success) return { ok: false, error: "Id de pieza no válido." };

  const supabase = await createClient();
  const r = await borrarPiezaPropia(
    supabase as unknown as Parameters<typeof borrarPiezaPropia>[0],
    user.id,
    id.data,
  );
  if (!r.ok) return r;

  updateTag(`library:templates:${user.id}`);
  updateTag(`library:sessions:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true, nombre: r.nombre };
}
