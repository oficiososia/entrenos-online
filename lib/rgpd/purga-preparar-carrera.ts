/**
 * Los plazos de «PREPARAR CARRERA» en la pasada diaria del cron RGPD
 * (`app/api/cron/rgpd/route.ts`, después del chat del grupo).
 *
 * Llama a `preparar_carrera_purgar(secreto, cortes)` (migración
 * 20261127110000, la que pega el dueño) con las fechas de
 * `limitesDePrepararCarrera` (`plazos.ts`): peticiones públicas sin confirmar
 * (72 h), peticiones e informes pasados 30 días de la carrera o 12 meses desde
 * que se pidieron, la lista comercial a los 12 meses, los contadores del
 * límite de peticiones y el registro de envíos a los 3 años. La prueba de las
 * casillas queda BLOQUEADA y la quita `consentimientos_purgar` a los 3 años.
 *
 * Sin la migración aplicada la función no existe: se registra «sin activar» y
 * la pasada RGPD sigue siendo buena.
 */
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { RPC_PREPARAR } from "@/lib/preparacion-carrera/modelo";
import { limitesDePrepararCarrera } from "@/lib/rgpd/plazos";

export interface ClienteDeLaPurgaDePrepararCarrera {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type ResultadoDeLaPurgaDePrepararCarrera =
  | {
      ok: true;
      sinConfirmar: number;
      peticiones: number;
      informesAtletas: number;
      comerciales: number;
      contadores: number;
      envios: number;
    }
  | { ok: false; sinActivar: boolean };

export async function pasadaDePrepararCarrera({
  cliente,
  secreto,
  ahora,
}: {
  cliente: ClienteDeLaPurgaDePrepararCarrera;
  secreto: string;
  ahora: Date;
}): Promise<ResultadoDeLaPurgaDePrepararCarrera> {
  const c = limitesDePrepararCarrera(ahora);
  const { data, error } = await cliente.rpc(RPC_PREPARAR.purgar, {
    p_secret: secreto,
    p_sin_confirmar_antes_de: c.sinConfirmarAntesDe.toISOString(),
    p_carrera_antes_de: c.carreraAntesDe,
    p_pedida_antes_de: c.pedidaAntesDe.toISOString(),
    p_comercial_antes_de: c.comercialAntesDe.toISOString(),
    p_contadores_antes_de: c.contadoresAntesDe.toISOString(),
    p_envios_antes_de: c.enviosAntesDe.toISOString(),
  });
  if (error || !data || typeof data !== "object") {
    if (!esSinActivar(error)) console.error("[rgpd.purga.preparar-carrera]", error?.code, error?.message);
    return { ok: false, sinActivar: esSinActivar(error) };
  }
  const d = data as Record<string, unknown>;
  return {
    ok: true,
    sinConfirmar: Number(d.sin_confirmar) || 0,
    peticiones: Number(d.peticiones) || 0,
    informesAtletas: Number(d.informes_atletas) || 0,
    comerciales: Number(d.comerciales) || 0,
    contadores: Number(d.contadores) || 0,
    envios: Number(d.envios) || 0,
  };
}
