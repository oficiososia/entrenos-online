/**
 * LO QUE LEE EL MAPA DE TEMPORADA — lo planificado de los atletas de un grupo
 * (su corpus entero: la ventana para leer y todo lo demás para el percentil y
 * los precedentes) y sus lesiones, para `leerMapaDeTemporada`
 * (`mapa-de-temporada.ts`, puro). Diseño: docs/specs/mapa-de-temporada/
 * propuesta.md §3.7 (F2).
 *
 * No hay lecturas nuevas: el paso atleta → seudónimo es `perfilDelAtleta`
 * (`perfil.ts`), las filas salen de LA lectura de `corpus_sesiones`
 * (`leerSesionesDelPerfil`, `sesiones.ts`: paginada, en orden total, solo las
 * columnas planificadas — nada ejecutado), y las lesiones de
 * `leerLesionesConEtapas` (lib/athletes/injuries-queries.ts). Recibe el cliente
 * del ENTRENADOR: la RLS del corpus y la de las lesiones deciden qué es suyo.
 * El atleta va como clave opaca (su id); ningún nombre entra en la lectura.
 *
 * Un fallo de lectura es `ok: false` dicho, nunca «no hay corpus»; un atleta
 * sin seudónimo (nunca importado) sale en `sinCorpus`. Las lesiones sin la
 * migración desplegada no paran nada: la lectura sale sin casar lesiones y lo
 * dice (`lesionesLeidas: false`).
 *
 * Lo llamará F3 (el borrador del mapa y el panel de la mini semana). Hoy solo
 * lo llaman sus tests.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { perfilDelAtleta } from "@/lib/corpus/perfil";
import { COLUMNAS_DE_SESION, leerSesionesDelPerfil, numeroONulo, type SesionDeCorpus } from "@/lib/corpus/sesiones";
import {
  leerMapaDeTemporada,
  type LecturaDeTemporada,
  type LesionParaElMapa,
  type ParametrosMapaDeTemporada,
  type SesionParaElMapa,
} from "@/lib/corpus/mapa-de-temporada";

type Cliente = SupabaseClient<Database>;
type ErrorPg = { code?: string | null; message?: string | null };

export type ResultadoDelMapa =
  | { ok: true; lectura: LecturaDeTemporada; sinCorpus: string[]; lesionesLeidas: boolean }
  | { ok: false; error: ErrorPg; donde: "perfil" | "sesiones" | "lesiones" };

/**
 * El mapa leído de `atletas` en `[desde, hasta]`. El percentil y los
 * precedentes salen de TODO su corpus (D2): se lee el perfil entero una vez y
 * la ventana se recorta en memoria.
 */
export async function leerMapaDeTemporadaDeAtletas(
  supabase: Cliente,
  entrada: { atletas: readonly string[]; desde: string; hasta: string; parametros?: Partial<ParametrosMapaDeTemporada> },
): Promise<ResultadoDelMapa> {
  const atletas = [...new Set(entrada.atletas)].sort();
  const referencia: SesionParaElMapa[] = [];
  const sinCorpus: string[] = [];
  for (const atleta of atletas) {
    const perfil = await perfilDelAtleta(supabase, atleta);
    if (!perfil.ok) return { ok: false, error: perfil.error, donde: "perfil" };
    if (!perfil.perfilId) {
      sinCorpus.push(atleta);
      continue;
    }
    const { filas, error } = await leerSesionesDelPerfil<SesionDeCorpus>(supabase, perfil.perfilId, COLUMNAS_DE_SESION);
    if (error) return { ok: false, error, donde: "sesiones" };
    for (const f of filas) {
      referencia.push({
        id: f.id,
        atleta,
        workout_day: f.workout_day,
        tipo: f.tipo,
        titulo: f.titulo ?? "",
        descripcion: f.descripcion ?? "",
        duracion_planificada_h: numeroONulo(f.duracion_planificada_h),
        distancia_planificada_m: numeroONulo(f.distancia_planificada_m),
      });
    }
  }

  let lesiones: LesionParaElMapa[] = [];
  let lesionesLeidas = true;
  if (atletas.length) {
    const r = await leerLesionesConEtapas(supabase, (q) => q.in("athlete_id", atletas));
    if (r.error && !r.noDesplegada) return { ok: false, error: r.error, donde: "lesiones" };
    lesionesLeidas = !r.noDesplegada;
    // Todas: la que cubre las semanas del recorte la decide el lector por fechas.
    lesiones = r.rows.map((l) => ({ atleta: l.athlete_id, id: l.id, desde: l.started_on, hasta: l.resolved_on }));
  }

  const sesiones = referencia.filter((s) => s.workout_day >= entrada.desde && s.workout_day <= entrada.hasta);
  return {
    ok: true,
    lectura: leerMapaDeTemporada({ sesiones, referencia, lesiones, parametros: entrada.parametros }),
    sinCorpus,
    lesionesLeidas,
  };
}
