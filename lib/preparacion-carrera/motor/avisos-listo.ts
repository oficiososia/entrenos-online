/**
 * (55) EL BARRIDO «VENCIDAS»: entrega lo programado que ya está en hora (la
 * regla perezosa vive en la base: `private.informe_auto_vencer`) y manda los
 * avisos «ya está listo» por correo de los planes que YA están en su enlace,
 * sea quien sea quien los entregó (el sistema a su hora o el entrenador a
 * mano). Cada aviso se DESCIFRA aquí (`aviso-listo.ts`), se manda una vez
 * (`correoDeAvisoListo`) y se BORRA (`informe_aviso_listo_hecho`); al tercer
 * fallo, se borra igual (5.1.e).
 *
 * Lo llaman la ruta firmada `app/api/preparar-carrera/vencidas` (pg_cron +
 * pg_net, cada 5 minutos, cuando el dueño active el correo), el cron diario de
 * la D-7 (red de seguridad) y la ruta `al-recibir` tras entregar sin retraso.
 * SIN sesión: solo las RPC con el secreto `preparar_carrera`. Sin proveedor
 * de correo (`enviador.real` false), entrega lo vencido y NO toca los avisos.
 * Nunca lanza ni registra nada de nadie (G-01): solo cuentas.
 */
import "server-only";

import { descifrarAvisoListo } from "../aviso-listo";
import { correoDeAvisoListo, enviadorDelEntorno, type EnviadorDeCorreo } from "../correo";
import type { ClienteDelServidor } from "./servidor";

export const RPC_VENCIDAS = {
  vencidas: "informe_auto_vencidas",
  hecho: "informe_aviso_listo_hecho",
} as const;

export interface DependenciasDelBarrido {
  enviador: EnviadorDeCorreo;
  /** La política de Nexo (el pie del correo). */
  privacidadUrl: string;
}

export interface Barrido {
  /** null = la base aún sin la 55 (o falló la llamada). */
  entregadas: number | null;
  enviados: number;
  fallidos: number;
}

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

export function dependenciasDelBarrido(base: string): DependenciasDelBarrido {
  return { enviador: enviadorDelEntorno(), privacidadUrl: `${base.replace(/\/+$/, "")}/privacidad#preparar-carrera` };
}

export async function barrerYAvisar(cliente: Pick<ClienteDelServidor, "rpc">, secreto: string, dep: DependenciasDelBarrido): Promise<Barrido> {
  const fuera: Barrido = { entregadas: null, enviados: 0, fallidos: 0 };
  try {
    // Sin proveedor, solo lo vencido: los avisos no se toman (no se gastan intentos).
    const { data, error } = await cliente.rpc(RPC_VENCIDAS.vencidas, { p_secreto: secreto, p_limite: dep.enviador.real ? 50 : 200 });
    if (error) {
      if (error.code !== "PGRST202" && error.code !== "42883") console.error("[preparar-carrera.vencidas]", error.code ?? "");
      return fuera;
    }
    const r = objeto(data);
    const salida: Barrido = { entregadas: typeof r?.entregadas === "number" ? r.entregadas : 0, enviados: 0, fallidos: 0 };
    if (!dep.enviador.real) return salida;
    const avisos = Array.isArray(r?.avisos) ? r.avisos : [];
    for (const x of avisos) {
      const a = objeto(x);
      const peticion = texto(a?.peticion_id);
      if (!peticion) continue;
      const claro = descifrarAvisoListo(secreto, texto(a?.cifrado));
      let enviado = false;
      if (claro) {
        const correo = correoDeAvisoListo({ para: claro.email, carrera: texto(a?.carrera), entrenador: texto(a?.entrenador), enlace: claro.enlace, privacidadUrl: dep.privacidadUrl });
        enviado = (await dep.enviador.enviar(correo)).enviado;
      }
      // Lo que no se puede descifrar no se podrá nunca: se borra como si se hubiera mandado.
      await cliente.rpc(RPC_VENCIDAS.hecho, { p_secreto: secreto, p_peticion_id: peticion, p_enviado: enviado || !claro });
      if (enviado) salida.enviados++;
      else salida.fallidos++;
    }
    console.info(JSON.stringify({ event: "preparar_carrera.vencidas", ...salida }));
    return salida;
  } catch (e) {
    console.error("[preparar-carrera.vencidas]", e instanceof Error ? e.name : "error");
    return fuera;
  }
}
