"use server";

/**
 * Guardado y ASOCIACIÓN de las piezas de calentamiento (y vuelta a la calma)
 * que propone el copiloto — en LAS TRES DISCIPLINAS.
 *
 * DÓNDE ATERRIZAN — se reutiliza el modelo que YA existe, no se inventa otro:
 *  · Cada pieza aceptada se guarda como un `workout_sessions` con
 *    `kind='template'` (la misma forma que las 15 plantillas del seed) +
 *    UN `session_segments` con `segment_kind='warmup'|'cooldown'` y la notación
 *    en `custom_description`. `owner_user_id` = el coach (las del seed son del
 *    sistema, con owner NULL).
 *  · Así aparecen automáticamente en el selector manual que ya existe
 *    (`components/library/block-warmup-cooldown-picker.tsx`, que lee las
 *    plantillas de la disciplina) y las resuelve
 *    `lib/library/warmup-cooldown-resolver.ts` en la cadena
 *    override → default del bloque → ninguno.
 *
 * LA DISCIPLINA ENTRA POR PARÁMETRO, Y ES OBLIGATORIA.
 *  · Nació clavada a natación (`.eq("code", "natacion")` a mano) y por eso el
 *    botón «Guardar en biblioteca» del panel del agente salía deshabilitado en
 *    bici y carrera: no era una limitación del modelo, era esta línea.
 *  · `discipline_code` NO tiene default. Un default silencioso a natación
 *    convierte un llamante que se olvida del campo en piezas de bici guardadas
 *    en la biblioteca de nado — un error invisible hasta que alguien abre el
 *    picker y no encuentra nada. Mejor un fallo de validación ruidoso.
 *
 * LA MEDIDA ES LA DE LA DISCIPLINA — natación en METROS, bici y carrera en
 * SEGUNDOS.
 *  · La entrada trae `total_amount` (no `total_volume_m`: ese nombre mentía en
 *    dos de las tres disciplinas) y el destino lo decide la disciplina, con el
 *    MISMO vocabulario que ya usan `lib/library/warmup-doctrine.ts`
 *    (`WarmupMeasureUnit`), el resolutor y `lib/library/warmup-picker.ts`
 *    (`PiezaCandidata.totalAmount`).
 *  · `"meters"` → `session_segments.volume_meters`;
 *    `"seconds"` → `session_segments.duration_seconds`.
 *    Escribir una duración en la columna de metros no es un detalle cosmético:
 *    es un dato corrupto que el selector lee como tamaño de la pieza y con el
 *    que ordena candidatas.
 *
 * DECISIÓN DE PRODUCTO — QUÉ PASA CUANDO SE ACEPTAN VARIOS (documentada aquí a
 * propósito, es la pregunta que hace el coach al ver la card):
 *  · Un bloque solo tiene UN `default_warmup_session_id`. Si el coach acepta
 *    varias propuestas y pidió asociarlas a un bloque, se asocia la PRIMERA
 *    (`attach_index`, por defecto 0 — la card deja elegir cuál) y el resto se
 *    quedan GUARDADAS en la biblioteca de calentamientos, disponibles para el
 *    picker manual y para cualquier otro bloque. Ninguna se pierde y ninguna
 *    pisa a otra.
 *  · La asociación es un `update` sobre `workout_blocks`, con las MISMAS
 *    comprobaciones de propiedad que el picker manual: se delega en
 *    `updateBlockWarmupCooldown` en vez de duplicar el guard (un bloque
 *    canónico —owner NULL— no se puede tocar).
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buscarPiezaPorFirma, firmaDePieza } from "@/lib/library/piezas/firma-de-pieza";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-doctrine";
import { SWIM_ROLES } from "@/lib/library/piece-series-order";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Schema                                                                      */
/* -------------------------------------------------------------------------- */

/** Mismo vocabulario y misma forma que el resto de actions de la biblioteca. */
const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;

type CodigoDisciplina = (typeof DISCIPLINE_CODES)[number];

/**
 * UNA PARTE de la pieza. `session_segments` en su forma mínima: su texto, su
 * medida y su papel. **Nunca un árbol parseado** — la misma raya que dibujó la
 * importación de TrainingPeaks, y la que hace que encadenar partes no rompa el
 * escalado por nivel.
 */
const parteSchema = z.object({
  text: z.string().trim().min(1, "Una parte no puede estar vacía").max(4000),
  /** En la medida de su disciplina (metros en nado, segundos en bici/carrera). */
  amount: z.number().int().positive().nullish(),
  swim_role: z.enum(SWIM_ROLES).nullable().optional(),
});

const proposalSchema = z.object({
  name: z.string().trim().min(1, "La pieza necesita un nombre").max(120),
  /** Notación legible de la pieza (va a `session_segments.custom_description`). */
  text: z.string().trim().min(1, "La pieza no tiene contenido").max(4000),
  /**
   * Tamaño total de la pieza EN LA MEDIDA DE SU DISCIPLINA: metros en natación,
   * segundos en bici y carrera. El nombre es genérico a propósito — el que
   * tenía antes (`total_volume_m`) obligaba al llamante de bici a meter
   * segundos en un campo que decía metros.
   */
  total_amount: z.number().int().positive().nullish(),
  /** Rationale/nota del copiloto (va a `workout_sessions.notes`). */
  rationale: z.string().trim().max(2000).nullish(),
  /**
   * LAS N PARTES, cuando el llamante las tiene. **Esto cierra el hueco que este
   * módulo llevaba declarado en voz alta** («UNA serie. HUECO CONOCIDO, no
   * descuido»): la card del copiloto solo transporta texto plano, pero el panel
   * de composición de la ficha del bloque SÍ compone varias partes y necesitaba
   * un sitio donde aterrizar sin inventarse otra action.
   *
   * Opcional a propósito: sin `series` se guarda UNA parte con `text` y
   * `total_amount`, que es exactamente lo que hacía antes. Ningún llamante
   * existente cambia.
   */
  series: z
    .array(parteSchema)
    .min(1, "Una pieza necesita al menos una parte")
    .max(20, "Veinte partes es el techo: eso ya es una sesión, no una pieza")
    .optional(),
});

const saveWarmupsSchema = z.object({
  /** OBLIGATORIA y sin default: ver la cabecera del módulo. */
  discipline_code: z.enum(DISCIPLINE_CODES),
  /**
   * `suave`: el suave ENTRE bloques de una serie (M16, 21-dic). Se guarda como
   * las otras piezas, con su firma, pero no se cuelga del nivel: lo cuelga del
   * peldaño `peldano_suaves` (`lib/library/piezas/suaves-del-peldano.ts`).
   */
  kind: z.enum(["warmup", "cooldown", "suave"]),
  /**
   * Bloque de catálogo al que asociar la pieza elegida. Puede venir como
   * `workout_blocks.id` (numérico) — es lo que resuelve la action a partir del
   * `workouts.id` que devuelve la tool.
   */
  attach_to_block_id: z.number().int().positive().nullish(),
  /** Índice (0-based) de la propuesta que se asocia al bloque. Default 0. */
  attach_index: z.number().int().min(0).default(0),
  proposals: z.array(proposalSchema).min(1, "No hay ninguna pieza que guardar."),
  /**
   * Piezas compartidas (fase 6, 20-dic): si ya hay una igual (por su firma),
   * la suya o una compartida, se usa ésa y no se crea otra. Solo la pide la
   * ventana «Meter un entreno»; sin la columna `firma` no hace nada.
   */
  reusar_por_firma: z.boolean().optional(),
});

export type SaveWarmupsInput = z.input<typeof saveWarmupsSchema>;

export interface SaveWarmupsData {
  /** `reusada`: ya existía (por firma) y no se ha creado; NUNCA se borra al deshacer. */
  saved: Array<{ session_id: string; name: string; reusada?: boolean }>;
  /** Sesión que quedó asociada al bloque como default (null si no se pidió). */
  attached_session_id: string | null;
  attached_block_id: number | null;
  /** Aviso no bloqueante: se guardó todo pero la asociación falló. */
  attach_warning?: string;
}

/** Nombre de la disciplina para los mensajes que lee el entrenador. */
const NOMBRE_DISCIPLINA: Record<CodigoDisciplina, string> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

/* -------------------------------------------------------------------------- */
/* Action                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Persiste las piezas aceptadas como plantillas del coach y, si se pidió,
 * asocia UNA de ellas al bloque como calentamiento/vuelta a la calma por
 * defecto. Ver la cabecera del módulo para la decisión de "varios aceptados".
 *
 * El guardado y la asociación son pasos SEPARADOS a propósito: si la asociación
 * falla (bloque canónico, sin permisos), las piezas ya guardadas NO se pierden
 * — se devuelven con un `attach_warning` en vez de un error total.
 */
export async function saveWarmupsToLibrary(
  input: SaveWarmupsInput,
): Promise<ActionResult<SaveWarmupsData>> {
  const user = await requireCoach();

  const parsed = saveWarmupsSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // La disciplina que falta o no existe merece su propio mensaje: el genérico
    // de zod para un enum sale en inglés y no dice cuáles son los válidos.
    if (issue?.path[0] === "discipline_code") {
      return {
        ok: false,
        error: "Falta la disciplina de la pieza (natacion, ciclismo o carrera).",
      };
    }
    return { ok: false, error: issue?.message ?? "Datos no válidos." };
  }
  const { discipline_code, kind, proposals, attach_to_block_id, attach_index, reusar_por_firma } =
    parsed.data;
  if (kind === "suave" && attach_to_block_id != null) {
    return { ok: false, error: "Un suave entre bloques no se cuelga del nivel: va en su peldaño." };
  }
  // La parte del suave: `session_segments.segment_kind` no tiene «suave» (su
  // CHECK de 2026-05: warmup, main, cooldown, transition, free) y no se toca
  // en producción por esto; el tipo de la pieza ya lo dice `piece_kind`.
  const segmentKind = kind === "suave" ? "free" : kind;

  // La unidad sale de la doctrina, no de un `if` local: es la MISMA función que
  // usan el resolutor, el selector y los proponedores para decidir si una pieza
  // se mide en metros o en segundos. Duplicarla aquí sería la cuarta copia.
  const { measure } = scalingConfigForDiscipline(discipline_code);
  const esNatacion = discipline_code === "natacion";

  const supabase = await createClient();

  // `maybeSingle` y no `single`: con `single` una consulta que falla y una
  // disciplina que no existe devuelven lo mismo, y el coach lee "no hay datos"
  // cuando lo que hubo fue un error. Aquí se distinguen.
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", discipline_code)
    .maybeSingle();
  if (discErr) {
    console.error("[saveWarmupsToLibrary] discipline lookup:", discErr);
    return {
      ok: false,
      error: `Falló la consulta de disciplinas al buscar «${NOMBRE_DISCIPLINA[discipline_code]}».`,
    };
  }
  if (!discRow) {
    return {
      ok: false,
      error: `No existe la disciplina «${NOMBRE_DISCIPLINA[discipline_code]}» en el catálogo.`,
    };
  }

  const saved: SaveWarmupsData["saved"] = [];

  for (const p of proposals) {
    /* LAS PARTES DE ESTA PIEZA, en una sola forma.
     *
     * Con `series` son las que compuso él; sin `series` es UNA parte hecha con
     * `text` + `total_amount`, que es literalmente lo que se guardaba antes.
     * A partir de aquí el resto del guardado no distingue los dos casos: se
     * escribe siempre una lista de partes con su posición. */
    const partes = p.series ?? [
      { text: p.text, amount: p.total_amount ?? null, swim_role: undefined },
    ];

    /* El tamaño de la CABECERA es la suma de lo medido, no un número aparte.
     * Con partes sin medir la suma NO es el total y no se finge que lo sea:
     * si falta alguna medida, la cabecera se queda sin cifra en vez de
     * guardar por lo bajo un total que el selector leería como bueno. */
    const medidas = partes.map((s) => s.amount ?? null);
    const faltaAlgunaMedida = medidas.some((m) => m == null || !(m > 0));
    const sumaDeLasPartes = faltaAlgunaMedida
      ? null
      : medidas.reduce<number>((a, b) => a + (b ?? 0), 0);
    const totalDeLaPieza =
      p.series != null ? sumaDeLasPartes : (p.total_amount ?? null);

    // ── ¿Ya hay una igual? (piezas compartidas, fase 6) ───────────────────
    const firma = reusar_por_firma ? firmaDePieza(partes.map((x) => x.text), discipline_code) : null;
    let conFirma = false;
    if (firma) {
      const igual = await buscarPiezaPorFirma(supabase, {
        firma,
        disciplineId: discRow.id,
        pieceKind: kind,
        userId: user.id,
      });
      if (igual.disponible && igual.id) {
        saved.push({ session_id: igual.id, name: p.name, reusada: true });
        continue;
      }
      conFirma = igual.disponible;
    }

    const { data: sessionRow, error: sessionErr } = await supabase
      .from("workout_sessions")
      .insert({
        ...(conFirma && firma ? { firma } : {}),
        // `template`: es una pieza reutilizable de calentamiento, no una sesión
        // de entrenamiento — es lo que lee el picker de bloques.
        kind: "template",
        // `piece_kind` NO estaba, y era el motivo de que estas piezas NUNCA
        // aparecieran en el picker de bloques pese a que la cabecera de este
        // módulo prometía que sí: las dos consultas del selector filtran por
        // `piece_kind` (`.in([...])` en la ficha del bloque, `.eq("cooldown")`
        // en la vuelta a la calma) y la columna no tiene default ni trigger
        // (`NULL = sesión normal`). Se guardaban y solo se podían enganchar por
        // el camino explícito `attach_to_block_id`.
        piece_kind: kind,
        owner_user_id: user.id,
        discipline_id: discRow.id,
        name: p.name,
        notes: p.rationale ?? null,
        // La cabecera solo tiene hueco para SEGUNDOS
        // (`total_duration_estimate_s`), y el picker pinta ahí el tamaño de
        // cada candidata. En bici y carrera la cantidad YA son segundos, así
        // que se rellena; en natación son metros y convertirlos pediría un
        // ritmo que aquí no consta — inventarlo sería fabricar un dato.
        total_duration_estimate_s: measure === "seconds" ? totalDeLaPieza : null,
      })
      .select("id")
      .single();

    if (sessionErr || !sessionRow) {
      console.error("[saveWarmupsToLibrary] session insert:", sessionErr);
      // Rollback best-effort de lo ya insertado en ESTA llamada: o entra la
      // tanda entera o no entra nada (el coach ve una lista, no un a medias).
      for (const s of saved) {
        if (s.reusada) continue;
        await supabase.from("workout_sessions").delete().eq("id", s.session_id);
      }
      // 23505 = la firma ya está (índice `workout_sessions_firma_por_dueno`).
      // Sin la migración 20261221100000 el índice no lleva la disciplina: la
      // misma forma ya guardada en OTRO deporte choca aunque aquí no se reuse.
      if (sessionErr?.code === "23505" && conFirma) {
        return {
          ok: false,
          error: `«${p.name}» tiene la misma forma que una pieza que ya tienes en otro deporte, y la base aún no las distingue por deporte (falta aplicar la migración 20261221100000_piezas_firma_por_disciplina.sql). No se ha guardado.`,
        };
      }
      return { ok: false, error: "No se ha podido guardar la pieza en la biblioteca." };
    }

    /* LAS PARTES, UNA FILA CADA UNA, EN ORDEN.
     *
     * Hasta el 2026-08-26 esto escribía SIEMPRE una sola fila, y el hueco
     * estaba declarado aquí mismo en voz alta: la card del copiloto
     * (`components/chat/swim-warmups-card.tsx`) solo transporta el texto plano
     * de la propuesta, así que no había N partes que escribir. Ese llamante
     * sigue igual —una parte— y el que sí las tiene, el panel de composición
     * de la ficha del bloque, ya puede mandarlas.
     *
     * Lo que se escribe de cada parte son TRES campos: su texto, su medida y su
     * papel. Ni `structure` ni nada derivado del texto: esta action no llama a
     * ningún parser y `session_segments` no tiene columna de estructura, así
     * que no hay árbol que un guardado pueda pisar. */
    const { error: segErr } = await supabase.from("session_segments").insert(
      partes.map((s, i) => ({
        session_id: sessionRow.id,
        position: i + 1,
        segment_kind: segmentKind,
        workout_id: null,
        custom_description: s.text,
        // LA CANTIDAD VA A LA COLUMNA DE SU MEDIDA. La otra queda NULL: una
        // pieza de bici con 900 en `volume_meters` se leería como 900 m de nado.
        duration_seconds: measure === "seconds" ? (s.amount ?? null) : null,
        volume_meters: measure === "meters" ? (s.amount ?? null) : null,
        notes: null,
        // `swim_role` es el detalle FINO de natación (así lo declara el
        // comentario de la propia columna: «NULL = … o no es de natación»). En
        // bici y carrera no significa nada y ponerlo sería ruido con forma de
        // dato. En natación sí importa: sin papel, la parte es invisible para la
        // regla de zona del ajuste (que mira `swim_role === 'preset'`).
        //
        // EL PAPEL QUE ÉL PONE MANDA. El respaldo —preparación para todas—
        // solo se usa cuando no viene ninguno, que es el caso de la pieza de
        // una parte: una pieza de una sola parte es preparación por definición,
        // no hay activación separada que proteger.
        // Un suave entre bloques no es ni calentamiento ni vuelta: sin papel.
        swim_role: esNatacion && kind !== "suave"
          ? (s.swim_role ?? (kind === "warmup" ? "warmup" : "cooldown"))
          : (s.swim_role ?? null),
      })),
    );

    if (segErr) {
      console.error("[saveWarmupsToLibrary] segment insert:", segErr);
      await supabase.from("workout_sessions").delete().eq("id", sessionRow.id);
      for (const s of saved) {
        if (s.reusada) continue;
        await supabase.from("workout_sessions").delete().eq("id", s.session_id);
      }
      return { ok: false, error: "No se ha podido guardar el contenido de la pieza." };
    }

    saved.push({ session_id: sessionRow.id, name: p.name });
  }

  // ── Asociación al bloque (opcional) ────────────────────────────────────────
  let attachedSessionId: string | null = null;
  let attachWarning: string | undefined;

  if (attach_to_block_id != null) {
    const idx = Math.min(attach_index, saved.length - 1);
    const chosen = saved[idx];
    const res = await updateBlockWarmupCooldown({
      blockId: attach_to_block_id,
      ...(kind === "warmup"
        ? { default_warmup_session_id: chosen.session_id }
        : { default_cooldown_session_id: chosen.session_id }),
    });
    if (res.ok) {
      attachedSessionId = chosen.session_id;
    } else {
      // Las piezas YA están guardadas: no se tira la tanda por no poder asociar.
      attachWarning = `Las piezas se guardaron, pero no se pudieron asociar al bloque #${attach_to_block_id}: ${res.error}`;
    }
  }

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  if (attach_to_block_id != null) {
    revalidatePath(`/library/blocks/${attach_to_block_id}`, "page");
  }

  return {
    ok: true,
    data: {
      saved,
      attached_session_id: attachedSessionId,
      attached_block_id: attachedSessionId ? (attach_to_block_id ?? null) : null,
      attach_warning: attachWarning,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Resolución workouts.id → workout_blocks.id                                  */
/* -------------------------------------------------------------------------- */

/**
 * La tool `propose_swim_warmups` referencia el entreno por `workouts.id` (que
 * es lo que el coach ve y lo que usan el resto de tools de natación), pero la
 * asociación vive en `workout_blocks.default_warmup_session_id`. Esta action
 * traduce de uno a otro para que la card pueda pedir la asociación sin conocer
 * el modelo de datos. Es agnóstica de disciplina: la traducción es la misma en
 * las tres.
 */
export async function resolveBlockIdForWorkout(
  workoutId: number,
): Promise<ActionResult<{ block_id: number }>> {
  await requireCoach();
  if (!Number.isInteger(workoutId) || workoutId <= 0) {
    return { ok: false, error: "Id de entreno no válido." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workouts")
    .select("block_id")
    .eq("id", workoutId)
    .maybeSingle();

  if (error) {
    console.error("[resolveBlockIdForWorkout]", error);
    return { ok: false, error: "No se pudo resolver el bloque del entreno." };
  }
  if (!data) return { ok: false, error: "Entreno no encontrado." };
  return { ok: true, data: { block_id: data.block_id } };
}
