/**
 * path-b-config.ts — EL INTERRUPTOR del PATH B (generación on-demand cuando el
 * catálogo no tiene la coordenada) y sus PARÁMETROS DE DOCTRINA.
 *
 * ── QUÉ ES EL PATH B ────────────────────────────────────────────────────────
 * El motor de la Foto (`assign-catalog-workouts`) resuelve cada sesión con un
 * entreno REAL del catálogo. Cuando una (disciplina, zona) no tiene NINGÚN
 * bloque —el caso canónico es nado Z4 de umbral, del que hay 0 bloques, ver
 * docs/metodologias/umbral-natacion-z4.md— hasta hoy solo podía DEGRADAR a la
 * zona vecina: servir un Z3 donde la doctrina pedía un Z4. El PATH B GENERA la
 * sesión en la zona CORRECTA en vez de degradar. Es la capacidad única que
 * tenía el motor 2 (`generate-week-v2`) y que hay que preservar antes de
 * poder retirarlo (ver el plan de colapso, §B.6.2/§B.6.3).
 *
 * ── APAGADO POR DEFECTO, Y EL "APAGADO" ES ESTRUCTURAL ──────────────────────
 * `isPathBEnabled()` es false salvo que la variable de entorno
 * `MOTOR_PATH_B_GENERAR` valga "1"/"true"/"on". Con el interruptor apagado
 * `fillFotoGridCore` NI SIQUIERA CONSTRUYE el hook, así que
 * `resolveOrGenerateAsync` delega literalmente en `resolveOrGenerate`: el plan
 * que sale es el de hoy, byte a byte, sin una sola llamada al LLM. El coach lo
 * juzgará antes de encenderlo.
 *
 * ── LOS PARÁMETROS SON DE DOCTRINA, NO CONSTANTES ──────────────────────────
 * Los valores de abajo llevan **«a calibrar por el coach»** cuando no salen de
 * una medida: son puntos de partida razonados, no doctrina inventada. Ninguno
 * se recalibra sin él.
 */

import { DEFAULT_GENERATE_MIN_ZONE } from "./resolve-catalog-workout";

/**
 * Nombre de la variable de entorno que enciende el PATH B. Una variable (y no
 * una columna de configuración) a propósito: mientras el coach no lo haya
 * juzgado, encenderlo debe ser un acto deliberado de despliegue, no un
 * checkbox que alguien puede marcar sin querer desde la UI.
 */
export const PATH_B_ENV_FLAG = "MOTOR_PATH_B_GENERAR";

/** ¿Está encendida la generación on-demand? Default: NO. */
export function isPathBEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = (env[PATH_B_ENV_FLAG] ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "on" || raw === "si" || raw === "sí";
}

/**
 * PARÁMETRO DE DOCTRINA · zona mínima para generar. Se reexporta del resolver
 * (fuente única) para que quien calibre encuentre todos los diales en este
 * fichero. **Valor inicial 4 — a calibrar por el coach.**
 */
export const PATH_B_MIN_ZONE = DEFAULT_GENERATE_MIN_ZONE;

/**
 * PARÁMETRO DE DOCTRINA · presupuesto de generaciones por pasada del motor.
 * **Valor inicial 12 — a calibrar por el coach.** Razón del orden de magnitud
 * (no de la cifra exacta): un plan de 6 meses puede tener decenas de sesiones
 * en una zona sin catálogo, y sin tope una sola pulsación de "Rellenar foto"
 * dispararía decenas de llamadas al LLM en serie — coste y latencia que el
 * coach no ha aceptado. Agotado el presupuesto, el resto DEGRADA como siempre
 * (nunca falla, nunca deja huecos).
 */
export const PATH_B_MAX_GENERATED_SESSIONS = 12;

/**
 * PARÁMETRO DE DOCTRINA · timeout por generación (ms). **Valor inicial 60 000
 * — a calibrar por el coach.** Referencia medida, no inventada:
 * `SWIM_MODEL_TIMEOUT_MS` (lib/ai/swim-generator.ts) son 75 s para el modelo
 * solo; aquí el tope es del hook entero y su vencimiento NO es un error: se
 * DECLINA y se degrada.
 */
export const PATH_B_TIMEOUT_MS = 60_000;

/**
 * PARÁMETRO DE DOCTRINA · dureza objetivo con la que se pide un peldaño nuevo
 * a `findOrGenerateRung` cuando la coordenada no tiene escalera de la que
 * deducirla. **Valor inicial 0,5 (mitad del recorrido) — a calibrar por el
 * coach.** No hay medida detrás: en un hueco de catálogo no hay hermanos que
 * midan nada, así que el punto medio es la elección menos comprometida.
 */
export const PATH_B_RUNG_TARGET_HARDNESS = 0.5;

/**
 * PARÁMETRO DE DOCTRINA · nivel N con el que se pide la sesión cuando la
 * coordenada no trae nivel. **Valor inicial 6 — a calibrar por el coach.**
 * Es el mismo default que ya usan `assignCatalogWorkouts` y el hook de
 * natación; se centraliza aquí para no tener dos verdades.
 */
export const PATH_B_DEFAULT_LEVEL_N = 6;

/**
 * PARÁMETRO DE DOCTRINA · objetivo con el que se pide la sesión cuando la
 * coordenada no trae uno. **Valor inicial "desarrollo_progresion" — a calibrar
 * por el coach.** Mismo default que el hook de natación ya probado.
 */
export const PATH_B_DEFAULT_OBJECTIVE_CODE = "desarrollo_progresion";
