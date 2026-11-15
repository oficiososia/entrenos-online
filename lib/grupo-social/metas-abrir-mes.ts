/**
 * ABRIR EL MES de las metas del grupo desde el cron diario (`/api/cron/grupo`).
 * Abrir = congelar la foto del mes (referencias por atleta, factor, tope y
 * récord previo; `private.grupo_metas_abrir`). Desde la migración
 * `20261115100000_metas_rendimiento.sql` las LECTURAS (Nexo y el entrenador:
 * `grupo_metas_mes`, `grupo_metas_detalle`) ya no abren: solo leen, y si el
 * mes aún no está abierto calculan la foto de ahora sin escribir. Lo abre
 * `grupo_metas_abrir_mes(secreto)` (idempotente: el día 1 abre el mes de cada
 * grupo; el resto de días no hace nada).
 *
 * Quién lo llama: `app/api/cron/grupo/route.ts`, antes de la pasada de
 * insignias. Nunca lanza: un fallo (o la migración sin pegar) se registra y el
 * cron sigue.
 */
import { RPC_GRUPO } from "@/lib/grupo-social/contrato";
import type { CronRpcLike } from "@/lib/grupo-social/cron-insignias";

export type AperturaDelMes = { ok: true; abiertos: number } | { ok: false; mensaje: string };

export async function abrirMetasDelMes(supabase: CronRpcLike, secreto: string): Promise<AperturaDelMes> {
  try {
    const { data, error } = await supabase.rpc(RPC_GRUPO.metasAbrirMes, { p_secreto: secreto });
    if (error) {
      console.error("[cron.grupo] metas: abrir el mes", error.message);
      return { ok: false, mensaje: error.message ?? "error desconocido" };
    }
    const n = typeof data === "number" ? data : Number(data);
    return { ok: true, abiertos: Number.isFinite(n) ? n : 0 };
  } catch (e) {
    console.error("[cron.grupo] metas: abrir el mes", e);
    return { ok: false, mensaje: String(e) };
  }
}
