"use server";

/**
 * Server actions de la ficha del atleta para LESIONES (crear y editar con sus
 * etapas y su plan de gestión, pasar de etapa, dar el alta, borrar, decidir
 * cada carrera de dentro de la lesión) y para el perfil de material. FINAS:
 * validan el borde con zod, comprueban que el atleta es del entrenador y
 * delegan en `lib/athletes/lesiones/lesiones-escritura.ts`.
 *
 * Las llaman components/athletes/athlete-injuries-card.tsx,
 * components/athletes/athlete-equipment-card.tsx y el alta por cuestionario
 * (`../altas-actions.ts`). Test colocado: injuries-actions.test.ts.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { upsertAthleteField } from "@/lib/athletes/field-actions";
import { BODY_ZONES, INJURY_SEVERITIES, INJURY_SIDES, INJURY_STATUSES } from "@/lib/athletes/injuries";
import { isFichaNotDeployedError } from "@/lib/athletes/injuries-queries";
import {
  DECISIONES_DE_CARRERA,
  ETAPAS,
  GESTOS_DE_ETAPA,
  INICIOS,
  OBJETIVOS_DE_GESTION,
  TEJIDOS,
  etapaDesdeEstado,
  politicaSchema,
} from "@/lib/athletes/lesiones/etapas";
import {
  actualizarLesion,
  crearLesion,
  darElAltaGuardada,
  decidirCarrera,
  pasarDeEtapaGuardada,
  type EtapaAGuardar,
  type LesionAGuardar,
} from "@/lib/athletes/lesiones/lesiones-escritura";
import { todayIso } from "@/lib/periodization/utils";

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

const EtapaPayload = z.object({
  etapa: z.enum(ETAPAS),
  inicio_previsto: IsoDate.nullable().default(null),
  fin_previsto: IsoDate.nullable().default(null),
  inicio_real: IsoDate.nullable().default(null),
  fin_real: IsoDate.nullable().default(null),
  /** Alias del coach y/o primitivas: se compilan antes de guardar. */
  restrictions: z.array(z.string()).max(20).default([]),
  /** Códigos de `restrictions` que él quiere solo como aviso. */
  solo_aviso: z.array(z.string()).max(20).default([]),
  politica: politicaSchema.default({ excepciones: [] }),
  vuelta_family_id: z.string().uuid().nullable().default(null),
  vuelta_peldano_inicial: z.number().int().min(1).max(30).nullable().default(null),
  vuelta_ritmo: z.number().int().min(1).max(12).nullable().default(null),
  umbral_dolor: z.number().int().min(0).max(10).nullable().default(null),
  criterio_paso: z.string().trim().max(300, "Criterio demasiado largo (máx. 300).").nullable().default(null),
});

export type EtapaInput = z.input<typeof EtapaPayload>;

const InjuryPayload = z.object({
  athleteId: z.string().uuid(),
  body_zone: z.enum(BODY_ZONES),
  side: z.enum(INJURY_SIDES).nullable().default(null),
  severity: z.enum(INJURY_SEVERITIES).nullable().default(null),
  title: z.string().trim().max(120, "Título demasiado largo (máx. 120).").nullable().default(null),
  notes: z.string().trim().max(2000, "Notas demasiado largas (máx. 2000).").nullable().default(null),
  started_on: IsoDate.nullable().default(null),
  tejido: z.enum(TEJIDOS).nullable().default(null),
  inicio: z.enum(INICIOS).nullable().default(null),
  /** «Cómo la llevamos». null = sin plan de gestión. */
  objetivo_gestion: z.enum(OBJETIVOS_DE_GESTION).nullable().default(null),
  nota_para_atleta: z.string().trim().max(500, "Nota demasiado larga (máx. 500).").nullable().default(null),
  /** Sus etapas, en orden. Ausente = UNA etapa desde `status` (el alta por cuestionario). */
  etapas: z.array(EtapaPayload).min(1).max(12).optional(),
  /** Orden (1-based) de la etapa en la que está. Ausente = la primera. */
  actual: z.number().int().min(1).max(12).optional(),
  /** Solo sin `etapas`: el estado del que sale la etapa única. */
  status: z.enum(INJURY_STATUSES).default("activa"),
  resolved_on: IsoDate.nullable().default(null),
});

export type InjuryInput = z.input<typeof InjuryPayload>;

/** El payload validado → lo que escribe `lib/` (con la etapa única si no trae etapas). */
function aLesion(v: z.infer<typeof InjuryPayload>): LesionAGuardar | string {
  if (!v.etapas && v.status === "historica" && !v.resolved_on) {
    return "Una lesión histórica necesita fecha de resolución (¿cuándo le diste el alta?).";
  }
  if (!v.etapas && v.started_on && v.resolved_on && v.started_on > v.resolved_on) {
    return "La fecha de inicio no puede ser posterior a la de resolución.";
  }
  const etapas: EtapaAGuardar[] = v.etapas
    ? v.etapas.map((e) => ({ ...e, criterio_paso: emptyToNull(e.criterio_paso) }))
    : [
        {
          ...etapaDesdeEstado({ status: v.status, started_on: v.started_on, resolved_on: v.resolved_on }),
          politica: { excepciones: [] },
        },
      ];
  return {
    athleteId: v.athleteId,
    body_zone: v.body_zone,
    side: v.side,
    severity: v.severity,
    title: emptyToNull(v.title),
    notes: emptyToNull(v.notes),
    started_on: v.started_on,
    tejido: v.tejido,
    inicio: v.inicio,
    objetivo_gestion: v.objetivo_gestion,
    nota_para_atleta: emptyToNull(v.nota_para_atleta),
    etapas,
    actual: Math.min(v.actual ?? 1, etapas.length),
  };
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

function sinDatos(r: { ok: true; data: unknown } | { ok: false; error: string }): FichaActionResult {
  return r.ok ? { ok: true } : r;
}

/* -------------------------------------------------------------------------- */
/* Lesiones                                                                    */
/* -------------------------------------------------------------------------- */

export async function createAthleteInjury(input: InjuryInput): Promise<FichaActionResult> {
  const parsed = InjuryPayload.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const v = aLesion(parsed.data);
  if (typeof v === "string") return { ok: false, error: v };

  const user = await requireCoach();
  const supabase = await createClient();
  const ownershipErr = await assertOwnership(supabase, v.athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const r = await crearLesion(supabase, v, todayIso());
  if (r.ok) revalidateAthlete(v.athleteId);
  return sinDatos(r);
}

export async function updateAthleteInjury(injuryId: string, input: InjuryInput): Promise<FichaActionResult> {
  if (!injuryId) return { ok: false, error: "Falta el id de la lesión." };
  const parsed = InjuryPayload.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const v = aLesion(parsed.data);
  if (typeof v === "string") return { ok: false, error: v };

  const user = await requireCoach();
  const supabase = await createClient();
  const ownershipErr = await assertOwnership(supabase, v.athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };

  const r = await actualizarLesion(supabase, injuryId, v, todayIso());
  if (r.ok) revalidateAthlete(v.athleteId);
  return sinDatos(r);
}

/** «Pasa» · «Una semana más» · «Atrás una etapa» (§3.2): el único que mueve la etapa. */
export async function pasarDeEtapaAction(
  injuryId: string,
  athleteId: string,
  gesto: (typeof GESTOS_DE_ETAPA)[number],
): Promise<FichaActionResult> {
  const p = z
    .object({ injuryId: z.string().uuid(), athleteId: z.string().uuid(), gesto: z.enum(GESTOS_DE_ETAPA) })
    .safeParse({ injuryId, athleteId, gesto });
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const user = await requireCoach();
  const supabase = await createClient();
  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };
  const r = await pasarDeEtapaGuardada(supabase, injuryId, athleteId, p.data.gesto, todayIso());
  if (r.ok) revalidateAthlete(athleteId);
  return sinDatos(r);
}

/** «Dar el alta» (antes «Resolver»): pasa la lesión a su etapa de alta en esa fecha. */
export async function resolveAthleteInjury(
  injuryId: string,
  athleteId: string,
  resolvedOn: string,
): Promise<FichaActionResult> {
  const parsed = z
    .object({ injuryId: z.string().uuid(), athleteId: z.string().uuid(), resolvedOn: IsoDate })
    .safeParse({ injuryId, athleteId, resolvedOn });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const user = await requireCoach();
  const supabase = await createClient();
  const ownershipErr = await assertOwnership(supabase, athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };
  const r = await darElAltaGuardada(supabase, injuryId, athleteId, parsed.data.resolvedOn, todayIso());
  if (r.ok) revalidateAthlete(athleteId);
  return sinDatos(r);
}

export async function deleteAthleteInjury(injuryId: string, athleteId: string): Promise<FichaActionResult> {
  if (!injuryId || !athleteId) return { ok: false, error: "Faltan datos de la lesión." };

  const user = await requireCoach();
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

/** Lo que decide con una carrera de dentro de la lesión (decisión 11). */
export async function decidirCarreraDeLaLesionAction(input: {
  athleteId: string;
  injuryId: string;
  carreraId: string;
  decision: (typeof DECISIONES_DE_CARRERA)[number];
}): Promise<FichaActionResult> {
  const p = z
    .object({
      athleteId: z.string().uuid(),
      injuryId: z.string().uuid(),
      carreraId: z.string().uuid(),
      decision: z.enum(DECISIONES_DE_CARRERA),
    })
    .safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  const user = await requireCoach();
  const supabase = await createClient();
  const ownershipErr = await assertOwnership(supabase, p.data.athleteId, user.id);
  if (ownershipErr) return { ok: false, error: ownershipErr };
  const r = await decidirCarrera(supabase, { coachId: user.id, ...p.data });
  if (r.ok) {
    revalidateAthlete(p.data.athleteId);
    revalidatePath("/competiciones/carreras", "page");
  }
  return sinDatos(r);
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

  const user = await requireCoach();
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

function emptyToNull(v: string | null): string | null {
  if (v == null) return null;
  const s = v.trim();
  return s.length === 0 ? null : s;
}
