/**
 * seed-zone-targets.ts - Auto-seed microcycle_zone_targets from a methodology's
 * zone templates.
 *
 * Shared by:
 *   - createPeriodization (the dialog path) in app/(app)/periodization/actions.ts
 *   - reseedPlanZoneTargets (lib/periodization/reseed-zone-targets.ts)
 *   - clonePeriodizationToAthlete (app/(app)/periodization/clone-periodization-actions.ts)
 *   - insertMesocycleAfter (app/(app)/periodization/mesocycle-structure-actions.ts)
 *   - the deterministic integration harness in scripts/eval/integration.ts
 *
 * LIMITADOR: el del atleta (`emphasisContext.limiterDiscipline`) es el valor por
 * defecto y el del bloque (`emphasisContext.limiterPorBloque`) su override, con
 * NULL = hereda — resuelto por bloque con `resolveEffectiveLimiterDiscipline`.
 *
 * Extracted into one place so the test exercises the EXACT same code that runs
 * in production. Historically this logic had two silent bugs that produced
 * periodizations with ZERO zone targets:
 *   1. It inserted a non-existent `source` column (now is_manual_override).
 *   2. The microcycle_zone_targets.zone_code check was stuck at Z1-Z5 while the
 *      templates already used Z1-Z8 (fixed in migration 20260614120000).
 * Both were hidden because the caller treats a seed failure as non-fatal.
 *
 * Fase 3 (motor de individualizacion, plan-implementacion.md): este es el
 * punto REAL donde microcycle_zone_targets se materializa desde la plantilla
 * (foto-fill-core.ts solo reparte SESIONES desde el % ya guardado aqui, no
 * decide el %). Por eso el enfasis por fase/metodologia/distancia y el
 * limitador->zona se aplican EN ESTE PASO, no en foto-fill-core.ts.
 *
 * Cuando se pasa `emphasisContext`, cada plantilla base se modula con
 * lib/periodization/zone-emphasis.ts (phase_sequence_factor + limiter_zone_bias)
 * antes de insertarse; sin contexto (compatibilidad hacia atras con harnesses
 * de eval existentes), se inserta el % base tal cual, igual que antes de Fase 3.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import type { MethodologyPhaseCode, DistanceBand, DialValues } from "@/lib/periodization/zone-emphasis";
import {
  applyZoneEmphasis,
  computeLimiterZoneBias,
  type ZoneTargetRow,
} from "@/lib/periodization/zone-emphasis";
import { applyBlockMode, resolveEffectiveBlockMode, type BlockMode } from "@/lib/periodization/block-modes";
import {
  DEFAULT_LIMITER_K,
  computeGapNormalizado,
  resolveEffectiveLimiterDiscipline,
  type Discipline,
} from "@/lib/periodization/discipline-volume";

export interface SeedZoneTargetsResult {
  /** Number of microcycle_zone_targets rows inserted. */
  inserted: number;
  /** Non-null when seeding failed (caller decides whether to treat as fatal). */
  error: string | null;
}

/**
 * PROCEDENCIA de una fila de `microcycle_zone_targets` (migración
 * 20260813120000). Sin esto no se puede distinguir "esto lo puso la metodología"
 * de "esto lo puso él", y sin esa distinción el aviso de divergencia (§4.1 de la
 * spec) es inconstruible: el panel compararía los números del coach contra los
 * números del coach y diría "cumple al 100 %".
 */
export type ZoneTargetSource = "methodology" | "coach_block" | "coach_manual" | "scaffold";

/**
 * ANDAMIO para planes SIN metodología (spec §5, recomendación (d): "sin
 * metodología" = sin PLANTILLA DE FASES, no sin NÚMEROS).
 *
 * Un plan sin metodología no puede quedarse sin `microcycle_zone_targets`: con
 * `activeZones.length === 0` el motor se salta la semana entera
 * (`foto-fill.ts`, `continue`) y el resultado no es un lienzo en blanco, es un
 * plan VACÍO. Así que se siembran números de partida para poder EDITARLOS, y se
 * marcan `source = 'scaffold'`: nadie los mide contra nada, no se pinta
 * cumplimiento y no se emite aviso de divergencia — porque no hay nada de lo que
 * divergir. Eso es exactamente lo que el entrenador pidió con "la de mi
 * entrenador, que se basa en todo un poco sin respetar todo del todo": no una
 * ausencia de números, una ausencia de JUEZ.
 *
 * De qué plantilla salen esos números es una elección de ANDAMIO, no de
 * doctrina, y es del entrenador: hoy la de su metodología por defecto, en su
 * banda genérica (`distance_band = 'all'`). Cambiar este código no cambia
 * ninguna regla — solo desde qué reparto empieza a editar.
 */
export const SCAFFOLD_METHODOLOGY_CODE = "cejuela";

/**
 * Las filas de `methodology_zone_templates` de una banda de distancia, con
 * FALLBACK a 'all' si la metodología no tiene filas para esa banda. Es la
 * ÚNICA implementación de este criterio: la usan la siembra de objetivos de
 * zona (abajo) y el mapa de temporada (lib/grupos/mapa-del-grupo-queries.ts).
 */
export function plantillasDeLaBanda<T extends { distance_band?: string | null }>(
  plantillas: readonly T[],
  banda: string,
): T[] {
  const generico = () => plantillas.filter((t) => (t.distance_band ?? "all") === "all");
  if (banda === "all") return generico();
  const deLaBanda = plantillas.filter((t) => t.distance_band === banda);
  return deLaBanda.length > 0 ? deLaBanda : generico();
}

/**
 * Contexto opcional del atleta para modular el % base de zona (Fase 3). Sin
 * este contexto, seedMicrocycleZoneTargets se comporta EXACTAMENTE como antes
 * de Fase 3 (inserta el % base de la plantilla sin ajustar).
 */
export interface ZoneEmphasisContext {
  /** Banda de distancia del evento objetivo (ver distanceToBand). 'all' = generico. */
  distanceBand: DistanceBand;
  /**
   * Disciplina declarada como limitante por el coach (athletes.performance_limiter_*
   * mapeado a codigo de catalogo), o "none"/null si no hay limitador declarado.
   * El sesgo de zona (P1.3) solo se aplica a la disciplina del catalogo cuya
   * zona es esta (`microcycle_zone_targets` NO distingue disciplina hoy - ver
   * nota en applyEmphasisToRows). Reservado para cuando el reparto de zona sea
   * per-disciplina; hoy se usa como bandera "esta metodologia/plan tiene un
   * limitador declarado" para el rationale y el gap.
   */
  limiterDiscipline?: Discipline | "none" | null;
  /** Brecha de nivel normalizada (0..1) de la disciplina limitante frente a las demas. Ver computeLimiterVolumeBonus/D-A. */
  limiterGapNormalizado?: number;
  /**
   * El limitador POR BLOQUE (`mesocycles.coach_limiter_discipline`), por id de
   * mesociclo. `limiterDiscipline` de arriba es el valor POR DEFECTO —el
   * declarado en la ficha del atleta— y este mapa, el override del bloque:
   * NULL o ausente = el bloque HEREDA el del atleta. La precedencia la decide
   * `resolveEffectiveLimiterDiscipline` (discipline-volume.ts), la misma
   * función que usan la foto, los avisos y el recálculo de diales — hasta el
   * 12-oct esta siembra ignoraba el override y aplicaba el del atleta a
   * todos los bloques.
   */
  limiterPorBloque?: ReadonlyMap<string, Discipline | null> | null;
  /**
   * Niveles del atleta por disciplina (`resolveDisciplineLevels`). Solo hacen
   * falta cuando un bloque prioriza una disciplina DISTINTA de la del atleta:
   * su brecha se recalcula con `computeGapNormalizado` (la misma fórmula D-A).
   * Sin ellos, ese bloque sesga con brecha 0 (no mueve nada) en vez de con la
   * brecha de otra disciplina.
   */
  nivelesPorDisciplina?: Partial<Record<Discipline, number>> | null;
  /** Escala k del sesgo (default DEFAULT_LIMITER_K=0.10; el dial limiter_emphasis la mueve 0-0.20 en Fase 5). */
  limiterK?: number;
  /**
   * Diales del coach (Fase 5, coach_dial_overrides). `volume_vs_intensity` y
   * `progresion_base_vs_especifico` se pasan tal cual a applyZoneEmphasis
   * (dial_modifier multiplicativo). `limiter_emphasis` NO se reenvia a
   * applyZoneEmphasis (no mueve zonas por si mismo); en su lugar escala `k`
   * ANTES de calcular limiterBias -- ver dialScaledLimiterK() abajo. Ausente
   * o null = comportamiento identico a antes de Fase 5.
   */
  dials?: DialValues | null;
  /**
   * MODO DE BLOQUE legible para el coach (base|calidad|descarga|afinamiento,
   * lib/periodization/block-modes.ts), it17. Es la capa POR ENCIMA de los diales:
   * cuando esta presente, el reparto de zona se compone con `applyBlockMode`
   * (qualityBias distance-aware + applyZoneEmphasis) EN LUGAR de con
   * applyZoneEmphasis a secas — asi la CALIDAD de la distancia (Z3-Z4 en larga,
   * Z5+ en corta) que los diales NO pueden expresar SI se aplica. El multiplicador
   * de HORAS del modo NO vive aqui (seedMicrocycleZoneTargets solo siembra %zona):
   * el llamador lo aplica al presupuesto semanal (ver build-plans.ts). Ausente o
   * null = comportamiento identico a antes de it17 (via applyZoneEmphasis + dials).
   * Un plan declara O un modo O diales crudos, no ambos: con `blockMode` presente
   * los `dials` de este contexto NO se componen (el modo trae sus propios knobs).
   *
   * Increment 2 (mesocycles.coach_block_mode): este campo es ahora el
   * FALLBACK plano — un unico modo para TODO el plan/escenario (usado por
   * scripts/eval/build-plans.ts, que no tiene un mesociclo real por fila).
   * Cuando el llamador SI conoce el modo por-mesociclo (creacion de plan real,
   * ver createPeriodization en app/(app)/periodization/actions.ts), lo pasa
   * en el nuevo parametro `mesoIdToBlockMode` de seedMicrocycleZoneTargets,
   * que tiene PRECEDENCIA sobre este campo (resolveEffectiveBlockMode).
   */
  blockMode?: BlockMode | null;
}

/**
 * Escala `k` (el factor del sesgo del limitador, D-A) segun el dial
 * `limiter_emphasis` en [-1,1]. Contrato exacto de
 * plan-implementacion.md Fase 5, punto 1: "limiter_emphasis (escala k de D-A
 * entre 0 y 0.20)". Mapeo lineal: dial=-1 -> k=0, dial=0 -> k=DEFAULT_LIMITER_K
 * (0.10, el default sin tocar el dial), dial=+1 -> k=0.20. Sin dial (undefined/0)
 * -> baseK sin cambios (comportamiento identico a antes de Fase 5).
 */
export function dialScaledLimiterK(baseK: number, limiterEmphasisDial: number | undefined): number {
  if (!Number.isFinite(limiterEmphasisDial) || limiterEmphasisDial === 0) return baseK;
  const clamped = Math.max(-1, Math.min(1, limiterEmphasisDial as number));
  const KMAX = 0.2;
  // dial in [-1,1] -> k in [0, KMAX], pasando por baseK en dial=0 solo si
  // baseK === KMAX/2; para el default real (0.10 == KMAX/2) el mapeo lineal
  // 0..KMAX coincide exactamente con el punto medio, preservando el default.
  return Math.max(0, Math.min(KMAX, ((clamped + 1) / 2) * KMAX));
}

const VALID_METHODOLOGY_PHASES = new Set(["base", "build", "peak", "race"]);

function isMethodologyPhaseCode(v: string): v is MethodologyPhaseCode {
  return VALID_METHODOLOGY_PHASES.has(v);
}

/**
 * Seeds microcycle_zone_targets for the given microcycles from the methodology's
 * per-phase zone templates. No-op (inserted: 0, error: null) when the methodology
 * has no templates or there are no microcycles.
 *
 * @param micros            microcycles to seed, each with its parent mesocycle_id
 * @param mesoIdToPhaseCode mesocycle_id → training-phase code (e.g. "base",
 *                          "especifico", "pico"); mapped to methodology phase
 *                          codes via toMethodologyPhaseCode.
 * @param emphasisContext   Fase 3 (opcional): banda de distancia + limitador
 *                          declarado, para modular el % base antes de insertar.
 *                          Sin este parametro el comportamiento es identico al
 *                          de antes de Fase 3 (compatibilidad hacia atras).
 * @param mesoIdToBlockMode Increment 2 (opcional): mesocycle_id → modo de
 *                          bloque leido de mesocycles.coach_block_mode. Tiene
 *                          PRECEDENCIA sobre emphasisContext.blockMode para
 *                          ese mesociclo (resolveEffectiveBlockMode); solo se
 *                          consulta cuando emphasisContext esta presente
 *                          (mismo guard que el resto de Fase 3). Ausente =
 *                          comportamiento identico a antes de este increment.
 * @param mesoIdToZoneTargets  FASE 3 (opcional): mesocycle_id → el reparto de
 *                          zona que el ENTRENADOR declara para ESE bloque.
 *                          Se sienta al lado de mesoIdToBlockMode, en el mismo
 *                          sitio, y tiene PRECEDENCIA ABSOLUTA: cuando hay
 *                          reparto declarado para un bloque, ese es el reparto
 *                          de sus semanas — no se compone con la plantilla, no
 *                          se modula por fase/distancia/limitador/modo, y NUNCA
 *                          se rechaza. Manda el entrenador. Lo que sí se hace es
 *                          marcar la fila `source = 'coach_block'` para que la
 *                          divergencia contra la metodología sea MEDIBLE y se
 *                          pueda avisar con el número (§4). Ausente/null para un
 *                          mesociclo = el camino de siempre.
 *
 *                          Deliberadamente NO decide DÓNDE vive ese reparto
 *                          (tabla propia por mesociclo, o edición en masa de
 *                          `microcycle_zone_targets`): esa es una decisión del
 *                          entrenador (spec §6 paso 4) y este contrato funciona
 *                          con cualquiera de las dos — el llamador resuelve el
 *                          mapa, el motor lo aplica.
 */
export async function seedMicrocycleZoneTargets(
  supabase: SupabaseClient,
  methodologyId: string | null,
  micros: Array<{ id: string; mesocycle_id: string }>,
  mesoIdToPhaseCode: Map<string, string>,
  emphasisContext?: ZoneEmphasisContext | null,
  mesoIdToBlockMode?: Map<string, BlockMode | null> | null,
  mesoIdToZoneTargets?: Map<string, ZoneTargetRow[] | null> | null,
): Promise<SeedZoneTargetsResult> {
  if (micros.length === 0) return { inserted: 0, error: null };

  // SIN METODOLOGÍA (spec §5 (d)): se siembra un ANDAMIO desde la plantilla
  // genérica de la metodología de andamiaje y se marca `scaffold`. Los números
  // existen para poder editarse; el JUEZ no existe (ni panel de cumplimiento ni
  // aviso de divergencia). Antes, un plan sin metodología o se bloqueaba en duro
  // (400 methodology_required) o se planificaba como polarizado en silencio.
  let templateMethodologyId = methodologyId;
  const seedSource: ZoneTargetSource = methodologyId ? "methodology" : "scaffold";
  if (!templateMethodologyId) {
    const { data: scaffoldRow, error: scaffoldErr } = await supabase
      .from("training_methodologies")
      .select("id")
      .eq("code", SCAFFOLD_METHODOLOGY_CODE)
      .maybeSingle();
    if (scaffoldErr) return { inserted: 0, error: `scaffold_methodology: ${scaffoldErr.message}` };
    templateMethodologyId = (scaffoldRow as { id: string } | null)?.id ?? null;
    if (!templateMethodologyId) {
      // Sin andamio no se siembra nada. Es un no-op explícito, no un fallback
      // silencioso a otra doctrina — que es justo lo que este trabajo elimina.
      return { inserted: 0, error: null };
    }
  }

  const { data: zoneTemplates, error: ztErr } = await supabase
    .from("methodology_zone_templates")
    .select("phase_code, zone_code, target_pct, distance_band")
    .eq("methodology_id", templateMethodologyId);

  if (ztErr) return { inserted: 0, error: `zone_templates: ${ztErr.message}` };
  if (!zoneTemplates || zoneTemplates.length === 0) {
    return { inserted: 0, error: null };
  }

  type TemplateRow = { phase_code: string; zone_code: string; target_pct: number; distance_band?: string | null };
  const allTemplates = zoneTemplates as TemplateRow[];
  const requestedBand = emphasisContext?.distanceBand ?? "all";

  // Filtro de banda con FALLBACK a 'all' (fuente unica, sin tabla separada):
  // si la metodologia no tiene seed para la banda pedida, se sirve del
  // generico. Es la UNICA implementacion de este criterio: la copia cacheada
  // que vivia en lib/methodologies/queries.ts (fetchMethodologyZoneTargets) no
  // la llamaba nadie y se retiro el 2026-10-11.
  const bandFiltered = plantillasDeLaBanda(allTemplates, requestedBand);

  // Group templates by phase_code for fast lookup.
  const templatesByPhase = new Map<string, ZoneTargetRow[]>();
  for (const t of bandFiltered) {
    const arr = templatesByPhase.get(t.phase_code) ?? [];
    arr.push({ zone_code: t.zone_code, target_pct: Number(t.target_pct) });
    templatesByPhase.set(t.phase_code, arr);
  }

  // Sesgo de zona del limitador (P1.3): el del ATLETA es el valor por defecto
  // y cada bloque puede sobrescribirlo (`limiterPorBloque`, NULL = hereda). La
  // disciplina efectiva y su brecha se resuelven POR BLOQUE con
  // `limitadorDelBloque` (abajo); el sesgo se aplica CONTRA los % de cada fase
  // por separado dentro de applyZoneEmphasis (el share base de Z2 cambia por fase).
  const declaredLimiter: Discipline | "none" = emphasisContext?.limiterDiscipline ?? "none";
  const limitadorDelBloque = (mesocycleId: string): { disciplina: Discipline | "none"; brecha: number } => {
    const disciplina = resolveEffectiveLimiterDiscipline(
      emphasisContext?.limiterPorBloque?.get(mesocycleId) ?? null,
      declaredLimiter,
    );
    const brecha =
      disciplina === declaredLimiter
        ? (emphasisContext?.limiterGapNormalizado ?? 0)
        : computeGapNormalizado(disciplina, emphasisContext?.nivelesPorDisciplina ?? {}).gapNormalizado;
    return { disciplina, brecha };
  };

  const rows: Array<{
    microcycle_id: string;
    zone_code: string;
    target_pct: number;
    is_manual_override: boolean;
    source: ZoneTargetSource;
    source_methodology_id: string | null;
  }> = [];
  for (const micro of micros) {
    // ── EL REPARTO DECLARADO POR EL ENTRENADOR PARA ESTE BLOQUE MANDA ────────
    // Precedencia absoluta y sin composición: si él declaró el reparto de este
    // bloque, ese ES el reparto. No se modula por fase, distancia, limitador ni
    // modo — todo eso son formas de DERIVAR un reparto, y aquí ya hay uno. Y no
    // se rechaza nunca: los únicos límites duros son invariantes estructurales
    // (que sumen ~100, que no haya negativos), que es validación, no doctrina.
    // La divergencia frente a la metodología no se bloquea: se MIDE, gracias a
    // `source = 'coach_block'`.
    const declaredBlock = mesoIdToZoneTargets?.get(micro.mesocycle_id) ?? null;
    if (declaredBlock && declaredBlock.length > 0) {
      for (const t of declaredBlock) {
        rows.push({
          microcycle_id: micro.id,
          zone_code: t.zone_code,
          target_pct: t.target_pct,
          is_manual_override: false,
          source: "coach_block",
          source_methodology_id: null,
        });
      }
      continue;
    }

    const rawPhaseCode = mesoIdToPhaseCode.get(micro.mesocycle_id) ?? "base";
    const methodologyPhaseRaw = toMethodologyPhaseCode(rawPhaseCode);
    const methodologyPhase: MethodologyPhaseCode = isMethodologyPhaseCode(methodologyPhaseRaw)
      ? methodologyPhaseRaw
      : "base";
    const templates = templatesByPhase.get(methodologyPhase) ?? [];
    if (templates.length === 0) continue;

    let finalTargets: ZoneTargetRow[] = templates;
    if (emphasisContext) {
      const scaledLimiterK = dialScaledLimiterK(
        emphasisContext.limiterK ?? DEFAULT_LIMITER_K,
        emphasisContext.dials?.limiter_emphasis,
      );
      const limitador = limitadorDelBloque(micro.mesocycle_id);
      const limiterBias = limitador.disciplina !== "none"
        ? computeLimiterZoneBias(templates, true, limitador.brecha, scaledLimiterK)
        : null;
      // it17: con un MODO de bloque declarado, componemos via applyBlockMode
      // (qualityBias distance-aware + applyZoneEmphasis) para que la CALIDAD de la
      // distancia se aplique; el limiterBias externo se compone igual (applyBlockMode
      // lo reenvia tal cual). Sin modo, el camino de siempre (applyZoneEmphasis +
      // diales). El limitador y la fase se aplican en AMBOS caminos.
      //
      // Increment 2: el modo POR-MESOCICLO (mesoIdToBlockMode, leido de
      // mesocycles.coach_block_mode por el llamador) tiene precedencia sobre
      // el modo plano de emphasisContext.blockMode (increment 1, un unico
      // modo para todo el plan/escenario) — ver resolveEffectiveBlockMode.
      const effectiveBlockMode = resolveEffectiveBlockMode(
        micro.mesocycle_id,
        mesoIdToBlockMode,
        emphasisContext.blockMode,
      );
      const emphasized = effectiveBlockMode
        ? applyBlockMode({
            baseZoneTargets: templates,
            phase: methodologyPhase,
            mode: effectiveBlockMode,
            distanceBand: requestedBand,
            limiterBias,
          })
        : applyZoneEmphasis({
            baseZoneTargets: templates,
            phase: methodologyPhase,
            limiterBias,
            dials: emphasisContext.dials,
            distanceBand: requestedBand,
          });
      finalTargets = emphasized.zoneTargets;
    }

    for (const t of finalTargets) {
      rows.push({
        microcycle_id: micro.id,
        zone_code: t.zone_code,
        target_pct: t.target_pct,
        is_manual_override: false,
        source: seedSource,
        // Solo cuando el % viene DE VERDAD de una metodología. En el andamio
        // queda NULL a propósito: es lo que hace que nada lo mida contra nada.
        source_methodology_id: seedSource === "methodology" ? methodologyId : null,
      });
    }
  }

  if (rows.length === 0) return { inserted: 0, error: null };

  const { error: insErr } = await supabase
    .from("microcycle_zone_targets")
    .insert(rows);
  if (insErr) return { inserted: 0, error: `insert: ${insErr.message}` };

  return { inserted: rows.length, error: null };
}
