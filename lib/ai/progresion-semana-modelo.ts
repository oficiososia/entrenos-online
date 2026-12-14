/**
 * progresion-semana-modelo.ts — LA LLAMADA al modelo de «Revisar con IA»
 * (Duplicar semana con «Progresar», plan del grupo): manda el prompt del banco
 * (`progresion-semana-prompt.ts`), con tiempo tope, sin reintentos, y apunta
 * el gasto en `ai_usage` (`recordAiUsage`, tarea `week_progression_review`)
 * tanto si contesta como si falla.
 *
 * Un fallo NUNCA se disfraza de «sin cambios» (engram «errores tragados»):
 * devuelve `ok: false` con la causa —«tiempo», «fallo» del proveedor o una
 * respuesta «ilegible»— y una frase llana para la pantalla; quien llama deja
 * la vista previa como la hizo el código.
 *
 * La llamada se INYECTA (`llamar`): los tests nunca tocan un modelo de verdad
 * (orden del entrenador: no se gastan créditos en pruebas).
 *
 * Lo llama `lib/grupos/duplicar-huecos-escritura.ts` (`revisarDuplicadoConIA`).
 */

import { modelFor } from "@/lib/ai/model-config";
import { generateTextGuarded, usoDeLlamadaFallida } from "@/lib/ai/generate-object-guarded";
import { recordAiUsage, type CosteDeLlamada, type RawUsage, type RecordAiUsageInput } from "@/lib/ai/usage-recorder";
import type { SesionDelBanco } from "@/lib/periodization/evaluar-progresion-semana";
import { leerRespuestaDelModelo } from "./progresion-semana-revision";

/**
 * ⚠️ PARÁMETRO — lo que espera el entrenador a la IA antes de quedarse con lo del código (ms).
 * La pide él a propósito y ve los segundos en el botón. 25 s no bastaban: la 1.ª prueba real
 * (2-nov, semana entera de 14 sesiones con razonamiento «low») se cortó por tiempo.
 */
export const TIEMPO_TOPE_DE_LA_REVISION_MS = 90_000;

/**
 * ⚠️ PARÁMETRO — el esfuerzo del modelo: el más corto que admite. En el bucle swim-pro
 * (31-oct) «low» de gpt-5 tardaba 70-80 s por llamada y el mínimo 8-13 s sin bajar la nota
 * del juez; con gpt-5.6-terra era «none». Claude Opus 5.5 (desde el 14-dic) no apaga el
 * pensamiento: su mínimo es «low». Sin medir en Claude.
 */
export const RAZONAMIENTO_DE_LA_REVISION = "low" as const;

/** ⚠️ PARÁMETRO — tope de tokens de salida (la semana entera en JSON ronda 1.500-2.500; el resto, pensamiento, que cuenta dentro). */
export const SALIDA_MAXIMA_DE_LA_REVISION = 8_000;

/** Una llamada al modelo: el prompt → su texto y su uso. */
export type LlamadaDelModelo = (prompt: string, senal: { timeoutMs: number }) => Promise<{ text: string; usage?: RawUsage | null }>;

export type CausaDelFallo = "tiempo" | "fallo" | "ilegible";

export type RespuestaDeLaRevision =
  | { ok: true; sesiones: SesionDelBanco[]; avisos: string[]; coste: CosteDeLlamada | null }
  | { ok: false; causa: CausaDelFallo; error: string; coste: CosteDeLlamada | null };

/** La llamada de producción: el modelo de la tarea, sin sistema (el prompt lo dice todo), sin reintentos. */
const llamarDeVerdad: LlamadaDelModelo = (prompt, { timeoutMs }) =>
  generateTextGuarded(
    { model: modelFor("week_progression_review"), prompt },
    { timeoutMs, maxRetries: 0, effort: RAZONAMIENTO_DE_LA_REVISION, maxOutputTokens: SALIDA_MAXIMA_DE_LA_REVISION },
  );

const MENSAJE: Record<CausaDelFallo, string> = {
  tiempo: "La IA no ha contestado a tiempo; la vista previa sigue como la propuso el código.",
  fallo: "La IA no ha podido revisar la semana; la vista previa sigue como la propuso el código.",
  ilegible: "La IA ha contestado algo que no se puede leer; la vista previa sigue como la propuso el código.",
};

/**
 * Pide la revisión de la semana al modelo y la lee. NUNCA lanza.
 * `registrar` = `recordAiUsage` (inyectable en tests).
 */
export async function pedirRevisionDeLaSemana(
  prompt: string,
  opts: {
    llamar?: LlamadaDelModelo;
    timeoutMs?: number;
    registrar?: (input: RecordAiUsageInput) => Promise<CosteDeLlamada | null>;
    supabase?: RecordAiUsageInput["supabase"];
  } = {},
): Promise<RespuestaDeLaRevision> {
  const timeoutMs = opts.timeoutMs ?? TIEMPO_TOPE_DE_LA_REVISION_MS;
  const llamar = opts.llamar ?? llamarDeVerdad;
  const registrar = opts.registrar ?? recordAiUsage;
  const inicio = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let respuesta: { text: string; usage?: RawUsage | null };
  try {
    // El tope también por fuera: lo cumple cualquier `llamar`, no solo el del SDK.
    respuesta = await Promise.race([
      llamar(prompt, { timeoutMs }),
      new Promise<never>((_, rechazar) => {
        timer = setTimeout(() => rechazar(new RevisionFueraDeTiempo()), timeoutMs);
      }),
    ]);
  } catch (err) {
    const causa: CausaDelFallo = err instanceof RevisionFueraDeTiempo || /timeout|tiempo|abort/i.test(String((err as Error)?.message ?? err)) ? "tiempo" : "fallo";
    console.error("[progresion con IA] la llamada falló", { causa, error: (err as Error)?.message ?? String(err) });
    const coste = await registrarSinLanzar(registrar, {
      task: "week_progression_review",
      usage: usoDeLlamadaFallida(err) ?? null,
      durationMs: Date.now() - inicio,
      metadata: { resultado: causa },
      supabase: opts.supabase,
    });
    return { ok: false, causa, error: MENSAJE[causa], coste };
  } finally {
    clearTimeout(timer);
  }
  const leida = leerRespuestaDelModelo(respuesta.text);
  const coste = await registrarSinLanzar(registrar, {
    task: "week_progression_review",
    usage: respuesta.usage ?? null,
    durationMs: Date.now() - inicio,
    metadata: leida.ok ? { resultado: "ok", sesiones: leida.sesiones.length } : { resultado: "ilegible", errores: leida.errores.slice(0, 5) },
    supabase: opts.supabase,
  });
  if (!leida.ok) {
    console.error("[progresion con IA] respuesta ilegible", leida.errores.slice(0, 5));
    return { ok: false, causa: "ilegible", error: MENSAJE.ilegible, coste };
  }
  return { ok: true, sesiones: leida.sesiones, avisos: leida.avisos, coste };
}

class RevisionFueraDeTiempo extends Error {
  constructor() {
    super("timeout de la revisión con IA");
  }
}

async function registrarSinLanzar(
  registrar: (input: RecordAiUsageInput) => Promise<CosteDeLlamada | null>,
  input: RecordAiUsageInput,
): Promise<CosteDeLlamada | null> {
  try {
    return await registrar(input);
  } catch {
    return null;
  }
}
