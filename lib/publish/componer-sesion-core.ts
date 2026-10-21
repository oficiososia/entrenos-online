/**
 * LA SESIÓN COMPLETA DE UNA ASIGNACIÓN, LISTA PARA COPIAR Y PARA PUBLICAR.
 * **Solo lee.** Recibe el cliente de Supabase (con la RLS del entrenador).
 *
 * ── QUIÉN LO LLAMA (21-oct) ─────────────────────────────────────────────────
 * Vivía entero dentro de la acción `copiar-sesion-actions.ts`. Se trajo aquí
 * para que el MISMO compositor sirva a las tres puertas: copiar una sesión
 * (la ficha, «el entreno entero»), copiar un día o una semana para pegar en
 * TrainingPeaks (`componerSesionesParaPegar`) y publicar la semana en
 * intervals.icu (`publish-icu-actions.ts`). Hasta hoy la publicación componía
 * por su cuenta y se dejaba el resto de una sesión pedida («Pide un entreno»),
 * el escalado del calentamiento y el marco del hueco del grupo: lo que llegaba
 * al reloj no era lo que él copiaba. Las acciones quedan finas.
 *
 * ── EL AGUJERO QUE CIERRA ───────────────────────────────────────────────────
 * Su encargo del 2026-08-16: *«cuando lo exporte desde la periodización,
 * COMPLETO, FUNCIONAL y con su entreno de calentamiento y enfriamiento»*.
 *
 * Lo que pasaba hasta hoy es el patrón clásico de esta casa —una regla
 * construida sin llamante—, y medido:
 *  · `composeTrainingPeaksSession` y `pieceToTrainingPeaks` ya existían, con
 *    test, y sabían componer calentamiento + principal + vuelta a la calma.
 *  · Pero `pieceToTrainingPeaks` NO tenía un solo llamante fuera de la ficha
 *    del bloque de la biblioteca.
 *  · Y en la periodización, `workout_blocks.default_warmup_session_id` /
 *    `default_cooldown_session_id` solo se usaban para PRERRELLENAR el
 *    desplegable de override: nunca se resolvían a segmentos ni a texto en
 *    ninguna vía de exportación. Para un *workout suelto* —el caso normal del
 *    calendario— el `.zwo`, el CSV, el texto de TrainingPeaks e intervals.icu
 *    llevaban UN único segmento principal. El atleta recibía la serie a pelo,
 *    sin calentar y sin soltar.
 *
 * Esta acción es el llamante que faltaba: resuelve las piezas efectivas del
 * bloque a los DOS textos del modelo dual y devuelve además el CONTEXTO DE
 * EJECUCIÓN del entreno («subiendo puerto»), que tampoco llegaba a ninguna vía.
 *
 * ── EL RESTO DE UNA SESIÓN PEDIDA (16-oct, «Pide un entreno») ───────────────
 * Si la sesión se puso con la duración que él pidió (`duracion_pedida_s` =
 * `workout_assignments.planned_duration_s`), el peldaño solo trae la principal
 * y el resto hasta esa duración va en Z1-Z2: la mitad DELANTE del
 * calentamiento y la otra mitad DELANTE de la vuelta a la calma. La cuenta es
 * la del pop-up (`lib/library/pedido/relleno.ts`), y cuándo no hay resto
 * (nado; un bloque con otra duración, que ya reescala la principal) lo decide
 * ese módulo.
 *
 * ── EL MARCO EDITADO (17-oct, «lo que se copia» editable) ───────────────────
 * Si la fila lleva el marco que él editó en «Pide un entreno»
 * (`marco_editado`: lo de antes y lo de después de la principal), la sesión
 * es ESE marco + la principal de SU nivel, en vez del calculado: lo de antes
 * va en el sitio del calentamiento, lo de después en el de la vuelta, y no
 * hay resto aparte (ya lo dijo él). Sin él, todo como siempre.
 *
 * ── LO QUE NO HACE, A PROPÓSITO ─────────────────────────────────────────────
 * No escribe NADA (ni en `workouts`, ni en `workout_assignments`, ni en
 * `session_segments`) y no publica nada en ningún destino externo: publicar es
 * una acción del entrenador y tiene su propio camino (`publish-icu-actions.ts`,
 * que usa ESTE compositor para que lo publicado sea lo copiado). Aquí solo se
 * compone texto. Delega el formateo en `lib/workouts/trainingpeaks-format.ts`
 * y el escalado en `lib/library/warmup-cooldown-resolver.ts`; el texto final
 * de una sesión, un día o una semana lo arma `lib/publish/sesion-para-pegar.ts`.
 */

import { z } from "zod";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  pieceToTrainingPeaks,
  type PieceSegment,
  type TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import {
  resolveWarmupCooldown,
  resolveScaledWarmupSegments,
  type OrigenDePieza,
} from "@/lib/library/warmup-cooldown-resolver";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-doctrine";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { rellenoHastaLaDuracion, type RellenoDeLaSesion } from "@/lib/library/pedido/relleno";
import { medidaDelMarco, type MedidaDelMarco } from "@/lib/grupos/marco-del-grupo";
import { marcoEditadoSchema, piezasDelMarco } from "@/lib/workouts/marco-editado";
import { esPrimeraSesionDeNado, textoDeLaLineaDeGomas, yaLlevaGomas } from "@/lib/publish/linea-de-gomas";
import { leerAsignacionesDelDia } from "@/lib/publish/gomas-del-dia-queries";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/** Lo que necesita `CopyToTrainingPeaks` para copiar la sesión entera. */
export interface SesionCompletaParaCopiar {
  calentamiento: TrainingPeaksDual | null;
  vueltaALaCalma: TrainingPeaksDual | null;
  /**
   * El contexto de ejecución del entreno principal («subiendo puerto»), o
   * `null`. Va aparte del dual porque no es ni estructura ni prosa: es cómo se
   * hace el entreno, y hasta hoy no llegaba a ninguna de las dos vías.
   */
  contexto: string | null;
  /**
   * De dónde sale cada pieza, para poder decirlo en pantalla sin mentir.
   *
   * `"whole_workout"` y `"none"` traen las dos un `null` y NO son lo mismo: el
   * primero es una decisión del entrenador («este bloque es la sesión entera»)
   * y el segundo un hueco. La pantalla los distingue para no invitarle a poner
   * un calentamiento a un bloque que él ha dicho que no lo lleva.
   */
  origenCalentamiento: OrigenDePieza;
  origenVueltaALaCalma: OrigenDePieza;
  /**
   * El resto hasta la duración pedida, ya DENTRO de `calentamiento` (delante)
   * y de `vueltaALaCalma` (delante); aquí aparte para quien quiera decirlo.
   * `null` = no hay resto.
   */
  relleno: RellenoDeLaSesion | null;
  /**
   * La línea de gomas de hombro que ya va DENTRO de `calentamiento` (delante):
   * la primera sesión de nado del día la lleva (decisión del entrenador,
   * 19-oct-2026; `lib/publish/linea-de-gomas.ts`). Derivada al leer, no se
   * guarda. `null` = no le toca, o ya la tenía escrita. Aparte para quien
   * compone el texto de la sesión por otro camino (la ficha) y quiere la misma.
   */
  lineaDeGomas?: string | null;
}

/**
 * La sesión con el marco que él editó: lo de antes en el sitio del
 * calentamiento y lo de después en el de la vuelta (texto, una parte por
 * línea), sin resto aparte.
 */
function sesionConMarcoEditado(
  base: SesionCompletaParaCopiar,
  marco: z.infer<typeof marcoEditadoSchema>,
): SesionCompletaParaCopiar {
  const p = piezasDelMarco(marco);
  return {
    ...base,
    calentamiento: p.antes ? { laps: p.antes, description: "" } : null,
    vueltaALaCalma: p.despues ? { laps: p.despues, description: "" } : null,
    relleno: null,
  };
}

/**
 * La línea de gomas delante del calentamiento, salvo que el entrenador ya
 * escribiera las gomas (en la principal o en el calentamiento): sin doble línea.
 */
function conLaLineaDeGomas(
  sesion: SesionCompletaParaCopiar,
  linea: string | null,
  principal: string | null,
): SesionCompletaParaCopiar {
  if (!linea || yaLlevaGomas([principal, sesion.calentamiento?.laps, sesion.calentamiento?.description])) {
    return { ...sesion, lineaDeGomas: null };
  }
  return { ...sesion, calentamiento: conDelante(sesion.calentamiento, linea), lineaDeGomas: linea };
}

/** Pone `linea` delante de los laps de una pieza (o la crea si no la hay). */
function conDelante(pieza: TrainingPeaksDual | null, linea: string | null): TrainingPeaksDual | null {
  if (!linea) return pieza;
  if (!pieza) return { laps: linea, description: "" };
  return { ...pieza, laps: pieza.laps.trim() ? [linea, pieza.laps].join("\n") : linea };
}

export const entradaSchema = z.object({
  /** `workouts.id` del entreno principal de la asignación. */
  workout_id: z.number().int().positive(),
  /** `workout_assignments.override_warmup_session_id`, si la asignación lo tiene. */
  override_warmup_session_id: z.string().uuid().nullable().optional(),
  override_cooldown_session_id: z.string().uuid().nullable().optional(),
  /** La duración con la que se puso (`planned_duration_s`): trae el resto en Z1-Z2. */
  duracion_pedida_s: z.number().int().positive().nullable().optional(),
  /**
   * `workout_assignments.id`, si se compone una fila concreta: si viene de un
   * hueco del grupo (bici o carrera, con duración pedida), el calentamiento y
   * el resto salen del entreno de referencia del hueco (`marco-del-grupo.ts`).
   */
  assignment_id: z.string().uuid().nullable().optional(),
  /** `workout_assignments.marco_editado`: el marco que él editó; manda sobre el calculado. */
  marco_editado: marcoEditadoSchema.nullable().optional(),
  /**
   * ¿Es la primera sesión de nado de su día? Lo dice quien ya tiene el día en
   * memoria (copiar un día o una semana, publicar la semana, el día del grupo)
   * con `esPrimeraSesionDeNado`; sin él se lee de la base por `assignment_id`.
   */
  primera_de_nado_del_dia: z.boolean().optional(),
});

export type ComponerSesionInput = z.input<typeof entradaSchema>;

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/** Una fila de `session_segments` con su workout embebido, si lo tiene. */
interface FilaSegmento {
  position: number;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  swim_role: string | null;
  workouts: Embed<{ structure: unknown; description: string | null }>;
}

const SELECT_SEGMENTOS =
  "position, custom_description, duration_seconds, volume_meters, swim_role, workouts(structure, description)";

/**
 * Filas de una pieza → `PieceSegment[]`, ordenadas por posición.
 *
 * `servidas` es el subconjunto que el ajuste deja pasar (mecánica (a): se
 * sirven menos series) con su texto posiblemente reescrito (mecánica (b): los
 * mismos números, más pequeños). Se casa por ÍNDICE dentro del array ya
 * ordenado, nunca por posición — es el contrato que documenta
 * `resolveScaledWarmupSegments`. Mismo criterio que la ficha del bloque en la
 * biblioteca, para que la misma pieza copiada desde los dos sitios diga lo
 * mismo.
 */
/**
 * La medida del entreno de REFERENCIA del hueco del grupo del que viene la
 * fila (`workout_assignments.group_slot_id` → `group_plan_slots.workout_id`),
 * o `null` si la fila no viene de un hueco o el hueco no tiene entreno. Un
 * fallo de lectura se registra y deja el marco del atleta: es la cuenta de
 * siempre, no un «no hay datos» inventado.
 */
async function referenciaDelHueco(
  supabase: SupabaseClient,
  assignmentId: string,
  measure: "meters" | "seconds",
): Promise<(MedidaDelMarco & { disciplina: string | null }) | null> {
  const fila = await supabase.from("workout_assignments").select("group_slot_id").eq("id", assignmentId).maybeSingle();
  if (fila.error) {
    console.error("[componerSesionParaCopiar] fallo leyendo la fila (marco del grupo):", fila.error);
    return null;
  }
  const slotId = fila.data?.group_slot_id;
  if (!slotId) return null;
  const hueco = await supabase.from("group_plan_slots").select("workout_id").eq("id", slotId).maybeSingle();
  if (hueco.error) {
    console.error("[componerSesionParaCopiar] fallo leyendo el hueco del grupo:", hueco.error);
    return null;
  }
  const refId = hueco.data?.workout_id;
  if (refId == null) return null;
  const ref = await supabase
    .from("workouts")
    .select("workout_blocks(target_duration_seconds, target_volume_meters, disciplines(code), athlete_levels(n))")
    .eq("id", refId)
    .maybeSingle();
  if (ref.error) {
    console.error("[componerSesionParaCopiar] fallo leyendo el entreno de referencia del hueco:", ref.error);
    return null;
  }
  const b = pick(
    ref.data?.workout_blocks as Embed<{
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
      disciplines: Embed<{ code: string }>;
      athlete_levels: Embed<{ n: number }>;
    }>,
  );
  if (!b) return null;
  return {
    disciplina: pick(b.disciplines)?.code ?? null,
    tamanoPrincipal: (measure === "meters" ? b.target_volume_meters : b.target_duration_seconds) ?? null,
    nivel: pick(b.athlete_levels)?.n ?? null,
  };
}

function aSegmentosDePieza(
  filas: FilaSegmento[] | null,
  servidas?: Array<{ index: number; text: string }>,
): PieceSegment[] {
  const ordenadas = (filas ?? []).slice().sort((a, b) => a.position - b.position);
  const porIndice = servidas != null ? new Map(servidas.map((s) => [s.index, s.text])) : null;
  return ordenadas
    .map((fila, idx) => {
      const w = pick(fila.workouts);
      // Un segmento que apunta a un `workout` queda fuera del ajuste: el
      // resolutor no reescribe árboles de pasos, solo notación de texto.
      const servido = w == null ? porIndice?.get(idx) : undefined;
      const fuera = porIndice != null && w == null && !porIndice.has(idx);
      return {
        fuera,
        seg: {
          structure: w?.structure,
          text: servido ?? w?.description ?? fila.custom_description ?? null,
        } satisfies PieceSegment,
      };
    })
    .filter((r) => !r.fuera)
    .map((r) => r.seg);
}

/**
 * Compone la sesión completa de una asignación para el portapapeles.
 *
 * Precedencia de las piezas: el override de la asignación gana al defecto del
 * bloque (`resolveWarmupCooldown`, la MISMA función que ya usa el desplegable
 * de la ficha — no una regla nueva y paralela).
 */
export async function componerSesionConCliente(
  supabase: SupabaseClient,
  entrada: ComponerSesionInput,
): Promise<ActionResult<SesionCompletaParaCopiar>> {
  const parsed = entradaSchema.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, error: "Petición inválida para componer la sesión." };
  }
  const { workout_id, override_warmup_session_id, override_cooldown_session_id, duracion_pedida_s, assignment_id } = parsed.data;

  const entrenoRes = await supabase
    .from("workouts")
    .select(
      "id, description, execution_notes, workout_blocks(id, default_warmup_session_id, default_cooldown_session_id, is_whole_workout, target_duration_seconds, target_volume_meters, disciplines(code), zones(code), athlete_levels(n))",
    )
    .eq("id", workout_id)
    .maybeSingle();

  // Un fallo de consulta NUNCA se sirve como «no hay datos» (P0 del proyecto).
  if (entrenoRes.error) {
    console.error("[componerSesionParaCopiar] fallo leyendo el entreno:", entrenoRes.error);
    return { ok: false, error: "No se pudo leer el entreno para componer la sesión." };
  }
  if (!entrenoRes.data) {
    return { ok: false, error: `El entreno #${workout_id} no existe o no es tuyo.` };
  }

  const bloque = pick(
    entrenoRes.data.workout_blocks as Embed<{
      id: number;
      default_warmup_session_id: string | null;
      default_cooldown_session_id: string | null;
      is_whole_workout: boolean | null;
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
      disciplines: Embed<{ code: string }>;
      zones: Embed<{ code: string }>;
      athlete_levels: Embed<{ n: number }>;
    }>,
  );

  const disciplina = pick(bloque?.disciplines)?.code;
  const contexto = isDisciplineCode(disciplina)
    ? contextoDeEjecucion({
        description: entrenoRes.data.description,
        executionNotes: entrenoRes.data.execution_notes,
        disciplineCode: disciplina,
      })
    : null;

  const resolucion = resolveWarmupCooldown(
    override_warmup_session_id ?? null,
    override_cooldown_session_id ?? null,
    bloque?.default_warmup_session_id ?? null,
    bloque?.default_cooldown_session_id ?? null,
    bloque?.is_whole_workout ?? null,
  );

  const vacio: SesionCompletaParaCopiar = {
    calentamiento: null,
    vueltaALaCalma: null,
    contexto,
    origenCalentamiento: resolucion.warmup_source,
    origenVueltaALaCalma: resolucion.cooldown_source,
    relleno: null,
  };

  // Sin disciplina no se puede formatear ninguna pieza (fuerza, libre): se
  // devuelve el contexto y nada más, que es la verdad de lo que hay.
  if (!isDisciplineCode(disciplina)) return { ok: true, data: vacio };

  // El marco que él editó manda sobre el calculado: su antes, la principal de
  // ESTE peldaño (la de su nivel) y su después.
  // LA LÍNEA DE GOMAS (19-oct): solo en nado y solo en la PRIMERA sesión de
  // nado de su día. Hace falta saber las otras asignaciones del día, y esta
  // acción solo trae una: se leen aquí (una lectura plana, solo en nado).
  let lineaDeGomas: string | null = null;
  if (disciplina === "natacion" && parsed.data.primera_de_nado_del_dia != null) {
    // Quien llama ya sabe las sesiones del día (la semana entera en memoria):
    // no hace falta volver a leerlas.
    if (parsed.data.primera_de_nado_del_dia) lineaDeGomas = textoDeLaLineaDeGomas();
  } else if (disciplina === "natacion" && assignment_id) {
    const dia = await leerAsignacionesDelDia(supabase, assignment_id);
    if (!dia.ok) {
      console.error("[componerSesionParaCopiar] fallo leyendo las sesiones del día (gomas):", dia.error);
      return { ok: false, error: "No se pudo comprobar si es la primera sesión de nado del día." };
    }
    if (esPrimeraSesionDeNado(dia.propia, dia.delDia)) lineaDeGomas = textoDeLaLineaDeGomas();
  }

  if (parsed.data.marco_editado) {
    return {
      ok: true,
      data: conLaLineaDeGomas(
        sesionConMarcoEditado(vacio, parsed.data.marco_editado),
        lineaDeGomas,
        entrenoRes.data.description,
      ),
    };
  }

  const [calRes, vueltaRes] = await Promise.all([
    resolucion.warmup_session_id
      ? supabase
          .from("session_segments")
          .select(SELECT_SEGMENTOS)
          .eq("session_id", resolucion.warmup_session_id)
          .order("position", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    resolucion.cooldown_session_id
      ? supabase
          .from("session_segments")
          .select(SELECT_SEGMENTOS)
          .eq("session_id", resolucion.cooldown_session_id)
          .order("position", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (calRes.error || vueltaRes.error) {
    console.error(
      "[componerSesionParaCopiar] fallo leyendo las piezas:",
      calRes.error ?? vueltaRes.error,
    );
    return {
      ok: false,
      error: "No se pudieron leer el calentamiento y la vuelta a la calma de este entreno.",
    };
  }

  const filasCal = (calRes.data ?? null) as FilaSegmento[] | null;
  const filasVuelta = (vueltaRes.data ?? null) as FilaSegmento[] | null;

  /* ESCALADO DEL CALENTAMIENTO — la misma doctrina que la biblioteca.
     El calentamiento es UNA pieza, no N: el ratio se aplica una vez al TOTAL y
     se reparte (`resolveScaledWarmupSegments`). Se ajusta al tamaño del
     principal, que aquí es el objetivo declarado del BLOQUE. Si el bloque no
     lo declara, no se escala: sin tamaño del principal no hay a qué ajustar, y
     un ajuste inventado sería peor que ninguno.
     La vuelta a la calma NO se escala (no hay ratio calibrado para cooldown —
     mismo motivo que en la ficha del bloque). */
  const { config, measure } = scalingConfigForDiscipline(disciplina);
  // Una fila de un hueco del grupo (bici, carrera, con duración pedida): el
  // marco es el de la referencia del hueco, igual para todos los subgrupos.
  const marco = medidaDelMarco({
    disciplina,
    duracionPedidaS: duracion_pedida_s ?? null,
    propia: {
      tamanoPrincipal: (measure === "meters" ? bloque?.target_volume_meters : bloque?.target_duration_seconds) ?? null,
      nivel: pick(bloque?.athlete_levels)?.n ?? null,
    },
    referencia: assignment_id && duracion_pedida_s ? await referenciaDelHueco(supabase, assignment_id, measure) : null,
  });
  const tamanoPrincipal = marco.tamanoPrincipal;

  /**
   * Entradas del escalado, o `null` si la pieza queda FUERA DE ALCANCE.
   *
   * Mismas dos rendiciones que la ficha del bloque, y las dos son correctas:
   *  - alguna serie referencia un `workout` (árbol de pasos): el resolutor solo
   *    reescribe notación de texto, así que la pieza entera se sirve intacta.
   *  - alguna serie no declara su tamaño: sin cantidad no hay proporción que
   *    repartir, y repartir a ojo sería inventar.
   */
  function entradasDelEscalado(): Array<{
    text: string;
    amount: number;
    swimRole: string | null;
  }> | null {
    const ordenadas = (filasCal ?? []).slice().sort((a, b) => a.position - b.position);
    if (ordenadas.length === 0) return null;
    const entradas: Array<{ text: string; amount: number; swimRole: string | null }> = [];
    for (const f of ordenadas) {
      if (pick(f.workouts) != null) return null;
      const amount = measure === "meters" ? f.volume_meters : f.duration_seconds;
      if (amount == null || !(amount > 0)) return null;
      entradas.push({
        text: f.custom_description ?? "",
        amount,
        swimRole: f.swim_role ?? null,
      });
    }
    return entradas;
  }

  const entradasCal = entradasDelEscalado();
  const escalado =
    entradasCal && tamanoPrincipal != null && tamanoPrincipal > 0
      ? resolveScaledWarmupSegments({
          segments: entradasCal,
          mainAmount: tamanoPrincipal,
          // La ZONA del principal decide la activación (Z1 no lleva, Z2+ sí).
          mainZone: pick(bloque?.zones)?.code ?? null,
          measure,
          config,
          discipline: disciplina,
        })
      : null;

  const calentamiento = resolucion.warmup_session_id
    ? pieceToTrainingPeaks(
        aSegmentosDePieza(filasCal, escalado?.wasScaled ? escalado.segments : undefined),
        disciplina,
      )
    : null;

  const vueltaALaCalma = resolucion.cooldown_session_id
    ? pieceToTrainingPeaks(aSegmentosDePieza(filasVuelta), disciplina)
    : null;

  const relleno = rellenoHastaLaDuracion({
    disciplina,
    zona: pick(bloque?.zones)?.code ?? null,
    nivel: marco.nivel,
    principal: entrenoRes.data.description ?? "",
    duracionS: duracion_pedida_s ?? null,
    objetivoDelBloqueS: bloque?.target_duration_seconds ?? null,
  });

  return {
    ok: true,
    data: conLaLineaDeGomas(
      {
        ...vacio,
        calentamiento: conDelante(calentamiento, relleno?.antes ?? null),
        vueltaALaCalma: conDelante(vueltaALaCalma, relleno?.despues ?? null),
        relleno,
      },
      lineaDeGomas,
      entrenoRes.data.description,
    ),
  };
}
