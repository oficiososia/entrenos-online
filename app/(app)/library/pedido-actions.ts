"use server";

/**
 * Server actions de «Pide un entreno» (`components/library/pide-un-entreno.tsx`).
 * FINAS: validan, abren sesión y delegan en `lib/library/pedido/`.
 *
 *   `buscarEntreno`        — leer el pedido (reglas) y buscar en su biblioteca. Sin IA.
 *   `proponerConIA`        — «Proponer uno nuevo»: una propuesta de la IA por
 *                            pulsación (con su reintento), verificada, que no
 *                            repite lo encontrado ni lo ya propuesto (`excluir`).
 *                            Con tope de llamadas por minuto.
 *   En natación, las dos leen la técnica guardada que rige para quien se pide y
 *   el día del hueco (`leerTecnicaDelPedido`) y, con ella, el bloque del plan
 *   del hueco (`leerBloqueDelHueco`: la fase da los metros y la semana del
 *   bloque el foco): va en el CALENTAMIENTO del marco
 *   (`lib/library/pedido/tecnica-en-el-calentamiento.ts`), nunca a la IA.
 *   `proponerFuerza`       — «gimnasio», «fuerza», «core»…: la sesión de fuerza del
 *                            CÓDIGO (fase del bloque + peldaño de la semana; sin
 *                            IA ni biblioteca), `lib/library/pedido/fuerza.ts`.
 *   `leerPedidoConIA`      — «Que lo lea la IA»: la IA TRADUCE la pieza a su
 *                            notación (`splitDictatedWorkout`, gpt-5-nano); el
 *                            lector de reglas vuelve a leerlo en la pantalla.
 *   `nivelesDelTextoCorregido` — «cómo le queda a cada nivel» de la principal
 *                            que él corrige en la pantalla (`nivelesDeLaPropuesta`,
 *                            la misma cadena que la de la IA). Solo lee.
 *   `guardarPropuestaEnLaBiblioteca` / `deshacerGuardarPropuesta` — lo que él
 *                            guarda (suyo: `coach_approved` lo que deja tal cual,
 *                            `coach_authored` lo que corrigió —`origenDelPaso`—),
 *                            con los otros nueve niveles y su «Deshacer».
 *
 * La bajada de uno de N10 a su nivel se guarda con `generarDiezNiveles`
 * (`generar-diez-niveles-actions.ts`), la de siempre.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { idDelModeloDe, modelFor } from "@/lib/ai/model-config";
import { splitDictatedWorkout } from "@/lib/ai/voice-workout-split";
import { checkRateLimit } from "@/lib/rate-limit";
import { comprobarCuotaIA, mensajeDeCuotaAgotada } from "@/lib/ai/cuota";
import { PATRONES_DE_DESCARGA } from "@/lib/periodization/mapa-temporada/descargas";
import { filaDelEncontrado, type FilaDelPedido } from "@/lib/library/pedido/buscar";
import { leerPedido, type Pedido } from "@/lib/library/pedido/leer-pedido";
import type { Piscina } from "@/lib/athletes/piscina-natacion";
import { leerPiscinaDelTurno } from "@/lib/athletes/piscina-natacion-queries";
import { leerTecnicaDelPedido } from "@/lib/library/pedido/tecnica-queries";
import type { TecnicaDelPedido } from "@/lib/library/pedido/tecnica";
import { buscar, proponer, proponerFuerza as proponerFuerzaDelCodigo, type PropuestaParaEnsenar } from "@/lib/library/pedido/pedir";
import type { PropuestaDeFuerza } from "@/lib/library/pedido/fuerza";
import { leerBloqueDeFuerza } from "@/lib/library/pedido/fuerza-del-hueco-queries";
import { leerBloqueDelHueco } from "@/lib/library/pedido/bloque-del-hueco-queries";
import type { BloqueDeLaTecnica } from "@/lib/library/pedido/tecnica-en-el-calentamiento";
import {
  deshacerPropuesta,
  deshacerPropuestaSchema,
  guardarPropuesta,
  nivelesDeLaPropuesta,
  type DeshacerPropuesta,
  type NivelDeLaPropuesta,
} from "@/lib/library/pedido/guardar";
import { leerPaso, origenDelPaso } from "@/lib/library/pedido/editar-propuesta";
import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { lesionesDeQuienSePide } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import { avisosDeLesionDelPedido } from "@/lib/athletes/lesiones/validar-pedido";
import { todayIso } from "@/lib/periodization/utils";
import { decidir, deshacer, registrarPropuesta } from "@/lib/ai/retroalimentacion/registro-queries";
import { guardadoDelPedido, propuestaDelPedido } from "@/lib/ai/retroalimentacion/entrada";

const DISCIPLINAS = ["natacion", "ciclismo", "carrera"] as const;

/** Llamadas a la IA por minuto y entrenador (memoria del proceso, como el resto de rutas de IA). */
const IA_POR_MINUTO = 6;

const pedidoSchema = z.object({
  texto: z.string().trim().min(1, "Escribe qué entreno quieres.").max(500),
  nivel: z.number().int().min(1).max(10).nullable().optional(),
  disciplina: z.enum(DISCIPLINAS).nullable().optional(),
  zona: z.string().regex(/^Z[1-8]$/).nullable().optional(),
  objetivo: z.string().min(1).max(60).nullable().optional(),
  bloque: z
    .object({
      semana: z.number().int().min(1).max(52),
      semanas: z.number().int().min(1).max(52),
      patron: z.enum(PATRONES_DE_DESCARGA).nullable(),
    })
    .nullable()
    .optional(),
  /** Lo ya propuesto en esa pantalla: la IA no lo repite. */
  excluir: z.array(z.string().trim().min(1).max(500)).max(20).nullable().optional(),
  /**
   * Para quién se pide: el atleta, el grupo, o el plan del atleta (el pop-up
   * del atleta solo sabe su plan). De ahí, su piscina guardada.
   */
  para: z.object({ tipo: z.enum(["atleta", "grupo", "plan"]), id: z.string().uuid() }).nullable().optional(),
  /** El día del hueco (YYYY-MM-DD): de ahí, el mesociclo cuya técnica rige. */
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

function esDeNatacion(datos: z.output<typeof pedidoSchema>): boolean {
  return leerPedido(datos.texto, { disciplina: datos.disciplina ?? null }).disciplina === "natacion";
}

/**
 * La piscina guardada del atleta o del grupo para el que se pide; sin
 * `para`, o si no es natación, ni se lee. Sin la columna (42703), `null` con
 * aviso en el registro: se planifica en 25, como siempre.
 */
async function piscinaGuardada(
  supabase: Awaited<ReturnType<typeof createClient>>,
  datos: z.output<typeof pedidoSchema>,
): Promise<Piscina | null> {
  if (!datos.para) return null;
  if (!esDeNatacion(datos)) return null;
  let turno: { athleteId?: string | null; groupId?: string | null } =
    datos.para.tipo === "grupo" ? { groupId: datos.para.id } : { athleteId: datos.para.id };
  if (datos.para.tipo === "plan") {
    const { data } = await supabase.from("periodizations").select("athlete_id").eq("id", datos.para.id).maybeSingle();
    turno = { athleteId: (data as { athlete_id?: string | null } | null)?.athlete_id ?? null };
  }
  const r = await leerPiscinaDelTurno(supabase, turno);
  if (r.aviso) console.warn("[pide-un-entreno]", r.aviso);
  return r.piscina;
}

/**
 * La técnica de natación que rige para quien se pide (foco del grupo +
 * adaptaciones del atleta): va en el CALENTAMIENTO del marco, no a la IA; sin
 * `para`, o si no es natación, ni se lee.
 * Fail-soft: si no se puede leer, se pide sin técnica.
 */
async function tecnicaDelPedido(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  datos: z.output<typeof pedidoSchema>,
): Promise<TecnicaDelPedido | null> {
  if (!datos.para || !esDeNatacion(datos)) return null;
  return leerTecnicaDelPedido(supabase, userId, datos.para, datos.fecha ?? null);
}

/**
 * La técnica que rige y, si la hay, el bloque del plan del hueco (su fase y su
 * semana: los metros y el foco de la técnica). Fail-soft: sin bloque, la banda media.
 */
async function tecnicaYBloque(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  datos: z.output<typeof pedidoSchema>,
): Promise<{ tecnica: TecnicaDelPedido | null; bloqueDelHueco: BloqueDeLaTecnica | null }> {
  const tecnica = await tecnicaDelPedido(supabase, userId, datos);
  const bloqueDelHueco = tecnica ? await leerBloqueDelHueco(supabase, datos.para, datos.fecha) : null;
  return { tecnica, bloqueDelHueco };
}

/** Lo que su lesión dice de lo que se pide ese día (L3): avisos, nunca un bloqueo. */
function porLesion(
  lesiones: readonly AthleteInjuryRow[],
  datos: z.output<typeof pedidoSchema>,
  p: { disciplina: string | null; zona: string | null; duracionS: number | null; principal: string | null },
): string[] {
  if (lesiones.length === 0) return [];
  const hoy = todayIso();
  return avisosDeLesionDelPedido(p, lesiones, { fecha: datos.fecha ?? hoy, hoy });
}

export type EntradaDelPedidoEnPantalla = z.input<typeof pedidoSchema>;

export type Accion<T> = { ok: true; data: T } | { ok: false; error: string };

export interface BusquedaEnPantalla {
  pedido: Pedido;
  nivel: number;
  filas: FilaDelPedido[];
  /** Lo que su lesión dice de lo pedido ese día (para un atleta con lesión). */
  porLesion: string[];
}

export async function buscarEntreno(input: EntradaDelPedidoEnPantalla): Promise<Accion<BusquedaEnPantalla>> {
  const user = await requireCoach();
  const p = pedidoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido no válido." };
  try {
    const supabase = await createClient();
    // La técnica también al buscar: lo encontrado lleva el mismo calentamiento (con su técnica) que lo propuesto.
    const [piscina, t, lesiones] = await Promise.all([
      piscinaGuardada(supabase, p.data),
      tecnicaYBloque(supabase, user.id, p.data),
      lesionesDeQuienSePide(supabase, p.data.para),
    ]);
    const r = await buscar(supabase, { ...p.data, piscinaGuardada: piscina, ...t });
    if (!r.ok) return r;
    const pe = r.data.pedido;
    return {
      ok: true,
      data: {
        pedido: pe,
        nivel: r.data.nivel,
        filas: r.data.encontrados.map(filaDelEncontrado),
        porLesion: porLesion(lesiones, p.data, { disciplina: pe.disciplina, zona: pe.zona, duracionS: pe.duracionS, principal: null }),
      },
    };
  } catch (err) {
    console.error("[buscarEntreno]", err);
    return { ok: false, error: "No se ha podido buscar. Inténtalo de nuevo." };
  }
}

export type PropuestaEnPantalla =
  | {
      tipo: "propuesto";
      busqueda: BusquedaEnPantalla;
      propuesta: PropuestaParaEnsenar;
      porLesion: string[];
      /** La fila de la retroalimentación (`null` sin registro): viaja hasta «Guardar»/«Deshacer». */
      decisionId?: string | null;
    }
  | { tipo: "fallo"; busqueda: BusquedaEnPantalla; error: string; propuesta: PropuestaParaEnsenar | null; porLesion: string[] };

export async function proponerConIA(input: EntradaDelPedidoEnPantalla): Promise<Accion<PropuestaEnPantalla>> {
  const user = await requireCoach();
  const p = pedidoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido no válido." };
  const rl = checkRateLimit(`${user.id}:pide-un-entreno`, IA_POR_MINUTO, 60_000);
  if (!rl.ok) return { ok: false, error: "Demasiadas propuestas seguidas. Espera un minuto." };
  try {
    const supabase = await createClient();
    // Cuota persistente por entrenador (auditoría 13-dic, M1).
    const cuota = await comprobarCuotaIA(supabase, user.id);
    if (!cuota.ok) return { ok: false, error: mensajeDeCuotaAgotada(cuota) };
    const [piscina, t, lesiones] = await Promise.all([
      piscinaGuardada(supabase, p.data),
      tecnicaYBloque(supabase, user.id, p.data),
      lesionesDeQuienSePide(supabase, p.data.para),
    ]);
    const r = await proponer(supabase, { ...p.data, piscinaGuardada: piscina, ...t }, { userId: user.id });
    if (!r.ok) return r;
    const d = r.data;
    const pe = d.busqueda.pedido;
    const busqueda: BusquedaEnPantalla = {
      pedido: pe,
      nivel: d.busqueda.nivel,
      filas: d.busqueda.encontrados.map(filaDelEncontrado),
      porLesion: porLesion(lesiones, p.data, { disciplina: pe.disciplina, zona: pe.zona, duracionS: pe.duracionS, principal: null }),
    };
    // Lo propuesto, validado contra su lesión ANTES de enseñarlo (zona, duración y tramo continuo).
    const deLaPropuesta = d.propuesta
      ? porLesion(lesiones, p.data, { disciplina: pe.disciplina, zona: pe.zona, duracionS: d.propuesta.total ?? pe.duracionS, principal: d.propuesta.principal })
      : busqueda.porLesion;
    if (d.tipo === "propuesto") {
      // Retroalimentación (fase 1): lo propuesto, tal cual se enseña. Nunca lanza.
      const decisionId = await registrarPropuesta(
        supabase,
        propuestaDelPedido({
          pedido: p.data,
          para: p.data.para,
          disciplina: pe.disciplina,
          zona: pe.zona,
          objetivo: d.propuesta.objetivo,
          // Como lo lee la biblioteca: lo mismo que la pantalla compara al guardar.
          pasos: d.propuesta.pasos.map((x) => leerPaso(x.texto, pe.disciplina).leido),
          modelo: idDelModeloDe("workout_request"),
        }),
      );
      return { ok: true, data: { tipo: "propuesto", busqueda, propuesta: d.propuesta, porLesion: deLaPropuesta, decisionId } };
    }
    return { ok: true, data: { tipo: "fallo", busqueda, error: d.error, propuesta: d.propuesta, porLesion: deLaPropuesta } };
  } catch (err) {
    console.error("[proponerConIA]", err);
    return { ok: false, error: "La IA no ha podido proponer nada. Inténtalo de nuevo." };
  }
}

/** Fuerza: del código, sin IA (por eso sin tope de llamadas). El bloque lo lee el servidor. */
export async function proponerFuerza(input: EntradaDelPedidoEnPantalla): Promise<Accion<PropuestaDeFuerza>> {
  await requireCoach();
  const p = pedidoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido no válido." };
  try {
    const supabase = await createClient();
    const fuerza = await leerBloqueDeFuerza(supabase, p.data.para, p.data.fecha);
    return proponerFuerzaDelCodigo({ ...p.data, fuerza });
  } catch (err) {
    console.error("[proponerFuerza]", err);
    return { ok: false, error: "No se ha podido montar la sesión de fuerza. Inténtalo de nuevo." };
  }
}

const leerSchema = z.object({ texto: z.string().trim().min(1).max(500), disciplina: z.enum(DISCIPLINAS) });

/** La IA traduce la pieza a su notación; el lector decide en la pantalla. */
export async function leerPedidoConIA(input: z.input<typeof leerSchema>): Promise<Accion<{ notacion: string }>> {
  const user = await requireCoach();
  const p = leerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido no válido." };
  const cuota = await comprobarCuotaIA(await createClient(), user.id);
  if (!cuota.ok) return { ok: false, error: mensajeDeCuotaAgotada(cuota) };
  try {
    const split = await splitDictatedWorkout(p.data.texto, {
      disciplineCode: p.data.disciplina,
      llm: { model: modelFor("workout_parse") },
      forzarModelo: true,
    });
    const notacion = (split.segments ?? []).map((s) => s.text.trim()).filter(Boolean).join(" ");
    if (split.source !== "llm" || !notacion) return { ok: false, error: "La IA no ha sacado ninguna serie de ese texto." };
    return { ok: true, data: { notacion } };
  } catch (err) {
    console.error("[leerPedidoConIA]", err);
    return { ok: false, error: "La IA no ha podido leerlo." };
  }
}

const guardarSchema = z.object({
  disciplina: z.enum(DISCIPLINAS),
  zona: z.string().regex(/^Z[1-8]$/),
  objetivo: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
  /** En su orden de guardado (descarga, base, +1…), tal como están en la pantalla. */
  pasos: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
  /** Lo que propuso la IA, paso a paso: lo que difiera es suyo escrito. Sin él, todo aprobado. */
  originales: z.array(z.string().max(500)).max(10).nullable().optional(),
  contexto: z.string().trim().max(200).nullable(),
  /** La fila de la retroalimentación de esta propuesta (si se registró). */
  decisionId: z.string().uuid().nullable().optional(),
});

export interface PropuestaGuardadaEnPantalla {
  workout_ids: number[];
  /** El de la base (el que se pone esta semana). */
  base_id: number;
  bloque_n: number;
  deshacer: DeshacerPropuesta;
}

export async function guardarPropuestaEnLaBiblioteca(
  input: z.input<typeof guardarSchema> & { base: number },
): Promise<Accion<PropuestaGuardadaEnPantalla>> {
  const user = await requireCoach();
  const p = guardarSchema.extend({ base: z.number().int().min(0).max(9) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Datos no válidos." };
  try {
    const supabase = await createClient();
    const r = await guardarPropuesta(supabase, user.id, {
      coord: { discipline_code: p.data.disciplina, zone_code: p.data.zona, objective_code: p.data.objetivo },
      nivel: p.data.nivel,
      pasos: p.data.pasos,
      origenes: p.data.originales ? p.data.pasos.map((t, i) => origenDelPaso(p.data.originales![i], t)) : null,
      contexto: p.data.contexto,
    });
    revalidatePath("/library", "layout");
    if (!r.ok) return { ok: false, error: r.error };
    const ids = r.data.escritos.map((e) => e.workout_id);
    // Retroalimentación: lo guardado frente a lo propuesto (la diferencia, en el servidor).
    await decidir(supabase, p.data.decisionId, {
      guardado: guardadoDelPedido(p.data.pasos, p.data.disciplina, p.data.zona, ids[p.data.base] != null ? p.data.base : 0),
      fuente: { tabla: "workouts", id: String(ids[p.data.base] ?? ids[0]!) },
    });
    return { ok: true, data: { workout_ids: ids, base_id: ids[p.data.base] ?? ids[0]!, bloque_n: r.data.bloque_n, deshacer: r.data.deshacer } };
  } catch (err) {
    console.error("[guardarPropuestaEnLaBiblioteca]", err);
    return { ok: false, error: "No se ha podido guardar. Inténtalo de nuevo." };
  }
}

const nivelesSchema = z.object({
  disciplina: z.enum(DISCIPLINAS),
  zona: z.string().regex(/^Z[1-8]$/),
  objetivo: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
  texto: z.string().trim().min(1).max(500),
});

/** Cómo le queda a cada nivel la principal que él ha corregido. Sin escribir nada. */
export async function nivelesDelTextoCorregido(input: z.input<typeof nivelesSchema>): Promise<Accion<NivelDeLaPropuesta[]>> {
  await requireCoach();
  const p = nivelesSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Datos no válidos." };
  try {
    const supabase = await createClient();
    return await nivelesDeLaPropuesta(
      supabase,
      { discipline_code: p.data.disciplina, zone_code: p.data.zona, objective_code: p.data.objetivo },
      p.data.nivel,
      p.data.texto,
    );
  } catch (err) {
    console.error("[nivelesDelTextoCorregido]", err);
    return { ok: false, error: "No se ha podido bajar a los niveles." };
  }
}

export async function deshacerGuardarPropuesta(token: unknown, decisionId?: string | null): Promise<Accion<null>> {
  await requireCoach();
  const t = deshacerPropuestaSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  try {
    const supabase = await createClient();
    const r = await deshacerPropuesta(supabase, t.data);
    revalidatePath("/library", "layout");
    if (r.ok && decisionId && z.string().uuid().safeParse(decisionId).success) await deshacer(supabase, decisionId);
    return r.ok ? { ok: true, data: null } : r;
  } catch (err) {
    console.error("[deshacerGuardarPropuesta]", err);
    return { ok: false, error: "No se ha podido deshacer." };
  }
}
