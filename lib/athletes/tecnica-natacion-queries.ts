/**
 * tecnica-natacion-queries.ts — LEER y GUARDAR los problemas de técnica de
 * natación (`lib/athletes/tecnica-natacion.ts`) de un atleta
 * (`athletes.tecnica_natacion`) o de un grupo (`athlete_groups.tecnica_natacion`).
 *
 * FAIL-SOFT con y sin la migración 20261017220000_tecnica_natacion (el patrón
 * de `lib/workouts/marco-editado-queries.ts`): sin la columna (42703 /
 * PGRST204) leer devuelve `pendiente` —la ficha se pinta igual, con el
 * aviso— y guardar devuelve el aviso «falta aplicar un cambio» sin tocar
 * nada. Nunca lanza.
 *
 * Quién lo llama: la ficha del atleta (`app/(app)/athletes/[id]/page.tsx`) y
 * su acción (`app/(app)/athletes/[id]/tecnica-natacion-actions.ts`), la del
 * grupo (`app/(app)/athletes/grupos/[id]/page.tsx`, `grupos-actions.ts`) y
 * el copiloto (`lib/ai/tools.ts`, `lib/ai/swim-tools.ts`). Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { todayIso } from "@/lib/periodization/utils";
import { leerTecnicaDelMesocicloVigente } from "@/lib/grupos/por-mesociclo-queries";
import { leerTecnica, tecnicaParaGuardar, type TecnicaNatacion } from "./tecnica-natacion";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type TablaConTecnica = "athletes" | "athlete_groups";

export const COLUMNA_TECNICA_NATACION = "tecnica_natacion";

export const MIGRACION_TECNICA_NATACION = "20261017220000_tecnica_natacion";

export const MENSAJE_TECNICA_PENDIENTE =
  `No se ha guardado la técnica: falta aplicar un cambio en la base de datos (${MIGRACION_TECNICA_NATACION}).`;

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿Este error es «no existe `tecnica_natacion`»? */
export function faltaLaTecnica(error: ErrorBD): boolean {
  if (!error || !isMissingColumnError({ code: error.code ?? "", message: error.message ?? "" })) return false;
  const m = error.message ?? "";
  return m === "" || m.includes(COLUMNA_TECNICA_NATACION);
}

export type TecnicaLeida =
  | { estado: "ok"; tecnica: TecnicaNatacion | null }
  | { estado: "pendiente" }
  | { estado: "error"; mensaje: string };

/** Lee la técnica guardada de esa fila. */
export async function leerTecnicaNatacion(
  supabase: SupabaseLike,
  tabla: TablaConTecnica,
  id: string,
): Promise<TecnicaLeida> {
  try {
    const { data, error } = await supabase.from(tabla).select(COLUMNA_TECNICA_NATACION).eq("id", id).maybeSingle();
    if (error) {
      if (faltaLaTecnica(error)) return { estado: "pendiente" };
      return { estado: "error", mensaje: error.message ?? "error" };
    }
    return { estado: "ok", tecnica: leerTecnica((data as { tecnica_natacion?: unknown } | null)?.tecnica_natacion) };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "error" };
  }
}

/** Lo leído, o `null` si no hay / no se pudo (para el copiloto, que sigue sin ello). */
export function tecnicaOVacia(leida: TecnicaLeida): TecnicaNatacion | null {
  return leida.estado === "ok" ? leida.tecnica : null;
}

export type TecnicaGuardada =
  | { ok: true; tecnica: TecnicaNatacion | null }
  | { ok: false; error: string; pendiente?: boolean };

/** Guarda la técnica de esa fila (vacía ⇒ `null`). */
export async function guardarTecnicaNatacion(
  supabase: SupabaseLike,
  tabla: TablaConTecnica,
  id: string,
  entrada: { carencias?: unknown; nota?: unknown },
): Promise<TecnicaGuardada> {
  const v = tecnicaParaGuardar(entrada);
  if (!v.ok) return v;
  try {
    const { data, error } = await supabase
      .from(tabla)
      .update({ [COLUMNA_TECNICA_NATACION]: v.valor })
      .eq("id", id)
      .select("id");
    if (error) {
      if (faltaLaTecnica(error)) return { ok: false, error: MENSAJE_TECNICA_PENDIENTE, pendiente: true };
      return { ok: false, error: `No se ha podido guardar la técnica: ${error.message ?? "error"}` };
    }
    if (Array.isArray(data) && data.length === 0) {
      return { ok: false, error: tabla === "athletes" ? "No encuentro ese atleta." : "No encuentro ese grupo." };
    }
    return { ok: true, tecnica: v.valor };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se ha podido guardar la técnica." };
  }
}

export interface TecnicaDelTurno {
  tecnica: TecnicaNatacion | null;
  /** «Ana García», «el grupo Máster»: de quién es, para el aviso. */
  de: string | null;
  /** Por qué no se pudo leer (sin la columna, error); `null` si se leyó. */
  aviso: string | null;
}

/**
 * Lo guardado para el TURNO de Swim Pro: si el turno es de un GRUPO, lo del
 * grupo (si no tiene, nada: no se mezclan las de sus atletas); si es de un
 * ATLETA, lo suyo. Sin ninguno de los dos, nada.
 *
 * Del GRUPO (18-oct-2026): si el mesociclo de su plan en el que cae `fecha`
 * (hoy, si no se dice) tiene técnica PROPIA, manda la suya
 * (`leerTecnicaDelMesocicloVigente`, lib/grupos/por-mesociclo-queries.ts); si
 * hereda —o falta su migración—, la del grupo, como siempre.
 */
export async function leerTecnicaDelTurno(
  supabase: SupabaseLike,
  turno: { athleteId?: string | null; groupId?: string | null; fecha?: string | null },
): Promise<TecnicaDelTurno> {
  const tabla: TablaConTecnica | null = turno.groupId ? "athlete_groups" : turno.athleteId ? "athletes" : null;
  const id = turno.groupId ?? turno.athleteId ?? null;
  if (!tabla || !id) return { tecnica: null, de: null, aviso: null };

  const delMesociclo = turno.groupId
    ? await leerTecnicaDelMesocicloVigente(supabase, turno.groupId, turno.fecha ?? todayIso())
    : null;
  const leida: TecnicaLeida = delMesociclo
    ? { estado: "ok", tecnica: delMesociclo.tecnica }
    : await leerTecnicaNatacion(supabase, tabla, id);
  if (leida.estado === "pendiente") {
    return { tecnica: null, de: null, aviso: `No he podido leer la técnica guardada: falta aplicar ${MIGRACION_TECNICA_NATACION}.` };
  }
  if (leida.estado === "error") {
    return { tecnica: null, de: null, aviso: `No he podido leer la técnica guardada (${leida.mensaje}).` };
  }
  if (!leida.tecnica) return { tecnica: null, de: null, aviso: null };

  let de: string | null = null;
  try {
    const cols = tabla === "athletes" ? "first_name, last_name" : "name";
    const { data } = await supabase.from(tabla).select(cols).eq("id", id).maybeSingle();
    const fila = (data ?? null) as { first_name?: string | null; last_name?: string | null; name?: string | null } | null;
    if (tabla === "athletes") {
      const n = `${fila?.first_name ?? ""} ${fila?.last_name ?? ""}`.trim();
      de = n || null;
    } else {
      de = fila?.name ? `el grupo ${fila.name}` : "el grupo";
      if (delMesociclo) de += " en este mesociclo";
    }
  } catch {
    de = tabla === "athletes" ? null : "el grupo";
  }
  return { tecnica: leida.tecnica, de, aviso: null };
}
