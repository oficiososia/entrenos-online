import "server-only";

/**
 * mandar-a-mi-reloj.ts — «Mandar a mi reloj»: el ATLETA manda a su
 * intervals.icu (y de ahí a su reloj) los entrenos de unos días de SU plan.
 *
 * Decisión del entrenador (24-oct): que el atleta se lo pueda mandar él mismo,
 * con un botón y nunca de forma automática. La app del atleta no tiene ni debe
 * tener la clave del entrenador, así que el botón llama a la ruta
 * `app/api/atleta/publicar/route.ts` de ESTA app con el JWT de Supabase del
 * atleta, y aquí:
 *
 *  1. Se lee TODO con ese JWT: la RLS solo deja ver lo suyo, y además se
 *     comprueba que cada asignación cuelga de un plan cuyo `athlete_id` es el
 *     suyo (`athletes.user_id = auth.uid()`). Un usuario que también fuese
 *     entrenador no puede mandar con esto lo de sus atletas.
 *  2. La credencial la resuelve `resolveIcuCredential`, igual que para el
 *     entrenador: su token si lo dio; si no, la clave del entrenador, que solo
 *     sirve si el atleta le aceptó en intervals.icu.
 *  3. Se compone con `eventos-de-la-semana.ts`, el MISMO compositor de «Al
 *     reloj» del entrenador: el entreno llega igual lo mande quien lo mande.
 *  4. Antes de escribir se LEE su calendario (`estado-en-icu.ts`): lo que ya
 *     está igual no se manda («ya estaba»); lo que cambió se actualiza por su
 *     `external_id` (upsert). Nunca se duplica.
 *
 * Nada de lo que se registra lleva tokens ni correos: solo códigos y conteos.
 * Las dependencias de red entran por parámetro para poder probarlo.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchAsignacionesDeSemanas } from "@/lib/periodization/asignaciones-de-semanas-queries";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { resolveIcuCredential } from "@/lib/intervals/credentials";
import { leerEventosDeIcu, publishWeekToIcu } from "@/lib/publish/icu-client";
import { asignacionDeExternalId, sesionesDeLosEventos, type IcuEvent } from "@/lib/publish/icu-payload";
import { estadosDeLaSemana } from "@/lib/publish/estado-en-icu";
import { eventosDeLaSemana } from "@/lib/publish/eventos-de-la-semana";
import { refrescarPlataformas } from "@/lib/intervals/refrescar-plataformas";
import { resultadoDeFalloIcu, type RespuestaMandar } from "@/lib/publish/mandar-a-mi-reloj-reglas";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Lo que se puede sustituir en los tests. */
export interface DependenciasMandar {
  leerEventos?: typeof leerEventosDeIcu;
  publicar?: typeof publishWeekToIcu;
  componer?: typeof eventosDeLaSemana;
  leerAsignaciones?: typeof fetchAsignacionesDeSemanas;
  estadoDelEnlace?: typeof fetchIcuLinkStatus;
  credencial?: typeof resolveIcuCredential;
  plataformas?: typeof refrescarPlataformas;
}

interface FilaAsignacion {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  group_slot_id: string | null;
}

/** Error de lectura: nunca se sirve como «no hay nada». */
class FalloDeLectura extends Error {}

function exigir<T>(r: { data: T | null; error: { message: string; code?: string } | null }, que: string): T {
  if (r.error) {
    console.error(`[mandar-a-mi-reloj] ${que}`, r.error.code ?? "", r.error.message);
    throw new FalloDeLectura(que);
  }
  return (r.data ?? []) as T;
}

/**
 * Manda a su intervals.icu los entrenos de `desde`..`hasta` (ambos incluidos;
 * el rango ya viene validado por `validarRango`) del atleta `athleteId`, que
 * es el de `user_id = auth.uid()` del JWT con que se creó `supabase`.
 */
export async function mandarAMiReloj(
  supabase: SupabaseClient,
  athleteId: string,
  desde: string,
  hasta: string,
  deps: DependenciasMandar = {},
): Promise<RespuestaMandar> {
  const {
    leerEventos = leerEventosDeIcu,
    publicar = publishWeekToIcu,
    componer = eventosDeLaSemana,
    leerAsignaciones = fetchAsignacionesDeSemanas,
    estadoDelEnlace = fetchIcuLinkStatus,
    credencial = resolveIcuCredential,
    plataformas = refrescarPlataformas,
  } = deps;

  let eventos: IcuEvent[];
  let fallidas: number;
  try {
    const r = await eventosDelRango(supabase, athleteId, desde, hasta, componer, leerAsignaciones);
    if (r.vacio) return { resultado: "nada" };
    eventos = r.eventos;
    fallidas = r.fallidas;
  } catch (err) {
    if (!(err instanceof FalloDeLectura)) console.error("[mandar-a-mi-reloj] componiendo", err instanceof Error ? err.message : err);
    return { resultado: "error" };
  }

  if (eventos.length === 0) {
    // Había entrenos pero ninguno se pudo componer: no se manda nada a medias.
    return fallidas > 0 ? { resultado: "error", fallidas } : { resultado: "nada" };
  }

  const enlace = await estadoDelEnlace(athleteId, supabase);
  if (enlace.readError) return { resultado: "error" };
  if (!enlace.icuAthleteId) return { resultado: "sin-icu" };

  const { credential, source } = await credencial(athleteId, supabase);
  if (!credential || source === "none") return { resultado: "sin-icu" };

  // Primero se mira qué hay allí: lo que ya está igual no se vuelve a mandar.
  const leidos = await leerEventos({ athleteId: enlace.icuAthleteId, oldest: desde, newest: hasta, credential });
  if (!leidos.ok) {
    console.error("[mandar-a-mi-reloj] leyendo su calendario", leidos.reason, leidos.status ?? "");
    return { ...resultadoDeFalloIcu(leidos, source), ...(fallidas ? { fallidas } : {}) };
  }
  // 5 — Ya en su calendario: ¿le llega al reloj? Una lectura más de su API;
  //     sin ella, «Enviado a tu reloj» mentía al atleta con Garmin enlazado
  //     solo para actividades (24-oct). Si falla, no se dice nada.
  async function relojTrasMandar(): Promise<Pick<RespuestaMandar, "reloj">> {
    const r = await plataformas(supabase, athleteId).catch(() => null);
    return r?.ok ? { reloj: r.reloj } : {};
  }

  const estados = estadosDeLaSemana(eventos, leidos.eventos);
  const aMandar = eventos.filter((e) => estados.get(e.external_id)?.estado !== "publicada");
  // Sesiones, no eventos: los tramos de un brick cuentan una vez.
  const yaEstaban = sesionesDeLosEventos(eventos.map((e) => e.external_id)) - sesionesDeLosEventos(aMandar.map((e) => e.external_id));

  if (aMandar.length === 0) {
    return { resultado: "ya-estaba", yaEstaban, ...(fallidas ? { fallidas } : {}), ...(await relojTrasMandar()) };
  }

  const r = await publicar({ athleteId: enlace.icuAthleteId, events: aMandar, credential });
  if (!r.ok) {
    console.error("[mandar-a-mi-reloj] publicando", r.reason, r.status ?? "");
    return { ...resultadoDeFalloIcu(r, source), fallidas: fallidas + sesionesDeLosEventos(aMandar.map((e) => e.external_id)) };
  }
  return {
    resultado: "enviado",
    enviadas: sesionesDeLosEventos(aMandar.map((e) => e.external_id)),
    ...(yaEstaban ? { yaEstaban } : {}),
    ...(fallidas ? { fallidas } : {}),
    ...(await relojTrasMandar()),
  };
}

/**
 * Los eventos de las asignaciones del rango que son DEL atleta, compuestos
 * semana a semana (el compositor necesita la semana entera). Lanza
 * `FalloDeLectura` si una lectura falla.
 */
async function eventosDelRango(
  supabase: SupabaseClient,
  athleteId: string,
  desde: string,
  hasta: string,
  componer: typeof eventosDeLaSemana,
  leerAsignaciones: typeof fetchAsignacionesDeSemanas,
): Promise<{ vacio: true } | { vacio: false; eventos: IcuEvent[]; fallidas: number }> {
  // 1 — Las asignaciones del rango que la RLS le deja ver.
  const filas = exigir<FilaAsignacion[]>(
    await supabase
      .from("workout_assignments")
      .select("id, microcycle_id, scheduled_date, group_slot_id")
      .gte("scheduled_date", desde)
      .lte("scheduled_date", hasta),
    "asignaciones",
  );
  if (filas.length === 0) return { vacio: true };

  // 2 — Que de verdad sean SUYAS: semana → bloque → plan → athlete_id. En tres
  //     lecturas planas (un embed de tres niveles tumba la RLS con el timeout).
  const microIds = [...new Set(filas.map((f) => f.microcycle_id))];
  const micros = exigir<Array<{ id: string; mesocycle_id: string }>>(
    await supabase.from("microcycles").select("id, mesocycle_id").in("id", microIds),
    "semanas",
  );
  const mesoIds = [...new Set(micros.map((m) => m.mesocycle_id))];
  const mesos = exigir<Array<{ id: string; periodization_id: string; phase_id: number | null }>>(
    mesoIds.length ? await supabase.from("mesocycles").select("id, periodization_id, phase_id").in("id", mesoIds) : { data: [], error: null },
    "bloques",
  );
  const planIds = [...new Set(mesos.map((m) => m.periodization_id))];
  const planes = exigir<Array<{ id: string; athlete_id: string | null }>>(
    planIds.length ? await supabase.from("periodizations").select("id, athlete_id").in("id", planIds) : { data: [], error: null },
    "planes",
  );
  const planesSuyos = new Set(planes.filter((p) => p.athlete_id === athleteId).map((p) => p.id));
  const mesoPorId = new Map(mesos.filter((m) => planesSuyos.has(m.periodization_id)).map((m) => [m.id, m]));
  const mesoDeSemana = new Map<string, { id: string; periodization_id: string; phase_id: number | null }>();
  for (const mc of micros) {
    const meso = mesoPorId.get(mc.mesocycle_id);
    if (meso) mesoDeSemana.set(mc.id, meso);
  }
  const suyas = filas.filter((f) => mesoDeSemana.has(f.microcycle_id));
  if (suyas.length === 0) return { vacio: true };

  // 3 — Las filas de un hueco de GRUPO: el compositor lee el entreno de
  //     referencia del hueco (`group_plan_slots`). Si su RLS no se lo deja ver
  //     (migración 20261024210000 sin aplicar), componerla aquí daría OTRO
  //     entreno del que manda el entrenador: no se manda y se cuenta como fallida.
  const slotIds = [...new Set(suyas.map((f) => f.group_slot_id).filter((x): x is string => !!x))];
  let huecosLegibles = new Set<string>();
  if (slotIds.length) {
    const h = exigir<Array<{ id: string }>>(
      await supabase.from("group_plan_slots").select("id").in("id", slotIds),
      "huecos del grupo",
    );
    huecosLegibles = new Set(h.map((x) => x.id));
  }
  const ilegibles = new Set(suyas.filter((f) => f.group_slot_id && !huecosLegibles.has(f.group_slot_id)).map((f) => f.id));

  // 4 — Las fases (nombre en el título del evento, como en «Al reloj»).
  const faseIds = [...new Set(mesos.map((m) => m.phase_id).filter((x): x is number => x != null))];
  const fases = exigir<Array<{ id: number; name: string }>>(
    faseIds.length ? await supabase.from("training_phases").select("id, name").in("id", faseIds) : { data: [], error: null },
    "fases",
  );
  const nombreFase = new Map(fases.map((f) => [f.id, f.name]));

  // 5 — Las semanas enteras, con la MISMA lectura que el plan del entrenador.
  const semanasSuyas = [...new Set(suyas.map((f) => f.microcycle_id))];
  const planAlguno = mesoDeSemana.get(semanasSuyas[0])!.periodization_id;
  const { semanas, dataIssues } = await leerAsignaciones(planAlguno, [], { soloSemanas: semanasSuyas, supabase });
  if (dataIssues.length) {
    // Una lectura secundaria incompleta compondría sesiones a medias.
    console.error("[mandar-a-mi-reloj] lectura incompleta", dataIssues.length);
    throw new FalloDeLectura("asignaciones resueltas");
  }

  const pedidas = new Set(suyas.filter((f) => !ilegibles.has(f.id)).map((f) => f.id));
  const eventos: IcuEvent[] = [];
  let fallidas = ilegibles.size;
  for (const semana of semanas) {
    const meso = mesoDeSemana.get(semana.id);
    if (!meso) continue;
    const asignaciones = semana.assignments as AssignmentRow[];
    // Sus lesiones con SU JWT (fn_mis_lesiones + sus etapas): la bici «En rodillo».
    const { events, fallidas: f } = await componer(supabase, asignaciones, meso.phase_id != null ? nombreFase.get(meso.phase_id) ?? null : null, {
      athleteId,
      quien: "atleta",
    });
    for (const id of Object.keys(f)) if (pedidas.has(id)) fallidas++;
    // Por asignación, no por `external_id`: un brick viaja en varios (`eo-<id>-tN`, P2-6).
    for (const e of events) {
      const a = asignacionDeExternalId(e.external_id);
      if (a && pedidas.has(a.assignmentId)) eventos.push(e);
    }
  }
  return { vacio: false, eventos, fallidas };
}
