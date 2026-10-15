/**
 * GENERAR EL RESUMEN DE UNA TEMPORADA — el núcleo con cliente que hay detrás
 * de `POST /api/corpus/resumen-temporada` (y de la llamada del A/B,
 * `scripts/eval/resumen-temporada-ab.ts`, que usa `resumirTemporada` sin base).
 *
 * El recorrido, y por qué en este orden:
 *   1. Lee la temporada y lo planificado (`sesionesDeTemporada`, RLS: solo las
 *      del entrenador). Con menos de `DIAS_MINIMOS_PARA_RESUMIR` días
 *      planificados (`minimo-para-resumir.ts`) no se llama al modelo: la
 *      pantalla ya no lo ofrece, y aquí se niega igual (409) por si se llama a
 *      la ruta a mano.
 *   2. Lee el roster del entrenador para borrar sus nombres ANTES de enviar
 *      (§3.6.1, `lib/corpus/nombres-del-roster.ts`). Si el roster no se puede
 *      leer, NO se envía nada: sin la lista no hay garantía de que un nombre
 *      no viaje.
 *   3. UNA llamada (`resumirTemporada`): gpt-5 con las guardas de
 *      `RESUMEN_GUARDAS` (tope de salida, sin reintento) y la salida vacía
 *      tras sanear tratada como FALLO.
 *   4. El uso a `ai_usage` SIEMPRE, también si falló (`usoDeLlamadaFallida`):
 *      el gasto que no se ve es el que más duele.
 *   5. Lo guarda: `estado = 'generado'` con su resumen, modelo, coste y fecha,
 *      y el veredicto de vuelta a `pendiente` (`VEREDICTO_PENDIENTE`: el
 *      veredicto es sobre el resumen que él leyó, no sobre el siguiente —
 *      propuesta §3.2, regla 3).
 *   6. La regla del importador (`temporadas-core.ts`): una temporada generada
 *      que recibe sesiones nuevas vuelve a pendiente, y lo decide comparando
 *      `created_at` con `generado_at`. Por eso `generado_at` es el momento en
 *      que se LEYERON las sesiones (no el de guardar), y tras guardar se
 *      aplica esa misma regla: lo que entró mientras el modelo escribía (otra
 *      pestaña importando) deja la temporada en pendiente y se dice (409).
 *
 * UN FALLO NO BORRA LO QUE YA HABÍA. Si la temporada no tenía resumen, queda
 * `estado = 'error'` con su mensaje y el coste del intento (regla 2). Si ya
 * tenía uno —quizá con su veredicto—, un intento fallido de regenerar NO lo
 * toca: perder un resumen bueno y su veredicto por un fallo pasajero sería
 * peor que no haber regenerado. El coste del intento queda en `ai_usage` y el
 * entrenador ve el fallo en ese momento. El `update` del fallo lleva el filtro
 * `estado <> 'generado'`: si mientras tanto otra pestaña lo generó, no se pisa.
 *
 * Nada salta RLS ni usa service_role.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { modelFor, type ModelId } from "@/lib/ai/model-config";
import { MODEL_KEY_FOR_TASK, computeCost, type ModelKey } from "@/lib/ai/pricing";
import {
  generateObjectGuarded,
  usoDeLlamadaFallida,
  type UsoDeLlamada,
} from "@/lib/ai/generate-object-guarded";
import { normalizeUsage, recordAiUsage } from "@/lib/ai/usage-recorder";
import {
  RESUMEN_GUARDAS,
  construirPromptDeTemporada,
  numeroDeAfirmaciones,
  resumenLlmSchema,
  sanearResumen,
  type EntradaDelResumen,
  type ResumenTemporada,
} from "@/lib/ai/resumen-temporada-historica";
import { registrarError } from "@/lib/errores-registro";
import { DIAS_MINIMOS_PARA_RESUMIR, sePuedeResumir } from "@/lib/corpus/minimo-para-resumir";
import { leerPalabrasDelRoster } from "@/lib/corpus/nombres-del-roster";
import { sesionesDeTemporada } from "@/lib/corpus/sesiones";
import { VEREDICTO_PENDIENTE, caducarSiHaySesionesPosteriores } from "@/lib/corpus/temporadas-core";

const TAREA = "season_history_summary" as const;

/** Lo que cambia en un test o en el A/B. Por defecto, lo de verdad. */
export interface DependenciasDelResumen {
  generar?: typeof generateObjectGuarded;
  registrarUso?: typeof recordAiUsage;
  ahora?: () => Date;
}

export type ResultadoDeLlamada =
  | { ok: true; resumen: ResumenTemporada; usage: UsoDeLlamada; modelo: ModelKey }
  | { ok: false; error: unknown; usage: UsoDeLlamada | undefined; modelo: ModelKey };

/** La clave de precio del modelo: el de la tarea, o el forzado (A/B) con el mismo proveedor. */
function claveDelModelo(override?: ModelId): ModelKey {
  const deLaTarea = MODEL_KEY_FOR_TASK[TAREA];
  if (!override) return deLaTarea;
  return `${deLaTarea.split("/")[0]}/${override}` as ModelKey;
}

/**
 * UNA llamada al modelo para UNA temporada: prompt → modelo → saneado. Sin
 * base. Nunca lanza: un fallo vuelve con su `usage` (si el proveedor lo dio)
 * para que el llamante registre el coste igual.
 */
export async function resumirTemporada(
  entrada: EntradaDelResumen,
  opts: { modelo?: ModelId; esfuerzo?: "low" | "medium" | "high" } = {},
  deps: Pick<DependenciasDelResumen, "generar"> = {},
): Promise<ResultadoDeLlamada> {
  const generar = deps.generar ?? generateObjectGuarded;
  const modelo = claveDelModelo(opts.modelo);
  const { system, prompt } = construirPromptDeTemporada(entrada);
  try {
    const { object, usage } = await generar(
      {
        model: modelFor(TAREA, opts.modelo ? { override: opts.modelo } : undefined),
        schema: resumenLlmSchema,
        schemaName: "resumen_de_temporada",
        system,
        prompt,
      },
      {
        ...RESUMEN_GUARDAS,
        ...(opts.esfuerzo ? { reasoningEffort: opts.esfuerzo } : {}),
        // Vacío TRAS SANEAR: un resumen sin un solo bloque citado es un fallo
        // (con su coste), no un éxito que guardar.
        esVacia: (o) => sanearResumen(o, entrada).vacio,
      },
    );
    return { ok: true, resumen: sanearResumen(object, entrada).resumen, usage, modelo };
  } catch (error) {
    return { ok: false, error, usage: usoDeLlamadaFallida(error), modelo };
  }
}

/** El coste en dólares de un uso; `null` si no se sabe (no es lo mismo que 0). */
export function costeDeUso(usage: UsoDeLlamada | undefined, modelo: ModelKey): number | null {
  if (!usage) return null;
  const n = normalizeUsage(usage);
  const coste = computeCost(modelo, n.promptTokens, n.completionTokens, n.cachedInputTokens);
  // `coste_usd` es numeric(10,6), como `ai_usage.cost_usd`.
  return Math.round(coste * 1e6) / 1e6;
}

export type CodigoDeFallo = "no_existe" | "pocos_dias" | "lectura" | "roster" | "ia" | "guardar" | "caducada";

export type ResultadoDelResumen =
  | { ok: true; resumen: ResumenTemporada; costeUsd: number | null; modelo: ModelKey }
  | { ok: false; status: number; codigo: CodigoDeFallo; mensaje: string; costeUsd: number | null };

type Cliente = SupabaseClient<Database>;

/** Genera (o regenera) el resumen de una temporada y lo guarda. Ver la cabecera. */
export async function generarResumenDeTemporada(
  supabase: Cliente,
  { temporadaId, coachId }: { temporadaId: string; coachId: string },
  deps: DependenciasDelResumen = {},
): Promise<ResultadoDelResumen> {
  const registrarUso = deps.registrarUso ?? recordAiUsage;
  const ahora = deps.ahora ?? (() => new Date());
  const contexto = { temporada_id: temporadaId };

  // 1. La temporada y lo planificado. `leidoAt` es el `generado_at` (cabecera, paso 6).
  const leidoAt = ahora().toISOString();
  const lectura = await sesionesDeTemporada(supabase, temporadaId);
  if (!lectura.ok) {
    if (lectura.motivo === "no_existe") {
      return { ok: false, status: 404, codigo: "no_existe", mensaje: "No encuentro esa temporada entre las tuyas.", costeUsd: null };
    }
    const { mensaje } = registrarError("corpus.resumen_temporada.leer", lectura.error, {
      userId: coachId,
      queIntentaba: "No he podido leer la temporada para resumirla",
      contexto,
    });
    return { ok: false, status: 500, codigo: "lectura", mensaje, costeUsd: null };
  }
  const { temporada, sesiones } = lectura;
  if (!sePuedeResumir(sesiones.length)) {
    return {
      ok: false,
      status: 409,
      codigo: "pocos_dias",
      mensaje:
        sesiones.length === 0
          ? "Esta temporada no tiene nada planificado que resumir."
          : `Esta temporada tiene ${sesiones.length} días planificados: para resumirla hacen falta al menos ${DIAS_MINIMOS_PARA_RESUMIR}.`,
      costeUsd: null,
    };
  }

  // 2. El roster: sus nombres se borran ANTES de enviar. Sin roster, no se envía.
  const roster = await leerPalabrasDelRoster(supabase, coachId);
  if (!roster.ok) {
    const { mensaje } = registrarError("corpus.resumen_temporada.roster", roster.error, {
      userId: coachId,
      queIntentaba: "No he podido leer tus atletas para quitar sus nombres antes de resumir",
      contexto,
    });
    return { ok: false, status: 500, codigo: "roster", mensaje, costeUsd: null };
  }

  const entrada: EntradaDelResumen = {
    temporada: { desde: temporada.desde, hasta: temporada.hasta },
    sesiones,
    palabrasDelRoster: roster.palabras,
  };

  // 3. La llamada.
  const inicio = Date.now();
  const r = await resumirTemporada(entrada, {}, deps);
  const costeUsd = costeDeUso(r.usage, r.modelo);

  // 4. El uso, SIEMPRE: también el de un fallo.
  await registrarUso({
    task: TAREA,
    usage: r.usage ?? null,
    model: r.modelo,
    supabase,
    userId: coachId,
    durationMs: Date.now() - inicio,
    metadata: {
      ...contexto,
      sesiones: sesiones.length,
      resultado: r.ok ? "ok" : "fallo",
      ...(r.ok
        ? { afirmaciones: numeroDeAfirmaciones(r.resumen), descartes: r.resumen.descartes }
        : { uso_desconocido: r.usage == null }),
    },
  });

  if (!r.ok) {
    const { mensaje } = registrarError("corpus.resumen_temporada", r.error, {
      userId: coachId,
      queIntentaba: "No he podido resumir esta temporada",
      contexto: { ...contexto, coste_usd: costeUsd },
    });
    // Un resumen que ya estaba no se pierde por un intento fallido (cabecera).
    if (temporada.estado !== "generado") {
      const { error } = await supabase
        .from("corpus_temporadas")
        .update({ estado: "error", error_mensaje: mensaje, coste_usd: costeUsd, modelo: r.modelo })
        .eq("id", temporadaId)
        .neq("estado", "generado");
      if (error) {
        registrarError("corpus.resumen_temporada.guardar_fallo", error, { userId: coachId, contexto });
      }
    }
    return { ok: false, status: 502, codigo: "ia", mensaje, costeUsd };
  }

  // 5. Guardarlo, con el veredicto de vuelta a pendiente.
  const { data, error } = await supabase
    .from("corpus_temporadas")
    .update({
      estado: "generado",
      resumen: r.resumen as unknown as Json,
      modelo: r.modelo,
      generado_at: leidoAt,
      coste_usd: costeUsd,
      error_mensaje: null,
      ...VEREDICTO_PENDIENTE,
    })
    .eq("id", temporadaId)
    .select("id");
  if (error || !data || data.length === 0) {
    const { mensaje } = registrarError(
      "corpus.resumen_temporada.guardar",
      error ?? new Error("La temporada no se actualizó (0 filas)."),
      { userId: coachId, queIntentaba: "No he podido guardar el resumen", contexto },
    );
    return { ok: false, status: 500, codigo: "guardar", mensaje, costeUsd };
  }

  // 6. Lo que entró mientras el modelo escribía lo deja viejo nada más nacer.
  const caduca = await caducarSiHaySesionesPosteriores(supabase, temporada.perfil_id, {
    id: temporadaId,
    desde: temporada.desde,
    hasta: temporada.hasta,
    generado_at: leidoAt,
  });
  if (!caduca.ok) {
    // El resumen está guardado; solo no se ha podido comprobar si sigue al día.
    registrarError("corpus.resumen_temporada.comprobar_al_dia", caduca.error, { userId: coachId, contexto });
  } else if (caduca.caducada) {
    return {
      ok: false,
      status: 409,
      codigo: "caducada",
      mensaje: "Mientras se resumía entraron días planificados nuevos en esta temporada: vuelve a generar el resumen.",
      costeUsd,
    };
  }

  return { ok: true, resumen: r.resumen, costeUsd, modelo: r.modelo };
}
