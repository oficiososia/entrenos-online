"use server";

/**
 * Las acciones del ALTA POR CUESTIONARIO en la página de Atletas
 * (`/athletes`): crear el enlace de invitación, «Crear atleta» al verificar lo
 * que mandó el atleta, «Descartar» y el CSV. Lo que va a cada columna lo decide `lib/altas/de-alta-a-atleta.ts`;
 * aquí solo se llama, en orden, a los caminos de escritura que YA existen
 * (uno por concepto: no se reescribe ninguno).
 *
 * «Crear atleta» no es una transacción: si la ficha nace pero falla algo de
 * lo que va detrás (una lesión, el material), el atleta queda creado, el alta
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
 *
 * Al crear o completar se pide además el CORREO DE ACCESO del atleta
 * (`lib/altas/acceso-del-atleta.ts`): el alta pública de Auth está cerrada y
 * su cuenta se crea por invitación. Si falla, la ficha queda igual y el aviso
 * ofrece reintentarlo (`reenviarAccesoAction`).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { crearAtleta } from "@/lib/athletes/alta";
import { guardarPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { requireUser } from "@/lib/auth";
import { MENSAJE_EMAIL_REPETIDO } from "@/lib/athletes/alta";
import {
  ampliarInvitacion,
  borrarDatosDelAlta,
  cerrarAlta,
  crearInvitacion,
  leerAltaPendiente,
  leerBandeja,
  reabrirAlta,
  reservarAlta,
  revocarInvitacion,
  soltarAlta,
} from "@/lib/altas/bandeja-queries";
import {
  CAMPOS_A_COMPLETAR,
  COLUMNAS_FICHA_PARA_COMPLETAR,
  cambiosAlCompletar,
  type FichaParaCompletar,
} from "@/lib/altas/completar-ficha";
import { BOM, csvDeAltas } from "@/lib/altas/csv-de-altas";
import { altaDisponible } from "@/lib/altas/cuestionario";
import { planDeCreacion } from "@/lib/altas/de-alta-a-atleta";
import { moverAtletas } from "@/lib/grupos/grupos-escritura";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { pedirAcceso, type Acceso } from "@/lib/altas/acceso-del-atleta";
import { createClient } from "@/lib/supabase/server";

import { saveCoachNotes } from "./[id]/coach-notes-actions";
import { createAthleteInjury, saveAthleteEquipmentProfile, type InjuryInput } from "./[id]/injuries-actions";

const RUTA = "/athletes";

/** El enlace que se manda al atleta. */
function enlaceDe(codigo: string): string {
  return `${athleteAppUrl()}/alta/${codigo}`;
}

const NuevaInvitacionSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("individual"), grupoId: z.string().uuid().nullable(), para: z.string().max(80).nullable() }),
  z.object({
    tipo: z.literal("grupo"),
    grupoId: z.string().uuid(),
    dias: z.number().int().min(1).max(90),
    usosMaximos: z.number().int().min(1).max(500).nullable(),
  }),
  z.object({ tipo: z.literal("completar"), athleteId: z.string().uuid() }),
]);

export async function crearInvitacionAction(
  entrada: unknown,
): Promise<{ ok: true; codigo: string; enlace: string } | { ok: false; error: string }> {
  const v = NuevaInvitacionSchema.safeParse(entrada);
  if (!v.success) return { ok: false, error: "Datos no válidos." };
  if (!altaDisponible()) return { ok: false, error: "Falta el responsable de los datos." };
  await requireUser();
  const supabase = await createClient();
  const r = await crearInvitacion(supabase, v.data);
  if (!r.ok) return r;
  revalidatePath(RUTA, "page");
  return { ok: true, codigo: r.codigo, enlace: enlaceDe(r.codigo) };
}

/** Revocar: el enlace deja de valer al instante (el de grupo lo puede reenviar cualquiera). */
export async function revocarInvitacionAction(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Datos no válidos." };
  await requireUser();
  const r = await revocarInvitacion(await createClient(), id);
  if (r.ok) revalidatePath(RUTA, "page");
  return r;
}

/** Ampliar: vale `dias` más desde hoy (y, si estaba revocado, vuelve a valer). */
export async function ampliarInvitacionAction(id: string, dias: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(id).success || !z.number().int().min(1).max(90).safeParse(dias).success) {
    return { ok: false, error: "Datos no válidos." };
  }
  await requireUser();
  const r = await ampliarInvitacion(await createClient(), id, dias);
  if (r.ok) revalidatePath(RUTA, "page");
  return r;
}

const nivel = z.number().int().min(1).max(10).nullable();
const DecisionesSchema = z.object({
  niveles: z.object({ natacion: nivel, ciclismo: nivel, carrera: nivel }),
  email: z.string().trim().max(200).email("Correo no válido"),
});

export type CreadoDesdeAlta =
  | { ok: true; athleteId: string; nombre: string; noGuardado: string[]; acceso: Acceso }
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
  if (alta.esCompletar) return { ok: false, error: "Esta alta completa una ficha que ya existe." };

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

  const acceso = await accesoDe(supabase, id, plan.datosAlta.email);

  revalidatePath(RUTA, "page");
  return { ok: true, athleteId: id, nombre: creado.nombre, noGuardado: [...new Set(noGuardado)], acceso };
}

const EleccionesSchema = z.record(z.enum(CAMPOS_A_COMPLETAR), z.enum(["antes", "nuevo"]));

export type CompletadoDesdeAlta =
  | { ok: true; athleteId: string; nombre: string; noGuardado: string[]; acceso: Acceso }
  | { ok: false; error: string };

/**
 * «Completar ficha»: vuelca un alta que llegó por un enlace «para completar»
 * en SU ficha, sin crear otra y sin pisar (`cambiosAlCompletar`): lo vacío se
 * rellena, lo distinto solo si el entrenador eligió «nuevo», el material se
 * suma, las lesiones se añaden y las notas van debajo de las suyas. Misma
 * reserva atómica que «Crear atleta».
 */
export async function completarFichaDesdeAlta(altaId: string, elecciones: unknown): Promise<CompletadoDesdeAlta> {
  if (!z.string().uuid().safeParse(altaId).success) return { ok: false, error: "Datos no válidos." };
  const e = EleccionesSchema.safeParse(elecciones ?? {});
  if (!e.success) return { ok: false, error: "Datos no válidos." };

  await requireUser();
  const supabase = await createClient();
  const alta = await leerAltaPendiente(supabase, altaId);
  if (!alta.ok) return alta;
  if (!alta.esCompletar || !alta.completaId) return { ok: false, error: "La ficha que completaba esta alta ya no existe." };

  const { data: ficha, error: fErr } = await supabase
    .from("athletes")
    .select(COLUMNAS_FICHA_PARA_COMPLETAR)
    .eq("id", alta.completaId)
    .maybeSingle();
  if (fErr) return { ok: false, error: "No se ha podido leer la ficha." };
  if (!ficha) return { ok: false, error: "La ficha que completaba esta alta ya no existe." };
  const f = ficha as unknown as FichaParaCompletar;

  const reserva = await reservarAlta(supabase, altaId);
  if (!reserva.ok) return reserva;

  const cambios = cambiosAlCompletar(alta.cuestionario, f, e.data, new Date().toISOString().slice(0, 10));
  if (Object.keys(cambios.athletes).length > 0) {
    const { error } = await supabase.from("athletes").update(cambios.athletes as never).eq("id", f.id);
    if (error) {
      await soltarAlta(supabase, altaId);
      if (error.code === "23505" && /athletes_email_unico/.test(error.message ?? "")) {
        return { ok: false, error: MENSAJE_EMAIL_REPETIDO };
      }
      return { ok: false, error: "No se ha podido completar la ficha. Inténtalo de nuevo." };
    }
  }

  const noGuardado: string[] = [];
  const cerrada = await cerrarAlta(supabase, altaId, { estado: "creado", athleteId: f.id });
  if (!cerrada.ok) noGuardado.push("el cierre del alta (sigue en «Por verificar»: descártala)");
  if (cambios.piscina != null) {
    const r = await guardarPiscinaNatacion(supabase, "athletes", f.id, cambios.piscina);
    if (!r.ok) noGuardado.push("la piscina");
  }
  if (cambios.equipamiento) {
    const r = await saveAthleteEquipmentProfile(f.id, cambios.equipamiento);
    if (!r.ok) noGuardado.push("el material");
  }
  for (const l of cambios.lesiones) {
    const r = await createAthleteInjury({ athleteId: f.id, ...l } as InjuryInput);
    if (!r.ok) noGuardado.push("una lesión");
  }
  if (cambios.notas) {
    const r = await saveCoachNotes(f.id, cambios.notas);
    if (!r.ok) noGuardado.push("las notas");
  }
  if (alta.grupoId) {
    const r = await moverAtletas(supabase, [f.id], alta.grupoId);
    if (!r.ok) noGuardado.push("el grupo");
  }

  const emailFinal = (cambios.athletes as { email?: string | null }).email ?? f.email ?? "";
  const acceso = await accesoDe(supabase, f.id, emailFinal);

  revalidatePath(RUTA, "page");
  revalidatePath(`/athletes/${f.id}`, "page");
  return { ok: true, athleteId: f.id, nombre: `${f.first_name} ${f.last_name}`, noGuardado: [...new Set(noGuardado)], acceso };
}

/** El correo de acceso, con el token de la sesión del entrenador (la app del atleta lo valida todo). */
async function accesoDe(supabase: Awaited<ReturnType<typeof createClient>>, athleteId: string, email: string): Promise<Acceso> {
  const { data } = await supabase.auth.getSession();
  return pedirAcceso({ baseApp: athleteAppUrl(), token: data.session?.access_token ?? null, athleteId, email });
}

/** «Reintentar» del aviso: vuelve a pedir el correo de acceso con el email que tenga hoy la ficha. */
export async function reenviarAccesoAction(athleteId: string): Promise<Acceso> {
  if (!z.string().uuid().safeParse(athleteId).success) return { estado: "no_enviado", motivo: "datos_no_validos" };
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("athletes").select("email").eq("id", athleteId).maybeSingle();
  return accesoDe(supabase, athleteId, data?.email ?? "");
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
