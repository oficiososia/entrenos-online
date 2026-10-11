"use server";

/**
 * Server actions de atletas, en cinco grupos: alta y edición de la ficha
 * (createAthlete, updateAthlete); niveles por disciplina (updateAthleteLevel);
 * umbrales fisiológicos y sus propuestas (upsertAthleteThreshold,
 * adoptThresholdProposal, discardThresholdProposal); overrides de zonas
 * (upsertZoneOverride, resetZoneOverride); y ciclo de vida (setAthleteActive,
 * foto, deleteAthlete).
 *
 * Contiene lógica propia de lectura y validación de formularios, subida de foto a
 * Storage y resolución del estado de propuestas de umbral que no está en lib/;
 * lo demás delega en lib/athletes, lib/zones y lib/schemas.
 * Las llaman components/athletes/ (athletes-table, athlete-edit-card,
 * new-athlete-dialog, athlete-thresholds-card, athlete-zones-table, entre otros).
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import {
  athleteCreateSchema,
  athleteLevelSchema,
  athleteThresholdSchema,
  athleteUpdateSchema,
  validateAtpVolumeBand,
  zoneOverrideResetSchema,
  zoneOverrideSchema,
  firstZodMessage,
} from "@/lib/schemas";
import { registrarError } from "@/lib/errores-registro";
import { upsertAthleteField } from "@/lib/athletes/field-actions";
import { ATHLETE_EDITABLE_FIELDS } from "@/lib/athletes/editable-fields";
import {
  buildPhysiologyMirror,
  physiologyTrasDescartar,
  type TssRecalculo,
} from "@/lib/athletes/threshold-sync";
import { backfillTssForAthlete } from "@/lib/strava/metrics-backfill";
import { parseYearsExperienceFields } from "@/lib/athletes/experience";
import { DISCIPLINE_KIND_BY_ID } from "@/lib/zones";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

interface DisciplineLite {
  id: number;
  code: string;
}

async function fetchDisciplinesByCode(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("disciplines")
    .select("id, code");
  if (error || !data) return new Map();
  const map = new Map<string, number>();
  for (const d of data as DisciplineLite[]) {
    map.set(d.code, d.id);
  }
  return map;
}

async function fetchLevelIdByN(n: number): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athlete_levels")
    .select("id, n")
    .eq("n", n)
    .maybeSingle();
  if (error || !data) return null;
  return data.id;
}

// ---------------------------------------------------------------------------
// createAthlete
// ---------------------------------------------------------------------------

export async function createAthlete(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const raw = {
    first_name: String(formData.get("first_name") ?? ""),
    last_name: String(formData.get("last_name") ?? ""),
    email: formData.get("email"),
    birthdate: formData.get("birthdate"),
    level_natacion: formData.get("level_natacion"),
    level_ciclismo: formData.get("level_ciclismo"),
    level_carrera: formData.get("level_carrera"),
    // Disponibilidad — `getAll` colecta los <input type="hidden" name="available_days">
    available_days: formData.getAll("available_days"),
    weekly_hours_target: formData.get("weekly_hours_target"),
    constraints_notes: formData.get("constraints_notes"),
    current_fitness_level: formData.get("current_fitness_level"),
    recovery_cycle_weeks: formData.get("recovery_cycle_weeks"),
    min_weekly_hours: formData.get("min_weekly_hours"),
    max_weekly_hours: formData.get("max_weekly_hours"),
    modality: formData.get("modality"),
    includes_gym: formData.get("includes_gym"),
    // Fase 1 copiloto de individualizacion — vector rico del atleta.
    body_weight_kg: formData.get("body_weight_kg"),
    performance_limiter_swim: formData.get("performance_limiter_swim"),
    performance_limiter_bike: formData.get("performance_limiter_bike"),
    performance_limiter_run: formData.get("performance_limiter_run"),
    gender: formData.get("gender"),
    menstrual_cycle_tracking: formData.get("menstrual_cycle_tracking"),
    intervals_icu_athlete_id: formData.get("intervals_icu_athlete_id"),
  };

  const parsed = athleteCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const bandError = validateAtpVolumeBand({
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
  });
  if (bandError) {
    return { ok: false, error: bandError };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();

  // Niveles pedidos por el entrenador en el formulario, ANTES de tocar la BD.
  const initialLevels: Array<{ code: string; n: number }> = [];
  if (parsed.data.level_natacion != null) {
    initialLevels.push({ code: "natacion", n: parsed.data.level_natacion });
  }
  if (parsed.data.level_ciclismo != null) {
    initialLevels.push({ code: "ciclismo", n: parsed.data.level_ciclismo });
  }
  if (parsed.data.level_carrera != null) {
    initialLevels.push({ code: "carrera", n: parsed.data.level_carrera });
  }

  /*
   * LOS CATÁLOGOS SE RESUELVEN ANTES DE CREAR NADA.
   *
   * Antes iban después del INSERT del atleta y en modo "best effort": si
   * `disciplines` o `athlete_levels` no se podían leer, el mapa salía vacío,
   * ningún `level_id` se resolvía, el insert de niveles se saltaba entero y el
   * atleta quedaba creado SIN los niveles que él acababa de elegir. Y no había
   * dónde decírselo: esta acción termina en `redirect()`, así que no existe un
   * `{ ok: false }` que la pantalla pueda pintar — el entrenador aterrizaba en
   * la ficha del atleta nuevo sin saber que le faltaba lo que más manda (el
   * nivel por disciplina gobierna qué entrenos del catálogo recibe).
   *
   * Resolver primero convierte una escritura a medias en un "no se ha creado
   * nada y te digo por qué", que sí cabe en el `{ ok: false }` que el diálogo
   * ya sabe pintar — y el formulario conserva lo escrito porque el diálogo no
   * se cierra.
   */
  let levelIdByN = new Map<number, number>();
  let disciplineMap = new Map<string, number>();
  if (initialLevels.length > 0) {
    disciplineMap = await fetchDisciplinesByCode();
    const { data: levelRows, error: levelRowsErr } = await supabase
      .from("athlete_levels")
      .select("id, n");
    if (levelRowsErr) {
      return {
        ok: false,
        error: registrarError("atletas.crear.leer_niveles", levelRowsErr, {
          userId: user.id,
          queIntentaba: "Leer el catálogo de niveles para guardar el nivel del atleta",
        }).mensaje,
      };
    }
    levelIdByN = new Map((levelRows ?? []).map((r) => [r.n, r.id]));

    const sinResolver = initialLevels.filter(
      (l) => disciplineMap.get(l.code) == null || levelIdByN.get(l.n) == null,
    );
    if (sinResolver.length > 0) {
      // El catálogo se leyó pero no contiene lo que él eligió. Crear el atleta
      // igualmente sería escribir a medias: se para aquí, sin nada escrito.
      return {
        ok: false,
        error:
          `No hemos podido guardar ${sinResolver.length === 1 ? "el nivel" : "los niveles"} de ` +
          `${sinResolver.map((l) => l.code).join(", ")}: no ${sinResolver.length === 1 ? "está" : "están"} ` +
          "en el catálogo de niveles. No se ha creado el atleta. Avísanos: esto es cosa nuestra.",
      };
    }
  }

  const insertPayload = {
    coach_id: user.id,
    first_name: parsed.data.first_name,
    last_name: parsed.data.last_name,
    email: parsed.data.email ?? null,
    birthdate: parsed.data.birthdate ?? null,
    available_days: parsed.data.available_days,
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    constraints_notes: parsed.data.constraints_notes ?? null,
    current_fitness_level: parsed.data.current_fitness_level ?? null,
    recovery_cycle_weeks: parsed.data.recovery_cycle_weeks ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
    // Sólo escribimos modality si se eligió una concreta. Si llega null el
    // form no lo tocó y dejamos el DEFAULT de la columna.
    ...(parsed.data.modality != null ? { modality: parsed.data.modality } : {}),
    includes_gym: parsed.data.includes_gym,
    // Fase 1 copiloto de individualizacion — vector rico del atleta.
    body_weight_kg: parsed.data.body_weight_kg ?? null,
    performance_limiter_swim: parsed.data.performance_limiter_swim ?? null,
    performance_limiter_bike: parsed.data.performance_limiter_bike ?? null,
    performance_limiter_run: parsed.data.performance_limiter_run ?? null,
    gender: parsed.data.gender ?? null,
    menstrual_cycle_tracking: parsed.data.menstrual_cycle_tracking,
    intervals_icu_athlete_id: parsed.data.intervals_icu_athlete_id ?? null,
  };

  const { data: created, error: insertErr } = await supabase
    .from("athletes")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[createAthlete] insert", insertErr);
    return {
      ok: false,
      error: "No hemos podido crear el atleta. Inténtalo de nuevo.",
    };
  }

  if (initialLevels.length > 0) {
    // Todo resuelto ya arriba: aquí no puede faltar ninguno (si faltaba, se
    // devolvió antes de crear el atleta).
    const inserts = initialLevels.map((lvl) => ({
      athlete_id: created.id,
      discipline_id: disciplineMap.get(lvl.code)!,
      level_id: levelIdByN.get(lvl.n)!,
    }));

    const { error: lvlErr } = await supabase
      .from("athlete_discipline_levels")
      .insert(inserts);
    if (lvlErr) {
      /*
       * SE DESHACE. Antes esto era `console.error` y seguía adelante con el
       * comentario "no se tumba la creación entera: el atleta ya existe" — y
       * ahí estaba la mentira: el atleta existía, sí, pero SIN el nivel que
       * gobierna qué entrenos del catálogo recibe, y el entrenador aterrizaba
       * en su ficha sin una sola señal. Un atleta a medias es peor que ningún
       * atleta, porque el que no existe se vuelve a crear y el que está mal
       * genera planes al nivel equivocado en silencio.
       *
       * Borrar aquí es seguro: el atleta se acaba de insertar en esta misma
       * llamada y no puede tener nada colgando todavía. Si el borrado tampoco
       * sale, se dice explícitamente en vez de fingir — es el único caso en
       * que sí queda una fila suelta, y él tiene que saberlo para borrarla.
       */
      const motivo = registrarError("atletas.crear.escribir_niveles", lvlErr, {
        userId: user.id,
        queIntentaba: "Guardar el nivel por disciplina del atleta nuevo",
        contexto: { athlete_id: created.id, niveles: inserts.length },
      }).mensaje;

      const { error: rollbackErr } = await supabase
        .from("athletes")
        .delete()
        .eq("id", created.id);
      if (rollbackErr) {
        registrarError("atletas.crear.deshacer", rollbackErr, {
          userId: user.id,
          queIntentaba: "Deshacer el atleta a medio crear",
          contexto: { athlete_id: created.id },
        });
        revalidatePath("/athletes", "page");
        // AQUÍ NO SE PREFIJA CON `motivo`, A PROPÓSITO. Las frases genéricas de
        // la puerta única prometen "No se ha guardado nada a medias" — cierto
        // en la rama de abajo (el atleta se borró) y FALSO justo aquí, que es
        // el único caso en que de verdad queda una fila suelta. Pegar las dos
        // daba un mensaje que se desmiente a sí mismo en la frase siguiente,
        // y encima en el momento en que más falta hace que le crea. El detalle
        // técnico no se pierde: los dos `registrarError` ya lo anotaron.
        return {
          ok: false,
          error:
            "No hemos podido guardar el nivel del atleta y tampoco hemos podido deshacer lo hecho: " +
            `el atleta "${parsed.data.first_name} ${parsed.data.last_name}" se ha quedado creado SIN niveles. ` +
            "Búscalo en la lista de atletas y ponle los niveles a mano, o bórralo y vuelve a crearlo. " +
            "Queda anotado por dentro con todo el detalle.",
        };
      }
      return { ok: false, error: `${motivo} El atleta no se ha creado: vuelve a intentarlo.` };
    }
  }

  revalidatePath("/athletes", "page");
  redirect(`/athletes/${created.id}`);
}

// ---------------------------------------------------------------------------
// updateAthlete
// ---------------------------------------------------------------------------

export async function updateAthlete(
  athleteId: string,
  formData: FormData,
): Promise<ActionResult> {
  const raw = {
    first_name: String(formData.get("first_name") ?? ""),
    last_name: String(formData.get("last_name") ?? ""),
    email: formData.get("email"),
    birthdate: formData.get("birthdate"),
    available_days: formData.getAll("available_days"),
    weekly_hours_target: formData.get("weekly_hours_target"),
    constraints_notes: formData.get("constraints_notes"),
    current_fitness_level: formData.get("current_fitness_level"),
    recovery_cycle_weeks: formData.get("recovery_cycle_weeks"),
    min_weekly_hours: formData.get("min_weekly_hours"),
    max_weekly_hours: formData.get("max_weekly_hours"),
    modality: formData.get("modality"),
    includes_gym: formData.get("includes_gym"),
    // Fase 1 copiloto de individualizacion — vector rico del atleta.
    body_weight_kg: formData.get("body_weight_kg"),
    performance_limiter_swim: formData.get("performance_limiter_swim"),
    performance_limiter_bike: formData.get("performance_limiter_bike"),
    performance_limiter_run: formData.get("performance_limiter_run"),
    gender: formData.get("gender"),
    menstrual_cycle_tracking: formData.get("menstrual_cycle_tracking"),
    intervals_icu_athlete_id: formData.get("intervals_icu_athlete_id"),
  };

  const parsed = athleteUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  // Experiencia por disciplina: viaja en el mismo formulario y se guarda con
  // el mismo «Guardar cambios». Se valida ANTES de escribir nada.
  const experience = parseYearsExperienceFields(formData.entries());
  if (!experience.ok) {
    return { ok: false, error: experience.error };
  }

  const bandError = validateAtpVolumeBand({
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
  });
  if (bandError) {
    return { ok: false, error: bandError };
  }

  const supabase = await createClient();

  // 1. Cargar valores actuales para detectar qué campos editables CAMBIARON.
  //    Sólo los que cambian se enrutan por `upsertAthleteField` (registra
  //    history con el rol). Esto evita inflar `athlete_field_history` con
  //    re-guardados sin cambios.
  const { data: current, error: currentErr } = await supabase
    .from("athletes")
    .select(ATHLETE_EDITABLE_FIELDS.join(","))
    .eq("id", athleteId)
    .maybeSingle();

  if (currentErr) {
    console.error("[updateAthlete:fetch-current]", currentErr);
    return { ok: false, error: "No hemos podido cargar el atleta." };
  }

  // 2. UPDATE de los campos sólo-coach (no van por field-actions). El vector
  //    rico del atleta (Fase 1 copiloto de individualizacion) tambien vive
  //    aqui: D-A/D-F son campos que declara el coach, no el bloque
  //    bidireccional coach/atleta de ATHLETE_EDITABLE_FIELDS.
  const { error } = await supabase
    .from("athletes")
    .update({
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      email: parsed.data.email ?? null,
      constraints_notes: parsed.data.constraints_notes ?? null,
      body_weight_kg: parsed.data.body_weight_kg ?? null,
      performance_limiter_swim: parsed.data.performance_limiter_swim ?? null,
      performance_limiter_bike: parsed.data.performance_limiter_bike ?? null,
      performance_limiter_run: parsed.data.performance_limiter_run ?? null,
      gender: parsed.data.gender ?? null,
      menstrual_cycle_tracking: parsed.data.menstrual_cycle_tracking,
      intervals_icu_athlete_id: parsed.data.intervals_icu_athlete_id ?? null,
    })
    .eq("id", athleteId);

  if (error) {
    console.error("[updateAthlete]", error);
    return {
      ok: false,
      error: "No hemos podido actualizar el atleta.",
    };
  }

  // 2b. Años de experiencia por disciplina. Cuelgan de la fila de nivel
  //     (`athlete_discipline_levels`): el formulario solo pinta el campo donde
  //     esa fila existe, así que aquí basta con un UPDATE por disciplina.
  for (const { disciplineId, years } of experience.values) {
    const { error: yearsErr } = await supabase
      .from("athlete_discipline_levels")
      .update({ years_experience: years })
      .eq("athlete_id", athleteId)
      .eq("discipline_id", disciplineId);
    if (yearsErr) {
      console.error("[updateAthlete:years_experience]", disciplineId, yearsErr);
      return {
        ok: false,
        error: "No hemos podido guardar los años de experiencia.",
      };
    }
  }

  // 3. Para cada campo editable (los 9 compartidos coach/atleta) hacemos
  //    `upsertAthleteField` si su valor ha cambiado respecto al actual.
  const editableValues: Record<string, unknown> = {
    birthdate: parsed.data.birthdate ?? null,
    available_days: parsed.data.available_days,
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    current_fitness_level: parsed.data.current_fitness_level ?? null,
    recovery_cycle_weeks: parsed.data.recovery_cycle_weeks ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
    modality: parsed.data.modality ?? null,
    includes_gym: parsed.data.includes_gym,
  };

  const currentRow = (current ?? {}) as Record<string, unknown>;

  for (const field of ATHLETE_EDITABLE_FIELDS) {
    const next = editableValues[field];
    // modality null = sin cambio (el form lo manda siempre, pero por defensa
    // en profundidad si llega null lo saltamos para no sobrescribir el DEFAULT).
    if (field === "modality" && next == null) continue;

    const prev = currentRow[field] ?? null;
    if (valuesEqual(prev, next)) continue;

    const result = await upsertAthleteField({
      athleteId,
      field,
      value: next,
    });
    if (!result.ok) {
      console.error("[updateAthlete:field]", field, result.error);
      return { ok: false, error: result.error };
    }
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

/**
 * Comparación profunda mínima — solo nos preocupan primitivos y arrays de
 * números (available_days). Si la cardinalidad/orden coincide, son iguales.
 */
function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// updateAthleteLevel
// ---------------------------------------------------------------------------

export async function updateAthleteLevel(
  athleteId: string,
  disciplineId: number,
  levelN: number | null,
): Promise<ActionResult> {
  const parsed = athleteLevelSchema.safeParse({
    athlete_id: athleteId,
    discipline_id: disciplineId,
    level_n: levelN,
  });
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  if (parsed.data.level_n == null) {
    // Clearing the level → delete the row if it exists.
    const { error } = await supabase
      .from("athlete_discipline_levels")
      .delete()
      .eq("athlete_id", parsed.data.athlete_id)
      .eq("discipline_id", parsed.data.discipline_id);
    if (error) {
      console.error("[updateAthleteLevel:delete]", error);
      return { ok: false, error: "No hemos podido limpiar el nivel." };
    }
    revalidatePath(`/athletes/${athleteId}`, "page");
    return { ok: true };
  }

  const levelId = await fetchLevelIdByN(parsed.data.level_n);
  if (levelId == null) {
    return { ok: false, error: "Nivel no encontrado." };
  }

  const { error } = await supabase
    .from("athlete_discipline_levels")
    .upsert(
      {
        athlete_id: parsed.data.athlete_id,
        discipline_id: parsed.data.discipline_id,
        level_id: levelId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "athlete_id,discipline_id" },
    );

  if (error) {
    console.error("[updateAthleteLevel:upsert]", error);
    return { ok: false, error: "No hemos podido actualizar el nivel." };
  }

  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// upsertAthleteThreshold
// ---------------------------------------------------------------------------

/**
 * Crea o actualiza el umbral manual de un atleta para una disciplina — LA
 * escritura unificada de umbrales (Hallazgo #8 Review 2.0): una sola acción
 * alimenta a los DOS consumidores del mismo concepto:
 *
 *   1. `athlete_thresholds` (por disciplina) → zonas Z1-Z8
 *      (`lib/athletes/zones-queries.ts`) + frescura F7 + señal de riesgo
 *      "umbral antiguo" (`lib/athletes/roster-queries.ts`).
 *   2. `athlete_physiology` (fila única) → TSS/IF de actividades Strava y
 *      curva PMC (`lib/strava/metrics-sql.ts`). Espejo vía
 *      `buildPhysiologyMirror` (`lib/athletes/threshold-sync.ts`):
 *      natación → `css_swim_s_per_100m`, carrera → `threshold_pace_s_per_km`,
 *      ciclismo → `ftp_watts` (explícito o derivado de W/kg × peso).
 *
 * - Natación (1) / carrera (3): `thresholdPaceSeconds` (seg/100m o seg/km).
 * - Ciclismo (2): `thresholdCyclingDecimal` (FTP en W/kg, ancla de zonas) y
 *   opcionalmente `cyclingWatts` (FTP absoluto para TSS; si falta se deriva
 *   de W/kg × `athletes.body_weight_kg` cuando hay peso).
 *
 * El espejo solo escribe valores NO nulos: nunca borra un dato de TSS que ya
 * existiera en `athlete_physiology` (p.ej. ciclismo sin peso ni vatios no
 * clobbea un `ftp_watts` previo). El upsert parcial de PostgREST solo toca
 * las columnas presentes en el payload, así que FC umbral / FC máx quedan
 * intactas. RLS garantiza que solo el coach dueño del atleta puede escribir.
 *
 * Y RECALCULA EL TSS (2026-10-11). Antes el guardado acababa en el espejo y el
 * aviso de la tarjeta decía «Zonas y TSS al día»: falso, el TSS de las
 * actividades seguía hecho con el umbral anterior hasta que alguien pulsaba
 * «Recalcular TSS». Ahora, si el espejo escribió, se recalcula el TSS de todas
 * las actividades y `data.tss` cuenta lo que pasó (`mensajeUmbralGuardado`).
 * Un recálculo fallido NO tumba el guardado —el umbral y las zonas ya están
 * bien—, pero se dice.
 *
 * Es la única puerta de escritura del umbral: la del entrenador y la de
 * adoptar una propuesta del atleta (`adoptThresholdProposal`).
 */
export async function upsertAthleteThreshold(input: {
  athleteId: string;
  disciplineId: number;
  thresholdPaceSeconds?: number | null;
  thresholdCyclingDecimal?: number | null;
  /** Ciclismo: FTP en vatios absolutos (opcional; si falta se deriva de W/kg × peso). */
  cyclingWatts?: number | null;
  notes?: string | null;
}): Promise<ActionResult<{ tss: TssRecalculo }>> {
  const parsed = athleteThresholdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("athlete_thresholds").upsert(
    {
      athlete_id: parsed.data.athleteId,
      discipline_id: parsed.data.disciplineId,
      threshold_pace_seconds: parsed.data.thresholdPaceSeconds ?? null,
      threshold_cycling_decimal: parsed.data.thresholdCyclingDecimal ?? null,
      notes: parsed.data.notes ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "athlete_id,discipline_id" },
  );

  if (error) {
    console.error("[upsertAthleteThreshold]", error);
    return { ok: false, error: "No hemos podido guardar el umbral." };
  }

  // --- Espejo a athlete_physiology (consumidor TSS/PMC) --------------------
  let tss: TssRecalculo = {
    estado: "sin_cambio",
    motivo: "esta disciplina no alimenta el TSS.",
  };
  const code = DISCIPLINE_KIND_BY_ID[parsed.data.disciplineId];
  if (code) {
    // El peso solo hace falta para derivar vatios cuando no llegan explícitos.
    let bodyWeightKg: number | null = null;
    if (code === "ciclismo" && parsed.data.cyclingWatts == null) {
      const { data: athleteRow } = await supabase
        .from("athletes")
        .select("body_weight_kg")
        .eq("id", parsed.data.athleteId)
        .maybeSingle();
      bodyWeightKg = athleteRow?.body_weight_kg ?? null;
    }

    const patch = buildPhysiologyMirror({
      code,
      thresholdPaceSeconds: parsed.data.thresholdPaceSeconds ?? null,
      thresholdCyclingDecimal: parsed.data.thresholdCyclingDecimal ?? null,
      cyclingWatts: parsed.data.cyclingWatts ?? null,
      bodyWeightKg,
    });
    const mirrorValue = Object.values(patch)[0] ?? null;

    if (mirrorValue == null) {
      tss = {
        estado: "sin_cambio",
        motivo:
          "falta el peso del atleta para pasar los W/kg a vatios. Ponle peso o escribe el FTP en vatios.",
      };
    } else {
      const user = await getCurrentUser();
      const { error: mirrorErr } = await supabase
        .from("athlete_physiology")
        .upsert(
          {
            athlete_id: parsed.data.athleteId,
            ...patch,
            updated_at: new Date().toISOString(),
            ...(user ? { updated_by: user.id } : {}),
          },
          { onConflict: "athlete_id" },
        );
      if (mirrorErr) {
        console.error("[upsertAthleteThreshold:mirror]", mirrorErr);
        return {
          ok: false,
          error:
            "El umbral se guardó, pero no hemos podido sincronizarlo para TSS/PMC. Guarda de nuevo para reintentar.",
        };
      }

      // --- El TSS de las actividades, con el umbral nuevo ------------------
      try {
        const r = await backfillTssForAthlete(supabase, parsed.data.athleteId, {
          forceAll: true,
        });
        tss = {
          estado: "recalculado",
          actualizadas: r.updated,
          sinBase: r.unscored,
          bloqueadas: r.blocked,
        };
      } catch (e) {
        console.error("[upsertAthleteThreshold:tss]", e);
        tss = {
          estado: "fallido",
          motivo: e instanceof Error ? e.message : "error desconocido",
        };
      }
    }
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  revalidatePath(`/athletes/${parsed.data.athleteId}/analysis`, "page");
  return { ok: true, data: { tss } };
}

// ---------------------------------------------------------------------------
// adoptThresholdProposal / discardThresholdProposal
// ---------------------------------------------------------------------------

/**
 * Resuelve la propuesta de umbral de UNA disciplina del atleta.
 *
 * `athlete_threshold_proposals` la crea
 * `supabase/migrations/20260720120000_athlete_threshold_proposals.sql`
 * (PENDIENTE DE APLICAR), así que `lib/database.types.ts` todavía no la
 * declara: se castea el cliente para el UPDATE, mismo patrón defensivo que la
 * lectura en `lib/athletes/threshold-proposals-queries.ts`. La GRANT solo
 * deja tocar `status, resolved_at, resolved_by`; la policy
 * `athlete_threshold_proposals_coach_resolve` limita la fila a los atletas
 * del coach.
 */
type ResolveProposalClient = {
  from: (table: "athlete_threshold_proposals") => {
    update: (patch: {
      status: "adopted" | "discarded";
      resolved_at: string;
      resolved_by: string | null;
    }) => {
      eq: (
        column: "athlete_id",
        value: string,
      ) => {
        eq: (
          column: "discipline_id",
          value: number,
        ) => PromiseLike<{ error: { message: string } | null }>;
      };
    };
  };
};

async function resolveProposalStatus(
  athleteId: string,
  disciplineId: number,
  status: "adopted" | "discarded",
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const user = await getCurrentUser();
  const client = supabase as unknown as ResolveProposalClient;
  const { error } = await client
    .from("athlete_threshold_proposals")
    .update({
      status,
      resolved_at: new Date().toISOString(),
      resolved_by: user?.id ?? null,
    })
    .eq("athlete_id", athleteId)
    .eq("discipline_id", disciplineId);
  return { error: error?.message ?? null };
}

/**
 * ADOPTAR: copia el valor propuesto por el atleta a `athlete_thresholds` por
 * el camino que YA existe (`upsertAthleteThreshold`, que además espeja a
 * `athlete_physiology` para TSS/PMC — no se duplica esa lógica) y marca la
 * propuesta como resuelta. Ciclismo adopta el W/kg propuesto; los vatios
 * absolutos se derivan del peso dentro de `upsertAthleteThreshold`.
 *
 * Si el espejo canónico falla, se sale con error y la propuesta se queda
 * pendiente (no se pierde). Si lo que falla es solo marcar la propuesta como
 * adoptada, el umbral YA se guardó bien: no se trata como error del usuario
 * (a lo sumo el aviso reaparece hasta el siguiente guardado, e
 * `isProposalRedundant` lo filtrará por coincidir con el valor canónico).
 */
export async function adoptThresholdProposal(input: {
  athleteId: string;
  disciplineId: number;
  proposedPaceSeconds: number | null;
  proposedCyclingDecimal: number | null;
}): Promise<ActionResult<{ tss: TssRecalculo }>> {
  const res = await upsertAthleteThreshold({
    athleteId: input.athleteId,
    disciplineId: input.disciplineId,
    thresholdPaceSeconds: input.proposedPaceSeconds,
    thresholdCyclingDecimal: input.proposedCyclingDecimal,
  });
  if (!res.ok) return res;

  const { error } = await resolveProposalStatus(
    input.athleteId,
    input.disciplineId,
    "adopted",
  );
  if (error) {
    // El umbral canónico ya se guardó; solo falló cerrar la propuesta.
    console.error("[adoptThresholdProposal:resolve]", error);
  }

  revalidatePath(`/athletes/${input.athleteId}`, "page");
  return { ok: true, data: res.data };
}

/**
 * DESCARTAR: el coach ignora la propuesta. No toca `athlete_thresholds`.
 *
 * Y si `athlete_physiology` lleva justo el valor propuesto —lo escribió el
 * atleta antes de 2026-10-11, cuando su app escribía ahí directamente—, lo
 * devuelve al umbral del entrenador (o a vacío si no tiene umbral propio) y
 * recalcula el TSS: descartar y seguir midiendo la carga con el número
 * rechazado no sería descartar (`physiologyTrasDescartar`).
 */
export async function discardThresholdProposal(input: {
  athleteId: string;
  disciplineId: number;
}): Promise<ActionResult<{ tss: TssRecalculo | null }>> {
  const supabase = await createClient();
  const code = DISCIPLINE_KIND_BY_ID[input.disciplineId];

  // Lo que hace falta para decidir si physiology lleva el valor del atleta.
  // Se lee ANTES de cerrar la propuesta: si falla, no se cierra nada.
  const [propuestaRes, physRes, umbralRes, atletaRes] = await Promise.all([
    supabase
      .from("athlete_threshold_proposals")
      .select("proposed_pace_seconds, proposed_cycling_decimal")
      .eq("athlete_id", input.athleteId)
      .eq("discipline_id", input.disciplineId)
      .maybeSingle(),
    supabase
      .from("athlete_physiology")
      .select("ftp_watts, threshold_pace_s_per_km, css_swim_s_per_100m")
      .eq("athlete_id", input.athleteId)
      .maybeSingle(),
    supabase
      .from("athlete_thresholds")
      .select("threshold_pace_seconds, threshold_cycling_decimal")
      .eq("athlete_id", input.athleteId)
      .eq("discipline_id", input.disciplineId)
      .maybeSingle(),
    supabase
      .from("athletes")
      .select("body_weight_kg")
      .eq("id", input.athleteId)
      .maybeSingle(),
  ]);
  const fallo =
    propuestaRes.error ?? physRes.error ?? umbralRes.error ?? atletaRes.error;
  if (fallo) {
    console.error("[discardThresholdProposal:lectura]", fallo);
    return { ok: false, error: "No hemos podido descartar la propuesta." };
  }

  const { error } = await resolveProposalStatus(
    input.athleteId,
    input.disciplineId,
    "discarded",
  );
  if (error) {
    console.error("[discardThresholdProposal]", error);
    return { ok: false, error: "No hemos podido descartar la propuesta." };
  }

  let tss: TssRecalculo | null = null;
  const patch =
    code && propuestaRes.data
      ? physiologyTrasDescartar({
          code,
          propuesta: {
            paceSeconds: propuestaRes.data.proposed_pace_seconds,
            cyclingDecimal:
              propuestaRes.data.proposed_cycling_decimal != null
                ? Number(propuestaRes.data.proposed_cycling_decimal)
                : null,
          },
          physiology: {
            cssSwimSPer100m: physRes.data?.css_swim_s_per_100m ?? null,
            thresholdPaceSPerKm: physRes.data?.threshold_pace_s_per_km ?? null,
            ftpWatts: physRes.data?.ftp_watts ?? null,
          },
          umbralDelEntrenador: umbralRes.data
            ? {
                paceSeconds: umbralRes.data.threshold_pace_seconds,
                cyclingDecimal:
                  umbralRes.data.threshold_cycling_decimal != null
                    ? Number(umbralRes.data.threshold_cycling_decimal)
                    : null,
              }
            : null,
          bodyWeightKg:
            atletaRes.data?.body_weight_kg != null
              ? Number(atletaRes.data.body_weight_kg)
              : null,
        })
      : null;

  if (patch) {
    const user = await getCurrentUser();
    const { error: physErr } = await supabase.from("athlete_physiology").upsert(
      {
        athlete_id: input.athleteId,
        ...patch,
        updated_at: new Date().toISOString(),
        ...(user ? { updated_by: user.id } : {}),
      },
      { onConflict: "athlete_id" },
    );
    if (physErr) {
      console.error("[discardThresholdProposal:physiology]", physErr);
      return {
        ok: false,
        error:
          "La propuesta está descartada, pero el TSS sigue calculándose con el valor del atleta. Vuelve a intentarlo.",
      };
    }
    try {
      const r = await backfillTssForAthlete(supabase, input.athleteId, {
        forceAll: true,
      });
      tss = {
        estado: "recalculado",
        actualizadas: r.updated,
        sinBase: r.unscored,
        bloqueadas: r.blocked,
      };
    } catch (e) {
      console.error("[discardThresholdProposal:tss]", e);
      tss = {
        estado: "fallido",
        motivo: e instanceof Error ? e.message : "error desconocido",
      };
    }
    revalidatePath(`/athletes/${input.athleteId}/analysis`, "page");
  }

  revalidatePath(`/athletes/${input.athleteId}`, "page");
  return { ok: true, data: { tss } };
}

// ---------------------------------------------------------------------------
// upsertZoneOverride / resetZoneOverride (Zonas-cascada — nivel 3)
// ---------------------------------------------------------------------------

/**
 * Crea o actualiza el override manual de UNA zona concreta de un atleta.
 * Este valor MANDA sobre el cálculo derivado del umbral (nivel/atleta).
 * - Natación (1) / carrera (3): low/high en segundos (low = más lento = mayor
 *   seg; high = más rápido = menor seg).
 * - Ciclismo (2): low/high en W/kg (low < high).
 * RLS garantiza que solo el coach dueño del atleta puede escribir.
 */
export async function upsertZoneOverride(input: {
  athleteId: string;
  disciplineId: number;
  zoneCode: string;
  lowValue: number | string;
  highValue: number | string;
}): Promise<ActionResult> {
  const parsed = zoneOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("athlete_zone_overrides").upsert(
    {
      athlete_id: parsed.data.athleteId,
      discipline_id: parsed.data.disciplineId,
      zone_code: parsed.data.zoneCode,
      low_value: parsed.data.lowValue,
      high_value: parsed.data.highValue,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "athlete_id,discipline_id,zone_code" },
  );

  if (error) {
    console.error("[upsertZoneOverride]", error);
    return { ok: false, error: "No hemos podido guardar la zona." };
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  return { ok: true };
}

/**
 * Borra el override de UNA zona concreta → la zona vuelve a calcularse desde
 * el umbral efectivo (umbral del atleta o, en su defecto, su nivel).
 */
export async function resetZoneOverride(input: {
  athleteId: string;
  disciplineId: number;
  zoneCode: string;
}): Promise<ActionResult> {
  const parsed = zoneOverrideResetSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("athlete_zone_overrides")
    .delete()
    .eq("athlete_id", parsed.data.athleteId)
    .eq("discipline_id", parsed.data.disciplineId)
    .eq("zone_code", parsed.data.zoneCode);

  if (error) {
    console.error("[resetZoneOverride]", error);
    return { ok: false, error: "No hemos podido restablecer la zona." };
  }

  revalidatePath(`/athletes/${parsed.data.athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// setAthleteActive
// ---------------------------------------------------------------------------

export async function setAthleteActive(
  athleteId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("athletes")
    .update({ is_active: isActive })
    .eq("id", athleteId);

  if (error) {
    console.error("[setAthleteActive]", error);
    return { ok: false, error: "No hemos podido actualizar el estado." };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// uploadAthletePhoto / removeAthletePhoto
// ---------------------------------------------------------------------------

const ALLOWED_PHOTO_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB

export async function uploadAthletePhoto(
  athleteId: string,
  formData: FormData,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Selecciona un archivo de imagen." };
  }

  const ext = ALLOWED_PHOTO_MIME[file.type];
  if (!ext) {
    return {
      ok: false,
      error: "Formato no soportado. Usa JPG, PNG, WEBP o AVIF.",
    };
  }

  if (file.size > MAX_PHOTO_BYTES) {
    return {
      ok: false,
      error: "La imagen supera el límite de 5 MB.",
    };
  }

  const supabase = await createClient();

  // RLS comprueba la propiedad — si el atleta no es del coach, no devuelve fila.
  const { data: athlete, error: ownerErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (ownerErr || !athlete) {
    return { ok: false, error: "No hemos encontrado el atleta." };
  }

  const folder = `${user.id}/${athleteId}`;
  const newPath = `${folder}/avatar.${ext}`;

  // Limpiamos cualquier foto previa para evitar dejar variantes huérfanas con
  // otras extensiones (jpg vs png) cuando el coach cambia el formato.
  const { data: existing } = await supabase.storage
    .from("athlete-photos")
    .list(folder);
  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage
      .from("athlete-photos")
      .remove(toRemove);
    if (removeErr) {
      console.error("[uploadAthletePhoto] remove previous", removeErr);
    }
  }

  const { error: uploadErr } = await supabase.storage
    .from("athlete-photos")
    .upload(newPath, file, {
      contentType: file.type,
      upsert: true,
      cacheControl: "3600",
    });

  if (uploadErr) {
    console.error("[uploadAthletePhoto] upload", uploadErr);
    return {
      ok: false,
      error: "No hemos podido subir la foto. Inténtalo de nuevo.",
    };
  }

  const { error: updateErr } = await supabase
    .from("athletes")
    .update({ photo_path: newPath })
    .eq("id", athleteId);

  if (updateErr) {
    console.error("[uploadAthletePhoto] update path", updateErr);
    return {
      ok: false,
      error: "No hemos podido guardar la referencia de la foto.",
    };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

export async function removeAthletePhoto(
  athleteId: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();

  const { data: athlete, error: ownerErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (ownerErr || !athlete) {
    return { ok: false, error: "No hemos encontrado el atleta." };
  }

  const folder = `${user.id}/${athleteId}`;
  const { data: existing, error: listErr } = await supabase.storage
    .from("athlete-photos")
    .list(folder);

  if (listErr) {
    console.error("[removeAthletePhoto] list", listErr);
    return { ok: false, error: "No hemos podido leer la foto actual." };
  }

  if (existing && existing.length > 0) {
    const toRemove = existing.map((o) => `${folder}/${o.name}`);
    const { error: removeErr } = await supabase.storage
      .from("athlete-photos")
      .remove(toRemove);
    if (removeErr) {
      console.error("[removeAthletePhoto] remove", removeErr);
      return { ok: false, error: "No hemos podido eliminar la foto." };
    }
  }

  const { error: updateErr } = await supabase
    .from("athletes")
    .update({ photo_path: null })
    .eq("id", athleteId);

  if (updateErr) {
    console.error("[removeAthletePhoto] update path", updateErr);
    return {
      ok: false,
      error: "No hemos podido limpiar la referencia de la foto.",
    };
  }

  revalidatePath("/athletes", "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deleteAthlete
// ---------------------------------------------------------------------------

export async function deleteAthlete(
  athleteId: string,
): Promise<ActionResult> {
  // Defensa en profundidad: además de la RLS (athletes.coach_id ↔ sesión),
  // exigimos sesión explícita en la capa app. Sin esto, una llamada sin sesión
  // cae en el no-op de RLS y la UI redirige "como si hubiera funcionado".
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  // `.select("id")` devuelve las filas realmente borradas: si el id no existe o
  // es de otro coach (RLS lo oculta), `data` viene vacío y NO redirigimos con un
  // falso positivo — devolvemos un error claro.
  const { data, error } = await supabase
    .from("athletes")
    .delete()
    .eq("id", athleteId)
    .select("id");

  if (error) {
    console.error("[deleteAthlete]", error);
    return { ok: false, error: "No hemos podido eliminar el atleta." };
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "No hemos encontrado ese atleta (o no es tuyo).",
    };
  }

  revalidatePath("/athletes", "page");
  redirect("/athletes");
}
