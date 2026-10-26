/**
 * lesiones-queries.ts — Lo que la FICHA de una lesión necesita además de la
 * lesión: las carreras del atleta (para preguntar qué pasa con las que caen
 * dentro, decisión 11), lo que ya decidió con cada una, y sus familias para
 * elegir la escalera de vuelta (decisión 4). Recibe el cliente. Fail-soft:
 * sin la migración 20261022120000 no hay decisiones, y un fallo de lectura se
 * dice (`error`), nunca se pinta como «sin carreras».
 *
 * Lo llama `app/(app)/athletes/[id]/page.tsx`; lo pinta
 * `components/athletes/athlete-injuries-card.tsx`. Y `leerPeriodosDeLesion`:
 * los tramos de sus lesiones para la pestaña Carga y el PMC.
 */

import { leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { DECISIONES_DE_CARRERA, type DecisionDeCarrera } from "@/lib/athletes/lesiones/etapas";
import { periodosDeLesion, type PeriodoDeLesion } from "@/lib/athletes/lesiones/para-el-atleta";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";

/** La migración de la gestión de lesiones no está (tabla o columna): fail-soft. */
function isFichaNotDeployedError(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingRelationError(error as never) || isMissingColumnError(error as never);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cliente = any;

export interface CarreraDelAtleta {
  carreraId: string;
  nombre: string;
  fecha: string;
  prioridad: string | null;
  /** false = no va (baja). */
  participa: boolean;
}

export interface DecisionGuardada {
  injuryId: string;
  carreraId: string;
  decision: DecisionDeCarrera;
}

export interface FamiliaParaVuelta {
  id: string;
  nombre: string;
  disciplina: string | null;
}

export interface ContextoDeLaFichaDeLesiones {
  carreras: CarreraDelAtleta[];
  decisiones: DecisionGuardada[];
  familias: FamiliaParaVuelta[];
  /** No se pudieron leer las carreras: la ficha lo dice en vez de no preguntar. */
  error: boolean;
}

export async function leerContextoDeLesiones(supabase: Cliente, athleteId: string, hoy: string): Promise<ContextoDeLaFichaDeLesiones> {
  const [objetivos, decisionesRes, familiasRes, disciplinasRes] = await Promise.all([
    leerObjetivosEfectivos<{ carrera_id: string; event_date: string; name: string; priority: string | null; participa?: boolean | null }>(
      supabase,
      athleteId,
      "event_date, name, priority",
    ),
    supabase.from("injury_race_decisions").select("injury_id, carrera_id, decision").eq("athlete_id", athleteId),
    supabase.from("workout_families").select("id, name, discipline_id").order("name"),
    supabase.from("disciplines").select("id, code"),
  ]);

  const porCarrera = new Map<string, CarreraDelAtleta>();
  const meter = (r: { carrera_id: string; event_date: string; name: string; priority: string | null }, participa: boolean) => {
    if (!r?.carrera_id || !r.event_date || r.event_date < hoy) return;
    if (!porCarrera.has(r.carrera_id)) {
      porCarrera.set(r.carrera_id, { carreraId: r.carrera_id, nombre: r.name, fecha: r.event_date, prioridad: r.priority ?? null, participa });
    }
  };
  for (const r of objetivos.data ?? []) meter(r, true);
  for (const r of objetivos.noVa ?? []) meter(r, false);

  const decisiones: DecisionGuardada[] =
    decisionesRes.error && isFichaNotDeployedError(decisionesRes.error)
      ? []
      : ((decisionesRes.data ?? []) as Array<{ injury_id: string; carrera_id: string; decision: string }>)
          .filter((d) => (DECISIONES_DE_CARRERA as readonly string[]).includes(d.decision))
          .map((d) => ({ injuryId: d.injury_id, carreraId: d.carrera_id, decision: d.decision as DecisionDeCarrera }));

  const codigo = new Map(((disciplinasRes.data ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code] as const));
  const familias: FamiliaParaVuelta[] = ((familiasRes.data ?? []) as Array<{ id: string; name: string | null; discipline_id: number | null }>)
    .filter((f) => !!f.name)
    .map((f) => ({ id: f.id, nombre: f.name!, disciplina: f.discipline_id != null ? (codigo.get(f.discipline_id) ?? null) : null }));

  return {
    carreras: [...porCarrera.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    decisiones,
    familias,
    error: objetivos.error != null || (decisionesRes.error != null && !isFichaNotDeployedError(decisionesRes.error)),
  };
}

/**
 * Los tramos vividos de TODAS sus lesiones (también las de alta), para la
 * pestaña Carga y el PMC (`periodosDeLesion`, la regla que comparte con la app
 * del atleta). Fail-soft sin la migración; un fallo de lectura se dice.
 */
export async function leerPeriodosDeLesion(
  supabase: Cliente,
  athleteId: string,
  hoy: string,
): Promise<{ ok: true; periodos: PeriodoDeLesion[] } | { ok: false; error: string }> {
  const l = await leerLesionesConEtapas(supabase, (q: Cliente) => q.eq("athlete_id", athleteId));
  if (l.error && !l.noDesplegada) return { ok: false, error: "No se pudieron leer sus lesiones." };
  const etapas = l.rows.flatMap((x) => x.etapas);
  return { ok: true, periodos: periodosDeLesion(l.rows, etapas, hoy) };
}
