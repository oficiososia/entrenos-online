/**
 * doctrina-horizonte.ts — EL INTERRUPTOR del HORIZONTE DE MATERIALIZACIÓN y sus
 * PARÁMETROS DE DOCTRINA.
 *
 * ── QUÉ ES EL HORIZONTE ─────────────────────────────────────────────────────
 * HOY el motor escribe el calendario del plan ENTERO el día 1: un plan de nueve
 * meses nace con 52 semanas de entrenos concretos. Lo que el entrenador pidió
 * (R2) es lo contrario: «que los entrenos se pusieran una o dos semanas antes
 * solamente, aunque por ejemplo se planifique una progresión». El HORIZONTE es
 * ese número de semanas.
 *
 * El horizonte NO es un mecanismo nuevo del motor: es una forma de CALCULAR
 * `FillFotoOptions.calendarMicrocycleIds`, que ya existe, ya tiene la semántica
 * exacta («acota SOLO el calendario, NO la rejilla», foto-fill-core.ts:100-101)
 * y ya tiene cuatro usuarios en producción. Ver `horizonte-materializacion.ts`
 * para el cálculo, que es puro.
 *
 * ── ES UN SUELO, NO UN TECHO ────────────────────────────────────────────────
 * «Estas semanas están SIEMPRE materializadas», NO «más allá de aquí está
 * prohibido materializar». La diferencia resuelve los dos casos límite sin una
 * sola opción extra: el atleta que se va de viaje y quiere ver cuatro semanas
 * (acción puntual, no cambio de horizonte) y el plan que ya está escrito entero
 * (se queda como está: **nada se desmaterializa nunca**).
 *
 * ── APAGADO POR DEFECTO, Y EL "APAGADO" ES ESTRUCTURAL ──────────────────────
 * `isHorizonteEnabled()` es false salvo que `MOTOR_HORIZONTE_MATERIALIZACION`
 * valga "1"/"true"/"on"/"si"/"sí". Con el interruptor apagado `fillFotoGridCore`
 * NI SIQUIERA LEE qué semanas tienen entrenos ni calcula alcance ninguno: pasa a
 * `assignCatalogWorkouts` exactamente el mismo `microcycleIds` que hoy, así que
 * el plan que sale es bit a bit el de hoy. Mismo patrón, y por el mismo motivo,
 * que `path-b-config.ts`: mientras el coach no lo haya juzgado, encenderlo debe
 * ser un acto deliberado de despliegue.
 *
 * ── TAMBIÉN POR PLAN ───────────────────────────────────────────────────────
 * Sin la variable, un plan concreto se enciende con
 * `periodizations.horizonte_activo = true` — `horizonte-del-plan.ts`, que es
 * lo que consultan el motor, la materialización al abrir y la página. Sin
 * casilla en la pantalla, por el mismo motivo que la variable.
 *
 * ── LOS PARÁMETROS SON DE DOCTRINA, NO CONSTANTES ──────────────────────────
 * El 2 de abajo es la decisión del entrenador, no una constante del código, y
 * por eso admite override por atleta y por plan (la misma cascada de tres
 * niveles que ya usa `recovery_cycle_weeks`). Ninguno se recalibra sin él.
 */

/**
 * Nombre de la variable de entorno que enciende el horizonte. Una variable (y
 * no una columna de configuración) a propósito: con el horizonte encendido, NO
 * abrir la app tiene consecuencias que hoy no tiene (el atleta puede quedarse
 * sin entrenos), así que encenderlo no puede ser un checkbox que alguien marque
 * sin querer desde la UI.
 */
export const HORIZONTE_ENV_FLAG = "MOTOR_HORIZONTE_MATERIALIZACION";

/** ¿Está encendido el horizonte de materialización? Default: NO. */
export function isHorizonteEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = (env[HORIZONTE_ENV_FLAG] ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "on" || raw === "si" || raw === "sí";
}

/**
 * PARÁMETRO DE DOCTRINA · semanas que se materializan por delante, CONTANDO la
 * semana en curso. **Valor inicial 2 — decisión del entrenador (2026-08-20), a
 * recalibrar solo por él.**
 *
 * Convención, que importa tanto como el número: «horizonte 2» = la semana de
 * hoy y la siguiente, es decir `offsetSemanas ∈ [0, 1]`. El atleta ve así entre
 * 8 y 14 días de trabajo concreto (14 el lunes, 8 el domingo). Con 1, el domingo
 * vería un solo día.
 */
export const HORIZONTE_SEMANAS_POR_DEFECTO = 2;

/** De dónde salió el número. NUNCA se enseña el número sin el origen. */
export type OrigenHorizonte = "plan" | "atleta" | "doctrina";

export interface Horizonte {
  /** Semanas materializadas por delante, contando la de hoy. Siempre >= 1. */
  semanas: number;
  origen: OrigenHorizonte;
}

/** Lo que hace falta saber de un plan para resolver su horizonte. */
export interface HorizonteDePlan {
  /** Override por plan. `null`/ausente = hereda del atleta. */
  horizonte_semanas?: number | null;
}

/** Lo que hace falta saber de un atleta para resolver su horizonte. */
export interface HorizonteDeAtleta {
  /** Override por atleta. `null`/ausente = hereda de la doctrina. */
  horizonte_semanas?: number | null;
}

/** Un valor de override solo cuenta si es un entero >= 1. */
function esOverrideUsable(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1;
}

/**
 * Cascada de tres niveles **plan → atleta → doctrina**, calcada de la que el
 * repo ya tiene verificada para el ciclo de recuperación
 * (`athletes.recovery_cycle_weeks` + `periodizations.recovery_cycle_weeks_override`).
 * Gana el más específico.
 *
 * Devuelve SIEMPRE el `origen` junto al número: sin él, la UI escribiría
 * «horizonte 2 semanas» —que certifica— en vez de «horizonte 2 semanas
 * (doctrina)» —que informa—. Un valor basura (0, negativo, decimal, NaN) NO se
 * usa: cae al siguiente nivel, porque un horizonte de 0 semanas dejaría al
 * atleta sin la semana que está haciendo.
 *
 * Las columnas `horizonte_semanas` de `athletes` y `periodizations` todavía NO
 * existen en la BD (el entrenador aún no ha pedido poder cambiarlo por atleta);
 * la firma las admite ya para que el día que se añadan no haya que tocar ningún
 * caller. Sin ellas, el origen es siempre "doctrina".
 */
export function resolverHorizonte(
  plan?: HorizonteDePlan | null,
  atleta?: HorizonteDeAtleta | null,
): Horizonte {
  const delPlan = plan?.horizonte_semanas;
  if (esOverrideUsable(delPlan)) return { semanas: delPlan, origen: "plan" };

  const delAtleta = atleta?.horizonte_semanas;
  if (esOverrideUsable(delAtleta)) return { semanas: delAtleta, origen: "atleta" };

  return { semanas: HORIZONTE_SEMANAS_POR_DEFECTO, origen: "doctrina" };
}
