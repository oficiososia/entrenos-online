/**
 * Las LECTURAS de las metas mensuales para la pestaña «Comunidad» del grupo
 * (app del entrenador): las metas del mes con sus cifras de grupo
 * (`grupo_metas_mes` con `p_group_id`) y el detalle por atleta que solo él ve
 * (`grupo_metas_detalle`: referencia congelada, lo real y lo contado con tope,
 * si está excluido). Fail-soft como el resto de `comunidad-queries.ts`:
 * `pendiente` si la migración `20261108130000_metas_mensuales_grupo` no está
 * aplicada, `error` con mensaje legible; un fallo nunca se pinta como «sin metas».
 *
 * Las llama `app/(app)/athletes/grupos/[id]/page.tsx` y las actions de
 * `app/(app)/athletes/grupos/metas-mes-actions.ts`. Lo puro, en `metas-mes.ts`.
 */

import { esSinActivar, type ComunidadSupabase, type Seccion } from "@/lib/grupo-social/comunidad-queries";
import { esClaveMeta, filasDeMetas, type ClaveMeta, type FilaMetaMes } from "@/lib/grupo-social/metas-mes";

export const MIGRACION_METAS_MES = "20261108130000_metas_mensuales_grupo";

/** Una fila del detalle del entrenador: un atleta en una meta del mes. */
export interface FilaDetalleDeMeta {
  athlete_id: string;
  nombre: string;
  clave: ClaveMeta;
  referencia: number;
  real: number;
  contado: number;
  excluida: boolean;
  comparte: boolean;
}

export interface MetasDelGrupo {
  /** «YYYY-MM». */
  mes: string;
  filas: FilaMetaMes[];
  detalle: FilaDetalleDeMeta[];
}

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function detalleDeMetas(data: unknown): FilaDetalleDeMeta[] {
  if (!Array.isArray(data)) return [];
  const fuera: FilaDetalleDeMeta[] = [];
  for (const x of data as Record<string, unknown>[]) {
    if (!x || !esClaveMeta(x.clave) || typeof x.athlete_id !== "string") continue;
    fuera.push({
      athlete_id: x.athlete_id,
      nombre: typeof x.nombre === "string" ? x.nombre : "",
      clave: x.clave,
      referencia: num(x.referencia),
      real: num(x.lo_real),
      contado: num(x.contado),
      excluida: x.excluida === true,
      comparte: x.comparte === true,
    });
  }
  return fuera;
}

/** Las metas del mes («YYYY-MM»; por defecto el actual) de un grupo, con su detalle por atleta. */
export async function leerMetasDelGrupo(
  supabase: ComunidadSupabase,
  groupId: string,
  mes?: string,
): Promise<Seccion<MetasDelGrupo>> {
  try {
    const args: Record<string, unknown> = { p_group_id: groupId };
    if (mes) args.p_mes = `${mes}-01`;
    // Las dos a la vez: ninguna abre el mes (solo leen; si no está abierto, las
    // dos calculan la misma foto de ahora: migración 20261115100000).
    const [metas, det] = await Promise.all([supabase.rpc("grupo_metas_mes", args), supabase.rpc("grupo_metas_detalle", args)]);
    if (metas.error) {
      if (esSinActivar(metas.error)) return { estado: "pendiente" };
      console.error("[comunidad] metas del mes", metas.error.message);
      return { estado: "error", mensaje: "No se pudieron cargar las metas." };
    }
    const filas = filasDeMetas(metas.data);
    if (det.error) {
      if (esSinActivar(det.error)) return { estado: "pendiente" };
      console.error("[comunidad] detalle de metas", det.error.message);
      return { estado: "error", mensaje: "No se pudo cargar el detalle por atleta." };
    }
    return { estado: "ok", datos: { mes: filas[0]?.mes ?? mes ?? "", filas, detalle: detalleDeMetas(det.data) } };
  } catch (e) {
    console.error("[comunidad] metas del mes", e);
    return { estado: "error", mensaje: "No se pudieron cargar las metas." };
  }
}
