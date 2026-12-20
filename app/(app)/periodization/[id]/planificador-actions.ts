"use server";

/**
 * planificador-actions.ts — las acciones de la VISTA DE SEMANAS del plan: el
 * panel del hueco (sugerir, poner, descartar, deshacer el poner) y el «Quitar»
 * con deshacer del detalle de una sesión. Acciones FINAS: validan, resuelven
 * la sesión y delegan en lib/periodization:
 *  · sugeridor-de-huecos(-datos).ts — QUÉ sugerir (reglas, sin LLM);
 *  · duplicar-semanas.ts `copiarSesionConProgresion` — «Poner» lo de la semana
 *    pasada con su peldaño (el camino de «Duplicar y progresar»);
 *  · `assignWorkout` (actions.ts) — «Poner» un entreno del catálogo, el mismo
 *    camino que el resto del calendario;
 *  · lotes-deshacer.ts — quitar guardando la sesión y devolverla tal cual;
 *  · registro-de-sugerencias.ts — lo que vio y lo que hizo (sin la tabla, nada).
 *  · selector-del-hueco(-datos).ts — el menú deporte → zona → tipo y la
 *    celda elegida (`celdaParaElHueco`, también del diálogo del grupo).
 * Nada se escribe sin un clic suyo. Las llaman
 * components/periodization/panel-del-hueco.tsx y assignment-detail-sheet.tsx.
 */

import { apuntarCambioAMano } from "@/lib/temporada/ultimos-cambios-queries";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import {
  antesDeTocarFila,
  devolverSesionesDelGrupo,
  registrarCambioIndividual,
} from "@/lib/grupos/plan-del-grupo-escritura";
import { sugerirParaElHueco } from "@/lib/periodization/sugeridor-de-huecos";
import { registroDelHuecoSchema } from "@/lib/athletes/lesiones/por-lesion";
import { marcarAjustesDeshechosDeSesiones, registrarAjustes } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import {
  adornarSugerencias,
  cargarContextoDelHueco,
  pedidosDeLaMiniSemanaDelDia,
  type PedidoDelDia,
  type SugerenciasParaPantalla,
} from "@/lib/periodization/sugeridor-de-huecos-datos";
import { copiarSesionConProgresion } from "@/lib/periodization/duplicar-semanas";
import { marcoEditadoSchema } from "@/lib/workouts/marco-editado";
import { guardarMarcoEditado } from "@/lib/workouts/marco-editado-queries";
import type { MenuDeLaBiblioteca } from "@/lib/periodization/selector-del-hueco";
import {
  cargarCeldaDelHueco,
  cargarMenuDeLaBiblioteca,
  type CeldaDelHueco,
} from "@/lib/periodization/selector-del-hueco-datos";
import {
  marcarDesenlace,
  marcarPorSesion,
  reglaDelRegistro,
  registrarMostradas,
  type FilaDeDecision,
} from "@/lib/periodization/registro-de-sugerencias";
import {
  quitarSesionGuardandola,
  type SesionGuardada,
} from "@/lib/periodization/lotes-deshacer";

type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

const UUID = z.string().uuid({ message: "ID inválido." });
const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Fecha inválida." });

/* -------------------------------------------------------------------------- */
/* Sugerir                                                                     */
/* -------------------------------------------------------------------------- */

export interface RespuestaDelHueco {
  porDisciplina: SugerenciasParaPantalla[];
  /** `true` si el registro de decisiones está activo (la tabla existe). */
  registro: boolean;
  /** Para la cabecera del panel: «Base · semana 2 de 3 de carga». */
  semana: {
    fase: string;
    weekInBlock: number;
    loadWeeksInBlock: number;
    /** Semanas del bloque; `null` si no se sabe. */
    weeksInBlock: number | null;
    deload: boolean;
    diaNombre: string;
  };
  /** Deporte → zonas → tipos de su biblioteca (el selector); `null` = no se pudo leer. */
  menu: MenuDeLaBiblioteca | null;
  /** Lo que la mini semana del bloque dice de este día: con qué arranca «Pide un entreno». */
  pedidosDelDia: PedidoDelDia[];
}

/** Las sugerencias para un hueco. **Solo lee** (salvo el registro de lo mostrado). */
export async function sugerenciasParaElHueco(input: {
  periodizationId: string;
  microcycleId: string;
  fecha: string;
}): Promise<Resultado<RespuestaDelHueco>> {
  await requireCoach();
  const parsed = z
    .object({ periodizationId: UUID, microcycleId: UUID, fecha: FECHA })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Hueco no válido." };

  const supabase = await createClient();
  const datos = await cargarContextoDelHueco(supabase, parsed.data);
  if (!datos.ok) return datos;
  const { ctx } = datos.data;

  const crudas = sugerirParaElHueco(ctx);
  const disciplinaPorId = new Map([...ctx.catalogo.disciplinaIdPorCodigo].map(([codigo, id]) => [id, codigo] as const));
  const [porDisciplina, menu] = await Promise.all([
    adornarSugerencias(supabase, ctx, crudas),
    // Del MISMO índice que acaba de usar el sugeridor: no se relee el catálogo.
    cargarMenuDeLaBiblioteca(supabase, ctx.index, disciplinaPorId),
  ]);

  // El registro: una fila `mostrada` por sugerencia enseñada, en el mismo orden.
  const planas = porDisciplina.flatMap((d) => d.sugerencias);
  const filas: FilaDeDecision[] = planas.map((s) => ({
    periodization_id: datos.data.periodizationId,
    athlete_id: datos.data.athleteId,
    microcycle_id: datos.data.microcycleId,
    fecha: ctx.fecha,
    dia_semana: datos.data.diaSemana,
    disciplina: s.disciplina,
    fase: ctx.semana.faseCodigo,
    regla: reglaDelRegistro(s.regla),
    workout_id: s.workoutId,
    familia: s.familia,
    copiar_de: s.copiarDe,
    // El registro guarda el porqué tal como se enseñó: sus etiquetas.
    porque: s.etiquetas.map((e) => e.texto).join(" · "),
  }));
  const ids = await registrarMostradas(supabase, filas);
  if (ids) planas.forEach((s, i) => (s.decisionId = ids[i] ?? null));

  return {
    ok: true,
    data: {
      porDisciplina,
      registro: ids != null,
      semana: {
        fase: ctx.semana.faseNombre,
        weekInBlock: ctx.semana.weekInBlock,
        loadWeeksInBlock: ctx.semana.loadWeeksInBlock,
        weeksInBlock: ctx.semana.weeksInBlock ?? null,
        deload: ctx.semana.deload,
        diaNombre: ctx.diaNombre,
      },
      menu,
      pedidosDelDia: pedidosDeLaMiniSemanaDelDia(ctx.miniSemanaDelDia),
    },
  };
}

/**
 * La celda elegida en el selector (deporte → zona → tipo): sus diez niveles
 * con sus peldaños y la ficha de cada uno (`cargarCeldaDelHueco`). La usan el
 * diálogo del hueco del atleta y el del grupo. **Solo lee.**
 */
export async function celdaParaElHueco(input: {
  disciplina: string;
  zona: string;
  objetivo: string;
}): Promise<Resultado<CeldaDelHueco>> {
  await requireCoach();
  const parsed = z
    .object({
      disciplina: z.enum(["natacion", "ciclismo", "carrera"]),
      zona: z.string().regex(/^Z[1-8]$/),
      objetivo: z.string().min(1).max(60),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Celda no válida." };
  const supabase = await createClient();
  return cargarCeldaDelHueco(supabase, {
    discipline_code: parsed.data.disciplina,
    zone_code: parsed.data.zona,
    objective_code: parsed.data.objetivo,
  });
}

/* -------------------------------------------------------------------------- */
/* Poner · descartar · deshacer el poner                                       */
/* -------------------------------------------------------------------------- */

const ponerSchema = z
  .object({
    periodizationId: UUID,
    microcycleId: UUID,
    fecha: FECHA,
    workoutId: z.number().int().positive().nullable(),
    copiarDe: UUID.nullable(),
    decisionId: UUID.nullable(),
    /** La duración que pidió («Pide un entreno»): va a `planned_duration_s`. */
    duracionS: z.number().int().positive().max(86_400).nullable().optional(),
    /** El marco que editó en «lo que se copia» (solo si difiere del calculado): va a `marco_editado`. */
    marcoEditado: marcoEditadoSchema.nullable().optional(),
    /** Lo propuso su lesión: se registra el ajuste (para «Devolver» al alta). */
    porLesion: registroDelHuecoSchema.nullable().optional(),
  })
  .refine((v) => v.workoutId != null || v.copiarDe != null, { message: "Nada que poner." });

/**
 * «Poner» una sugerencia. Lo de la semana pasada se COPIA con su peldaño
 * (`copiarSesionConProgresion`); un entreno del catálogo se ASIGNA con el
 * camino de siempre (`assignWorkout`). Las dos quedan como suyas
 * (`is_manual_override`) y devuelven los ids para «Deshacer».
 */
export async function ponerSugerencia(
  input: z.input<typeof ponerSchema>,
): Promise<Resultado<{ ids: string[]; aviso?: string | null }>> {
  await requireCoach();
  const parsed = ponerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "No sé qué poner." };
  const v = parsed.data;
  const supabase = await createClient();

  let ids: string[];
  if (v.copiarDe) {
    const r = await copiarSesionConProgresion(supabase, v.copiarDe, v.microcycleId);
    if (!r.ok) return r;
    ids = r.data.ids;
  } else {
    const r = await assignWorkout({
      microcycle_id: v.microcycleId,
      scheduled_date: v.fecha,
      workout_id: v.workoutId,
      planned_duration_s: v.duracionS ?? null,
    });
    if (!r.ok) return { ok: false, error: r.error };
    ids = r.data ? [r.data.id] : [];
  }

  // El marco que editó en «lo que se copia»: sin la columna, la sesión queda
  // puesta igual (con el marco calculado) y se avisa.
  let aviso: string | null = null;
  if (v.marcoEditado && ids[0] && !v.copiarDe) {
    const m = await guardarMarcoEditado(supabase, "workout_assignments", ids[0], v.marcoEditado);
    aviso = m.ok ? m.aviso : m.error;
  }

  if (v.decisionId) await marcarDesenlace(supabase, v.decisionId, "puesta", ids[0] ?? null);
  // Lo propuso su lesión: queda registrado para «Devolver» al alta (fail-soft).
  if (v.porLesion && ids[0] && v.workoutId != null) {
    const { data: plan } = await supabase.from("periodizations").select("athlete_id").eq("id", v.periodizationId).maybeSingle();
    const athleteId = (plan as { athlete_id: string | null } | null)?.athlete_id;
    if (athleteId) {
      const l = v.porLesion;
      await registrarAjustes(supabase, [
        {
          injury_id: l.injuryId,
          athlete_id: athleteId,
          stage_id: l.stageId,
          assignment_id: ids[0],
          accion: l.accion,
          antes: { ...l.antes, microcycleId: v.microcycleId },
          despues: { fecha: v.fecha, workoutId: v.workoutId, titulo: null, duracionS: v.duracionS ?? null, disciplina: null, zona: null, microcycleId: v.microcycleId },
          porque: l.porque,
        },
      ]);
    }
  }
  revalidatePath(`/periodization/${v.periodizationId}`, "page");
  return { ok: true, data: { ids, aviso } };
}

/** «Descartar» una sugerencia: solo se registra (sin registro, no hace nada). */
export async function descartarSugerencia(decisionId: string): Promise<Resultado<null>> {
  await requireCoach();
  const id = UUID.safeParse(decisionId);
  if (!id.success) return { ok: true, data: null };
  const supabase = await createClient();
  await marcarDesenlace(supabase, id.data, "descartada");
  return { ok: true, data: null };
}

/**
 * «Deshacer» un «Poner»: quita las sesiones que creó (solo si siguen
 * planificadas — lo que el atleta ya hizo se queda) y la decisión vuelve a
 * `mostrada`.
 */
export async function deshacerPuesta(input: {
  periodizationId: string;
  ids: string[];
  decisionId: string | null;
}): Promise<Resultado<{ quitadas: number }>> {
  await requireCoach();
  const parsed = z
    .object({ periodizationId: UUID, ids: z.array(UUID).min(1).max(20), decisionId: UUID.nullable() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "No sé qué deshacer." };
  const supabase = await createClient();
  await marcarAjustesDeshechosDeSesiones(supabase, parsed.data.ids);
  const { data, error } = await supabase
    .from("workout_assignments")
    .delete()
    .in("id", parsed.data.ids)
    .eq("status", "planned")
    .select("id");
  if (error) return { ok: false, error: "No he podido deshacerlo." };
  if (parsed.data.decisionId) await marcarDesenlace(supabase, parsed.data.decisionId, "mostrada");
  revalidatePath(`/periodization/${parsed.data.periodizationId}`, "page");
  return { ok: true, data: { quitadas: (data ?? []).length } };
}

/* -------------------------------------------------------------------------- */
/* Quitar con deshacer                                                         */
/* -------------------------------------------------------------------------- */

/**
 * «Quitar» una sesión del calendario guardándola para poder devolverla tal
 * cual (mismo id, estado, ejercicios). Sustituye al «Eliminar» con
 * confirmación «no se puede deshacer»: ahora sí se puede.
 */
export async function quitarSesion(assignmentId: string): Promise<Resultado<{ guardada: SesionGuardada }>> {
  await requireCoach();
  const id = UUID.safeParse(assignmentId);
  if (!id.success) return { ok: false, error: "Sesión no válida." };
  const supabase = await createClient();
  // ANTES de borrar: la FK del registro se pone a null al borrar la sesión.
  await marcarPorSesion(supabase, id.data, "quitada");
  // Si viene del plan del grupo, quitarla deja una lápida (D3).
  await apuntarCambioAMano(supabase, { assignmentId: id.data });
  const delGrupo = await antesDeTocarFila(supabase, id.data);
  const r = await quitarSesionGuardandola(supabase, id.data);
  if (!r.ok) return r;
  await registrarCambioIndividual(supabase, delGrupo, "quitar");
  if (r.periodizationId) revalidatePath(`/periodization/${r.periodizationId}`, "page");
  return { ok: true, data: { guardada: r.guardada } };
}

const guardadaSchema = z.object({
  fila: z
    .record(z.string(), z.unknown())
    .refine((f) => UUID.safeParse(f.id).success && UUID.safeParse(f.microcycle_id).success, {
      message: "Sesión no válida.",
    }),
  items: z.array(z.record(z.string(), z.unknown())).max(100),
});

/** El «Deshacer» de «Quitar»: la sesión vuelve con su mismo id. */
export async function devolverSesion(input: {
  periodizationId: string;
  guardada: SesionGuardada;
}): Promise<Resultado<null>> {
  await requireCoach();
  const plan = UUID.safeParse(input.periodizationId);
  const g = guardadaSchema.safeParse(input.guardada);
  if (!plan.success || !g.success) return { ok: false, error: "No sé qué devolver." };
  const supabase = await createClient();
  // Devuelve la sesión y, si era del grupo, retira la lápida que dejó «Quitar».
  const r = await devolverSesionesDelGrupo(supabase, [g.data]);
  if (!r.ok) return r;
  revalidatePath(`/periodization/${plan.data}`, "page");
  return { ok: true, data: null };
}
