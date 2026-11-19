/**
 * «IMPORTACIONES ANTERIORES» — la lectura de `tp_importaciones` que pinta la
 * página de importación.
 *
 * Lo llama `app/(app)/athletes/importar/page.tsx`. Recibe el cliente del
 * entrenador (la RLS decide qué es suyo).
 *
 * ## Dos respuestas, nunca una lista vacía que mienta
 *
 *   · `ok` — las importaciones, de la más reciente a la más antigua (puede ser
 *     una lista vacía de verdad: no ha importado nada).
 *   · `error` — cualquier otro fallo de lectura, ya traducido y anotado en el
 *     registro del servidor.
 *
 * ## Lo que SIGUE en la lista tras deshacer (`siguen`)
 *
 * Deshacer borra lo que la importación creó solo si sigue intacto; lo que tiene
 * cuenta, datos o notas se queda (`deshacer-core.ts`). El resultado en vivo lo
 * dice, pero se pierde al recargar. Por eso, de cada importación DESHECHA se
 * calcula aquí, contra la base, cuáles de sus `atletas_creados` y
 * `grupos_creados` SIGUEN existiendo: sobrevive a recargas y no necesita
 * columna nueva (los ids ya están apuntados). Una importación en pie no lo
 * calcula (`siguen: null`).
 *
 * ## Lo que sigue teniendo guardado (`sesiones`, `planificadas`, `potencias`)
 *
 * De cada importación EN PIE se cuenta, contra la base, cuántas sesiones de
 * TrainingPeaks, cuántos días planificados del corpus y cuántas MMP de sus
 * ficheros de entreno (`trainingpeaks_mmp`) llevan su sello: un recuento por
 * tabla e importación, sin traer filas, así que el corte de 1.000 de PostgREST
 * no lo toca. La potencia se cuenta con `contarPotencias` (`entrenos-core.ts`),
 * el mismo recuento con que «Deshacer» dice cuántas quitó. Una importación
 * solo de .FIT tiene 0 sesiones y N potencias: la lista lo dice así. Y los
 * RECORRIDOS (las trazas resumidas de sus ficheros, `recorridos`), con
 * `contarTrazas` (`trazas-core.ts`): un ZIP vuelto a soltar puede no guardar
 * más que eso. Sin la columna de su sello (migración 20261119120000), 0.
 *
 * Una deshecha ya no tiene ninguno: lo que borró queda en su `resumen`
 * (`sesionesBorradas`, `planificadasBorradas`, `potenciasBorradas`). Si un
 * recuento falla (también una tabla que falta: la del .FIT está aplicada), es
 * `no_comprobado`: jamás un 0 que se confunda con «no guardó ninguna».
 *
 * Una consulta por tabla para TODAS las importaciones a la vez, en trozos de
 * `TROZO` ids: así la URL no se alarga sin límite y, como `id` es la clave
 * primaria, cada respuesta trae como mucho `TROZO` filas — nunca llega a las
 * 1.000 en que PostgREST corta sin avisar. Si una lectura falla, la
 * importación que dependía de ella dice `no_comprobado` con el motivo: jamás
 * se pinta como «no queda nada».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { contarPotencias } from "./entrenos-core";
import { contarTrazas } from "./trazas-core";
import { leerResumen, type ResumenGuardado } from "./resumen";

/** Un atleta o un grupo creado por la importación que sigue en la lista. */
export interface QueSigue {
  id: string;
  nombre: string;
}

export type LoQueSigue =
  | { estado: "ok"; atletas: QueSigue[]; grupos: QueSigue[] }
  /** No se ha podido leer la base: no se sabe si queda algo. */
  | { estado: "no_comprobado"; error: string };

export interface ImportacionAnterior {
  id: string;
  /** Instante ISO de cuando se hizo. */
  creadaEn: string;
  atletasCreados: number;
  gruposCreados: number;
  /** Instante ISO de cuando se deshizo; null = sigue en pie. */
  deshechaEn: string | null;
  /** Las cifras de la pasada en seco; null en una fila sin ellas. */
  resumen: ResumenGuardado | null;
  /** Lo creado por ella que sigue en la lista; null = no aplica (sigue en pie). */
  siguen: LoQueSigue | null;
  /**
   * Sesiones de TrainingPeaks que tiene guardadas ahora (solo si sigue en pie);
   * `no_comprobado` si el recuento falló; `null` si no aplica (deshecha).
   */
  sesiones: number | "no_comprobado" | null;
  /** Lo mismo con los días planificados que tiene en el corpus. */
  planificadas: number | "no_comprobado" | null;
  /** Lo mismo con las sesiones a las que guardó la potencia de sus ficheros de entreno (.FIT). */
  potencias: number | "no_comprobado" | null;
  /** Lo mismo con los recorridos (trazas resumidas) que guardó de sus ficheros (`contarTrazas`; sin su migración, 0). */
  recorridos: number | "no_comprobado" | null;
}

export type LecturaDeAnteriores =
  | { estado: "ok"; importaciones: ImportacionAnterior[] }
  | { estado: "error"; error: string };

/** Cuántas se leen: más de esto no cabe en una pantalla y no sirve para deshacer. */
export const MAXIMO_DE_ANTERIORES = 50;

/** Ids por consulta al comprobar lo que sigue (ver la cabecera). */
const TROZO = 100;

/** Importaciones en pie que se cuentan a la vez (cada una, una consulta por tabla). */
const CONTEOS_A_LA_VEZ = 10;

type Cuenta = number | "no_comprobado";

/** Qué intentaba cada recuento, para el registro de errores. */
const QUE_CUENTA = {
  sesiones: "Contar las sesiones de TrainingPeaks de tus importaciones",
  planificadas: "Contar los días planificados de tus importaciones",
  potencias: "Contar las sesiones con potencia de tus importaciones",
  recorridos: "Contar los recorridos de tus importaciones",
} as const;

type Cliente = SupabaseClient<Database>;
type Nombres = { ok: true; nombres: Map<string, string> } | { ok: false; error: string };

/** Los nombres de los `ids` que siguen existiendo, leyendo por trozos; un trozo que falla invalida la lectura entera. */
async function nombresDeLosQueSiguen(
  ids: readonly string[],
  leer: (lote: string[]) => PromiseLike<{ error: unknown; filas: QueSigue[] }>,
  fallo: { evento: string; coachId: string; queIntentaba: string },
): Promise<Nombres> {
  const nombres = new Map<string, string>();
  for (let i = 0; i < ids.length; i += TROZO) {
    const { error, filas } = await leer(ids.slice(i, i + TROZO));
    if (error) {
      return {
        ok: false,
        error: registrarError(fallo.evento, error, { userId: fallo.coachId, queIntentaba: fallo.queIntentaba }).mensaje,
      };
    }
    for (const f of filas) nombres.set(f.id, f.nombre);
  }
  return { ok: true, nombres };
}

/** Nada que preguntar (ninguna importación deshecha creó de este tipo). */
const SIN_NADA: Nombres = { ok: true, nombres: new Map() };

/** De los `ids` que creó UNA importación, los que siguen (en el orden en que se crearon), o por qué no se sabe. */
function sigueDe(ids: readonly string[], lectura: Nombres): { ok: true; siguen: QueSigue[] } | { ok: false; error: string } {
  if (ids.length === 0) return { ok: true, siguen: [] };
  if (!lectura.ok) return { ok: false, error: lectura.error };
  const nombres = lectura.nombres;
  return { ok: true, siguen: ids.filter((id) => nombres.has(id)).map((id) => ({ id, nombre: nombres.get(id) as string })) };
}

export async function leerImportacionesAnteriores(
  supabase: Cliente,
  coachId: string,
): Promise<LecturaDeAnteriores> {
  const { data, error } = await supabase
    .from("tp_importaciones")
    .select("id, created_at, atletas_creados, grupos_creados, resumen, deshecha_at")
    .eq("coach_id", coachId)
    .order("created_at", { ascending: false })
    .limit(MAXIMO_DE_ANTERIORES);

  if (error) {
    return {
      estado: "error",
      error: registrarError("importacion_tp.leer_anteriores", error, {
        userId: coachId,
        queIntentaba: "Leer tus importaciones anteriores",
      }).mensaje,
    };
  }

  const filas = data ?? [];

  // Lo que sigue, solo de las deshechas y con UNA lectura por tabla.
  const deshechas = filas.filter((f) => f.deshecha_at);
  const idsDeAtletas = [...new Set(deshechas.flatMap((f) => f.atletas_creados ?? []))];
  const idsDeGrupos = [...new Set(deshechas.flatMap((f) => f.grupos_creados ?? []))];

  const atletas =
    idsDeAtletas.length === 0
      ? SIN_NADA
      : await nombresDeLosQueSiguen(
          idsDeAtletas,
          async (lote) => {
            const r = await supabase.from("athletes").select("id, first_name, last_name").in("id", lote);
            return {
              error: r.error,
              filas: (r.data ?? []).map((a) => ({ id: a.id, nombre: `${a.first_name} ${a.last_name}`.trim() })),
            };
          },
          { evento: "importacion_tp.leer_anteriores.atletas", coachId, queIntentaba: "Comprobar qué atletas de tus importaciones deshechas siguen en tu lista" },
        );
  const grupos =
    idsDeGrupos.length === 0
      ? SIN_NADA
      : await nombresDeLosQueSiguen(
          idsDeGrupos,
          async (lote) => {
            const r = await supabase.from("athlete_groups").select("id, name").in("id", lote);
            return { error: r.error, filas: (r.data ?? []).map((g) => ({ id: g.id, nombre: g.name })) };
          },
          { evento: "importacion_tp.leer_anteriores.grupos", coachId, queIntentaba: "Comprobar qué grupos de tus importaciones deshechas siguen en tu lista" },
        );

  // Cuántas sesiones, días planificados y sesiones con potencia tiene guardados cada importación en pie.
  const cuentas = {
    sesiones: new Map<string, Cuenta>(),
    planificadas: new Map<string, Cuenta>(),
    potencias: new Map<string, Cuenta>(),
    recorridos: new Map<string, Cuenta>(),
  };
  const anotar = async (
    que: keyof typeof cuentas,
    importacionId: string,
    leer: PromiseLike<{ count: number | null; error: unknown }>,
  ) => {
    const { count, error: errCuenta } = await leer;
    if (!errCuenta) return void cuentas[que].set(importacionId, count ?? 0);
    registrarError(`importacion_tp.leer_anteriores.${que}`, errCuenta, { userId: coachId, queIntentaba: QUE_CUENTA[que] });
    cuentas[que].set(importacionId, "no_comprobado");
  };
  const porSello = (tabla: "trainingpeaks_activities" | "corpus_sesiones", importacionId: string) =>
    supabase.from(tabla).select("id", { count: "exact", head: true }).eq("importacion_id", importacionId);
  const potenciasDe = async (importacionId: string) => {
    const r = await contarPotencias(supabase, importacionId);
    return r.ok ? { count: r.n, error: null } : { count: null, error: r.error };
  };
  const recorridosDe = async (importacionId: string) => {
    const r = await contarTrazas(supabase, importacionId);
    return r.ok ? { count: r.n, error: null } : { count: null, error: r.error };
  };
  const enPie = filas.filter((f) => !f.deshecha_at);
  for (let i = 0; i < enPie.length; i += CONTEOS_A_LA_VEZ) {
    await Promise.all(
      enPie
        .slice(i, i + CONTEOS_A_LA_VEZ)
        .flatMap((f) => [
          anotar("sesiones", f.id, porSello("trainingpeaks_activities", f.id)),
          anotar("planificadas", f.id, porSello("corpus_sesiones", f.id)),
          anotar("potencias", f.id, potenciasDe(f.id)),
          anotar("recorridos", f.id, recorridosDe(f.id)),
        ]),
    );
  }

  return {
    estado: "ok",
    importaciones: filas.map((f) => {
      let siguen: LoQueSigue | null = null;
      if (f.deshecha_at) {
        const a = sigueDe(f.atletas_creados ?? [], atletas);
        const g = sigueDe(f.grupos_creados ?? [], grupos);
        if (!a.ok) siguen = { estado: "no_comprobado", error: a.error };
        else if (!g.ok) siguen = { estado: "no_comprobado", error: g.error };
        else siguen = { estado: "ok", atletas: a.siguen, grupos: g.siguen };
      }
      return {
        id: f.id,
        creadaEn: f.created_at,
        atletasCreados: (f.atletas_creados ?? []).length,
        gruposCreados: (f.grupos_creados ?? []).length,
        deshechaEn: f.deshecha_at,
        resumen: leerResumen(f.resumen),
        siguen,
        sesiones: cuentas.sesiones.get(f.id) ?? null,
        planificadas: cuentas.planificadas.get(f.id) ?? null,
        potencias: cuentas.potencias.get(f.id) ?? null,
        recorridos: cuentas.recorridos.get(f.id) ?? null,
      };
    }),
  };
}
