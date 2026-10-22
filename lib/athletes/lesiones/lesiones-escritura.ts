/**
 * lesiones-escritura.ts — LAS ESCRITURAS de una lesión con sus etapas:
 * guardarla (alta o edición, con sus etapas y su plan de gestión), «Pasar de
 * etapa», «Dar el alta» y lo que decide con cada carrera de dentro de la
 * lesión (con su efecto por los caminos de siempre).
 *
 * Recibe el cliente (RLS: el entrenador del atleta). Ninguna regla vive aquí:
 * el estado grueso sale de `estadoDesdeEtapas`, las fechas de
 * `pasarDeEtapa`/`darElAlta` (etapas.ts) y las restricciones de
 * `compileRestrictions` (injuries.ts). Sin la migración 20261022120000 todo
 * devuelve `MENSAJE_LESIONES_PENDIENTE`.
 *
 * Lo llaman las acciones finas de `app/(app)/athletes/[id]/injuries-actions.ts`.
 */

import { compileRestrictions } from "@/lib/athletes/injuries";
import {
  COLUMNAS_DE_ETAPA,
  darElAlta,
  estadoDesdeEtapas,
  etapaActual,
  pasarDeEtapa,
  type DecisionDeCarrera,
  type Etapa,
  type FechasDeEtapa,
  type GestoDeEtapa,
  type InjuryStageRow,
  type Inicio,
  type ObjetivoDeGestion,
  type PoliticaDeEtapa,
  type Tejido,
} from "@/lib/athletes/lesiones/etapas";
import { darDeBaja } from "@/lib/carreras/carreras-escritura";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";

/** La migración de la gestión de lesiones no está (tabla o columna): fail-soft. Sin `server-only`: lo usan scripts. */
function isFichaNotDeployedError(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingRelationError(error as never) || isMissingColumnError(error as never);
}

// El cliente de Supabase tiene un tipo enorme: `any` es la convención del repo para los fakes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cliente = any;

export type Resultado<T = null> = { ok: true; data: T } | { ok: false; error: string };

export const MENSAJE_LESIONES_PENDIENTE =
  "La gestión de lesiones todavía no está disponible en esta base de datos (falta aplicar la migración 20261022120000_gestion_de_lesiones). Avisa al administrador.";

function fallo(error: { code?: string; message?: string } | null | undefined, que: string): { ok: false; error: string } {
  if (isFichaNotDeployedError(error)) return { ok: false, error: MENSAJE_LESIONES_PENDIENTE };
  console.error(`[lesiones] ${que}`, error);
  return { ok: false, error: `No hemos podido ${que}.` };
}

/* -------------------------------------------------------------------------- */
/* Guardar una lesión con sus etapas                                           */
/* -------------------------------------------------------------------------- */

/** Una etapa tal como la manda el formulario (restricciones ya en alias o códigos). */
export interface EtapaAGuardar {
  etapa: Etapa;
  inicio_previsto: string | null;
  fin_previsto: string | null;
  inicio_real: string | null;
  fin_real: string | null;
  restrictions: string[];
  solo_aviso: string[];
  politica: PoliticaDeEtapa;
  vuelta_family_id: string | null;
  vuelta_peldano_inicial: number | null;
  vuelta_ritmo: number | null;
  umbral_dolor: number | null;
  criterio_paso: string | null;
}

export interface LesionAGuardar {
  athleteId: string;
  body_zone: string;
  side: string | null;
  severity: string | null;
  title: string | null;
  notes: string | null;
  started_on: string | null;
  tejido: Tejido | null;
  inicio: Inicio | null;
  objetivo_gestion: ObjetivoDeGestion | null;
  nota_para_atleta: string | null;
  etapas: EtapaAGuardar[];
  /** Orden (1-based) de la etapa en la que está. */
  actual: number;
}

/** Las filas de etapa a escribir, validadas. `error` = la primera que no vale. */
export function etapasParaGuardar(
  etapas: readonly EtapaAGuardar[],
): { ok: true; filas: Array<Omit<InjuryStageRow, "id" | "injury_id">> } | { ok: false; error: string } {
  if (etapas.length === 0) return { ok: false, error: "La lesión necesita al menos una etapa." };
  const filas: Array<Omit<InjuryStageRow, "id" | "injury_id">> = [];
  for (const [i, e] of etapas.entries()) {
    const { codes, rejected } = compileRestrictions(e.restrictions);
    if (rejected.length > 0) return { ok: false, error: rejected[0]!.reason };
    if (e.inicio_previsto && e.fin_previsto && e.inicio_previsto > e.fin_previsto) {
      return { ok: false, error: `Etapa ${i + 1}: empieza después de acabar.` };
    }
    if (e.inicio_real && e.fin_real && e.inicio_real > e.fin_real) {
      return { ok: false, error: `Etapa ${i + 1}: empieza después de acabar.` };
    }
    filas.push({
      orden: i + 1,
      etapa: e.etapa,
      inicio_previsto: e.inicio_previsto,
      fin_previsto: e.fin_previsto,
      inicio_real: e.inicio_real,
      fin_real: e.fin_real,
      restrictions: codes,
      // Solo aviso: únicamente códigos que la etapa tiene (CHECK solo_aviso <@ restrictions).
      solo_aviso: [...new Set(e.solo_aviso)].filter((c) => codes.includes(c)).sort(),
      politica: e.politica,
      vuelta_family_id: e.etapa === "vuelta" ? e.vuelta_family_id : null,
      vuelta_peldano_inicial: e.etapa === "vuelta" ? e.vuelta_peldano_inicial : null,
      vuelta_ritmo: e.etapa === "vuelta" ? e.vuelta_ritmo : null,
      umbral_dolor: e.umbral_dolor,
      criterio_paso: e.criterio_paso?.trim() || null,
    });
  }
  return { ok: true, filas };
}

function columnasDeLaLesion(v: LesionAGuardar, hoy: string) {
  const e = estadoDesdeEtapas(
    v.etapas.map((x, i) => ({ ...x, orden: i + 1 })),
    v.actual,
    hoy,
  );
  return {
    body_zone: v.body_zone,
    side: v.side,
    severity: v.severity,
    title: v.title,
    notes: v.notes,
    started_on: v.started_on,
    tejido: v.tejido,
    inicio: v.inicio,
    objetivo_gestion: v.objetivo_gestion,
    nota_para_atleta: v.nota_para_atleta,
    status: e.status,
    resolved_on: e.resolved_on,
    alta_prevista: e.alta_prevista,
  };
}

function validarFechas(v: LesionAGuardar, hoy: string): string | null {
  const e = estadoDesdeEtapas(v.etapas.map((x, i) => ({ ...x, orden: i + 1 })), v.actual, hoy);
  if (v.started_on && e.resolved_on && v.started_on > e.resolved_on) {
    return "El alta no puede ser anterior al inicio de la lesión.";
  }
  if (v.actual < 1 || v.actual > v.etapas.length) return "Elige en qué etapa está.";
  return null;
}

/**
 * Escribe las etapas de una lesión: upsert por (injury_id, orden) —se
 * conservan los ids de las que siguen— y fuera las que sobran; después, la
 * etapa actual.
 */
async function escribirEtapas(
  supabase: Cliente,
  injuryId: string,
  athleteId: string,
  filas: ReadonlyArray<Omit<InjuryStageRow, "id" | "injury_id">>,
  actual: number,
): Promise<Resultado> {
  const { data, error } = await supabase
    .from("injury_stages")
    .upsert(
      filas.map((f) => ({ ...f, injury_id: injuryId, athlete_id: athleteId })),
      { onConflict: "injury_id,orden" },
    )
    .select("id, orden");
  if (error) return fallo(error, "guardar las etapas");
  const { error: dErr } = await supabase.from("injury_stages").delete().eq("injury_id", injuryId).gte("orden", filas.length + 1);
  if (dErr) return fallo(dErr, "quitar las etapas que sobran");
  const id = ((data ?? []) as Array<{ id: string; orden: number }>).find((r) => r.orden === actual)?.id ?? null;
  const { error: aErr } = await supabase.from("athlete_injuries").update({ etapa_actual_id: id }).eq("id", injuryId).eq("athlete_id", athleteId);
  if (aErr) return fallo(aErr, "marcar la etapa actual");
  return { ok: true, data: null };
}

export async function crearLesion(supabase: Cliente, v: LesionAGuardar, hoy: string): Promise<Resultado<{ id: string }>> {
  const ve = validarFechas(v, hoy);
  if (ve) return { ok: false, error: ve };
  const f = etapasParaGuardar(v.etapas);
  if (!f.ok) return f;
  const { data, error } = await supabase
    .from("athlete_injuries")
    .insert({ athlete_id: v.athleteId, source: "coach", ...columnasDeLaLesion(v, hoy) })
    .select("id")
    .single();
  if (error || !data) return fallo(error, "guardar la lesión");
  const id = (data as { id: string }).id;
  const r = await escribirEtapas(supabase, id, v.athleteId, f.filas, v.actual);
  if (!r.ok) {
    // Sin etapas la lesión no recorta nada: no se deja a medias.
    await supabase.from("athlete_injuries").delete().eq("id", id);
    return r;
  }
  return { ok: true, data: { id } };
}

export async function actualizarLesion(supabase: Cliente, injuryId: string, v: LesionAGuardar, hoy: string): Promise<Resultado> {
  const ve = validarFechas(v, hoy);
  if (ve) return { ok: false, error: ve };
  const f = etapasParaGuardar(v.etapas);
  if (!f.ok) return f;
  const { error } = await supabase
    .from("athlete_injuries")
    .update(columnasDeLaLesion(v, hoy))
    .eq("id", injuryId)
    // Cinturón además de la RLS: la lesión tiene que ser de ESE atleta.
    .eq("athlete_id", v.athleteId);
  if (error) return fallo(error, "guardar los cambios");
  return escribirEtapas(supabase, injuryId, v.athleteId, f.filas, v.actual);
}

/* -------------------------------------------------------------------------- */
/* Pasar de etapa y dar el alta                                                */
/* -------------------------------------------------------------------------- */

async function leerEtapas(
  supabase: Cliente,
  injuryId: string,
  athleteId: string,
): Promise<Resultado<{ etapas: InjuryStageRow[]; etapaActualId: string | null }>> {
  const [l, e] = await Promise.all([
    supabase.from("athlete_injuries").select("id, etapa_actual_id").eq("id", injuryId).eq("athlete_id", athleteId).maybeSingle(),
    supabase.from("injury_stages").select(COLUMNAS_DE_ETAPA).eq("injury_id", injuryId),
  ]);
  if (l.error) return fallo(l.error, "leer la lesión");
  if (!l.data) return { ok: false, error: "No encuentro esa lesión." };
  if (e.error) return fallo(e.error, "leer sus etapas");
  return { ok: true, data: { etapas: (e.data ?? []) as InjuryStageRow[], etapaActualId: (l.data as { etapa_actual_id: string | null }).etapa_actual_id } };
}

async function guardarFechas(
  supabase: Cliente,
  injuryId: string,
  athleteId: string,
  antes: readonly InjuryStageRow[],
  etapas: readonly FechasDeEtapa[],
  ordenActual: number,
  hoy: string,
): Promise<Resultado> {
  for (const s of etapas) {
    const previa = antes.find((x) => x.orden === s.orden);
    if (previa) {
      const cambio =
        previa.inicio_previsto !== s.inicio_previsto ||
        previa.fin_previsto !== s.fin_previsto ||
        previa.inicio_real !== s.inicio_real ||
        previa.fin_real !== s.fin_real;
      if (!cambio) continue;
      const { error } = await supabase
        .from("injury_stages")
        .update({ inicio_previsto: s.inicio_previsto, fin_previsto: s.fin_previsto, inicio_real: s.inicio_real, fin_real: s.fin_real })
        .eq("id", previa.id);
      if (error) return fallo(error, "mover las fechas de las etapas");
    } else {
      const { error } = await supabase.from("injury_stages").insert({ injury_id: injuryId, athlete_id: athleteId, ...s, restrictions: [], solo_aviso: [] });
      if (error) return fallo(error, "añadir la etapa de alta");
    }
  }
  const { data: ids, error: iErr } = await supabase.from("injury_stages").select("id, orden").eq("injury_id", injuryId);
  if (iErr) return fallo(iErr, "leer sus etapas");
  const actualId = ((ids ?? []) as Array<{ id: string; orden: number }>).find((r) => r.orden === ordenActual)?.id ?? null;
  const est = estadoDesdeEtapas(etapas, ordenActual, hoy);
  const { error } = await supabase
    .from("athlete_injuries")
    .update({ etapa_actual_id: actualId, status: est.status, resolved_on: est.resolved_on, alta_prevista: est.alta_prevista })
    .eq("id", injuryId)
    .eq("athlete_id", athleteId);
  if (error) return fallo(error, "guardar la etapa");
  return { ok: true, data: null };
}

/** «Pasa» · «Una semana más» · «Atrás una etapa». El ÚNICO que mueve la etapa de una lesión guardada. */
export async function pasarDeEtapaGuardada(
  supabase: Cliente,
  injuryId: string,
  athleteId: string,
  gesto: GestoDeEtapa,
  hoy: string,
): Promise<Resultado> {
  const l = await leerEtapas(supabase, injuryId, athleteId);
  if (!l.ok) return l;
  const actual = etapaActual({ etapas: l.data.etapas, etapa_actual_id: l.data.etapaActualId });
  if (!actual) return { ok: false, error: "Esta lesión no tiene etapas." };
  const r = pasarDeEtapa(l.data.etapas, actual.orden, gesto, hoy);
  if (!r.ok) return r;
  return guardarFechas(supabase, injuryId, athleteId, l.data.etapas, r.etapas, r.ordenActual, hoy);
}

/** «Dar el alta» en una fecha (el antiguo «Resolver»). */
export async function darElAltaGuardada(supabase: Cliente, injuryId: string, athleteId: string, fecha: string, hoy: string): Promise<Resultado> {
  const l = await leerEtapas(supabase, injuryId, athleteId);
  if (!l.ok) return l;
  const actual = etapaActual({ etapas: l.data.etapas, etapa_actual_id: l.data.etapaActualId });
  const r = darElAlta(l.data.etapas, actual?.orden ?? 1, fecha);
  return guardarFechas(supabase, injuryId, athleteId, l.data.etapas, r.etapas, r.ordenActual, hoy);
}

/* -------------------------------------------------------------------------- */
/* Las carreras de dentro de la lesión (§3.5, decisión 11)                     */
/* -------------------------------------------------------------------------- */

/** Lo que había en SU participación antes de que la decisión la tocara. */
interface Antes {
  creada: boolean;
  priority?: string;
  participa?: boolean;
}

async function suParticipacion(supabase: Cliente, carreraId: string, athleteId: string) {
  const { data, error } = await supabase
    .from("athlete_goal_events")
    .select("id, priority, participa, periodization_id")
    .eq("carrera_id", carreraId)
    .eq("athlete_id", athleteId)
    .maybeSingle();
  return { fila: data as { id: string; priority: string; participa: boolean; periodization_id: string | null } | null, error };
}

/** Devuelve su participación a como estaba antes de la decisión anterior. */
async function devolver(supabase: Cliente, carreraId: string, athleteId: string, antes: Antes | null): Promise<Resultado> {
  if (!antes) return { ok: true, data: null };
  const { fila, error } = await suParticipacion(supabase, carreraId, athleteId);
  if (error) return fallo(error, "leer su participación");
  if (!fila) return { ok: true, data: null };
  if (antes.creada) {
    if (fila.periodization_id) return { ok: true, data: null };
    const { error: e } = await supabase.from("athlete_goal_events").delete().eq("id", fila.id);
    return e ? fallo(e, "devolver su participación") : { ok: true, data: null };
  }
  const { error: e } = await supabase
    .from("athlete_goal_events")
    .update({ priority: antes.priority ?? fila.priority, participa: antes.participa ?? true })
    .eq("id", fila.id);
  return e ? fallo(e, "devolver su participación") : { ok: true, data: null };
}

/**
 * Lo que decide con UNA carrera de dentro de la lesión. El efecto, por los
 * caminos de siempre y sobre SU participación (nunca la del grupo):
 *  · mantener / pendiente → su participación vuelve a como estaba;
 *  · sin objetivo → prioridad C (si no tenía fila propia, se le crea);
 *  · no va → `darDeBaja` (participa = false).
 * Lo de antes queda en `injury_race_decisions.antes` para devolverlo si cambia de idea.
 */
export async function decidirCarrera(
  supabase: Cliente,
  a: { coachId: string; athleteId: string; injuryId: string; carreraId: string; decision: DecisionDeCarrera; nota?: string | null },
): Promise<Resultado> {
  const { data: previa, error: pErr } = await supabase
    .from("injury_race_decisions")
    .select("decision, antes")
    .eq("injury_id", a.injuryId)
    .eq("carrera_id", a.carreraId)
    .maybeSingle();
  if (pErr) return fallo(pErr, "leer lo que decidiste");
  const antesPrevio = ((previa as { antes: Antes | null } | null)?.antes ?? null) as Antes | null;

  const d = await devolver(supabase, a.carreraId, a.athleteId, antesPrevio);
  if (!d.ok) return d;

  let antes: Antes | null = null;
  if (a.decision === "sin_objetivo" || a.decision === "no_va") {
    const { fila, error } = await suParticipacion(supabase, a.carreraId, a.athleteId);
    if (error) return fallo(error, "leer su participación");
    antes = fila ? { creada: false, priority: fila.priority, participa: fila.participa } : { creada: true };
    if (a.decision === "no_va") {
      const r = await darDeBaja(supabase, a.coachId, a.carreraId, a.athleteId);
      if (!r.ok) return r;
    } else if (fila) {
      const { error: e } = await supabase.from("athlete_goal_events").update({ priority: "C", participa: true }).eq("id", fila.id);
      if (e) return fallo(e, "bajarle la prioridad");
    } else {
      const { data: car, error: cErr } = await supabase.from("carreras").select("nombre, fecha").eq("id", a.carreraId).maybeSingle();
      if (cErr || !car) return fallo(cErr, "leer la carrera");
      const c = car as { nombre: string; fecha: string };
      const { error: e } = await supabase.from("athlete_goal_events").insert({
        carrera_id: a.carreraId,
        athlete_id: a.athleteId,
        name: c.nombre,
        event_date: c.fecha,
        priority: "C",
        participa: true,
        created_by: a.coachId,
      });
      if (e) return fallo(e, "bajarle la prioridad");
    }
  }

  const { error } = await supabase.from("injury_race_decisions").upsert(
    {
      injury_id: a.injuryId,
      athlete_id: a.athleteId,
      carrera_id: a.carreraId,
      decision: a.decision,
      antes,
      nota: a.nota?.trim() || null,
      decidido_en: new Date().toISOString(),
    },
    { onConflict: "injury_id,carrera_id" },
  );
  if (error) return fallo(error, "guardar lo que decidiste");
  return { ok: true, data: null };
}
