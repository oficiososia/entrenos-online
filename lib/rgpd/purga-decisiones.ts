/**
 * El plazo de LAS DECISIONES DEL ENTRENADOR (`decisiones_del_entrenador`,
 * retroalimentación fase 1) en la pasada diaria del cron RGPD
 * (`app/api/cron/rgpd/route.ts`, después del chat de la carrera).
 *
 * Llama a `decisiones_purgar(secreto, antes_de, mostradas_antes_de)`
 * (supabase/migrations/PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql) con
 * los cortes de `limitesDeLasDecisiones` (`plazos.ts`: 24 meses, D2; lo nunca
 * decidido, 30 días). La función además quita `entrada.salud` de quien ya no
 * tiene `ia_salud` vigente.
 *
 * Sin la migración aplicada la función no existe: se registra «sin activar» y
 * la pasada RGPD sigue siendo buena.
 */
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { limitesDeLasDecisiones } from "@/lib/rgpd/plazos";

/** La RPC (secreto `rgpd_purga`). */
export const RPC_PURGAR_DECISIONES = "decisiones_purgar";

export interface ClienteDeLaPurgaDeDecisiones {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ResultadoDeLaPurgaDeDecisiones =
  | { ok: true; viejas: number; mostradas: number; saludQuitada: number }
  | { ok: false; sinActivar: boolean };

export async function pasadaDeLasDecisiones({
  cliente,
  secreto,
  ahora,
}: {
  cliente: ClienteDeLaPurgaDeDecisiones;
  secreto: string;
  ahora: Date;
}): Promise<ResultadoDeLaPurgaDeDecisiones> {
  const l = limitesDeLasDecisiones(ahora);
  const { data, error } = await cliente.rpc(RPC_PURGAR_DECISIONES, {
    p_secret: secreto,
    p_antes_de: l.antesDe.toISOString(),
    p_mostradas_antes_de: l.mostradasAntesDe.toISOString(),
  });
  if (error || !data || typeof data !== "object") {
    if (!esSinActivar(error)) console.error("[rgpd.purga.decisiones]", error?.code, error?.message);
    return { ok: false, sinActivar: esSinActivar(error) };
  }
  const d = data as Record<string, unknown>;
  return { ok: true, viejas: Number(d.viejas) || 0, mostradas: Number(d.mostradas) || 0, saludQuitada: Number(d.salud_quitada) || 0 };
}
