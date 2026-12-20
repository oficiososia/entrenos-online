/**
 * lib/temporada/aviso-del-grupo-queries.ts — lo que LEE y ESCRIBE el aviso
 * «El grupo cambió 3 sesiones el 20-dic» de la Temporada del atleta (fase 4).
 * La lógica pura (qué avisos quedan y su frase) en `aviso-del-grupo.ts`.
 *
 *   · `leerAvisosDelGrupo(supabase, athleteId)` — los avisos sin ver: las
 *     aplicaciones AUTOMÁTICAS (`group_plan_applications.automatica`) de los
 *     planes de grupo que recibe (sus planes con `group_plan_id`), sin deshacer,
 *     de los últimos `DIAS_DEL_AVISO` días, menos las de
 *     `group_plan_avisos_vistos`;
 *   · `marcarAvisosVistos(supabase, athleteId, ids)` — «Entendido».
 *
 * FAIL-SOFT: sin la migración 20261220140000 (columna 42703, tabla
 * 42P01/PGRST205) no hay avisos y «Entendido» no hace nada, en silencio.
 * Cliente estructural; la RLS decide qué es del entrenador.
 *
 * Lo llaman la página de la Temporada del atleta (lectura) y
 * `app/(app)/temporada/aviso-del-grupo-actions.ts` («Entendido»).
 */

import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";

import { avisosSinVer, cambiosEnElResumen, type AplicacionParaElAviso, type AvisoDelGrupo } from "./aviso-del-grupo";

/** Lo que tiene más de estos días ya no se avisa. */
export const DIAS_DEL_AVISO = 30;

type Err = { code?: string; message?: string } | null | undefined;

/** ¿Falta la migración (o la tabla del plan del grupo)? Entonces lo nuevo se apaga. */
function faltaLaMigracion(e: Err): boolean {
  return isMissingColumnError(e as never) || isMissingRelationError(e as never);
}

export async function leerAvisosDelGrupo(
  supabase: SupabaseLike,
  athleteId: string,
  ahora: Date = new Date(),
): Promise<AvisoDelGrupo[]> {
  try {
    const { data: planes, error: pErr } = await supabase
      .from("periodizations")
      .select("id, group_plan_id")
      .eq("athlete_id", athleteId)
      .not("group_plan_id", "is", null);
    if (pErr) {
      if (!faltaLaMigracion(pErr)) console.error("[aviso del grupo] leer sus planes", pErr.message);
      return [];
    }
    const delGrupo = [
      ...new Set(((planes ?? []) as Array<{ group_plan_id: string | null }>).flatMap((p) => (p.group_plan_id ? [p.group_plan_id] : []))),
    ];
    if (delGrupo.length === 0) return [];

    const desde = new Date(ahora.getTime() - DIAS_DEL_AVISO * 86_400_000).toISOString();
    const { data: aps, error: aErr } = await supabase
      .from("group_plan_applications")
      .select("id, creado_en, resumen")
      .in("periodization_id", delGrupo)
      .eq("automatica", true)
      .is("deshecho_en", null)
      .gte("creado_en", desde)
      .order("creado_en", { ascending: false })
      .limit(100);
    if (aErr) {
      if (!faltaLaMigracion(aErr)) console.error("[aviso del grupo] leer las aplicaciones", aErr.message);
      return [];
    }
    const filas = (aps ?? []) as Array<{ id: string; creado_en: unknown; resumen: unknown }>;
    if (filas.length === 0) return [];

    const { data: vistas, error: vErr } = await supabase
      .from("group_plan_avisos_vistos")
      .select("application_id")
      .eq("athlete_id", athleteId)
      .in(
        "application_id",
        filas.map((f) => f.id),
      );
    if (vErr) {
      if (!faltaLaMigracion(vErr)) console.error("[aviso del grupo] leer los vistos", vErr.message);
      return [];
    }
    const vistos = new Set(((vistas ?? []) as Array<{ application_id: string }>).map((v) => v.application_id));

    const aplicaciones: AplicacionParaElAviso[] = filas.map((f) => {
      const resumen = typeof f.resumen === "string" ? safeJson(f.resumen) : f.resumen;
      const { cambios, sinDetalle } = cambiosEnElResumen(resumen, athleteId);
      return { id: f.id, creadoEn: comoIso(f.creado_en), cambios, sinDetalle };
    });
    return avisosSinVer(aplicaciones, vistos);
  } catch (err) {
    console.error("[aviso del grupo] leer", err);
    return [];
  }
}

/** `creado_en` como ISO (PostgREST ya lo da así; otro cliente puede dar un Date u otro texto). */
function comoIso(v: unknown): string {
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** «Entendido»: marca vistas esas aplicaciones para este atleta. Repetirlo no hace nada. */
export async function marcarAvisosVistos(
  supabase: SupabaseLike,
  athleteId: string,
  applicationIds: readonly string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ids = [...new Set(applicationIds)];
  if (ids.length === 0) return { ok: true };
  const { error } = await supabase
    .from("group_plan_avisos_vistos")
    .upsert(
      ids.map((application_id) => ({ application_id, athlete_id: athleteId })),
      { onConflict: "application_id,athlete_id", ignoreDuplicates: true },
    );
  if (error) {
    if (faltaLaMigracion(error)) return { ok: true };
    console.error("[aviso del grupo] marcar visto", error.message);
    return { ok: false, error: "No he podido marcar el aviso como visto." };
  }
  return { ok: true };
}
