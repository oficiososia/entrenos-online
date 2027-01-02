"use server";

/**
 * template-actions.ts — server actions de PLANTILLAS de periodización (L1 de
 * docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md; tablas
 * `plan_templates` / `template_blocks` / `template_week_pattern`, migración
 * 20260803120000).
 *
 * Finas a propósito (docs/ESTRUCTURA.md): auth + zod + orquestación de
 * Supabase. Las DOS conversiones (plan real ↔ plantilla relativa) viven en
 * lib/periodization/plan-templates.ts — puras, testeadas sin BD — y los
 * schemas en lib/schemas/plan-templates.ts.
 *
 * DEPLOY-GATED (criterio `isMissingRelationError`, lib/errores-de-esquema.ts): este código llega a
 * producción ANTES de aplicar la migración 20260803120000, así que:
 *  - `listMyPlanTemplates` / `planTemplatesFeatureAvailable` con la tabla
 *    ausente (42P01/PGRST205) → null/false: la UI OCULTA la feature entera
 *    (sección "Plantillas", botón "Guardar como plantilla", vía "Desde
 *    plantilla"); las páginas jamás rompen.
 *  - Las mutaciones con la tabla ausente → {ok:false} con mensaje amigable,
 *    nunca un 500.
 *
 * INSTANCIAR (applyTemplateToAthlete) va por el CAMINO A del contrato del
 * dominio (el recomendado): `createPeriodization` + UPDATE de extras por
 * order_index. Por qué A y no B (INSERT directo estilo clone): A reutiliza
 * ENTERO el camino de nacimiento de un plan — propuesta de objetivos de
 * bloque + intents por disciplina, siembra de la semana tipo del coach,
 * siembra de %zona con la banda de distancia del borrador, y sus rollbacks —
 * una única fuente de verdad en vez de duplicar ~150 líneas de inserts+seeds
 * ya testeadas.
 *
 * SIN LÍMITE DE FASE: el camino A acepta las 6 fases del catálogo. El
 * `phaseCode` de lib/schemas.ts se amplió con `mantenimiento` (la fase ya
 * existía en BD desde 20260617155322, sólo faltaba en el enum), así que la
 * plantilla con bloque de mantenimiento se instancia igual que cualquier otra
 * — ya no hay rechazo previo. Su %zona no se inventa: comparte la plantilla de
 * `base`, el mismo degradado honesto que `transicion` (ver phase-map.ts).
 *
 * El patrón semanal se trata SIEMPRE como LISTA de filas (sin asumir un pin
 * por (disciplina, slot)): el delta multi-calidad puede permitir varios pines
 * de 'calidad' por disciplina, y por eso la copia al plan destino es
 * borra-e-inserta de la lista completa, no un upsert por clave.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  planToTemplate,
  templateToPlanDraft,
  templateTotalWeeks,
} from "@/lib/periodization/plan-templates";
import {
  planTemplateCreateSchema,
  planTemplateIdSchema,
  type PlanTemplateCreateInput,
} from "@/lib/schemas/plan-templates";
import { isMissingRelationError } from "@/lib/errores-de-esquema";
import { describeTargetEventAmbiguity, selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
import { seedPlanVolumeCore } from "@/lib/periodization/seed-plan-volume-core";
import { reseedPlanZoneTargets } from "@/lib/periodization/reseed-zone-targets";
import {
  appendPlanWarning,
  partialCopyWarning,
  type ParteNoCopiada,
} from "@/lib/periodization/plan-warnings";
import { registrarError } from "@/lib/errores-registro";
import { reflejarSinRomper } from "@/lib/temporada/semanas-tipo-tabla";
import { createPeriodization } from "./actions";
import { firstZodMessage } from "@/lib/schemas";
import { refrescarTemporada } from "@/lib/temporada/refrescar";

/* -------------------------------------------------------------------------- */
/* Tipos del resultado (mismo idioma que CloneActionResult)                   */
/* -------------------------------------------------------------------------- */

export type TemplateActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Lo que las DOS acciones de escritura devuelven junto al id: qué partes NO
 * llegaron. Va siempre (vacío en el camino normal) por el mismo motivo que en
 * el clon — un campo opcional se olvida, uno obligatorio hay que mirarlo.
 * Ver `partialCopyWarning` (lib/periodization/plan-warnings.ts).
 */
export interface TemplateWriteResult {
  id: string;
  partesNoCopiadas: ParteNoCopiada[];
}

/** Bloque de plantilla tal y como lo consume la UI (phase_id ya resuelto a code). */
export interface PlanTemplateBlockItem {
  position: number;
  phase_code: string;
  weeks: number;
  loading_pattern: string | null;
  coach_block_mode: string | null;
  coach_block_objective: string | null;
  coach_limiter_discipline: string | null;
}

/** Pin de la semana tipo, crudo. LISTA de filas — sin asumir 1 por (disciplina, slot). */
export interface PlanTemplateWeekPatternItem {
  discipline_id: number;
  slot_kind: string;
  day_of_week: number;
}

/** Plantilla completa para el listado y el diálogo de aplicar. */
export interface PlanTemplateListItem {
  id: string;
  name: string;
  notes: string | null;
  methodology_id: string | null;
  target_event_type: string | null;
  created_at: string;
  blocks: PlanTemplateBlockItem[];
  week_pattern: PlanTemplateWeekPatternItem[];
  total_weeks: number;
}

/* -------------------------------------------------------------------------- */
/* Helpers locales                                                            */
/* -------------------------------------------------------------------------- */

// Mensaje para el hueco entre el deploy del código y la aplicación de la
// migración (el mismo criterio que tenía la semana tipo del coach).
const MISSING_TABLE_MSG =
  "Las plantillas de plan estarán disponibles tras la próxima actualización.";

const UUID = z.string().uuid();

const anchorSchema = z.object({
  kind: z.enum(["start", "event_end"]),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha de anclaje no válida (YYYY-MM-DD)."),
});

interface PhaseMaps {
  idByCode: Map<string, number>;
  codeById: Map<number, string>;
}

/** Catálogo `training_phases` en ambos sentidos (patrón createPeriodization). */
async function fetchPhaseMaps(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<PhaseMaps | null> {
  const { data, error } = await supabase.from("training_phases").select("id, code");
  if (error || !data) {
    console.error("[template-actions] fetch training_phases", error);
    return null;
  }
  const idByCode = new Map<string, number>();
  const codeById = new Map<number, string>();
  for (const p of data as Array<{ id: number; code: string }>) {
    idByCode.set(p.code, p.id);
    codeById.set(p.id, p.code);
  }
  return { idByCode, codeById };
}

/**
 * Persiste una plantilla YA VALIDADA en sus tres tablas. A diferencia del
 * criterio de clone-periodization-actions.ts (donde el plan "ya es usable" a
 * medias), aquí los TRES inserts son fatales con rollback: una plantilla a
 * medias (sin bloques, o sin su semana tipo) no vale nada y reintentar no
 * cuesta — borrar la cabecera arrastra por CASCADE lo que hubiera entrado.
 */
async function persistTemplate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  coachId: string,
  data: PlanTemplateCreateInput,
  phaseIdByCode: Map<string, number>,
): Promise<TemplateActionResult<{ id: string }>> {
  const { data: created, error: insertErr } = await supabase
    .from("plan_templates")
    .insert({
      owner_user_id: coachId,
      name: data.name,
      notes: data.notes ?? null,
      methodology_id: data.methodology_id,
      target_event_type: data.target_event_type,
    })
    .select("id")
    .single();
  if (insertErr || !created) {
    if (isMissingRelationError(insertErr)) {
      return { ok: false, error: MISSING_TABLE_MSG };
    }
    console.error("[persistTemplate] insert plan_templates", insertErr);
    return { ok: false, error: "No hemos podido guardar la plantilla." };
  }
  const templateId = (created as { id: string }).id;

  async function rollback(step: string, err: unknown): Promise<void> {
    console.error(`[persistTemplate] fallo en "${step}", revirtiendo`, err);
    const { error: delErr } = await supabase
      .from("plan_templates")
      .delete()
      .eq("id", templateId);
    if (delErr) console.error("[persistTemplate] rollback delete también falló", delErr);
  }

  // Bloques: el orden del array validado ES la posición (convenio del schema).
  const blockRows = [];
  for (const [idx, b] of data.blocks.entries()) {
    const phaseId = phaseIdByCode.get(b.phase_code);
    if (phaseId == null) {
      // No debería pasar tras el enum del zod — solo si el catálogo de BD está
      // incompleto. Honesto y sin fila coja.
      await rollback("map phase_code→phase_id", `fase «${b.phase_code}» sin id en catálogo`);
      return { ok: false, error: `Fase desconocida en el catálogo («${b.phase_code}»).` };
    }
    blockRows.push({
      template_id: templateId,
      position: idx,
      phase_id: phaseId,
      weeks: b.weeks,
      loading_pattern: b.loading_pattern,
      coach_block_mode: b.coach_block_mode,
      coach_block_objective: b.coach_block_objective,
      coach_limiter_discipline: b.coach_limiter_discipline,
    });
  }
  const { error: blocksErr } = await supabase.from("template_blocks").insert(blockRows);
  if (blocksErr) {
    await rollback("insert template_blocks", blocksErr);
    return { ok: false, error: "No hemos podido guardar los bloques de la plantilla." };
  }

  if (data.week_pattern.length > 0) {
    const { error: patternErr } = await supabase.from("template_week_pattern").insert(
      data.week_pattern.map((p) => ({
        template_id: templateId,
        discipline_id: p.discipline_id,
        slot_kind: p.slot_kind,
        day_of_week: p.day_of_week,
      })),
    );
    if (patternErr) {
      await rollback("insert template_week_pattern", patternErr);
      return { ok: false, error: "No hemos podido guardar la semana tipo de la plantilla." };
    }
  }

  return { ok: true, data: { id: templateId } };
}

/* -------------------------------------------------------------------------- */
/* listMyPlanTemplates                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Plantillas del coach autenticado (RLS `plan_templates_owner` ya acota por
 * owner_user_id — mismo criterio sin filtro redundante que coach-week-pattern).
 *
 * `null` = la tabla no existe todavía (o la lectura falló): la UI OCULTA la
 * feature entera. `[]` = desplegada pero sin plantillas: la UI muestra el
 * vacío elegante.
 */
export async function listMyPlanTemplates(): Promise<PlanTemplateListItem[] | null> {
  await requireCoach();
  const supabase = await createClient();

  const { data: tplRows, error: tplErr } = await supabase
    .from("plan_templates")
    .select("id, name, notes, methodology_id, target_event_type, created_at")
    .order("created_at", { ascending: false });
  if (tplErr) {
    if (!isMissingRelationError(tplErr)) console.error("[listMyPlanTemplates]", tplErr);
    return null;
  }
  const templates = (tplRows ?? []) as Array<{
    id: string;
    name: string;
    notes: string | null;
    methodology_id: string | null;
    target_event_type: string | null;
    created_at: string;
  }>;
  if (templates.length === 0) return [];

  const ids = templates.map((t) => t.id);
  const [blocksRes, patternRes] = await Promise.all([
    supabase
      .from("template_blocks")
      .select(
        "id, template_id, position, phase_id, weeks, loading_pattern, coach_block_mode, coach_block_objective, coach_limiter_discipline",
      )
      .in("template_id", ids),
    supabase
      .from("template_week_pattern")
      .select("template_id, discipline_id, slot_kind, day_of_week")
      .in("template_id", ids),
  ]);
  const phases = await fetchPhaseMaps(supabase);
  if (blocksRes.error || patternRes.error || !phases) {
    // Mejor ocultar la sección que pintarla a medias (sin bloques no hay ni
    // preview ni instanciación honesta).
    console.error("[listMyPlanTemplates] children", blocksRes.error ?? patternRes.error);
    return null;
  }

  type BlockRow = {
    id: string;
    template_id: string;
    position: number;
    phase_id: number;
    weeks: number;
    loading_pattern: string | null;
    coach_block_mode: string | null;
    coach_block_objective: string | null;
    coach_limiter_discipline: string | null;
  };
  const blocksByTemplate = new Map<string, BlockRow[]>();
  for (const raw of (blocksRes.data ?? []) as BlockRow[]) {
    const arr = blocksByTemplate.get(raw.template_id) ?? [];
    arr.push(raw);
    blocksByTemplate.set(raw.template_id, arr);
  }

  const patternByTemplate = new Map<string, PlanTemplateWeekPatternItem[]>();
  for (const raw of (patternRes.data ?? []) as Array<{
    template_id: string;
    discipline_id: number;
    slot_kind: string;
    day_of_week: number;
  }>) {
    const arr = patternByTemplate.get(raw.template_id) ?? [];
    arr.push({
      discipline_id: raw.discipline_id,
      slot_kind: raw.slot_kind,
      day_of_week: raw.day_of_week,
    });
    patternByTemplate.set(raw.template_id, arr);
  }

  return templates.map((t) => {
    // Orden canónico (position, id) — mismo saneo que hace templateToPlanDraft.
    const blocks = (blocksByTemplate.get(t.id) ?? [])
      .slice()
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((b) => ({
        position: b.position,
        phase_code: phases.codeById.get(b.phase_id) ?? "",
        weeks: b.weeks,
        loading_pattern: b.loading_pattern,
        coach_block_mode: b.coach_block_mode,
        coach_block_objective: b.coach_block_objective,
        coach_limiter_discipline: b.coach_limiter_discipline,
      }));
    return {
      id: t.id,
      name: t.name,
      notes: t.notes,
      methodology_id: t.methodology_id,
      target_event_type: t.target_event_type,
      created_at: t.created_at,
      blocks,
      week_pattern: patternByTemplate.get(t.id) ?? [],
      total_weeks: templateTotalWeeks(blocks),
    };
  });
}

/**
 * Sonda barata de disponibilidad para superficies que NO necesitan el listado
 * (la cabecera de /periodization/[id]): ¿existen ya las tablas de plantillas?
 * `false` → el botón "Guardar como plantilla" no se pinta.
 */
export async function planTemplatesFeatureAvailable(): Promise<boolean> {
  await requireCoach();
  const supabase = await createClient();
  const { error } = await supabase.from("plan_templates").select("id").limit(1);
  if (!error) return true;
  if (!isMissingRelationError(error)) {
    console.error("[planTemplatesFeatureAvailable]", error);
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* savePlanAsTemplate                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Guarda un plan real como plantilla RELATIVA (paso 1-3 del contrato del
 * dominio): lee el plan con el select explícito de intención (el mismo idioma
 * que clone-periodization-actions.ts — `fetchPeriodizationById` no proyecta
 * loading_pattern/objective/limiter), convierte con `planToTemplate`, valida
 * con `planTemplateCreateSchema` y persiste en tres inserts.
 *
 * `name`/`notes` son los de LA PLANTILLA (los pone el coach en el diálogo),
 * no los del plan origen.
 */
export async function savePlanAsTemplate(
  periodizationId: string,
  input: { name: string; notes?: string | null },
): Promise<TemplateActionResult<TemplateWriteResult>> {
  const idCheck = UUID.safeParse(periodizationId);
  if (!idCheck.success) return { ok: false, error: "Periodización no válida." };

  const { id: coachId } = await requireCoach();
  const supabase = await createClient();

  /**
   * Lo que no llegó a la PLANTILLA. Aquí duele el doble: una plantilla nace
   * para usarse muchas veces, así que una pérdida silenciosa al guardarla se
   * multiplica por cada plan que salga de ella después.
   */
  const partesNoCopiadas: ParteNoCopiada[] = [];
  function anota(parte: string, evento: string, error: unknown, contexto?: Record<string, unknown>): void {
    const { mensaje } = registrarError(evento, error, {
      userId: coachId,
      queIntentaba: `Guardar ${parte} en la plantilla`,
      contexto: { source_periodization_id: periodizationId, ...(contexto ?? {}) },
    });
    partesNoCopiadas.push({ parte, motivo: mensaje });
  }

  // 1. Plan origen (RLS periodizations_owner ya exige propiedad vía athlete_id).
  const { data: planRow, error: planErr } = await supabase
    .from("periodizations")
    .select("id, athlete_id, name, start_date, end_date, methodology_id")
    .eq("id", periodizationId)
    .maybeSingle();
  if (planErr || !planRow) {
    return { ok: false, error: "No se encontró la periodización de origen." };
  }
  const plan = planRow as {
    id: string;
    athlete_id: string;
    name: string;
    start_date: string;
    end_date: string;
    methodology_id: string | null;
  };

  // 2. Mesociclos con los CUATRO escalares de intención (select explícito).
  const { data: mesoRows, error: mesoErr } = await supabase
    .from("mesocycles")
    .select(
      "phase_id, start_date, end_date, order_index, loading_pattern, coach_block_mode, coach_block_objective, coach_limiter_discipline",
    )
    .eq("periodization_id", periodizationId)
    .order("order_index", { ascending: true });
  if (mesoErr) {
    console.error("[savePlanAsTemplate] fetch mesocycles", mesoErr);
    return { ok: false, error: "No hemos podido leer los mesociclos del plan." };
  }
  const mesos = (mesoRows ?? []) as Array<{
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    loading_pattern: string | null;
    coach_block_mode: string | null;
    coach_block_objective: string | null;
    coach_limiter_discipline: string | null;
  }>;

  // 3. Catálogo de fases (id→code para la conversión, code→id para persistir).
  const phases = await fetchPhaseMaps(supabase);
  if (!phases) return { ok: false, error: "No se pudo cargar el catálogo de fases." };

  // 4. Patrón semanal del plan (select crudo). NO fatal: un plan sin patrón (o
  // con la tabla aún sin desplegar, 42P01) produce una plantilla sin semana
  // tipo, que es correcta.
  let dayPreferences: PlanTemplateWeekPatternItem[] = [];
  {
    const { data: dpRows, error: dpErr } = await supabase
      .from("periodization_day_preferences")
      .select("discipline_id, slot_kind, day_of_week")
      .eq("periodization_id", periodizationId);
    // Ojo al matiz: "el plan no tiene patrón" y "no he podido leer el patrón"
    // producían exactamente la misma plantilla (sin semana tipo) y el mismo
    // `ok: true`. Solo la primera es correcta.
    if (dpErr && !isMissingRelationError(dpErr)) {
      anota("la semana tipo del plan", "periodizacion.plantilla.leer_semana_tipo", dpErr);
    }
    dayPreferences = (dpRows ?? []) as PlanTemplateWeekPatternItem[];
  }

  // 5. Distancia del evento A del plan → target_event_type (no fatal). Mismo
  // resolutor que clone/createPeriodization (selectPlanTargetEvent — el fix de
  // la clase evs[0]).
  let targetEventDistance: string | null = null;
  {
    // Carreras que cuentan (con grupo, las del grupo): lib/grupos/pertenencia.ts.
    const { data: evRows, error: evErr } = await leerObjetivosEfectivos(
      supabase,
      plan.athlete_id,
      "distance, periodization_id, sport, event_date, created_at",
    );
    if (evErr) {
      // Sin distancia del evento A la plantilla pierde `target_event_type`, y
      // con él la banda de zonas y el anclaje "que termine en el evento" de
      // cada plan que se instancie después.
      anota("la distancia del evento A (el tipo de prueba de la plantilla)", "periodizacion.plantilla.leer_evento", evErr);
    }
    const evs = (evRows ?? []) as Array<{
      distance: string | null;
      periodization_id: string | null;
      sport: string | null;
      event_date: string | null;
      created_at?: string | null;
    }>;
    const linked = selectPlanTargetEvent(evs, plan.id, plan.start_date, plan.end_date);
    targetEventDistance = linked?.distance ?? null;
    const ambiguity = describeTargetEventAmbiguity(evs, linked);
    if (ambiguity) {
      console.warn(
        `[savePlanAsTemplate] selectPlanTargetEvent: ambiguedad real en athlete_id=${plan.athlete_id} — ` +
          `${ambiguity.distances.length} distancias distintas (${ambiguity.distances.join(", ")}) comparten ` +
          `event_date=${ambiguity.event_date}. Elegido por creado-más-reciente: distance=${ambiguity.selected_distance ?? "custom"}.`,
      );
    }
  }

  // 6. Conversión pura absoluto → relativo.
  const converted = planToTemplate({
    name: input.name,
    notes: input.notes ?? null,
    methodology_id: plan.methodology_id,
    target_event_distance: targetEventDistance,
    mesocycles: mesos.map((m) => ({
      phase_code: phases.codeById.get(m.phase_id) ?? `#${m.phase_id}`,
      start_date: m.start_date,
      end_date: m.end_date,
      order_index: m.order_index,
      loading_pattern: m.loading_pattern,
      coach_block_mode: m.coach_block_mode,
      coach_block_objective: m.coach_block_objective,
      coach_limiter_discipline: m.coach_limiter_discipline,
    })),
    day_preferences: dayPreferences,
  });
  if (!converted.ok) return { ok: false, error: converted.message };

  // 7. Validación completa (nombre 1-80, bloques 1-12, semana tipo) + persistir.
  const parsed = planTemplateCreateSchema.safeParse(converted.template);
  if (!parsed.success) return { ok: false, error: firstZodMessage(parsed.error, "Datos no válidos.") };

  const persisted = await persistTemplate(supabase, coachId, parsed.data, phases.idByCode);
  if (!persisted.ok) return persisted;
  refrescarTemporada();
  revalidatePath("/temporada/nueva", "page"); // allí se eligen las plantillas
  // Una plantilla no tiene `plan_warnings` donde dejar constancia (no es un
  // plan), así que aquí el resultado es el ÚNICO canal — razón de más para que
  // el campo viaje siempre y el diálogo no pueda pintar verde sin mirarlo.
  return { ok: true, data: { id: persisted.data.id, partesNoCopiadas } };
}

/* -------------------------------------------------------------------------- */
/* applyTemplateToAthlete                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Instancia una plantilla en un plan real para `athleteId`, anclada por fecha
 * de inicio o por evento-A-al-final (`templateToPlanDraft`), por el CAMINO A
 * del contrato (ver docblock del módulo para la justificación A vs B):
 *
 *  1. `createPeriodization` con el núcleo del borrador — el zod descarta las
 *     claves extra de DraftMesocycle y corren solos la propuesta de objetivos,
 *     la siembra de %zona (con la banda de `event_distance`) y sus rollbacks.
 *  2. UPDATE por (periodization_id, order_index) de los extras que el schema
 *     de creación no transporta (loading_pattern + los tres coach_*), SOLO
 *     los no-null: un null de plantilla significa "sin declarar" y conserva
 *     lo que el copiloto acaba de proponer (doctrina propone-no-pisa).
 *  3. Si algún modo de bloque cambió, re-siembra de %zona
 *     (`reseedPlanZoneTargets` — seguro aquí: el plan es recién nacido y
 *     además la re-siembra ya devuelve intactos los overrides manuales).
 *  4. Semana tipo de la plantilla → `periodization_day_preferences` del plan
 *     nuevo: borra-e-inserta la LISTA completa (la plantilla manda sobre el
 *     default del coach que createPeriodization pudo sembrar; y sin asumir un
 *     pin por slot — delta multi-calidad).
 *  5. Horas por disciplina para el atleta DESTINO (`seedPlanVolumeCore`
 *     fill-empty), como el clon. Los targets numéricos nunca viajan en la
 *     plantilla.
 *
 * Los pasos 2-5 son NO FATALES (criterio clone: el plan ya es usable), pero
 * NO son mudos: lo que falle viaja en `partesNoCopiadas` y queda persistido
 * como aviso `copia_incompleta` en el plan. Un plan instanciado sin los modos
 * de bloque de la plantilla no es "la plantilla con un detalle menos": es otro
 * plan con el mismo nombre.
 */
export async function applyTemplateToAthlete(
  templateId: string,
  input: { athleteId: string; anchor: { kind: "start" | "event_end"; date: string } },
): Promise<TemplateActionResult<TemplateWriteResult>> {
  const idCheck = planTemplateIdSchema.safeParse(templateId);
  if (!idCheck.success) return { ok: false, error: "Plantilla no válida." };
  const athleteCheck = UUID.safeParse(input.athleteId);
  if (!athleteCheck.success) return { ok: false, error: "Atleta destino no válido." };
  const anchorCheck = anchorSchema.safeParse(input.anchor);
  if (!anchorCheck.success) return { ok: false, error: firstZodMessage(anchorCheck.error, "Datos no válidos.") };

  const { id: coachId } = await requireCoach();
  const supabase = await createClient();

  /** Lo que la plantilla declaraba y el plan nuevo NO recibió. Ver el clon. */
  const partesNoCopiadas: ParteNoCopiada[] = [];
  function anota(parte: string, evento: string, error: unknown, contexto?: Record<string, unknown>): void {
    const { mensaje } = registrarError(evento, error, {
      userId: coachId,
      queIntentaba: `Aplicar ${parte} al plan nuevo`,
      contexto: { template_id: templateId, target_athlete_id: input.athleteId, ...(contexto ?? {}) },
    });
    partesNoCopiadas.push({ parte, motivo: mensaje });
  }

  // 1. Plantilla (RLS plan_templates_owner: la de otro coach no aparece).
  const { data: tplRow, error: tplErr } = await supabase
    .from("plan_templates")
    .select("id, name, notes, methodology_id, target_event_type")
    .eq("id", templateId)
    .maybeSingle();
  if (tplErr) {
    if (isMissingRelationError(tplErr)) return { ok: false, error: MISSING_TABLE_MSG };
    console.error("[applyTemplateToAthlete] fetch template", tplErr);
    return { ok: false, error: "No hemos podido leer la plantilla." };
  }
  if (!tplRow) return { ok: false, error: "No se encontró la plantilla." };
  const template = tplRow as {
    id: string;
    name: string;
    notes: string | null;
    methodology_id: string | null;
    target_event_type: string | null;
  };

  // 2. Bloques (fatales: sin ellos no hay nada que instanciar) + patrón (no
  // fatal) + catálogo de fases.
  const { data: blockRows, error: blocksErr } = await supabase
    .from("template_blocks")
    .select(
      "id, position, phase_id, weeks, loading_pattern, coach_block_mode, coach_block_objective, coach_limiter_discipline",
    )
    .eq("template_id", templateId);
  if (blocksErr) {
    console.error("[applyTemplateToAthlete] fetch blocks", blocksErr);
    return { ok: false, error: "No hemos podido leer los bloques de la plantilla." };
  }

  let patternRows: PlanTemplateWeekPatternItem[] = [];
  {
    const { data: wpRows, error: wpErr } = await supabase
      .from("template_week_pattern")
      .select("discipline_id, slot_kind, day_of_week")
      .eq("template_id", templateId);
    if (wpErr) {
      anota("la semana tipo de la plantilla", "periodizacion.plantilla.leer_semana_tipo_destino", wpErr);
    }
    patternRows = (wpRows ?? []) as PlanTemplateWeekPatternItem[];
  }

  const phases = await fetchPhaseMaps(supabase);
  if (!phases) return { ok: false, error: "No se pudo cargar el catálogo de fases." };

  // 3. Atleta destino — ownership EXPLÍCITA además de la RLS (mensaje claro en
  // vez de un "no encontrado" ambiguo; mismo criterio que el clon).
  const { data: athleteRow, error: athleteErr } = await supabase
    .from("athletes")
    .select("id, coach_id")
    .eq("id", input.athleteId)
    .maybeSingle();
  if (athleteErr || !athleteRow) {
    return { ok: false, error: "No se encontró el atleta destino." };
  }
  if ((athleteRow as { coach_id: string }).coach_id !== coachId) {
    return { ok: false, error: "No tienes permiso sobre el atleta destino." };
  }

  // 4. Conversión pura relativo → absoluto (ventanas contiguas de weeks·7 días).
  const draftRes = templateToPlanDraft(
    {
      name: template.name,
      notes: template.notes,
      methodology_id: template.methodology_id,
      target_event_type: template.target_event_type,
      blocks: ((blockRows ?? []) as Array<{
        id: string;
        position: number;
        phase_id: number;
        weeks: number;
        loading_pattern: string | null;
        coach_block_mode: string | null;
        coach_block_objective: string | null;
        coach_limiter_discipline: string | null;
      }>).map((b) => ({
        position: b.position,
        phase_code: phases.codeById.get(b.phase_id) ?? `#${b.phase_id}`,
        weeks: b.weeks,
        loading_pattern: b.loading_pattern,
        coach_block_mode: b.coach_block_mode,
        coach_block_objective: b.coach_block_objective,
        coach_limiter_discipline: b.coach_limiter_discipline,
      })),
      week_pattern: patternRows,
    },
    { athleteId: athleteCheck.data, anchor: anchorCheck.data },
  );
  if (!draftRes.ok) return { ok: false, error: draftRes.message };
  const draft = draftRes.draft;

  // 5. CAMINO A — createPeriodization: el zod descarta las claves extra de
  // DraftMesocycle; la banda de zonas sale de event_distance (el borrador
  // manda, sin depender de athlete_goal_events del destino).
  const created = await createPeriodization({
    athlete_id: draft.athlete_id,
    name: draft.name,
    start_date: draft.start_date,
    end_date: draft.end_date,
    notes: draft.notes,
    methodology_id: draft.methodology_id,
    mesocycles: draft.mesocycles,
    event_sport: null,
    event_distance: draft.event_distance,
  });
  if (!created.ok) return { ok: false, error: created.error };
  const newPeriodizationId = created.data?.id;
  if (!newPeriodizationId) {
    return { ok: false, error: "No hemos podido crear el plan desde la plantilla." };
  }

  // ------------------------------------------------------------------
  // A partir de aquí NO FATAL pero NUNCA mudo (criterio
  // clone-periodization-actions.ts).
  // ------------------------------------------------------------------

  // 6. Extras que mesocyclePlanSchema no transporta, por order_index. Solo los
  // no-null (null de plantilla = "sin declarar" → se conserva la propuesta del
  // copiloto recién sembrada).
  let anyModeApplied = false;
  for (const m of draft.mesocycles) {
    const extras: Record<string, string> = {};
    if (m.loading_pattern !== null) extras.loading_pattern = m.loading_pattern;
    if (m.coach_block_mode !== null) extras.coach_block_mode = m.coach_block_mode;
    if (m.coach_block_objective !== null) extras.coach_block_objective = m.coach_block_objective;
    if (m.coach_limiter_discipline !== null) {
      extras.coach_limiter_discipline = m.coach_limiter_discipline;
    }
    if (Object.keys(extras).length === 0) continue;
    const { error: updErr } = await supabase
      .from("mesocycles")
      .update(extras)
      .eq("periodization_id", newPeriodizationId)
      .eq("order_index", m.order_index);
    if (updErr) {
      // Los modos de bloque SON la plantilla: sin ellos el plan se queda con
      // lo que propuso el copiloto dentro de `createPeriodization`, que puede
      // ser razonable pero NO es lo que él guardó.
      anota(
        `el modo y los objetivos del bloque #${m.order_index + 1}`,
        "periodizacion.plantilla.aplicar_extras",
        updErr,
        { order_index: m.order_index },
      );
    } else if (extras.coach_block_mode) {
      anyModeApplied = true;
    }
  }

  // 7. Si la plantilla impuso modos de bloque, el seed de %zona que corrió
  // dentro de createPeriodization usó los modos PROPUESTOS, no estos:
  // re-siembra determinista leyendo los modos ya actualizados. Seguro en un
  // plan recién nacido, y desde 2026-08-13 seguro en general: la re-siembra
  // preserva las filas is_manual_override del entrenador.
  if (anyModeApplied && draft.methodology_id) {
    try {
      const reseed = await reseedPlanZoneTargets(supabase, newPeriodizationId);
      if (!reseed.ok) {
        anota(
          "el % de zona alineado con los modos de bloque de la plantilla (las zonas siguen las del modo PROPUESTO, no las del tuyo)",
          "periodizacion.plantilla.resembrar_zonas",
          reseed.error,
        );
      }
    } catch (err) {
      anota(
        "el % de zona alineado con los modos de bloque de la plantilla (las zonas siguen las del modo PROPUESTO, no las del tuyo)",
        "periodizacion.plantilla.resembrar_zonas",
        err,
      );
    }
  }

  // 8. Semana tipo de la plantilla → plan nuevo. Borra-e-inserta la LISTA
  // completa: la plantilla manda sobre el default del coach que
  // createPeriodization pudo sembrar, y no se asume un pin por (disciplina,
  // slot). Si la plantilla no declara patrón, se conserva el default sembrado.
  if (draft.day_preferences.length > 0) {
    const { error: delErr } = await supabase
      .from("periodization_day_preferences")
      .delete()
      .eq("periodization_id", newPeriodizationId);
    const borradoImposible = Boolean(delErr) && !isMissingRelationError(delErr);

    if (borradoImposible) {
      // NO se inserta encima. La clave única es (plan, disciplina, slot, día),
      // así que insertar sobre un patrón que no se ha podido vaciar deja la
      // UNIÓN de dos patrones distintos —el default sembrado y el de la
      // plantilla— y eso no es la semana tipo de nadie. Mejor conservar el
      // default entero y decir que la plantilla no mandó.
      anota(
        "la semana tipo de la plantilla (el plan conserva la semana tipo por defecto)",
        "periodizacion.plantilla.limpiar_semana_tipo",
        delErr,
      );
    } else {
      const { error: dpErr } = await supabase.from("periodization_day_preferences").insert(
        draft.day_preferences.map((p) => ({
          periodization_id: newPeriodizationId,
          discipline_id: p.discipline_id,
          slot_kind: p.slot_kind,
          day_of_week: p.day_of_week,
        })),
      );
      if (dpErr && !isMissingRelationError(dpErr)) {
        // ESTE es el único sitio de las dos acciones donde el fallo deja el
        // plan PEOR que si no se hubiera intentado: el borrado ya se llevó el
        // patrón por defecto y el insert no ha puesto el de la plantilla, así
        // que el plan se queda SIN semana tipo. Se dice tal cual, con lo que
        // hay que hacer.
        anota(
          "la semana tipo (el plan se ha quedado SIN semana tipo: ponla en “Semana tipo” antes de rellenar la foto)",
          "periodizacion.plantilla.escribir_semana_tipo",
          dpErr,
          { filas: draft.day_preferences.length },
        );
      }
    }
    // Escritura doble (fase 12): lo que quedó en el plan, también en
    // `semanas_tipo` (también si el INSERT falló: el borrado ya se hizo).
    await reflejarSinRomper(supabase, newPeriodizationId, "plantilla → plan");
  }

  // 9. Horas por disciplina para el atleta DESTINO (fill-empty, como el clon).
  try {
    const seedVolume = await seedPlanVolumeCore(
      supabase,
      newPeriodizationId,
      coachId,
      "fill-empty",
    );
    if (!seedVolume.ok) {
      anota(
        "las horas por disciplina (la Foto se queda sin horas)",
        "periodizacion.plantilla.sembrar_horas",
        seedVolume.error,
      );
    }
  } catch (err) {
    anota("las horas por disciplina (la Foto se queda sin horas)", "periodizacion.plantilla.sembrar_horas", err);
  }

  // Lo que falte queda PERSISTIDO en el plan, igual que en el clon: el toast
  // se va y él abre el plan después.
  const incompleto = partialCopyWarning(partesNoCopiadas, "plantilla");
  if (incompleto) {
    const warnErr = await appendPlanWarning(supabase, newPeriodizationId, incompleto);
    if (warnErr) {
      registrarError("periodizacion.plantilla.aviso_copia_incompleta", warnErr, {
        userId: coachId,
        queIntentaba: "Dejar constancia en el plan de lo que la plantilla no pudo aplicar",
        contexto: { periodization_id: newPeriodizationId, partes: partesNoCopiadas.length },
      });
    }
  }

  refrescarTemporada();
  revalidatePath(`/athletes/${input.athleteId}`, "page");
  return { ok: true, data: { id: newPeriodizationId, partesNoCopiadas } };
}

/* -------------------------------------------------------------------------- */
/* deleteTemplate                                                             */
/* -------------------------------------------------------------------------- */

/** Elimina una plantilla del coach (CASCADE se lleva bloques y semana tipo). */
export async function deleteTemplate(
  templateId: string,
): Promise<TemplateActionResult<{ id: string }>> {
  const idCheck = planTemplateIdSchema.safeParse(templateId);
  if (!idCheck.success) return { ok: false, error: "Plantilla no válida." };

  await requireCoach();
  const supabase = await createClient();

  // `.select("id")` para distinguir "borrada" de "no existía / no es tuya"
  // (RLS hace ambas indistinguibles para el DELETE a secas).
  const { data: deleted, error } = await supabase
    .from("plan_templates")
    .delete()
    .eq("id", templateId)
    .select("id");
  if (error) {
    if (isMissingRelationError(error)) return { ok: false, error: MISSING_TABLE_MSG };
    console.error("[deleteTemplate]", error);
    return { ok: false, error: "No hemos podido eliminar la plantilla." };
  }
  if (!deleted || deleted.length === 0) {
    return { ok: false, error: "No se encontró la plantilla." };
  }

  refrescarTemporada();
  revalidatePath("/temporada/nueva", "page");
  return { ok: true, data: { id: templateId } };
}
