/**
 * casillas-queries.ts — Leer y guardar las CASILLAS del mapa de temporada
 * (la de cada deporte en cada bloque) en `mesocycle_discipline_intent`. La
 * traducción casilla ↔ fila está en `casillas-guardadas.ts` (puro).
 *
 * FAIL-SOFT con y sin la migración 20261014163000_mapa_temporada_casillas:
 *   · sin sus columnas (42703 / PGRST204) se lee y se guarda lo que ya
 *     existía —entra / no entra y la nota— y, si la casilla traía tipo, zona o
 *     «sin carga», se devuelve el aviso «falta aplicar un cambio»;
 *   · sin su política (el plan de un GRUPO no podía tener filas: 42501), no
 *     se guarda nada de las casillas y se devuelve el mismo aviso. Los
 *     bloques en sí (fechas, objetivo, horas) los guarda quien llama.
 *   · sin la migración 20261017120000_mapa_temporada_varias_zonas, una
 *     casilla con VARIAS zonas de foco choca con el CHECK de `focus_zone`
 *     (23514): se guarda con la primera zona y se avisa.
 * Nunca lanza.
 *
 * Lo llaman la lectura del mapa del grupo (`lib/grupos/mapa-del-grupo-queries.ts`)
 * y sus escrituras (`lib/grupos/plan-del-grupo-escritura.ts`,
 * `lib/grupos/bloques-del-plan-escritura.ts`). Cliente estructural.
 */

import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import { DEPORTES_DEL_MAPA } from "./borrador";
import {
  casillasAFilas,
  conLaPrimeraZona,
  filasACasillas,
  usaColumnasNuevas,
  usaVariasZonas,
  type FilaDeCasilla,
} from "./casillas-guardadas";
import type { TiposDeBloque } from "./tipos";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MIGRACION_CASILLAS = "20261014163000_mapa_temporada_casillas";

export const MENSAJE_CASILLAS_PENDIENTE =
  `Los bloques se han guardado, pero el tipo de bloque, la zona de foco y «sin carga» de cada deporte no: falta aplicar un cambio en la base de datos (${MIGRACION_CASILLAS}).`;

export const MIGRACION_VARIAS_ZONAS = "20261017120000_mapa_temporada_varias_zonas";

export const MENSAJE_VARIAS_ZONAS_PENDIENTE =
  `Los bloques se han guardado, pero donde pusiste varias zonas de foco solo se ha guardado la primera: falta aplicar un cambio en la base de datos (${MIGRACION_VARIAS_ZONAS}).`;

const COLUMNAS_BASE = "mesocycle_id, discipline_code, intent_text";
const COLUMNAS_NUEVAS = "phase_code, focus_zone, load_mode";

type ErrorBD = { code?: string; message?: string } | null | undefined;

function esSinPermiso(e: ErrorBD): boolean {
  return e?.code === "42501" || /row-level security/i.test(e?.message ?? "");
}

export interface CasillasLeidas {
  porBloque: Map<string, TiposDeBloque>;
  /** ¿Están las columnas de la migración? (false = solo entra/no entra y nota). */
  migracion: boolean;
  error: string | null;
}

/** Las casillas de varios bloques. Un bloque sin filas sale `{}` (todo en blanco). */
export async function leerCasillas(supabase: SupabaseLike, mesocycleIds: readonly string[]): Promise<CasillasLeidas> {
  const porBloque = new Map<string, TiposDeBloque>(mesocycleIds.map((id) => [id, {}] as const));
  if (mesocycleIds.length === 0) return { porBloque, migracion: true, error: null };
  try {
    const leer = (columnas: string) =>
      supabase.from("mesocycle_discipline_intent").select(columnas).in("mesocycle_id", [...mesocycleIds]);
    let migracion = true;
    let r = await leer(`${COLUMNAS_BASE}, ${COLUMNAS_NUEVAS}`);
    if (r.error && isMissingColumnError(r.error)) {
      migracion = false;
      r = await leer(COLUMNAS_BASE);
    }
    if (r.error) {
      if (isMissingRelationError(r.error)) return { porBloque, migracion: false, error: null };
      return { porBloque, migracion, error: r.error.message ?? "No se pudieron leer las casillas." };
    }
    const porMeso = new Map<string, Array<Partial<FilaDeCasilla>>>();
    for (const f of (r.data ?? []) as Array<Partial<FilaDeCasilla>>) {
      if (!f.mesocycle_id) continue;
      porMeso.set(f.mesocycle_id, [...(porMeso.get(f.mesocycle_id) ?? []), f]);
    }
    for (const [id, filas] of porMeso) porBloque.set(id, filasACasillas(filas));
    return { porBloque, migracion, error: null };
  } catch (e) {
    return { porBloque, migracion: false, error: e instanceof Error ? e.message : "No se pudieron leer las casillas." };
  }
}

export type CasillasGuardadas = { ok: true; aviso: string | null } | { ok: false; error: string };

/**
 * Guarda las casillas de cada bloque: upsert de las filas que las dicen y
 * borrado de las de los deportes que ya no entran (o de todas si todo queda
 * en blanco).
 */
export async function guardarCasillas(
  supabase: SupabaseLike,
  bloques: ReadonlyArray<{ mesocycleId: string; tipos: TiposDeBloque }>,
): Promise<CasillasGuardadas> {
  let aviso: string | null = null;
  try {
    for (const b of bloques) {
      const filas = casillasAFilas(b.mesocycleId, b.tipos);
      if (filas.length > 0) {
        let { error } = await supabase
          .from("mesocycle_discipline_intent")
          .upsert(filas, { onConflict: "mesocycle_id,discipline_code" });
        if (error && isMissingColumnError(error)) {
          if (usaColumnasNuevas(filas)) aviso = MENSAJE_CASILLAS_PENDIENTE;
          ({ error } = await supabase
            .from("mesocycle_discipline_intent")
            .upsert(
              filas.map(({ mesocycle_id, discipline_code, intent_text }) => ({ mesocycle_id, discipline_code, intent_text })),
              { onConflict: "mesocycle_id,discipline_code" },
            ));
        }
        if (error && error.code === "23514" && usaVariasZonas(filas)) {
          aviso ??= MENSAJE_VARIAS_ZONAS_PENDIENTE;
          ({ error } = await supabase
            .from("mesocycle_discipline_intent")
            .upsert(conLaPrimeraZona(filas), { onConflict: "mesocycle_id,discipline_code" }));
        }
        if (error) {
          if (esSinPermiso(error) || isMissingRelationError(error)) return { ok: true, aviso: MENSAJE_CASILLAS_PENDIENTE };
          return { ok: false, error: `No se pudieron guardar las casillas: ${error.message ?? "error"}` };
        }
      }
      const quedan = filas.map((f) => f.discipline_code);
      let borrar = supabase.from("mesocycle_discipline_intent").delete().eq("mesocycle_id", b.mesocycleId);
      if (quedan.length > 0 && quedan.length < DEPORTES_DEL_MAPA.length) {
        borrar = borrar.not("discipline_code", "in", `(${quedan.join(",")})`);
      }
      if (quedan.length < DEPORTES_DEL_MAPA.length) {
        const { error } = await borrar;
        if (error) {
          if (esSinPermiso(error) || isMissingRelationError(error)) return { ok: true, aviso: MENSAJE_CASILLAS_PENDIENTE };
          return { ok: false, error: `No se pudieron quitar los deportes que ya no entran: ${error.message ?? "error"}` };
        }
      }
    }
    return { ok: true, aviso };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudieron guardar las casillas." };
  }
}
