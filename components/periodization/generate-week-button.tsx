"use client";

/**
 * generate-week-button.tsx — el CONTRATO de «generar semana con IA»
 * (`requestGenerateWeek` contra /api/ai/generate-week-v2) y el umbral de
 * semana llena. Lo usa la puerta POR BLOQUE (generate-meso-weeks-button.tsx).
 *
 * El botón por semana que vivía aquí (`GenerateWeekButton`) se retiró el
 * 12-oct-2026: la vista de semanas es de REGLAS sobre su biblioteca («poca IA,
 * todo fluido») — el «＋» de cada día abre las sugerencias del sugeridor
 * determinista, y Completar/Rellenar ponen la semana con el motor.
 */

import { mensajeParaElCoach } from "@/lib/errores";

/**
 * Threshold above which "Generar semana" is disabled (week already full).
 * Triathlon athletes can have 2 sessions/day (AM swim + PM bike), so a full
 * week can legitimately have 10-14 sessions. We use 14 as the ceiling so the
 * button stays enabled until the week is truly saturated.
 *
 * Exportado para que el lote (generate-meso-weeks-button.tsx) y sus tests
 * computen "alreadyFull" desde la MISMA fuente en vez de duplicar el número.
 */
export const FULL_WEEK_THRESHOLD = 14;

/** Result of a single POST /api/ai/generate-week-v2 call, normalized so the
 * caller never has to deal with thrown exceptions or raw Response objects. */
/** Un entreno de la semana que la IA no pudo generar, y por qué. */
export interface FalloDeSlot {
  /** Qué sesión era, en palabras del coach: "larga (ciclismo)". */
  sesion: string;
  /** El texto ya traducido por `lib/errores.ts`. Listo para pintar. */
  mensaje: string;
}

export interface GenerateWeekResult {
  ok: boolean;
  /** Number of proposals created. Only meaningful when ok === true. */
  count?: number;
  /** Human-readable Spanish message ready to show in a toast. Only meaningful when ok === false. */
  error?: string;
  /**
   * Los entrenos que NO se generaron, aunque la petición fuera bien. Va
   * SEPARADO de `count` a propósito: el servidor rellenaba el hueco con una
   * sesión inventada y la cuenta salía redonda, así que una semana a medias
   * se veía exactamente igual que una completa.
   */
  fallos?: FalloDeSlot[];
}

/**
 * POSTs to /api/ai/generate-week-v2 for a single microcycle and normalizes
 * both HTTP-error and network-error handling into one result shape that
 * NEVER throws — callers can safely `await` this in a loop without a
 * try/catch, which is exactly what generate-meso-weeks-button.tsx (Fase 4
 * autoría directa, "Generar semanas del mesociclo") needs: a sequential
 * continue-on-error batch over N microcycles must not have one week's
 * exception abort the rest.
 *
 * Lo usa la puerta por bloque (generate-meso-weeks-button.tsx), con el mismo
 * contrato de errores en español que tenía el botón por semana retirado.
 */
export async function requestGenerateWeek(
  microcycleId: string,
): Promise<GenerateWeekResult> {
  try {
    // Rellenado de un microciclo con IA (RAG + selector de workouts). El
    // endpoint devuelve propuestas que pueden incluir `proposed_workout_structure`.
    const res = await fetch("/api/ai/generate-week-v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ microcycle_id: microcycleId }),
    });

    if (!res.ok) {
      // La ruta manda SIEMPRE `message` en español, ya pasado por la puerta
      // (`lib/errores.ts`) cuando el fallo viene del modelo. Antes aquí se
      // traducían a mano cinco respuestas en inglés ("Not found", "Forbidden",
      // "Unauthorized"…) y las tres se aplastaban en un mismo «Error al
      // generar la semana.» — que no deja decidir si hay que volver a entrar,
      // si la semana ya no existe o si el atleta no es suyo.
      let message: string | null = null;
      try {
        const json = await res.json();
        if (typeof json?.message === "string") message = json.message;
      } catch (err) {
        console.error("[generate-week] cuerpo de error ilegible", res.status, err);
      }
      return {
        ok: false,
        // El respaldo pasa por la puerta para no inventar aquí una sexta forma
        // de nombrar un fallo.
        error: message ?? mensajeParaElCoach({ status: res.status }, "No he podido generar la semana"),
      };
    }

    const json = await res.json();
    const count: number = json.count ?? 0;
    // `fallos` son los entrenos que la IA NO pudo generar. Viajan aparte de
    // `count` a propósito: antes el servidor rellenaba el hueco con una sesión
    // inventada y la cuenta salía redonda, así que el coach no tenía forma de
    // saber que parte de «su» semana la había escrito un manejador de errores.
    const fallos: FalloDeSlot[] = Array.isArray(json.fallos) ? json.fallos : [];
    return { ok: true, count, fallos };
  } catch (err) {
    console.error("[requestGenerateWeek]", err);
    return {
      ok: false,
      // Aquí caen los fallos del propio navegador (red caída, petición
      // abortada). Por la puerta para que un abort no se anuncie como un
      // problema de conexión, que era lo que decía esta frase fija.
      error: mensajeParaElCoach(err, "No he podido generar la semana"),
    };
  }
}
