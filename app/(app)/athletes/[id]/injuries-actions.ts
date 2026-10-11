"use server";

/**
 * Server actions de la ficha del atleta para lesiones (crear, editar, resolver,
 * borrar), perfil de equipamiento y años de experiencia. Valida con zod y escribe
 * por Supabase con la sesión del entrenador.
 *
 * Las llaman components/athletes/athlete-injuries-card.tsx y
 * components/athletes/athlete-equipment-card.tsx. Test colocado: injuries-actions.test.ts.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { upsertAthleteField } from "@/lib/athletes/field-actions";
import {
  BODY_ZONES,
  INJURY_SEVERITIES,
  INJURY_SIDES,
  INJURY_STATUSES,
  compileRestrictions,
} from "@/lib/athletes/injuries";
import { isFichaNotDeployedError } from "@/lib/athletes/injuries-queries";

/**
 * Server actions de la FICHA DEPORTIVA (F0): lesiones, material/entorno y
 * años de experiencia por disciplina.
 *
 * Patrón de las vecinas (`goal-events-actions.ts`, `physiology-actions.ts`):
 * la RLS es la que manda (coach dueño vía `athletes.coach_id`), aquí se valida
 * FORMA con zod, se comprueba la propiedad como defensa en profundidad y se
 * revalidan las rutas. Errores en español.
 *
 * Las restricciones pasan SIEMPRE por `compileRestrictions`: los alias del
 * coach ("Sin series de carrera") se convierten en primitivas antes de tocar
 * la BD, así que en `athlete_injuries.restrictions` solo hay vocabulario v1.
 */

export type FichaActionResult = { ok: true } | { ok: false; error: string };

/** La migración de la ficha no está aplicada en esta BD. Mensaje único. */
const NOT_DEPLOYED_ERROR =
  "La ficha de lesiones todavía no está disponible en esta base de datos (falta aplicar su migración). Avisa al administrador.";

/* -------------------------------------------------------------------------- */
/* Schemas                                                                     */
/* -------------------------------------------------------------------------- */

const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida (usa el selector).");

const InjuryPayload = z.object({
  athleteId: z.string().uuid(),
  body_zone: z.enum(BODY_ZONES),
  side: z.enum(INJURY_SIDES).nullable().default(null),
  status: z.enum(INJURY_STATUSES).default("activa"),
  severity: z.enum(INJURY_SEVERITIES).nullable().default(null),
  title: z.string().trim().max(120, "Título demasiado largo (máx. 120).").nullable().default(null),
  notes: z.string().trim().max(2000, "Notas demasiado largas (máx. 2000).").nullable().default(null),
  /** Alias del coach y/o primitivas: se compilan antes de guardar. */
  restrictions: z.array(z.string()).max(20).default([]),
  started_on: IsoDate.nullable().default(null),
  resolved_on: IsoDate.nullable().default(null),
});

export type InjuryInput = z.input<typeof InjuryPayload>;

/**
 * Reglas de coherencia del ciclo de vida — las mismas que los CHECK de la
 * migración, pero con mensaje de coach en vez de un 23514 críptico.
 */
function validateLifecycle(v: z.infer<typeof InjuryPayload>): string | null {
  if (v.status === "historica" && !v.resolved_on) {
    return "Una lesión histórica necesita fecha de resolución (¿cuándo le diste el alta?).";
  }
  if (v.status !== "historica" && v.resolved_on) {
    return "Solo las lesiones históricas llevan fecha de resolución: cambia el estado o borra la fecha.";
  }
  if (v.started_on && v.resolved_on && v.started_on > v.resolved_on) {
    return "La fecha de inicio no puede ser posterior a la de resolución.";
  }
  return null;
}

/** Ownership explícito (defensa en profundidad además de la RLS). */
async function assertOwnership(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  athleteId: string,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("athletes")
    .select("id, coach_id")
    .eq("id", athleteId)
    .maybeSingle();
  if (error) {
    console.error("[ficha:assertOwnership]", error);
    return "No hemos podido cargar el atleta.";
  }
  if (!data) return "Atleta no encontrado o sin permiso.";
  if (data.coach_id !== userId) return "No tienes permiso para editar este atleta.";
  return null;
}

function revalidateAthlete(athleteId: string) {
  revalidatePath(`/athletes/${athleteId}`, "page");
  revalidatePath("/athletes", "page");
}

/* -------------------------------------------------------------------------- */
/* Lesiones — CRUD                                                             */
/* -------------------------------------------------------------------------- */

export async function createAthleteInjury(
  input: InjuryInput,
): Promise<FichaActionResult> {
  const parsed = InjuryPayload.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const v = parsed.data;

  const lifecycleErr = validateLifecycle(v);
  if (lifecycleErr) return { ok: false, error: lifecycleErr };

  const { codes, rejected } = compileRestrictions(v.restrictions);
  if (rejected.length > 0) return { ok: false, error: rejected[0].reason };

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, v.athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const { error } = await supabase.from("athlete_injuries").insert({
    athlete_id: v.athleteId,
    body_zone: v.body_zone,
    side: v.side,
    status: v.status,
    severity: v.severity,
    title: emptyToNull(v.title),
    notes: emptyToNull(v.notes),
    restrictions: codes,
    started_on: v.started_on,
    resolved_on: v.resolved_on,
    source: "coach",
  });

  if (error) {
    if (isFichaNotDeployedError(error)) return { ok: false, error: NOT_DEPLOYED_ERROR };
    console.error("[createAthleteInjury]", error);
    return { ok: false, error: "No hemos podido guardar la lesión." };
  }

  revalidateAthlete(v.athleteId);
  return { ok: true };
}

export async function updateAthleteInjury(
  injuryId: string,
  input: InjuryInput,
): Promise<FichaActionResult> {
  if (!injuryId) return { ok: false, error: "Falta el id de la lesión." };

  const parsed = InjuryPayload.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const v = parsed.data;

  const lifecycleErr = validateLifecycle(v);
  if (lifecycleErr) return { ok: false, error: lifecycleErr };

  const { codes, rejected } = compileRestrictions(v.restrictions);
  if (rejected.length > 0) return { ok: false, error: rejected[0].reason };

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, v.athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const { error } = await supabase
    .from("athlete_injuries")
    .update({
      body_zone: v.body_zone,
      side: v.side,
      status: v.status,
      severity: v.severity,
      title: emptyToNull(v.title),
      notes: emptyToNull(v.notes),
      restrictions: codes,
      started_on: v.started_on,
      resolved_on: v.resolved_on,
    })
    .eq("id", injuryId)
    // Cinturón además de la RLS: la lesión tiene que ser de ESE atleta.
    .eq("athlete_id", v.athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) return { ok: false, error: NOT_DEPLOYED_ERROR };
    console.error("[updateAthleteInjury]", error);
    return { ok: false, error: "No hemos podido guardar los cambios." };
  }

  revalidateAthlete(v.athleteId);
  return { ok: true };
}

/**
 * Atajo del ciclo de vida (el botón «Resolver» de la card): pasa la lesión a
 * `historica` con su fecha de alta, sin abrir el formulario entero. Es la
 * acción más frecuente después de crear.
 */
export async function resolveAthleteInjury(
  injuryId: string,
  athleteId: string,
  resolvedOn: string,
): Promise<FichaActionResult> {
  const parsed = z
    .object({
      injuryId: z.string().uuid(),
      athleteId: z.string().uuid(),
      resolvedOn: IsoDate,
    })
    .safeParse({ injuryId, athleteId, resolvedOn });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const { error } = await supabase
    .from("athlete_injuries")
    .update({ status: "historica", resolved_on: parsed.data.resolvedOn })
    .eq("id", injuryId)
    .eq("athlete_id", athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) return { ok: false, error: NOT_DEPLOYED_ERROR };
    console.error("[resolveAthleteInjury]", error);
    return { ok: false, error: "No hemos podido cerrar la lesión." };
  }

  revalidateAthlete(athleteId);
  return { ok: true };
}

export async function deleteAthleteInjury(
  injuryId: string,
  athleteId: string,
): Promise<FichaActionResult> {
  if (!injuryId || !athleteId) return { ok: false, error: "Faltan datos de la lesión." };

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const { error } = await supabase
    .from("athlete_injuries")
    .delete()
    .eq("id", injuryId)
    .eq("athlete_id", athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) return { ok: false, error: NOT_DEPLOYED_ERROR };
    console.error("[deleteAthleteInjury]", error);
    return { ok: false, error: "No hemos podido borrar la lesión." };
  }

  revalidateAthlete(athleteId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Material y entorno (`athletes.equipment_profile`)                           */
/* -------------------------------------------------------------------------- */

const DayList = z.array(z.number().int().min(1).max(7)).max(7);

const EquipmentPayload = z
  .object({
    rodillo: z.boolean(),
    bici_exterior: z.boolean(),
    potenciometro: z.boolean(),
    pulsometro: z.boolean(),
    cinta: z.boolean(),
    entorno_cuestas: z.boolean(),
    pool_days: DayList,
    gym_dias: DayList,
    pool_length_m: z.union([z.literal(25), z.literal(33), z.literal(50)]),
    // Material de gimnasio (v3): 9 flags 1:1 con StrengthEquipment (todos
    // menos `ninguno`). El motor de fuerza los lee para filtrar el catálogo.
    barra: z.boolean(),
    mancuernas: z.boolean(),
    maquina: z.boolean(),
    polea: z.boolean(),
    gomas: z.boolean(),
    cajon: z.boolean(),
    comba: z.boolean(),
    barra_fija: z.boolean(),
    rueda: z.boolean(),
  })
  .partial();

export type EquipmentInput = z.infer<typeof EquipmentPayload>;

/**
 * Guarda el perfil de material del atleta.
 *
 * CAMINO PREFERENTE: `upsertAthleteField`, el mismo que el resto de campos del
 * perfil — así el cambio queda auditado en `athlete_field_history` gratis
 * (spec §2.3). Ese camino pasa por la RPC `upsert_athlete_field_atomic`, que
 * está definida SOLO en remoto (docs/bd/RPC_REFERENCE.md §6: "definida
 * directamente en remoto, sin migración local") y por tanto su lista blanca de
 * campos no se puede ampliar desde una migración de este repo.
 *
 * Por eso hay FALLBACK: si la RPC rechaza el campo por no conocerlo, se
 * escribe con un UPDATE directo (mismo patrón que `saveCoachNotes`) y se deja
 * constancia en el log. La funcionalidad no depende de una RPC que no
 * controlamos; lo único que se pierde hasta que se amplíe la lista blanca es
 * la fila de auditoría.
 */
export async function saveAthleteEquipmentProfile(
  athleteId: string,
  input: EquipmentInput,
): Promise<FichaActionResult> {
  if (!athleteId) return { ok: false, error: "Falta athleteId." };

  const parsed = EquipmentPayload.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  // Se limpian las claves vacías: un perfil sin nada declarado se guarda como
  // `null`, no como `{}` — así "no declarado" y "declarado vacío" no se
  // confunden en la ficha ni en el prompt de los copilotos.
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v == null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    clean[k] = Array.isArray(v) ? [...new Set(v)].sort((a, b) => a - b) : v;
  }
  const value = Object.keys(clean).length > 0 ? clean : null;

  const audited = await upsertAthleteField({ athleteId, field: "equipment_profile", value });
  if (audited.ok) {
    revalidateAthlete(athleteId);
    return { ok: true };
  }

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  console.warn(
    "[saveAthleteEquipmentProfile] la RPC de auditoría rechazó equipment_profile (%s); se escribe directo, SIN fila de athlete_field_history. Amplía la lista blanca de upsert_athlete_field_atomic en remoto para recuperar el audit.",
    audited.error,
  );

  const { error } = await supabase
    .from("athletes")
    .update({ equipment_profile: value })
    .eq("id", athleteId)
    .eq("coach_id", user.id);

  if (error) {
    if (isFichaNotDeployedError(error)) {
      return {
        ok: false,
        error:
          "El perfil de material todavía no está disponible en esta base de datos (falta aplicar su migración).",
      };
    }
    console.error("[saveAthleteEquipmentProfile]", error);
    return { ok: false, error: "No hemos podido guardar el material." };
  }

  revalidateAthlete(athleteId);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Experiencia por disciplina                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Años de experiencia del atleta EN una disciplina.
 *
 * Vive en `athlete_discipline_levels` porque esa tabla ya tiene la PK exacta
 * (atleta × disciplina). Consecuencia: la fila tiene que EXISTIR — es decir,
 * el nivel de esa disciplina tiene que estar declarado. Si no lo está se dice
 * con todas las letras en vez de crear una fila con un nivel inventado.
 */
export async function saveAthleteYearsExperience(
  athleteId: string,
  disciplineId: number,
  years: number | null,
): Promise<FichaActionResult> {
  const parsed = z
    .object({
      athleteId: z.string().uuid(),
      disciplineId: z.number().int().positive(),
      years: z.number().int().min(0).max(80).nullable(),
    })
    .safeParse({ athleteId, disciplineId, years });
  if (!parsed.success) {
    return { ok: false, error: "Años de experiencia no válidos (0-80)." };
  }

  const user = await requireUser();
  const supabase = await createClient();

  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const { data, error } = await supabase
    .from("athlete_discipline_levels")
    .update({ years_experience: parsed.data.years })
    .eq("athlete_id", athleteId)
    .eq("discipline_id", disciplineId)
    .select("discipline_id");

  if (error) {
    if (isFichaNotDeployedError(error)) {
      return {
        ok: false,
        error:
          "Los años de experiencia por disciplina todavía no están disponibles en esta base de datos (falta aplicar su migración).",
      };
    }
    console.error("[saveAthleteYearsExperience]", error);
    return { ok: false, error: "No hemos podido guardar la experiencia." };
  }

  if (!data || (data as unknown[]).length === 0) {
    return {
      ok: false,
      error:
        "Declara antes el nivel de esa disciplina (bloque «Niveles por disciplina»): los años de experiencia cuelgan de esa fila.",
    };
  }

  revalidateAthlete(athleteId);
  return { ok: true };
}

function emptyToNull(v: string | null): string | null {
  if (v == null) return null;
  const s = v.trim();
  return s.length === 0 ? null : s;
}
