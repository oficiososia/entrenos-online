/**
 * La DECISIÓN de la cuota de IA (auditoría 13-dic-2026, M1), pura: dadas las
 * filas de `ai_usage` de la ventana y los parámetros, ¿puede seguir? La lectura
 * de la base y la respuesta 429 viven en `lib/ai/cuota.ts`.
 *
 * Los topes son parámetros con valor por defecto, sobreescribibles por entorno
 * (`AI_CUOTA_USD_VENTANA`, `AI_CUOTA_LLAMADAS_VENTANA`, `AI_CUOTA_VENTANA_HORAS`).
 */

export interface ParametrosCuotaIA {
  /** Ventana deslizante, en horas. */
  ventanaHoras: number;
  /** Tope de gasto en dólares dentro de la ventana. */
  maxUsd: number;
  /** Tope de llamadas al modelo (filas de `ai_usage`) dentro de la ventana. */
  maxLlamadas: number;
}

/** Valores por defecto. Ver la cabecera de `lib/ai/cuota.ts` para el porqué. */
export const PARAMETROS_CUOTA_IA: Readonly<ParametrosCuotaIA> = Object.freeze({
  ventanaHoras: 24,
  maxUsd: 5,
  maxLlamadas: 400,
});

function positivo(valor: string | undefined, porDefecto: number): number {
  if (valor == null || valor.trim() === "") return porDefecto;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
}

/** Los parámetros vigentes: los del entorno si son válidos; si no, los de por defecto. */
export function parametrosDeCuota(env: Record<string, string | undefined> = process.env): ParametrosCuotaIA {
  return {
    ventanaHoras: positivo(env.AI_CUOTA_VENTANA_HORAS, PARAMETROS_CUOTA_IA.ventanaHoras),
    maxUsd: positivo(env.AI_CUOTA_USD_VENTANA, PARAMETROS_CUOTA_IA.maxUsd),
    maxLlamadas: positivo(env.AI_CUOTA_LLAMADAS_VENTANA, PARAMETROS_CUOTA_IA.maxLlamadas),
  };
}

/**
 * BANDERA `AI_CUOTA_TODAS` (auditoría ronda 2, R2-M2; decisión del dueño
 * 14-dic: el cambio de comportamiento lo decide él). Las entradas de IA que
 * NO tenían cuota antes de la ronda 2 (las de `errorSiCuotaAgotada` y el
 * relleno de la foto) solo la miran con `AI_CUOTA_TODAS=1` (o true/on/si).
 * Apagada (por defecto) se comportan como antes. Las que ya la tenían
 * (`api/chat`, `api/ai/*`, `api/voice/transcribe`, «Pide un entreno») la miran
 * siempre: no dependen de esta bandera.
 */
export function cuotaEnTodasLasEntradas(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env.AI_CUOTA_TODAS ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "si" || v === "sí";
}

export interface DecisionDeCuota {
  ok: boolean;
  gastadoUsd: number;
  llamadas: number;
  motivo: "dinero" | "llamadas" | null;
  params: ParametrosCuotaIA;
}

export function decidirCuota(
  filas: ReadonlyArray<{ cost_usd: number | string | null }>,
  /** El `count` exacto de PostgREST; si falta, el número de filas. */
  count: number | null | undefined,
  params: ParametrosCuotaIA = PARAMETROS_CUOTA_IA,
): DecisionDeCuota {
  const gastadoUsd = filas.reduce((s, f) => {
    const c = Number(f.cost_usd ?? 0);
    return s + (Number.isFinite(c) && c > 0 ? c : 0);
  }, 0);
  const llamadas = Math.max(count ?? 0, filas.length);
  const motivo = gastadoUsd >= params.maxUsd ? "dinero" : llamadas >= params.maxLlamadas ? "llamadas" : null;
  return { ok: motivo === null, gastadoUsd, llamadas, motivo, params };
}
