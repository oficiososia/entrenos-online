/**
 * CUOTA DE IA PERSISTENTE POR ENTRENADOR (auditoría de seguridad 13-dic-2026, M1).
 *
 * `lib/rate-limit.ts` es un Map en memoria: cada instancia de Vercel lleva su
 * cuenta y un arranque en frío la pone a cero. Esto lee lo GASTADO de verdad,
 * `ai_usage` (el único registro del gasto, `lib/ai/usage-recorder.ts`), en una
 * ventana deslizante, y corta cuando se pasa del tope en dinero o en llamadas.
 *
 * Los topes son PARÁMETROS (`PARAMETROS_CUOTA_IA`), con su valor por defecto y
 * sobreescribibles por entorno sin tocar código:
 *   - `AI_CUOTA_USD_VENTANA` (dólares por ventana),
 *   - `AI_CUOTA_LLAMADAS_VENTANA` (filas de `ai_usage` por ventana),
 *   - `AI_CUOTA_VENTANA_HORAS`.
 * Por qué esos valores: todo el gasto de IA de la vida del proyecto eran 8,58 $
 * (13-dic); 5 $ en un día es muchísimo más de lo que gasta un entrenador y corta
 * un abuso antes de que duela.
 *
 * Si la lectura FALLA, deja pasar (y lo deja escrito en el registro): la cuota
 * es un freno al abuso de un entrenador ya autenticado, no la puerta; tumbar el
 * copiloto por un timeout de la base sería peor. Lo dice la cabecera para que
 * nadie lo cambie sin decidirlo.
 *
 * La miran SIEMPRE las rutas de IA (`app/api/chat`, `app/api/ai/*`,
 * `app/api/voice/transcribe`) y «Pide un entreno» (`pedido-actions.ts`). El
 * resto de entradas que llegan al modelo pasan por `errorSiCuotaAgotada`, que
 * solo la mira con la bandera `AI_CUOTA_TODAS` encendida (ver
 * `cuotaEnTodasLasEntradas`); el relleno de la foto (PATH B), por CADA
 * generación (`lib/periodization/generate-on-miss-production.ts`), y el
 * informe de carrera, en `generarVersion` (`motor/servidor.ts`).
 * `lib/ai/cuota-entradas.test.ts` vigila que ninguna entrada se quede fuera.
 */
import "server-only";

import { NextResponse } from "next/server";

import { logEvent } from "@/lib/logger";
import { cuotaEnTodasLasEntradas, decidirCuota, parametrosDeCuota, type DecisionDeCuota } from "@/lib/ai/cuota-decision";

export { cuotaEnTodasLasEntradas, decidirCuota, parametrosDeCuota, PARAMETROS_CUOTA_IA } from "@/lib/ai/cuota-decision";
export type { DecisionDeCuota, ParametrosCuotaIA } from "@/lib/ai/cuota-decision";

/** Lo mínimo del cliente de Supabase que hace falta (y que se puede simular). */
interface ClienteParaCuota {
  from: (tabla: "ai_usage") => {
    select: (
      cols: string,
      opts: { count: "exact" },
    ) => {
      eq: (
        col: string,
        val: string,
      ) => {
        gte: (
          col: string,
          val: string,
        ) => {
          limit: (n: number) => PromiseLike<{
            data: Array<{ cost_usd: number | string | null }> | null;
            count: number | null;
            error: { message?: string; code?: string } | null;
          }>;
        };
      };
    };
  };
}

/** Lo gastado por `userId` en la ventana y si puede seguir. */
export async function comprobarCuotaIA(
  supabase: unknown,
  userId: string,
  ahora: Date = new Date(),
): Promise<DecisionDeCuota> {
  const params = parametrosDeCuota();
  const desde = new Date(ahora.getTime() - params.ventanaHoras * 3_600_000).toISOString();
  try {
    const { data, count, error } = await (supabase as ClienteParaCuota)
      .from("ai_usage")
      .select("cost_usd", { count: "exact" })
      .eq("user_id", userId)
      .gte("created_at", desde)
      // PostgREST corta en 1.000 filas: el `count` exacto cubre las llamadas;
      // si hay más de 1.000, ya se ha pasado del tope de llamadas de todos modos.
      .limit(1000);
    if (error) {
      logEvent({ event: "ai_cuota.no_leida", level: "warn", status: "error", user_id: userId, code: error.code ?? null });
      return { ok: true, gastadoUsd: 0, llamadas: 0, motivo: null, params };
    }
    return decidirCuota(data ?? [], count, params);
  } catch (err) {
    logEvent({
      event: "ai_cuota.no_leida",
      level: "warn",
      status: "error",
      user_id: userId,
      mensaje: err instanceof Error ? err.message : String(err),
    });
    return { ok: true, gastadoUsd: 0, llamadas: 0, motivo: null, params };
  }
}

function registrarCuotaAgotada(userId: string, d: DecisionDeCuota): void {
  logEvent({
    event: "ai_cuota.agotada",
    level: "warn",
    status: "rate_limited",
    user_id: userId,
    motivo: d.motivo,
    gastado_usd: Number(d.gastadoUsd.toFixed(4)),
    llamadas: d.llamadas,
  });
}

/**
 * Para las rutas: `null` si puede seguir; si no, la respuesta 429 lista. Deja
 * la línea `ai_cuota.agotada` en el registro.
 */
export async function respuestaSiCuotaAgotada(supabase: unknown, userId: string): Promise<NextResponse<{ error: string }> | null> {
  const d = await comprobarCuotaIA(supabase, userId);
  if (d.ok) return null;
  registrarCuotaAgotada(userId, d);
  return NextResponse.json(
    { error: mensajeDeCuotaAgotada(d) },
    { status: 429, headers: { "Retry-After": String(d.params.ventanaHoras * 3600) } },
  );
}

/**
 * Para las entradas que NO tenían cuota antes de la ronda 2 (R2-M2): `null` si
 * puede seguir; si no, el texto del error para devolverlo con la forma de cada
 * acción (`{ ok: false, error }`). Deja la línea `ai_cuota.agotada`.
 *
 * Con la bandera `AI_CUOTA_TODAS` APAGADA (por defecto) devuelve `null` sin
 * leer la base: esas entradas se comportan como antes (decisión del dueño).
 */
export async function errorSiCuotaAgotada(
  supabase: unknown,
  userId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  if (!cuotaEnTodasLasEntradas(env)) return null;
  const d = await comprobarCuotaIA(supabase, userId);
  if (d.ok) return null;
  registrarCuotaAgotada(userId, d);
  return mensajeDeCuotaAgotada(d);
}

export function mensajeDeCuotaAgotada(d: Pick<DecisionDeCuota, "params">): string {
  return `Has llegado al tope de uso de la IA de las últimas ${d.params.ventanaHoras} horas. Vuelve a intentarlo más tarde.`;
}
