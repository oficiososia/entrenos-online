"use server";

/**
 * Server actions del PLAN DE TEMPORADA DEL GRUPO, finas: autentican, validan
 * el borde, delegan en `lib/grupos/plan-del-grupo-escritura.ts`,
 * `lib/grupos/bloques-del-plan-escritura.ts` (los bloques desde el mapa de
 * temporada), `lib/grupos/duplicar-huecos-escritura.ts` («Duplicar semana»)
 * el sugeridor del grupo y lo que le toca a cada atleta en el modal del hueco
 * (`lib/grupos/reparto-del-hueco-queries.ts`), y revalidan la ficha del grupo, su
 * mapa y los planes de sus atletas. Las llaman
 * `components/grupos/plan-del-grupo/*`, el mapa de temporada
 * (`components/periodization/mapa-temporada/*`) y la marca del grupo en el
 * plan de un atleta.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { decisionesPorLesionSchema, type DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import type { DecisionDeConflicto } from "@/lib/grupos/aplicar-plan";
import {
  aplicarPlanDelGrupo,
  cambiarHueco,
  crearPlanDelGrupo,
  deshacerAplicacion,
  mantenerElMio,
  marcarRevisado,
  ponerHueco,
  previsualizarAplicacion,
  quitarHueco,
  volverALoDelGrupo,
  type Resultado,
  type ResultadoAplicar,
  type VistaPrevia,
} from "@/lib/grupos/plan-del-grupo-escritura";
import { sugerenciasParaHuecoDelGrupo, type SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";
import {
  deshacerDuplicadoDeHuecos,
  duplicarHuecos,
  previsualizarDuplicadoDeHuecos,
  revisarDuplicadoConIA,
  type DuplicadoHecho,
  type PrevisualizacionDeHuecos,
  type RevisionConIA,
} from "@/lib/grupos/duplicar-huecos-escritura";
import { MAX_SEMANAS_DUPLICAR } from "@/lib/periodization/duplicate-week";
import { marcoEditadoSchema } from "@/lib/workouts/marco-editado";
import {
  antesDeDeshacerCreacion,
  deshacerCreacionDelPlan,
  guardarBloquesDelPlan,
  vistaPreviaDeBloques,
  type BloquesGuardados,
  type VistaPreviaDeBloques,
} from "@/lib/grupos/bloques-del-plan-escritura";
import { parsearBorrador } from "@/lib/periodization/mapa-temporada/borrador-schema";
import { leerTrainingPeaksParaElMapaDelGrupo } from "@/lib/corpus/mapa-de-temporada-queries";
import type { LoLeidoParaElMapa } from "@/lib/corpus/mapa-de-temporada";
import { leerNivelesDelHueco } from "@/lib/grupos/reparto-del-hueco-queries";
import type { DatosDeNiveles } from "@/lib/grupos/reparto-del-hueco";
import { decidir, descartar, deshacer } from "@/lib/ai/retroalimentacion/registro-queries";
import { guardadoDeLaSemana } from "@/lib/ai/retroalimentacion/entrada";
import type { SemanaEscrita } from "@/lib/ai/retroalimentacion/tipos";

const UUID = z.string().uuid({ message: "ID inválido." });
const DIA = z.number().int().min(1).max(7);
/** La duración pedida de un hueco (s): «Pide un entreno». Hasta 24 h. */
const DURACION_PEDIDA = z.number().int().positive().max(86_400);
const DECISIONES = z.record(z.string().max(80), z.enum(["adoptar", "mantener"])).optional();
const SOLO = z.array(UUID).max(200).optional();
/** Lo que decide en cada sesión «por lesión» de la vista previa (gestión de lesiones, L2). */
const POR_LESION = decisionesPorLesionSchema;

function revalidarMapa(grupoId: string): void {
  // El mapa es la pestaña Temporada de la ficha.
  revalidatePath(`/athletes/grupos/${grupoId}`, "page");
}

function revalidarPlan(grupoId?: string | null): void {
  if (grupoId) revalidatePath(`/athletes/grupos/${grupoId}`, "page");
  else revalidatePath("/athletes/grupos/[id]", "page");
  revalidatePath("/periodization/[id]", "page");
}

/**
 * Crea el plan del grupo con los bloques que el entrenador eligió en el mapa
 * de temporada. Solo se llama desde «Crear el plan» del mapa, después de la
 * vista previa: nunca de un clic suelto.
 */
export async function crearPlanDelGrupoAction(
  grupoId: string,
  input: { borrador: unknown; nombre?: string | null },
): Promise<Resultado<{ planId: string; semanas: number; aviso: string | null }>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  if (!g.success) return { ok: false, error: "Grupo no válido." };
  const b = parsearBorrador(input?.borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const nombre = z.string().max(120).nullable().optional().safeParse(input?.nombre);
  if (!nombre.success) return { ok: false, error: "El nombre es demasiado largo (120 como mucho)." };
  const supabase = await createClient();
  const r = await crearPlanDelGrupo(supabase, g.data, { borrador: b.borrador, nombre: nombre.data ?? null });
  if (r.ok) revalidarMapa(g.data);
  return r;
}

/** Lo que cambiaría en los bloques de un plan del grupo, sin escribir nada. */
export async function vistaPreviaDeBloquesAction(planId: string, borrador: unknown): Promise<Resultado<VistaPreviaDeBloques>> {
  await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const b = parsearBorrador(borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const supabase = await createClient();
  return vistaPreviaDeBloques(supabase, p.data, b.borrador);
}

/** Guarda los bloques del plan del grupo. Devuelve el borrador de antes (para «Deshacer»). */
export async function guardarBloquesAction(
  grupoId: string,
  planId: string,
  borrador: unknown,
): Promise<Resultado<BloquesGuardados>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const p = UUID.safeParse(planId);
  if (!g.success || !p.success) return { ok: false, error: "Petición no válida." };
  const b = parsearBorrador(borrador);
  if (!b.ok) return { ok: false, error: b.error };
  const supabase = await createClient();
  const r = await guardarBloquesDelPlan(supabase, p.data, b.borrador);
  if (r.ok) revalidarMapa(g.data);
  return r;
}

/** Cuántos huecos se irían al deshacer la creación (para el aviso). */
export async function antesDeDeshacerCreacionAction(planId: string): Promise<Resultado<{ huecos: number; nombre: string }>> {
  await requireCoach();
  const p = UUID.safeParse(planId);
  if (!p.success) return { ok: false, error: "Plan no válido." };
  const supabase = await createClient();
  return antesDeDeshacerCreacion(supabase, p.data);
}

/** Deshace la creación: borra el plan del grupo recién creado (si no ha llegado a nadie). */
export async function deshacerCreacionAction(grupoId: string, planId: string): Promise<Resultado<{ nombre: string }>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const p = UUID.safeParse(planId);
  if (!g.success || !p.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await deshacerCreacionDelPlan(supabase, p.data);
  if (r.ok) revalidarMapa(g.data);
  return r;
}

const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Fecha no válida." });

/**
 * Lo planificado en TrainingPeaks de los atletas del grupo entre `desde` y
 * `hasta`, leído para el mapa (horas por semana, lo puesto por zona). NO
 * escribe nada: el mapa lo aplica a su borrador y él decide si guarda
 * (docs/specs/mapa-de-temporada/propuesta.md §6).
 */
export async function leerTrainingPeaksParaElMapaAction(
  grupoId: string,
  rango: { desde: string; hasta: string },
): Promise<Resultado<LoLeidoParaElMapa>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const d = FECHA.safeParse(rango?.desde);
  const h = FECHA.safeParse(rango?.hasta);
  if (!g.success || !d.success || !h.success || d.data > h.data) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await leerTrainingPeaksParaElMapaDelGrupo(supabase, g.data, { desde: d.data, hasta: h.data });
  if (!r.ok) return { ok: false, error: "No se ha podido leer lo de TrainingPeaks." };
  return { ok: true, data: r.leido };
}

const ponerSchema = z.object({
  grupoId: UUID,
  planId: UUID,
  microcycleId: UUID,
  dia: DIA,
  workoutId: z.number().int().positive().nullable().optional(),
  titulo: z.string().max(200).nullable().optional(),
  disciplina: z.enum(["natacion", "ciclismo", "carrera", "gimnasio"]).nullable().optional(),
  fijado: z.boolean().optional(),
  notas: z.string().max(2000).nullable().optional(),
  duracionPedidaS: DURACION_PEDIDA.nullable().optional(),
  distanciaPedidaM: z.number().positive().max(1_000_000).nullable().optional(),
  marcoEditado: marcoEditadoSchema.nullable().optional(),
});

export async function ponerHuecoAction(
  input: z.input<typeof ponerSchema>,
): Promise<Resultado<{ id: string; aviso?: string | null }>> {
  await requireCoach();
  const p = ponerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Hueco no válido." };
  const supabase = await createClient();
  const r = await ponerHueco(supabase, p.data);
  if (r.ok) revalidarPlan(p.data.grupoId);
  return r;
}

const cambiarSchema = z.object({
  dia: DIA.optional(),
  microcycleId: UUID.optional(),
  workoutId: z.number().int().positive().optional(),
  fijado: z.boolean().optional(),
  notas: z.string().max(2000).nullable().optional(),
  carreraId: UUID.nullable().optional(),
  duracionPedidaS: DURACION_PEDIDA.nullable().optional(),
  distanciaPedidaM: z.number().positive().max(1_000_000).nullable().optional(),
  hora: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
  sinEntreno: z.literal(true).optional(),
  titulo: z.string().max(200).nullable().optional(),
  /** El marco que aceptó o editó en el modal (null = quitarlo: sin decidir). */
  marcoEditado: marcoEditadoSchema.nullable().optional(),
  // La lista cerrada la valida `cambiarHueco`.
  disciplina: z.string().max(20).optional(),
  zona: z
    .string()
    .regex(/^Z[1-8]$/)
    .nullable()
    .optional(),
  /** Lo corregido a cada nivel: la clave es el N (1-10). Lo limpia `leerAjustesPorNivel`. */
  ajustesPorNivel: z
    .record(
      z.string().regex(/^(10|[1-9])$/),
      z.object({
        workoutId: z.number().int().positive().nullable().optional(),
        titulo: z.string().max(2000).nullable().optional(),
        duracionS: DURACION_PEDIDA.nullable().optional(),
        distanciaM: z.number().positive().max(1_000_000).nullable().optional(),
      }),
    )
    .nullable()
    .optional(),
  /** A quién se le deja la técnica del grupo (`tecnica-por-atleta.ts`); null = a todos la suya. */
  tecnicaComoElGrupo: z.array(UUID).max(200).nullable().optional(),
});

/**
 * Lo que el modal del hueco necesita para enseñar lo que le toca a cada
 * atleta del grupo mientras edita (lib/grupos/reparto-del-hueco.ts). Solo lee.
 */
export async function nivelesDelHuecoAction(
  grupoId: string,
  workoutId: number | null,
  hueco: { fecha?: string | null; titulo?: string | null; disciplina?: string | null } = {},
): Promise<Resultado<DatosDeNiveles>> {
  await requireCoach();
  const g = UUID.safeParse(grupoId);
  const w = z.number().int().positive().nullable().safeParse(workoutId);
  const f = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().safeParse(hueco.fecha ?? null);
  if (!g.success || !w.success || !f.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const titulo = typeof hueco.titulo === "string" ? hueco.titulo.slice(0, 2000) : null;
  const disciplina = typeof hueco.disciplina === "string" ? hueco.disciplina.slice(0, 40) : null;
  return leerNivelesDelHueco(supabase, g.data, w.data, { fecha: f.data, titulo, disciplina });
}

export async function cambiarHuecoAction(
  grupoId: string,
  slotId: string,
  cambios: z.input<typeof cambiarSchema>,
): Promise<Resultado> {
  await requireCoach();
  const s = UUID.safeParse(slotId);
  const c = cambiarSchema.safeParse(cambios);
  if (!s.success || !c.success) return { ok: false, error: "Cambio no válido." };
  const supabase = await createClient();
  const r = await cambiarHueco(supabase, s.data, c.data);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function quitarHuecoAction(grupoId: string, slotId: string, devolver = false): Promise<Resultado> {
  await requireCoach();
  const s = UUID.safeParse(slotId);
  if (!s.success) return { ok: false, error: "Hueco no válido." };
  const supabase = await createClient();
  const r = await quitarHueco(supabase, s.data, devolver === true);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

const duplicarSchema = z.object({
  planId: UUID,
  origenId: UUID,
  cuantas: z.number().int().min(1).max(MAX_SEMANAS_DUPLICAR),
  sustituir: z.boolean(),
  progresar: z.boolean().optional(),
  /** La huella de la vista previa: con ella, la escritura no escribe otra cosa. */
  huella: z.string().max(40).optional(),
  /** Con «Progresar»: lo que eligió en la tabla, semana × hueco origen. */
  elecciones: z
    .array(z.object({ semana: UUID, origen: UUID, workoutId: z.number().int().positive() }))
    .max(MAX_SEMANAS_DUPLICAR * 40)
    .optional(),
  /** Lo que editó en la vista previa, semana × hueco origen. */
  ediciones: z
    .array(
      z.object({
        semana: UUID,
        origen: z.string().min(1).max(80),
        accion: z.enum(["igual", "texto", "quitar", "poner"]),
        // El hueco guarda como mucho 200 caracteres (su CHECK en la BD).
        titulo: z.string().min(1).max(200).nullable().optional(),
        duracionS: DURACION_PEDIDA.nullable().optional(),
        distanciaM: z.number().positive().max(1_000_000).nullable().optional(),
        /** Otro día de la semana (los retoques rápidos de la vista previa). */
        dia: z.number().int().min(1).max(7).optional(),
        /** La propuso «Revisar con IA» (lleva la marca; «Deshacer IA» la quita). */
        ia: z.boolean().optional(),
      }),
    )
    .max(MAX_SEMANAS_DUPLICAR * 40)
    .optional(),
  /** Las horas del mapa que devolvió la primera vista previa (lunes → horas por disciplina). */
  horasDelMapa: z
    .record(
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      z.object({ natacion: z.number().min(0).max(80).optional(), ciclismo: z.number().min(0).max(80).optional(), carrera: z.number().min(0).max(80).optional() }),
    )
    .nullable()
    .optional(),
  /** Su repertorio de formas que devolvió la primera vista previa (lo vuelve a medir el servidor). */
  repertorio: z
    .array(
      z.object({
        clave: z.string().max(40),
        origen: z.enum(["corpus", "biblioteca"]),
        disciplina: z.string().max(20),
        texto: z.string().min(1).max(2000),
        duracionS: z.number().positive().max(86_400).nullable(),
        distanciaM: z.number().positive().max(1_000_000).nullable(),
        workoutId: z.number().int().positive().nullable(),
        funcion: z.object({ zona: z.string().max(4), volumen: z.number().min(0), unidad: z.enum(["s", "m"]) }),
        molde: z.string().max(2000),
      }),
    )
    .max(500)
    .nullable()
    .optional(),
  /** Su reparto en sesiones que devolvió la primera vista previa. */
  frecuenciaDelGrupo: z
    .object({ natacion: z.number().int().min(0).max(21).optional(), ciclismo: z.number().int().min(0).max(21).optional(), carrera: z.number().int().min(0).max(21).optional() })
    .nullable()
    .optional(),
});

/** Lo que haría «Duplicar semana» en el plan del grupo, sin escribir nada. */
export async function previsualizarDuplicadoDeHuecosAction(
  input: z.input<typeof duplicarSchema>,
): Promise<Resultado<PrevisualizacionDeHuecos>> {
  await requireCoach();
  const p = duplicarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  return previsualizarDuplicadoDeHuecos(supabase, p.data);
}

/**
 * «Revisar con IA» de la vista previa de «Duplicar semana» con «Progresar»: el
 * modelo corrige la propuesta del código para la semana siguiente y las
 * correcciones que pasan sus reglas vuelven como ediciones (`ia: true`) con la
 * vista previa ya recalculada. No escribe nada. Si el modelo falla o tarda,
 * `estado: "fallo"` y la vista previa del código (lib/grupos/duplicar-huecos-escritura.ts).
 */
export async function revisarDuplicadoConIAAction(
  input: z.input<typeof duplicarSchema>,
): Promise<Resultado<RevisionConIA>> {
  const user = await requireCoach();
  const p = duplicarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };
  return revisarDuplicadoConIA(supabase, p.data);
}

/**
 * «Duplicar semana» en el plan del grupo: los huecos tal cual a las N
 * siguientes. Con `decisionId` (venía de «Revisar con IA»), la
 * retroalimentación compara lo que se escribe con lo que la IA corrigió.
 */
export async function duplicarHuecosAction(
  grupoId: string,
  input: z.input<typeof duplicarSchema>,
  decisionId?: string | null,
): Promise<Resultado<DuplicadoHecho>> {
  await requireCoach();
  const p = duplicarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await duplicarHuecos(supabase, p.data);
  if (r.ok) {
    if (decisionId && UUID.safeParse(decisionId).success) {
      await decidir(supabase, decisionId, {
        guardadoDe: (propuesto) => guardadoDeLaSemana(propuesto as SemanaEscrita, p.data.ediciones ?? []),
      });
    }
    revalidarPlan(grupoId);
  }
  return r;
}

/** «Deshacer IA» de la vista previa: las correcciones no le sirven (el motivo, opcional, va aparte). */
export async function descartarRevisionConIAAction(decisionId: string | null): Promise<boolean> {
  await requireCoach();
  const id = UUID.safeParse(decisionId);
  if (!id.success) return false;
  return descartar(await createClient(), id.data);
}

const IDS = z.array(UUID).max(1000);

const SUSTITUIDOS = z
  .array(z.object({ id: UUID, actualizado: z.string().max(40).nullable() }))
  .max(1000);

/** «Deshacer» del duplicado: borra las copias y devuelve lo sustituido. */
export async function deshacerDuplicadoDeHuecosAction(
  grupoId: string,
  input: { planId: string; creados: string[]; quitados: Array<{ id: string; actualizado: string | null }> },
  decisionId?: string | null,
): Promise<Resultado<{ quitadas: number; devueltos: number }>> {
  await requireCoach();
  const p = z.object({ planId: UUID, creados: IDS, quitados: SUSTITUIDOS }).safeParse(input);
  if (!p.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await deshacerDuplicadoDeHuecos(supabase, p.data);
  if (r.ok && decisionId && UUID.safeParse(decisionId).success) await deshacer(supabase, decisionId);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function sugerenciasParaHuecoDelGrupoAction(input: {
  grupoId: string;
  planId: string;
  microcycleId: string;
  dia: number;
}): Promise<Resultado<SugerenciasDelGrupo>> {
  await requireCoach();
  const p = z.object({ grupoId: UUID, planId: UUID, microcycleId: UUID, dia: DIA }).safeParse(input);
  if (!p.success) return { ok: false, error: "Hueco no válido." };
  const supabase = await createClient();
  const r = await sugerenciasParaHuecoDelGrupo(supabase, p.data);
  return r.ok ? { ok: true, data: r.data } : r;
}

export async function previsualizarAplicacionAction(
  planId: string,
  opts: { decisiones?: Record<string, DecisionDeConflicto>; porLesion?: Record<string, DecisionPorLesion>; soloAtletas?: string[] } = {},
): Promise<Resultado<VistaPrevia>> {
  await requireCoach();
  const p = UUID.safeParse(planId);
  const d = DECISIONES.safeParse(opts.decisiones);
  const l = POR_LESION.safeParse(opts.porLesion);
  const s = SOLO.safeParse(opts.soloAtletas);
  if (!p.success || !d.success || !l.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  return previsualizarAplicacion(supabase, p.data, { decisiones: d.data, porLesion: l.data, soloAtletas: s.data });
}

export async function aplicarPlanDelGrupoAction(
  grupoId: string,
  planId: string,
  opts: { decisiones?: Record<string, DecisionDeConflicto>; porLesion?: Record<string, DecisionPorLesion>; soloAtletas?: string[] } = {},
): Promise<Resultado<ResultadoAplicar>> {
  await requireCoach();
  const p = UUID.safeParse(planId);
  const d = DECISIONES.safeParse(opts.decisiones);
  const l = POR_LESION.safeParse(opts.porLesion);
  const s = SOLO.safeParse(opts.soloAtletas);
  if (!p.success || !d.success || !l.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await aplicarPlanDelGrupo(supabase, p.data, { decisiones: d.data, porLesion: l.data, soloAtletas: s.data });
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function deshacerAplicacionAction(
  grupoId: string,
  applicationId: string,
): Promise<Resultado<{ atletas: number; errores: string[] }>> {
  await requireCoach();
  const a = UUID.safeParse(applicationId);
  if (!a.success) return { ok: false, error: "Aplicación no válida." };
  const supabase = await createClient();
  const r = await deshacerAplicacion(supabase, a.data);
  if (r.ok) revalidarPlan(grupoId);
  return r;
}

export async function volverALoDelGrupoAction(athleteId: string, slotId: string): Promise<Resultado<{ hecho: string }>> {
  await requireCoach();
  const a = UUID.safeParse(athleteId);
  const s = UUID.safeParse(slotId);
  if (!a.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await volverALoDelGrupo(supabase, a.data, s.data);
  if (r.ok) revalidarPlan(null);
  return r;
}

export async function mantenerElMioAction(athleteId: string, slotId: string): Promise<Resultado> {
  await requireCoach();
  const a = UUID.safeParse(athleteId);
  const s = UUID.safeParse(slotId);
  if (!a.success || !s.success) return { ok: false, error: "Petición no válida." };
  const supabase = await createClient();
  const r = await mantenerElMio(supabase, a.data, s.data);
  if (r.ok) revalidarPlan(null);
  return r;
}

export async function marcarRevisadoAction(assignmentId: string): Promise<Resultado> {
  await requireCoach();
  const a = UUID.safeParse(assignmentId);
  if (!a.success) return { ok: false, error: "Sesión no válida." };
  const supabase = await createClient();
  const r = await marcarRevisado(supabase, a.data);
  if (r.ok) revalidarPlan(null);
  return r;
}
