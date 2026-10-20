"use server";

/**
 * Las acciones del ALTA POR CUESTIONARIO en la página de Atletas
 * (`/athletes`): crear el enlace de invitación, «Crear atleta» al verificar lo
 * que mandó el atleta, «Descartar» y el CSV. Lo que va a cada columna lo decide `lib/altas/de-alta-a-atleta.ts`;
 * aquí solo se llama, en orden, a los caminos de escritura que YA existen
 * (uno por concepto: no se reescribe ninguno).
 *
 * «Crear atleta» no es una transacción: si la ficha nace pero falla algo de
 * lo que va detrás (un umbral, una lesión), el atleta queda creado, el alta
 * cerrada y la respuesta dice QUÉ no se guardó para ponerlo a mano en su ficha.
 * Lo que no se intenta jamás es crear dos veces: ANTES de crear, el alta se
 * RESERVA con un UPDATE condicional (`reservarAlta`); una segunda petición a
 * la vez no la consigue y sale sin crear. Si la ficha no llega a nacer (p. ej.
 * el correo ya lo tiene otro atleta), la reserva se suelta para corregir y
 * reintentar.
 *
 * Las llaman `components/athletes/altas/invitar-atleta.tsx` y
 * `altas-por-verificar.tsx` (con `ficha-del-alta.tsx`). Tras crear, el
 * entrenador sigue en la ficha del atleta con lo de siempre (importar su
 * histórico de TrainingPeaks, analizarlo).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { crearAtleta } from "@/lib/athletes/alta";
import { guardarPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { requireUser } from "@/lib/auth";
import {
  borrarDatosDelAlta,
  cerrarAlta,
  crearInvitacion,
  leerAltaPendiente,
  leerBandeja,
  reabrirAlta,
  reservarAlta,
  soltarAlta,
} from "@/lib/altas/bandeja-queries";
import { BOM, csvDeAltas } from "@/lib/altas/csv-de-altas";
import { DISCIPLINA_ETIQUETA, altaDisponible } from "@/lib/altas/cuestionario";
import { ID_DISCIPLINA, planDeCreacion } from "@/lib/altas/de-alta-a-atleta";
import { moverAtletas } from "@/lib/grupos/grupos-escritura";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { createClient } from "@/lib/supabase/server";

import { upsertAthleteThreshold } from "./actions";
import { saveCoachNotes } from "./[id]/coach-notes-actions";
import { createAthleteInjury, saveAthleteEquipmentProfile, type InjuryInput } from "./[id]/injuries-actions";
import { upsertAthleteHeartRates } from "./[id]/physiology-actions";

const RUTA = "/athletes";

/** El enlace que se manda al atleta. */
function enlaceDe(codigo: string): string {
  return `${athleteAppUrl()}/alta/${codigo}`;
}

export async function crearInvitacionAction(entrada: {
  grupoId: string | null;
  para: string | null;
}): Promise<{ ok: true; codigo: string; enlace: string } | { ok: false; error: string }> {
  const v = z
    .object({ grupoId: z.string().uuid().nullable(), para: z.string().max(80).nullable() })
    .safeParse(entrada);
  if (!v.success) return { ok: false, error: "Datos no válidos." };
  if (!altaDisponible()) return { ok: false, error: "Falta el responsable de los datos." };
  await requireUser();
  const supabase = await createClient();
  const r = await crearInvitacion(supabase, v.data);
  if (!r.ok) return r;
  revalidatePath(RUTA, "page");
  return { ok: true, codigo: r.codigo, enlace: enlaceDe(r.codigo) };
}

const nivel = z.number().int().min(1).max(10).nullable();
const DecisionesSchema = z.object({
  niveles: z.object({ natacion: nivel, ciclismo: nivel, carrera: nivel }),
  email: z.string().trim().max(200).email("Correo no válido"),
});

export type CreadoDesdeAlta =
  | { ok: true; athleteId: string; nombre: string; noGuardado: string[] }
  | { ok: false; error: string; campo?: "email" };

export async function crearAtletaDesdeAlta(altaId: string, decisiones: unknown): Promise<CreadoDesdeAlta> {
  if (!z.string().uuid().safeParse(altaId).success) return { ok: false, error: "Datos no válidos." };
  const d = DecisionesSchema.safeParse(decisiones);
  if (!d.success) {
    const campo = d.error.issues[0]?.path[0];
    return campo === "email" ? { ok: false, campo: "email", error: "Correo no válido" } : { ok: false, error: "Datos no válidos." };
  }

  const user = await requireUser();
  const supabase = await createClient();
  const alta = await leerAltaPendiente(supabase, altaId);
  if (!alta.ok) return alta;

  const reserva = await reservarAlta(supabase, altaId);
  if (!reserva.ok) return reserva;

  const plan = planDeCreacion(alta.cuestionario, d.data, new Date().toISOString().slice(0, 10));
  const creado = await crearAtleta(supabase, user.id, plan.datosAlta);
  if (!creado.ok) {
    await soltarAlta(supabase, altaId);
    return { ok: false, error: creado.error, ...(creado.campo ? { campo: creado.campo } : {}) };
  }
  const id = creado.id;

  const noGuardado: string[] = [];
  const cerrada = await cerrarAlta(supabase, altaId, { estado: "creado", athleteId: id });
  if (!cerrada.ok) noGuardado.push("el cierre del alta (sigue en la bandeja: descártala)");

  if (plan.piscina != null) {
    const r = await guardarPiscinaNatacion(supabase, "athletes", id, plan.piscina);
    if (!r.ok) noGuardado.push("la piscina");
  }
  if (plan.equipamiento) {
    const r = await saveAthleteEquipmentProfile(id, plan.equipamiento);
    if (!r.ok) noGuardado.push("el material");
  }
  if (plan.fc) {
    const r = await upsertAthleteHeartRates({ athleteId: id, ...plan.fc });
    if (!r.ok) noGuardado.push("la FC");
  }
  for (const u of plan.umbrales) {
    const r = await upsertAthleteThreshold({ athleteId: id, ...u });
    if (!r.ok) {
      const disciplina = Object.entries(ID_DISCIPLINA).find(([, v]) => v === u.disciplineId)?.[0];
      noGuardado.push(`el umbral de ${DISCIPLINA_ETIQUETA[disciplina as keyof typeof DISCIPLINA_ETIQUETA].toLowerCase()}`);
    }
  }
  for (const l of plan.lesiones) {
    const r = await createAthleteInjury({ athleteId: id, ...l } as InjuryInput);
    if (!r.ok) noGuardado.push("una lesión");
  }
  for (const { disciplineId, years } of plan.anos) {
    const { error } = await supabase
      .from("athlete_discipline_levels")
      .update({ years_experience: years })
      .eq("athlete_id", id)
      .eq("discipline_id", disciplineId);
    if (error) noGuardado.push("los años de experiencia");
  }
  if (plan.notas) {
    const r = await saveCoachNotes(id, plan.notas);
    if (!r.ok) noGuardado.push("las notas");
  }
  if (alta.grupoId) {
    const r = await moverAtletas(supabase, [id], alta.grupoId);
    if (!r.ok) noGuardado.push("el grupo");
  }

  revalidatePath(RUTA, "page");
  return { ok: true, athleteId: id, nombre: creado.nombre, noGuardado: [...new Set(noGuardado)] };
}

export async function reabrirAltaAction(altaId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(altaId).success) return { ok: false, error: "Datos no válidos." };
  await requireUser();
  const supabase = await createClient();
  const r = await reabrirAlta(supabase, altaId);
  if (r.ok) revalidatePath(RUTA, "page");
  return r;
}

export async function borrarDatosDelAltaAction(altaId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(altaId).success) return { ok: false, error: "Datos no válidos." };
  await requireUser();
  const supabase = await createClient();
  const r = await borrarDatosDelAlta(supabase, altaId);
  if (r.ok) revalidatePath(RUTA, "page");
  return r;
}

export async function descartarAltaAction(altaId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(altaId).success) return { ok: false, error: "Datos no válidos." };
  await requireUser();
  const supabase = await createClient();
  const r = await cerrarAlta(supabase, altaId, { estado: "descartado" });
  if (r.ok) revalidatePath(RUTA, "page");
  return r;
}

export async function exportarAltasCsvAction(): Promise<{ ok: true; csv: string } | { ok: false; error: string }> {
  await requireUser();
  const supabase = await createClient();
  const b = await leerBandeja(supabase);
  if (!b.ok) return { ok: false, error: b.error };
  return {
    ok: true,
    csv: BOM + csvDeAltas(b.altas.map((a) => ({
        estado: a.estado,
        enviadaEn: a.enviadaEn,
        consentimientoEn: a.consentimientoEn,
        consentimientoVersion: a.consentimientoVersion,
        cuestionario: a.cuestionario,
      }))),
  };
}
