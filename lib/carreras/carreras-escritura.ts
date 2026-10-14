/**
 * carreras-escritura.ts — Las escrituras del calendario de carreras: dar de
 * alta, editar y borrar una carrera; apuntar a ella un grupo o atletas (con su
 * prioridad), quitarlos, dar de baja a un atleta de una carrera de su grupo y
 * volver a apuntarle; fijar los días de afinamiento/transición (en la carrera
 * o solo para un participante); e importar una lista.
 *
 * Reciben el cliente de Supabase (RLS decide qué es del entrenador) y validan
 * con `carrera.ts`. Las llaman las server actions finas de
 * `app/(app)/carreras/actions.ts` y scripts/demo-grupo.ts. Nada se borra en
 * silencio: lo que una escritura no puede hacer, lo dice.
 *
 * Sin la migración 20261014100000 devuelven un error claro («el calendario
 * de carreras está pendiente de activar»): no hay dónde escribir una carrera.
 */

import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { validarCarrera, type DatosDeCarrera, type EntradaDeCarrera } from "./carrera";
import { claveDeCarrera, type CarreraLeida } from "./importar";
import { esCarrerasSinActivar } from "./leer-carreras";
import { esTipoTransicion } from "./ventana-de-carrera";

export type Resultado = { ok: true } | { ok: false; error: string };
export type ResultadoCon<T> = { ok: true; data: T } | { ok: false; error: string };

export const MENSAJE_CARRERAS_PENDIENTE =
  "El calendario de carreras está pendiente de activar: falta aplicar la migración 20261014100000_carreras_compartidas.";

export type Prioridad = "A" | "B" | "C";

function esPrioridad(p: unknown): p is Prioridad {
  return p === "A" || p === "B" || p === "C";
}

function fallo(error: { code?: string; message?: string } | null | undefined, donde: string): { ok: false; error: string } {
  if (esCarrerasSinActivar(error)) return { ok: false, error: MENSAJE_CARRERAS_PENDIENTE };
  if (error?.code === "23505") return { ok: false, error: "Ya está apuntado a esta carrera." };
  if (error?.code === "23503" && /group_plan_slots/.test(error.message ?? "")) {
    return {
      ok: false,
      error: "Esta carrera tiene huecos del plan del grupo «solo para los que van»: pásalos a todo el grupo o quítalos antes de borrarla.",
    };
  }
  console.error(`[carreras] ${donde}`, error);
  return { ok: false, error: error?.message ?? "No se pudo guardar." };
}

/** La fila de `carreras` desde los datos validados. */
function fila(d: DatosDeCarrera): Record<string, unknown> {
  return { ...d };
}

/* -------------------------------------------------------------------------- */
/* La carrera                                                                  */
/* -------------------------------------------------------------------------- */

export async function crearCarrera(
  supabase: SupabaseLike,
  coachId: string,
  entrada: EntradaDeCarrera,
  alta: { alta?: "calendario" | "importacion"; alta_detalle?: string | null } = {},
): Promise<ResultadoCon<{ id: string }>> {
  const v = validarCarrera(entrada);
  if (!v.ok) return v;
  const { data, error } = await supabase
    .from("carreras")
    .insert({ ...fila(v.datos), coach_id: coachId, alta: alta.alta ?? "calendario", alta_detalle: alta.alta_detalle ?? null })
    .select("id")
    .single();
  if (error || !data) return fallo(error, "crear carrera");
  return { ok: true, data: { id: (data as { id: string }).id } };
}

/** Cambia la carrera para TODOS los que van (el espejo lo propaga el trigger). */
export async function actualizarCarrera(supabase: SupabaseLike, carreraId: string, entrada: EntradaDeCarrera): Promise<Resultado> {
  const v = validarCarrera(entrada);
  if (!v.ok) return v;
  const { error } = await supabase.from("carreras").update(fila(v.datos)).eq("id", carreraId);
  if (error) return fallo(error, "editar carrera");
  return { ok: true };
}

/**
 * Lo que el control rápido fija de una carrera o de un participante: los días
 * de afinamiento y de transición, y qué hacen los de transición
 * (`tipo_transicion`). Cada campo, solo si viene; null = vuelve al defecto
 * (o, en un participante, a lo de la carrera).
 */
export interface DiasYTransicion {
  dias_afinamiento?: number | null;
  dias_transicion?: number | null;
  tipo_transicion?: string | null;
}

/** Solo los días y la transición (el control rápido del calendario). null = vuelve al defecto. */
export async function fijarDiasDeCarrera(
  supabase: SupabaseLike,
  carreraId: string,
  dias: DiasYTransicion,
): Promise<Resultado> {
  const patch = diasValidados(dias);
  if (!patch.ok) return patch;
  const { error } = await supabase.from("carreras").update(patch.data).eq("id", carreraId);
  if (error) return fallo(error, "fijar días de la carrera");
  return { ok: true };
}

/** Los días de UN participante (va con otra intención). null = los de la carrera. */
export async function fijarDiasDeParticipacion(
  supabase: SupabaseLike,
  participacionId: string,
  dias: DiasYTransicion,
): Promise<Resultado> {
  const patch = diasValidados(dias);
  if (!patch.ok) return patch;
  const { error } = await supabase.from("athlete_goal_events").update(patch.data).eq("id", participacionId);
  if (error) return fallo(error, "fijar días del participante");
  return { ok: true };
}

function diasValidados(dias: DiasYTransicion): ResultadoCon<Record<string, number | string | null>> {
  const out: Record<string, number | string | null> = {};
  if ("tipo_transicion" in dias) {
    const t = dias.tipo_transicion;
    if (t == null) out.tipo_transicion = null;
    else if (!esTipoTransicion(t)) return { ok: false, error: "Qué hacen los días de transición: «volumen» o «volumen e intensidad»." };
    else out.tipo_transicion = t;
  }
  for (const [k, max] of [
    ["dias_afinamiento", 42],
    ["dias_transicion", 60],
  ] as const) {
    if (!(k in dias)) continue;
    const v = dias[k];
    if (v == null) out[k] = null;
    else if (!Number.isInteger(v) || v < 0 || v > max) return { ok: false, error: `Los días van de 0 a ${max}.` };
    else out[k] = v;
  }
  return { ok: true, data: out };
}

/** Borra la carrera y, con ella, quién iba (lo dice antes la pantalla). */
export async function borrarCarrera(supabase: SupabaseLike, carreraId: string): Promise<Resultado> {
  const { error } = await supabase.from("carreras").delete().eq("id", carreraId);
  if (error) return fallo(error, "borrar carrera");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Quién va                                                                    */
/* -------------------------------------------------------------------------- */

export type Participante = { athleteId: string } | { groupId: string };

export interface InformeDeApuntar {
  participante: Participante;
  estado: "apuntado" | "ya_iba" | "vuelve" | "error";
  error?: string;
}

/**
 * Apunta a la carrera atletas y/o grupos con una prioridad. Uno a uno: el que
 * falla no tumba a los demás. Un atleta con BAJA en esa carrera «vuelve» (se
 * le quita la baja y se le pone la prioridad pedida).
 */
export async function apuntar(
  supabase: SupabaseLike,
  coachId: string,
  carreraId: string,
  participantes: readonly Participante[],
  prioridad: unknown,
): Promise<ResultadoCon<InformeDeApuntar[]>> {
  if (!esPrioridad(prioridad)) return { ok: false, error: "Prioridad inválida (A, B o C)." };
  const { data: car, error: cErr } = await supabase.from("carreras").select("nombre, fecha").eq("id", carreraId).maybeSingle();
  if (cErr) return fallo(cErr, "leer la carrera");
  if (!car) return { ok: false, error: "Esa carrera ya no existe." };
  const carrera = car as { nombre: string; fecha: string };

  const { data: ya, error: yaErr } = await supabase
    .from("athlete_goal_events")
    .select("id, athlete_id, group_id, participa")
    .eq("carrera_id", carreraId);
  if (yaErr) return fallo(yaErr, "leer quién va");
  const existentes = (ya ?? []) as Array<{ id: string; athlete_id: string | null; group_id: string | null; participa: boolean | null }>;

  const informe: InformeDeApuntar[] = [];
  for (const p of participantes) {
    const athleteId = "athleteId" in p ? p.athleteId : null;
    const groupId = "groupId" in p ? p.groupId : null;
    const previa = existentes.find((e) => (athleteId ? e.athlete_id === athleteId : e.group_id === groupId));
    if (previa && previa.participa !== false) {
      informe.push({ participante: p, estado: "ya_iba" });
      continue;
    }
    if (previa) {
      const { error } = await supabase
        .from("athlete_goal_events")
        .update({ participa: true, priority: prioridad })
        .eq("id", previa.id);
      informe.push(error ? { participante: p, estado: "error", error: fallo(error, "volver a apuntar").error } : { participante: p, estado: "vuelve" });
      continue;
    }
    const { error } = await supabase.from("athlete_goal_events").insert({
      carrera_id: carreraId,
      athlete_id: athleteId,
      group_id: groupId,
      // El espejo lo pone el trigger desde la carrera; se mandan los mismos
      // valores para que la fila sea válida también sin él.
      name: carrera.nombre,
      event_date: carrera.fecha,
      priority: prioridad,
      created_by: coachId,
    });
    informe.push(error ? { participante: p, estado: "error", error: fallo(error, "apuntar").error } : { participante: p, estado: "apuntado" });
  }
  return { ok: true, data: informe };
}

/** Quita una participación (la de un atleta apuntado él, o la de un grupo). */
export async function quitarParticipacion(supabase: SupabaseLike, participacionId: string): Promise<Resultado> {
  const { data, error: lErr } = await supabase
    .from("athlete_goal_events")
    .select("id, periodization_id")
    .eq("id", participacionId)
    .maybeSingle();
  if (lErr) return fallo(lErr, "leer la participación");
  if (!data) return { ok: false, error: "Ya no estaba apuntado." };
  if ((data as { periodization_id: string | null }).periodization_id) {
    return {
      ok: false,
      error: "Es la carrera de un plan suyo: cambia o desvincula la carrera en ese plan antes de quitarle.",
    };
  }
  const { error } = await supabase.from("athlete_goal_events").delete().eq("id", participacionId);
  if (error) return fallo(error, "quitar de la carrera");
  return { ok: true };
}

/**
 * BAJA: el atleta NO va a esta carrera aunque vaya su grupo. Se escribe como
 * su participación con `participa = false` (a la vista en el calendario, en
 * su ficha y en la del grupo; «Volver a apuntar» la quita).
 */
export async function darDeBaja(supabase: SupabaseLike, coachId: string, carreraId: string, athleteId: string): Promise<Resultado> {
  const { data: car, error: cErr } = await supabase.from("carreras").select("nombre, fecha").eq("id", carreraId).maybeSingle();
  if (cErr) return fallo(cErr, "leer la carrera");
  if (!car) return { ok: false, error: "Esa carrera ya no existe." };
  const carrera = car as { nombre: string; fecha: string };
  const { data: ya } = await supabase
    .from("athlete_goal_events")
    .select("id, periodization_id")
    .eq("carrera_id", carreraId)
    .eq("athlete_id", athleteId)
    .maybeSingle();
  if (ya) {
    if ((ya as { periodization_id: string | null }).periodization_id) {
      return { ok: false, error: "Es la carrera de un plan suyo: desvincúlala de ese plan antes de darle de baja." };
    }
    const { error } = await supabase.from("athlete_goal_events").update({ participa: false }).eq("id", (ya as { id: string }).id);
    if (error) return fallo(error, "dar de baja");
    return { ok: true };
  }
  const { error } = await supabase.from("athlete_goal_events").insert({
    carrera_id: carreraId,
    athlete_id: athleteId,
    name: carrera.nombre,
    event_date: carrera.fecha,
    priority: "C",
    participa: false,
    created_by: coachId,
  });
  if (error) return fallo(error, "dar de baja");
  return { ok: true };
}

/** Cambia la prioridad de UN participante. */
export async function cambiarPrioridad(supabase: SupabaseLike, participacionId: string, prioridad: unknown): Promise<Resultado> {
  if (!esPrioridad(prioridad)) return { ok: false, error: "Prioridad inválida (A, B o C)." };
  const { error } = await supabase.from("athlete_goal_events").update({ priority: prioridad }).eq("id", participacionId);
  if (error) return fallo(error, "cambiar prioridad");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Importar una lista                                                          */
/* -------------------------------------------------------------------------- */

export interface InformeDeImportar {
  fila: number;
  nombre: string;
  estado: "creada" | "ya_estaba" | "invalida" | "error";
  carreraId?: string;
  /** Si se apuntó al grupo elegido. */
  grupo?: "apuntado" | "ya_iba" | "error";
  error?: string;
}

/**
 * Da de alta las carreras válidas de una lista leída (`leerListaDeCarreras`).
 * Las que ya están en su calendario (mismo nombre y fecha) no se duplican:
 * se reutilizan. Con `grupoId`, apunta ese grupo a las del bloque «grupo»
 * (con la prioridad de cada una). Una a una: la que falla no tumba al resto.
 */
export async function importarCarreras(
  supabase: SupabaseLike,
  coachId: string,
  lista: readonly CarreraLeida[],
  opts: { grupoId?: string | null; altaDetalle?: string | null } = {},
): Promise<ResultadoCon<InformeDeImportar[]>> {
  const { data: existentesRaw, error: exErr } = await supabase
    .from("carreras")
    .select("id, nombre, fecha")
    .eq("coach_id", coachId);
  if (exErr) return fallo(exErr, "leer el calendario");
  const existentes = new Map(
    ((existentesRaw ?? []) as Array<{ id: string; nombre: string; fecha: string }>).map((c) => [claveDeCarrera(c.nombre, c.fecha), c.id] as const),
  );

  const informe: InformeDeImportar[] = [];
  for (const c of lista) {
    if (!c.datos) {
      informe.push({ fila: c.fila, nombre: c.nombre, estado: "invalida", error: c.error ?? "No válida." });
      continue;
    }
    const clave = claveDeCarrera(c.datos.nombre, c.datos.fecha);
    let carreraId = existentes.get(clave) ?? null;
    let estado: InformeDeImportar["estado"] = "ya_estaba";
    if (!carreraId) {
      const r = await crearCarrera(supabase, coachId, c.datos, { alta: "importacion", alta_detalle: opts.altaDetalle ?? null });
      if (!r.ok) {
        informe.push({ fila: c.fila, nombre: c.datos.nombre, estado: "error", error: r.error });
        continue;
      }
      carreraId = r.data.id;
      existentes.set(clave, carreraId);
      estado = "creada";
    }
    const entrada: InformeDeImportar = { fila: c.fila, nombre: c.datos.nombre, estado, carreraId };
    if (opts.grupoId && c.bloque === "grupo") {
      const a = await apuntar(supabase, coachId, carreraId, [{ groupId: opts.grupoId }], c.prioridad);
      const e = a.ok ? a.data[0] : null;
      entrada.grupo = !e || e.estado === "error" ? "error" : e.estado === "ya_iba" ? "ya_iba" : "apuntado";
      if (!a.ok) entrada.error = a.error;
      else if (e?.estado === "error") entrada.error = e.error;
    }
    informe.push(entrada);
  }
  return { ok: true, data: informe };
}
