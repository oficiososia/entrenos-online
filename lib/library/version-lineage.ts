/**
 * PROCEDENCIA y linaje de las variaciones de una pieza (`workout_block`).
 *
 * Una pieza tiene varias variaciones (filas en `workouts`, una por
 * `variation_index`). Cada fila declara DE DÓNDE VIENE en `workouts.source`.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ESTE MÓDULO CAMBIÓ (2026-08-13)
 * ---------------------------------------------------------------------------
 * La convención anterior era «`source` con valor = generado; NULL = del
 * entrenador». ES FALSA, y medirlo lo demostró: de las 3.064 filas con `source`
 * NULL, 90 las escribieron dos migraciones de siembra
 * (`20260625170000_seed_z1_z2_aerobic_base.sql` y
 * `20260625180000_families_z1_z2_aerobic_base.sql`): son marcadores de volumen
 * («1500m continuo Z1») interpolados linealmente de N1 a N10. NULL nunca quiso
 * decir «suyo»; quería decir «nadie lo apuntó».
 *
 * Por eso el vocabulario nuevo NO tiene hueco para «sin declarar». Lo que no se
 * puede determinar es `unknown` — y eso es un DATO, distinto de NULL, que era
 * una convención mentirosa.
 *
 * Las dos distinciones que el vocabulario existe para no perder:
 *
 *   1. ESCRIBIRLO no es APROBARLO. `coach_authored` (lo tecleó él) y
 *      `coach_approved` (lo propuso la máquina y él dijo que sí) son cosas
 *      distintas. Colapsarlas convierte «lo revisé con prisa» en «lo escribí
 *      yo» al mes siguiente.
 *   2. INVENTAR no es COMPONER. `machine_generated` se saca números de la
 *      manga; `machine_composed` solo pega piezas SUYAS, literales. Los 5
 *      calentamientos del 2026-08-12 son del segundo tipo y hoy su procedencia
 *      vive únicamente como prosa dentro de un campo de notas.
 *
 * Sin dependencias de React ni de Supabase — testeable en aislamiento.
 */

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Los siete orígenes posibles de una fila de `workouts`.
 * Espeja el CHECK `workouts_source_check` (migración
 * 20260813162447_workouts_source_vocabulario.sql). Si añades un valor aquí,
 * añádelo también allí — y al revés.
 */
export const WORKOUT_SOURCES = [
  "coach_authored",
  "coach_dictated",
  "coach_imported",
  "coach_approved",
  "machine_generated",
  "machine_composed",
  "unknown",
] as const;

export type WorkoutSource = (typeof WORKOUT_SOURCES)[number];

/**
 * Valores del vocabulario VIEJO que siguen vivos en BD hasta que el entrenador
 * decida aplicar el backfill (`PROPUESTA_NO_APLICADA_workouts_source_backfill.sql`).
 * Se traducen SOLO para pintar; en BD siguen como estaban.
 *
 * `coach` → `coach_imported` porque las 37 filas que lo llevan hoy NO se
 * teclearon en la app: 10 las sembró una migración, 22 un script de eval y 5
 * salieron de fotos suyas. Ninguna es `coach_authored`. Para que eso siga
 * siendo cierto, el único camino que escribía `'coach'` desde la app
 * (`editAssignmentStructure`) ahora escribe `coach_authored`.
 */
const LEGACY_SOURCES: Readonly<Record<string, WorkoutSource>> = {
  coach: "coach_imported",
  voice: "coach_dictated",
  llm_variation: "machine_generated",
};

/** Familias con las que se agrupa la procedencia de un vistazo. */
export type SourceFamily = "suyo" | "aprobado" | "maquina" | "desconocido";

export const SOURCE_FAMILY: Readonly<Record<WorkoutSource, SourceFamily>> = {
  coach_authored: "suyo",
  coach_dictated: "suyo",
  coach_imported: "suyo",
  coach_approved: "aprobado",
  machine_generated: "maquina",
  machine_composed: "maquina",
  unknown: "desconocido",
};

/**
 * True cuando el contenido salió de la cabeza del entrenador — lo tecleó, lo
 * dictó o lo transcribimos de su material. NO incluye `coach_approved`: eso es
 * contenido de máquina que él dejó pasar, y esa diferencia es justo la que este
 * módulo existe para no perder.
 */
export function isCoachOwn(source: string | null | undefined): boolean {
  const s = asWorkoutSource(source);
  return s !== null && SOURCE_FAMILY[s] === "suyo";
}

/**
 * True cuando la variación la escribió o la montó la máquina, o no consta quién
 * (`unknown`/NULL: «no lo sé» nunca se pinta como suyo). Es la marca «máquina»
 * del selector de peldaños y lo que la progresión automática NO recorre
 * (progresion-por-orden.ts, decisión del dueño 15-oct-2026): ÚNICA definición.
 * `coach_approved` NO es de máquina aquí: él la dio por buena.
 */
export function esDeMaquina(source: string | null | undefined): boolean {
  const familia = SOURCE_FAMILY[asWorkoutSource(source)];
  return familia === "maquina" || familia === "desconocido";
}

/* -------------------------------------------------------------------------- */
/* Badges                                                                     */
/* -------------------------------------------------------------------------- */

/** Variante visual del Badge del repo (components/ui/badge.tsx). */
export type LineageBadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost"
  | "link";

export interface LineageBadge {
  /** Texto corto del badge. */
  label: string;
  /** Variante del componente Badge a usar. */
  variant: LineageBadgeVariant;
  /** Descripción larga (tooltip / aria-label). */
  title: string;
}

/** Datos mínimos de un workout para calcular su linaje. */
export interface LineageInput {
  id: number;
  variation_index: number;
  parent_workout_id: number | null;
  source: string | null;
}

/** Linaje resuelto de una variación, listo para pintar. */
export interface ResolvedLineage {
  /** Badge de origen. NUNCA null: toda fila declara de dónde viene. */
  badge: LineageBadge;
  /** `variation_index` del padre, si deriva de otra variación. */
  parentVariationIndex: number | null;
  /** `workouts.id` del padre, para anclar/enlazar. */
  parentWorkoutId: number | null;
}

/**
 * Normaliza un valor crudo de `source` a un origen del vocabulario, traduciendo
 * los valores heredados. NULL/desconocido → `unknown`, que es un origen de
 * pleno derecho: «no lo sé» se pinta, no se esconde.
 */
export function asWorkoutSource(v: string | null | undefined): WorkoutSource {
  if (v == null) return "unknown";
  if ((WORKOUT_SOURCES as readonly string[]).includes(v)) return v as WorkoutSource;
  return LEGACY_SOURCES[v] ?? "unknown";
}

const BADGES: Readonly<Record<WorkoutSource, LineageBadge>> = {
  coach_authored: {
    label: "Suyo",
    variant: "secondary",
    title: "Lo escribió el entrenador en la aplicación",
  },
  coach_dictated: {
    label: "Suyo · dictado",
    variant: "secondary",
    title: "Lo dictó el entrenador por voz",
  },
  coach_imported: {
    label: "Suyo · histórico",
    variant: "secondary",
    title: "Transcrito literal de su material (Excel, fotos): lo escribió él, fuera de la app",
  },
  coach_approved: {
    label: "Aprobado",
    variant: "outline",
    title: "Lo propuso la máquina y el entrenador lo aceptó — revisado por él, pero no escrito por él",
  },
  machine_generated: {
    label: "Máquina",
    variant: "default",
    title: "Lo generó la máquina. Nadie lo ha revisado",
  },
  machine_composed: {
    label: "Máquina · piezas suyas",
    variant: "default",
    title: "Lo montó la máquina pegando series REALES suyas, copiadas literales. La combinación es de la máquina; el contenido es de él",
  },
  unknown: {
    label: "Sin determinar",
    variant: "destructive",
    title: "No se pudo determinar de dónde salió. No asumas que es del entrenador",
  },
};

/** Mapea un `source` a su badge de origen. Siempre devuelve uno. */
export function badgeForSource(source: string | null | undefined): LineageBadge {
  return BADGES[asWorkoutSource(source)];
}

/**
 * Calcula el linaje de cada variación a partir de la lista completa de
 * workouts de la pieza. Resuelve el `variation_index` del padre vía lookup por
 * `parent_workout_id`.
 */
export function resolveLineages(
  workouts: LineageInput[],
): Map<number, ResolvedLineage> {
  const indexById = new Map<number, number>();
  for (const w of workouts) indexById.set(w.id, w.variation_index);

  const out = new Map<number, ResolvedLineage>();
  for (const w of workouts) {
    const parentWorkoutId = w.parent_workout_id;
    const parentVariationIndex =
      parentWorkoutId != null ? indexById.get(parentWorkoutId) ?? null : null;
    out.set(w.id, {
      badge: badgeForSource(w.source),
      parentVariationIndex,
      parentWorkoutId,
    });
  }
  return out;
}

/**
 * True cuando la pieza tiene algún linaje que merezca una sección propia: algo
 * que NO escribió el entrenador, o alguna variación derivada de otra.
 *
 * Ojo con el cambio de criterio: antes bastaba con `source != null`, y como
 * NULL era «del entrenador» por convención, una pieza entera de máquina con
 * `source` NULL no mostraba nada. Ahora el disparador es «hay algo que no es
 * suyo», que es la pregunta que el entrenador hace de verdad.
 */
export function hasVersionLineage(workouts: LineageInput[]): boolean {
  return workouts.some(
    (w) => !isCoachOwn(w.source) || w.parent_workout_id != null,
  );
}

/* -------------------------------------------------------------------------- */
/* ¿Lo escribió él? — la señal de la bajada a los niveles                       */
/* -------------------------------------------------------------------------- */

/**
 * ¿ESTE PELDAÑO DERIVADO LO ESCRIBIÓ ÉL?
 *
 * Su decisión sobre el botón «Bajar a todos los niveles» (2026-09-15), textual:
 * *«Respetarlos — como ahora al guardar. Baja el N10 a los peldaños vacíos y a
 * los generados, pero no pisa lo que escribiste tú.»* Traducido a los dos
 * campos que la fila tiene: se ESCRIBE si el peldaño está vacío **o** lo
 * escribió la máquina; se RESPETA si tiene notación **y** no es de máquina.
 *
 * Hasta hoy lo único que respetaba la propagación era `peldano_locked`, y hay
 * **9 candados en toda la base** (todos en natación·Z2·desarrollo_generico) y
 * **cero** `level_locked`. O sea: «lo tuyo» dependía de un candado que
 * prácticamente nadie tiene puesto. Medido el 2026-09-15 sobre la base real
 * (`scripts/eval/_bajada-recuento.ts` y `_bajada-dano.ts`):
 *
 *   · 119 peldaños derivados viven hoy en las 14 familias calibradas; 9 con
 *     candado → 110 sin él, y **43 de esos 110 son SUYOS** por esta señal
 *     (23 `coach_imported` + 20 `unknown`).
 *   · Pulsando el botón con el código anterior, 32 peldaños suyos se
 *     reescribían y a **17** les cambiaba de verdad la estructura: su texto
 *     pasaba a no describir sus propios pasos.
 *   · Y cada reescritura los marcaba `source: "machine_generated"`, con lo que
 *     dejaban de ser suyos para siempre — la segunda pasada ya no los habría
 *     protegido ni con esta señal. Ese lavado es la razón de que el guardia
 *     vaya ANTES de cualquier escritura.
 *
 * POR QUÉ NO BASTA `description` SOLA: protegería 119 de 119 hoy (y 2.047 de
 * 2.047 cuando él calibre las 30 familias que faltan) — la propagación dejaría
 * de tocar un solo peldaño existente. Y por qué no basta `source` sola: un
 * peldaño vacío es un hueco, no una obra suya; rellenarlo es lo que él pidió.
 *
 * POR QUÉ `unknown` CUENTA COMO SUYO: son 22 filas, todas en natación·Z4
 * (`desarrollo_habilidad` y `desarrollo_progresion`), con notación coherente
 * suya del tipo `475m continuo Z4`. Ante la duda, la fila que no sabe decir
 * quién la escribió se trata como suya: equivocarse hacia el respeto cuesta 20
 * peldaños de propagación, y hacia el otro lado cuesta su trabajo.
 */
export function esPeldanoDelEntrenador(p: {
  description?: string | null;
  source?: string | null;
}): boolean {
  const tieneNotacion = (p.description ?? "").trim().length > 0;
  // `machine_composed` es lo que escribe la generación para los diez niveles
  // (rejilla derivada, P8): también es de máquina, y volver a generar tiene que
  // poder rehacerlo. Hoy hay cero filas con ese origen, así que no cambia nada
  // de lo que la bajada respetaba.
  return tieneNotacion && p.source !== "machine_generated" && p.source !== "machine_composed";
}
