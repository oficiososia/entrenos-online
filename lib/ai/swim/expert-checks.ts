/**
 * Checks deterministas del "entrenador experto" — PUROS (sin LLM, sin I/O).
 *
 * Portados de la lógica ya probada en `scripts/eval/swim-quality-battery.ts`
 * (hard-checks de la batería de calidad de natación) y de la rúbrica de
 * `.claude/agents/entrenador-juez.md`. Este fichero NO importa nada de
 * `scripts/` (restricción dura del spec): reimplementa las mismas reglas de
 * forma independiente para poder correr en runtime (`reviewSwimSession`).
 *
 * Cada check devuelve issues con severidad:
 * - "P0": bloquea (estructura no parseable / inválida). `reviewSwimSession`
 *   corta ahí y devuelve `verdict:"blocked"` sin llamar al LLM.
 * - "P1": issue importante pero no bloqueante (cooldown corto, zona del main
 *   incorrecta, volumen fuera de rango, main no preservado en variación).
 * - "P2": nit de calidad (material subóptimo, poca variedad).
 *
 * F1b (`docs/metodologias/estructura-sesion-validez.md`, rúbrica de DOS EJES
 * §7): este fichero implementa el Eje A — VALIDEZ ESTRUCTURAL (puede
 * penalizar, con evidencia). El Eje B — RIQUEZA/COMPLEJIDAD (descriptivo,
 * NUNCA bloquea) vive en `session-quality-rubric.ts`, que envuelve
 * `runExpertChecks` y separa el informe en `validez`/`riqueza` para que
 * Claude (el orquestador) dé el veredicto cualitativo — este módulo NUNCA es
 * el veredicto final, solo el instrumento. Los checks NUEVOS de este fichero
 * (calentamiento piso/techo, descansos Z5-Z8, tope de continuo, aviso de
 * sobreventa del cooldown) IMPORTAN sus constantes de `session-validity.ts`
 * (fuente de verdad compartida con la generación) en vez de duplicarlas.
 */

import {
  isValidStructure,
  type Step,
  type SwimEquipment,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";
import {
  isHighIntensityZone,
  cooldownRequirementForZone,
  vueltaMinimaTras,
  isCorrectiveInflated,
  capContinuousUmbral,
  type SwimSessionProposal,
} from "@/lib/ai/swim-generator";
import type { ExpertReviewDimensionId } from "@/lib/ai/swim/expert-review-rubric";
import {
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
  isWarmupVolumeInsufficient,
  isWarmupShareExcessive,
  restSecondsForRep,
  containsCooldownOversell,
  COOLDOWN_RATIONALE_HONEST,
  sessionVolumeRangeForLevel,
} from "@/lib/ai/swim/session-validity";

/* ========================================================================== */
/* Tipos                                                                       */
/* ========================================================================== */

export type ExpertCheckSeverity = "P0" | "P1" | "P2";

export interface ExpertCheckIssue {
  id: string;
  severity: ExpertCheckSeverity;
  dimension: ExpertReviewDimensionId;
  message: string;
  suggestedFix?: string;
}

/**
 * Contexto de la sesión a revisar: los parámetros con los que se generó (o
 * los declarados por el coach al pulir una edición manual). `isVariation`
 * activa el check de "main preservado" (solo aplica a variaciones que atan un
 * main base intocable).
 */
export interface ExpertCheckContext {
  /** Zona principal DECLARADA por el coach/generador (p.ej. "Z4"). */
  declaredZone?: string | null;
  /** Nivel del atleta N1..N10 (calibra el rango de volumen esperado). */
  levelN?: number;
  /** Material que el coach puso a disposición (si restringe). */
  equipmentAvailable?: SwimEquipment[];
  /** ¿Es una variación que debe preservar un main base? */
  isVariation?: boolean;
  /** Volumen (m) del main BASE a preservar (solo variaciones). */
  baseMainVolumeM?: number;
  /** Zona del main BASE a preservar (solo variaciones). */
  baseMainZone?: string | null;
}

/* ========================================================================== */
/* Helpers de recorrido de estructura (mismos que scripts/eval/swim-quality-battery.ts) */
/* ========================================================================== */

function zoneVolume(structure: WorkoutStructure, zone: string): number {
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m && s.target?.zone === zone) {
        total += s.distance_m * mult;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/** Exportado para reuso en `session-quality-rubric.ts` (descriptor de riqueza, Eje B). */
export interface StructMeta {
  strokes: Set<string>;
  modes: Set<string>;
  equip: Set<string>;
}

/** Exportado para reuso en `session-quality-rubric.ts` (descriptor de riqueza, Eje B). */
export function collectFromStructure(structure: WorkoutStructure): StructMeta {
  const strokes = new Set<string>();
  const modes = new Set<string>();
  const equip = new Set<string>();
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") {
        if (s.stroke) strokes.add(s.stroke);
        if (s.mode) modes.add(s.mode);
        for (const e of s.equipment ?? []) equip.add(e);
      }
    }
  };
  visit(structure.steps);
  return { strokes, modes, equip };
}

/** Volumen (m) de la cola continua en Z1 al final de la estructura (vuelta a la calma). */
function trailingCooldownVolume(structure: WorkoutStructure): number {
  const leaves: Array<{ zone: string | null; dist: number }> = [];
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m) {
        leaves.push({ zone: s.target?.zone ?? null, dist: s.distance_m * mult });
      }
    }
  };
  visit(structure.steps, 1);
  let vol = 0;
  for (let i = leaves.length - 1; i >= 0; i--) {
    if (leaves[i].zone === "Z1") vol += leaves[i].dist;
    else break;
  }
  return vol;
}

/**
 * Volumen (m) PREVIO a la primera aparición de `mainZone` en la estructura —
 * calentamiento + técnica + priming/pre-serie combinados (mismo denominador
 * que usa `warmupGuidanceForLevel`: las 3 fases juntas son el "calentamiento"
 * a efectos del piso/techo, `estructura-sesion-validez.md` §1.1/§1.4). Mismo
 * patrón de recorrido que `trailingCooldownVolume`, en dirección opuesta.
 */
function leadingWarmupVolume(structure: WorkoutStructure, mainZone: string): number {
  const leaves: Array<{ zone: string | null; dist: number }> = [];
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children, mult * (s.reps ?? 1));
      else if (s.type === "interval" && s.distance_m) {
        leaves.push({ zone: s.target?.zone ?? null, dist: s.distance_m * mult });
      }
    }
  };
  visit(structure.steps, 1);
  let vol = 0;
  for (const leaf of leaves) {
    if (leaf.zone === mainZone) break;
    vol += leaf.dist;
  }
  return vol;
}

/** Zonas donde el descanso escala fuerte con el sistema energético (VO2max/velocidad). */
function isRestSensitiveZone(zone: string): boolean {
  return zone === "Z5" || zone === "Z6" || zone === "Z7" || zone === "Z8";
}

/**
 * Tolerancia sobre el descanso "de coach" (`restSecondsForRep`, tabla
 * `ZONE_REST_MULTIPLIER` de `session-validity.ts`) antes de marcarlo como
 * demasiado corto. `[heuristica]`: el umbral exacto del 70% no está medido —
 * la tabla en sí (dirección + magnitud moderada) SÍ lo está (Buchheit &
 * Laursen 2013, Bogdanis 1995/1996) — el margen es deliberadamente holgado
 * para no penalizar variación razonable de un coach real (la doctrina da
 * RANGOS, `restSecondsForRep` da un único punto de referencia).
 */
const REST_TOLERANCE = 0.7;

/**
 * Descansos demasiado cortos en zonas Z5-Z8 (VO2max / velocidad-glucolítico —
 * NO «aláctico»: la etiqueta se retiró de la casa el 2026-08-29 porque está
 * medida como falsa a cualquier duración, ver
 * `docs/metodologias/estructura-sesion-validez.md` §3.3), la
 * generalización NUEVA de la tabla de descansos más allá de Z4
 * (`estructura-sesion-validez.md` §3, A6). Solo mira el patrón MÁS común
 * (`interval` seguido de un `rest` hermano en el mismo array — el que usan
 * `main-patterns.ts` y el generador): no intenta ser exhaustivo con formas
 * exóticas (roto/compuesto anidado con descansos internos distintos), es un
 * check de Eje A con severidad moderada, no un parser completo.
 */
function restCoherenceIssues(structure: WorkoutStructure): ExpertCheckIssue[] {
  const found: ExpertCheckIssue[] = [];
  const visit = (steps: Step[]) => {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step.type === "repeat" && step.children) {
        visit(step.children);
        continue;
      }
      if (
        step.type !== "interval" ||
        typeof step.distance_m !== "number" ||
        !step.target?.zone ||
        !isRestSensitiveZone(step.target.zone)
      ) {
        continue;
      }
      const next = steps[i + 1];
      if (!next || next.type !== "rest" || typeof next.duration_s !== "number") continue;
      const zone = step.target.zone;
      const expected = restSecondsForRep(step.distance_m, zone);
      const minAcceptable = expected * REST_TOLERANCE;
      if (next.duration_s < minAcceptable) {
        found.push({
          id: "descanso_corto_zona_alta",
          severity: "P1",
          dimension: "realismo",
          message: `Descanso de ${next.duration_s}s tras ${step.distance_m} m en ${zone}: muy por debajo de lo coherente con ese sistema energético (referencia ~${Math.round(expected)}s, tabla de descansos por zona — Buchheit & Laursen 2013, Bogdanis 1995/1996).`,
          suggestedFix: `Alarga el descanso a ~${Math.round(expected)}s: un descanso demasiado corto en ${zone} desplaza el estímulo real hacia otro sistema energético (más glucolítico/láctico) en vez del que declara la sesión.`,
        });
      }
    }
  };
  visit(structure.steps);
  return found;
}

/**
 * Aviso SUAVE (nunca bloqueo duro, `estructura-sesion-validez.md` §1.3): el
 * texto de la sesión (rationale o nota del segmento de cooldown) sobre-vende
 * el efecto de la vuelta a la calma (p.ej. "previene lesiones"). Usa
 * `containsCooldownOversell` de `session-validity.ts` — es un matching de
 * SUBCADENA con falsos positivos conocidos por negación (ver JSDoc de esa
 * función); por eso es SIEMPRE P2, nunca P0/P1.
 */
function cooldownOversellIssue(session: {
  rationale?: string;
  segments?: ReadonlyArray<{ role: string; note?: string }>;
}): ExpertCheckIssue | null {
  const texts: string[] = [];
  if (session.rationale) texts.push(session.rationale);
  for (const seg of session.segments ?? []) {
    if (seg.role === "cooldown" && seg.note) texts.push(seg.note);
  }
  const offending = texts.find((t) => containsCooldownOversell(t));
  if (!offending) return null;
  return {
    id: "cooldown_oversell",
    severity: "P2",
    dimension: "realismo",
    message: `El texto de la sesión sobre-vende el efecto de la vuelta a la calma: "${offending}". La evidencia consistente (Van Hooren & Peake 2018) es solo el aclarado de lactato; NO está bien respaldado como prevención de lesión/agujetas ni como mejora del rendimiento del día siguiente.`,
    suggestedFix: `Reformula el rationale/nota sin prometer más de lo que respalda la evidencia, p.ej.: "${COOLDOWN_RATIONALE_HONEST}".`,
  };
}

/**
 * Material coherente con el modo, sobre la estructura ENSAMBLADA (misma
 * lógica que `equipmentCoherent` de la batería de calidad):
 * - patada con material → debe llevar tabla.
 * - brazada con material → debe llevar pull_buoy o palas.
 * - combinaciones imposibles en el MISMO set: palas+snorkel, palas+tabla,
 *   pull_buoy+tabla.
 * - NUNCA ≥3 equipos en la misma serie.
 * - equipo presente sin `mode` declarado → kit sin sentido.
 */
function equipmentIssuesFor(step: Step): string[] {
  const problems: string[] = [];
  const eq = step.equipment ?? [];
  if (eq.length === 0) return problems;
  if (step.mode === "patada" && !eq.includes("tabla")) {
    problems.push("patada sin tabla en el material");
  }
  if (step.mode === "brazada" && !eq.includes("pull_buoy") && !eq.includes("palas")) {
    problems.push("brazada sin pull_buoy ni palas en el material");
  }
  if (eq.includes("palas") && eq.includes("snorkel")) problems.push("palas+snorkel combinados");
  if (eq.includes("palas") && eq.includes("tabla")) problems.push("palas+tabla combinados");
  if (eq.includes("pull_buoy") && eq.includes("tabla")) {
    problems.push("pull_buoy+tabla combinados");
  }
  if (eq.length >= 3) problems.push(`≥3 equipos en la misma serie (${eq.join(", ")})`);
  if (eq.length > 0 && !step.mode) problems.push("material sin modo (mode) declarado");
  return problems;
}

function materialCoherenceIssues(structure: WorkoutStructure): string[] {
  const found: string[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat" && s.children) visit(s.children);
      else if (s.type === "interval") found.push(...equipmentIssuesFor(s));
    }
  };
  visit(structure.steps);
  return found;
}

/* ========================================================================== */
/* Rango de volumen esperado por nivel (±20%, fuente única en session-validity) */
/* ========================================================================== */

// Re-exportado para compatibilidad: esta fórmula vivía duplicada aquí (como
// `volumeRangeForLevel`) y en `swim-generator.ts` (como
// `sessionVolumeRangeForLevel`) — dos nombres para el MISMO cálculo, porque
// este fichero ya importa de `swim-generator.ts` y ese no podía importar de
// vuelta (ciclo). Ahora vive UNA sola vez en `session-validity.ts` (módulo
// hoja, sin dependencias); este fichero re-exporta bajo el nombre histórico
// `volumeRangeForLevel` para no romper `expert-checks.test.ts` /
// `swim-generator.test.ts`.
export { sessionVolumeRangeForLevel as volumeRangeForLevel } from "@/lib/ai/swim/session-validity";

/* ========================================================================== */
/* runExpertChecks                                                             */
/* ========================================================================== */

/**
 * Corre todos los checks deterministas sobre una sesión propuesta. Puro: no
 * llama al LLM ni hace I/O. `session` es lo que devuelven los generadores
 * (`SwimSessionProposal`) o una edición equivalente del coach.
 *
 * `rationale`/`segments` son OPCIONALES (ampliación F1b, retrocompatible: los
 * llamadores existentes que solo pasan `structure`/`warnings` siguen
 * compilando) — alimentan el aviso suave de sobreventa del cooldown (§1.3),
 * que necesita leer texto, no solo la estructura.
 */
export function runExpertChecks(
  session: Pick<SwimSessionProposal, "structure" | "warnings"> &
    Partial<Pick<SwimSessionProposal, "rationale" | "segments">>,
  ctx: ExpertCheckContext = {},
): ExpertCheckIssue[] {
  const issues: ExpertCheckIssue[] = [];
  const { structure } = session;

  // ── P0: estructura inválida / no parseable ────────────────────────────────
  if (!isValidStructure(structure) || structure.steps.length === 0) {
    issues.push({
      id: "estructura_invalida",
      severity: "P0",
      dimension: "coherencia",
      message: "La estructura de la sesión no es válida o no tiene pasos (falló el parseo).",
      suggestedFix: "Revisa la notación de cada segmento; corrige lo que no parsea antes de continuar.",
    });
    // Sin estructura válida el resto de checks no tienen sentido.
    return issues;
  }

  // ── Warnings de ensamblado (segmentos no parseables) → P0 (bloquea) ───────
  if (session.warnings.some((w) => /no parseable/i.test(w))) {
    issues.push({
      id: "segmento_no_parseable",
      severity: "P0",
      dimension: "coherencia",
      message: `La sesión tiene segmentos que no se pudieron parsear: ${session.warnings
        .filter((w) => /no parseable/i.test(w))
        .join(" ")}`,
      suggestedFix: "Reescribe el segmento en notación numérica limpia (sin palabras en \"text\").",
    });
  }

  const total = summarizeWorkload(structure).total_distance_m;
  const meta = collectFromStructure(structure);

  // ── P1: zona del main ≠ zona declarada ────────────────────────────────────
  if (ctx.declaredZone) {
    const mainVol = zoneVolume(structure, ctx.declaredZone);
    if (mainVol === 0) {
      issues.push({
        id: "zona_main_incorrecta",
        severity: "P1",
        dimension: "ataca_objetivo",
        message: `No hay volumen en la zona principal declarada (${ctx.declaredZone}): la serie principal no ataca la zona pedida.`,
        suggestedFix: `Ajusta la serie principal para que su target.zone sea ${ctx.declaredZone}.`,
      });
    } else {
      // ── P1: calentamiento fuera de [piso, techo] (solo tiene sentido si el
      // main SÍ existe — si no, ya lo cubre zona_main_incorrecta arriba).
      // `estructura-sesion-validez.md` §1.1/§7.2 (A1): piso YA vigente
      // (doctrina Z4 §5), techo NUEVO (Neiva et al. 2015: calentar de más
      // también perjudica). Calentamiento = todo lo previo a la primera
      // aparición de la zona del main (soltar + técnica + priming, mismo
      // denominador que `warmupGuidanceForLevel`).
      const warmupVol = leadingWarmupVolume(structure, ctx.declaredZone);
      if (isWarmupVolumeInsufficient(warmupVol)) {
        issues.push({
          id: "calentamiento_insuficiente",
          severity: "P1",
          dimension: "progresion_intensidad",
          message: `Calentamiento de solo ${warmupVol} m, por debajo del piso de ${WARMUP_VOLUME_FLOOR_M} m (doctrina umbral-natacion-z4.md §5).`,
          suggestedFix: `Alarga el calentamiento (soltar + técnica + priming) a ≥${WARMUP_VOLUME_FLOOR_M} m antes de la serie principal.`,
        });
      } else if (isWarmupShareExcessive(warmupVol, total)) {
        const pct = total > 0 ? Math.round((warmupVol / total) * 100) : 0;
        const ceilingPct = Math.round(WARMUP_VOLUME_SHARE_CEILING * 100);
        issues.push({
          id: "calentamiento_excesivo",
          severity: "P1",
          dimension: "progresion_intensidad",
          message: `Calentamiento de ${warmupVol} m = ${pct}% del volumen total, por encima del techo del ${ceilingPct}% (Neiva et al. 2015: calentar de más también perjudica el rendimiento — no es "más seguridad").`,
          suggestedFix: `Recorta el calentamiento a ≤${ceilingPct}% del volumen total; usa el resto para la serie principal.`,
        });
      }
    }
  }

  // ── P1: volumen fuera del rango del nivel ─────────────────────────────────
  if (ctx.levelN !== undefined) {
    const { min, max } = sessionVolumeRangeForLevel(ctx.levelN);
    if (total > 0 && (total < min || total > max)) {
      issues.push({
        id: "volumen_fuera_de_rango",
        severity: "P1",
        dimension: "realismo",
        message: `Volumen total ${total} m fuera del rango esperado para N${ctx.levelN} (${min}-${max} m).`,
        suggestedFix: "Ajusta el volumen total (nº de repeticiones o distancia por serie) al rango del nivel.",
      });
    }
  }

  // ── P1: cooldown demasiado corto tras Z4+ ─────────────────────────────────
  const mainIsHighIntensity = isHighIntensityZone(ctx.declaredZone ?? ctx.baseMainZone ?? undefined);
  if (mainIsHighIntensity) {
    const cdVol = trailingCooldownVolume(structure);
    // La misma cifra que el generador y el prompt (`vueltaMinimaTras`): 300 tras Z4-Z5, 400 tras Z6+.
    const cdMin = vueltaMinimaTras(ctx.declaredZone ?? ctx.baseMainZone);
    if (cdVol < cdMin) {
      issues.push({
        id: "cooldown_corto_tras_alta_intensidad",
        severity: "P1",
        dimension: "progresion_intensidad",
        message: `Vuelta a la calma de solo ${cdVol} m tras una serie principal de alta intensidad (${
          ctx.declaredZone ?? ctx.baseMainZone
        }): se requiere ${cooldownRequirementForZone(ctx.declaredZone ?? ctx.baseMainZone)}.`,
        suggestedFix: `Alarga la vuelta a la calma a ≥${cdMin} m en Z1 para limpiar lactato.`,
      });
    }
  }

  // ── P2: aviso SUAVE de sobreventa del rationale/nota de la vuelta a la
  // calma (§1.3) — NUNCA bloqueo duro, ver `cooldownOversellIssue`.
  const oversellIssue = cooldownOversellIssue(session);
  if (oversellIssue) issues.push(oversellIssue);

  // ── P1: tramo continuo >800 m en zona de umbral+ sin fraccionar ───────────
  // Ya vigente en GENERACIÓN (`capContinuousUmbral`, defensa en profundidad de
  // `main-patterns.ts`); aquí se REUTILIZA en modo solo-lectura (se descarta
  // la estructura reescrita, solo interesan los avisos) para verificar
  // también sesiones que no pasaron por ese pipeline (editadas a mano,
  // importadas, catálogo). `estructura-sesion-validez.md` A7 (Alta certeza,
  // Nikitakis 2019).
  const continuousCheck = capContinuousUmbral(structure, structure.pool_length_m ?? 25);
  if (continuousCheck.warnings.length > 0) {
    issues.push({
      id: "continuo_excesivo_zona_alta",
      severity: "P1",
      dimension: "realismo",
      message: `Tramo(s) continuo(s) >800 m en zona de umbral+ (Z4+) sin fraccionar: ${continuousCheck.warnings.join(" ")}`,
      suggestedFix: "Fracciona cualquier tramo >800 m en Z4+ en repeticiones con descanso (p.ej. 2x400 en vez de 1x800+).",
    });
  }

  // ── P1: descanso demasiado corto en zonas Z5-Z8 (VO2max/velocidad) ────────
  issues.push(...restCoherenceIssues(structure));

  // ── P1/P2: incoherencia de material ───────────────────────────────────────
  const materialProblems = materialCoherenceIssues(structure);
  for (const problem of materialProblems) {
    const isSevere = /combinados|≥3 equipos/.test(problem);
    issues.push({
      id: "material_incoherente",
      severity: isSevere ? "P1" : "P2",
      dimension: "realismo",
      message: `Incoherencia de material: ${problem}.`,
      suggestedFix: "Usa combinaciones de material coherentes con el modo (patada→tabla, brazada→pull_buoy/palas); evita ≥3 equipos a la vez.",
    });
  }

  // ── P2: material fuera del disponible ─────────────────────────────────────
  if (ctx.equipmentAvailable && ctx.equipmentAvailable.length > 0) {
    const allowed = new Set(ctx.equipmentAvailable);
    const offenders = new Set<string>();
    const visit = (steps: Step[]) => {
      for (const s of steps) {
        if (s.type === "repeat" && s.children) visit(s.children);
        else if (s.type === "interval") {
          for (const e of s.equipment ?? []) if (!allowed.has(e)) offenders.add(e);
        }
      }
    };
    visit(structure.steps);
    if (offenders.size > 0) {
      issues.push({
        id: "material_no_disponible",
        severity: "P2",
        dimension: "realismo",
        message: `Usa material fuera de lo disponible: ${Array.from(offenders).join(", ")}.`,
        suggestedFix: "Sustituye ese material por alguno de la lista disponible del coach.",
      });
    }
  }

  // ── P2: poca variedad ──────────────────────────────────────────────────────
  if (meta.strokes.size <= 1 && meta.modes.size <= 1) {
    issues.push({
      id: "poca_variedad",
      severity: "P2",
      dimension: "variedad",
      message: "La sesión es monótona: un solo estilo y un solo modo en toda la sesión.",
      suggestedFix: "Alterna estilos (espalda/braza/mariposa/estilos) o modos (patada/brazada/técnica) en alguna serie.",
    });
  }

  // ── P1: (variación) main no preservado ────────────────────────────────────
  if (ctx.isVariation && ctx.baseMainZone) {
    const preservedVol = zoneVolume(structure, ctx.baseMainZone);
    const baseVol = ctx.baseMainVolumeM ?? 0;
    if (baseVol > 0 && preservedVol < baseVol) {
      issues.push({
        id: "main_no_preservado",
        severity: "P1",
        dimension: "ataca_objetivo",
        message: `El volumen del main (${ctx.baseMainZone}) no se preservó: esperado ${baseVol} m, encontrado ${preservedVol} m.`,
        suggestedFix: "Reinserta el main base verbatim (misma zona y volumen); el trabajo correctivo va SOLO alrededor.",
      });
    }
    if (isCorrectiveInflated(total, baseVol)) {
      issues.push({
        id: "correctivo_inflado",
        severity: "P2",
        dimension: "realismo",
        message: `El trabajo correctivo infló el volumen (${total} m sobre un main de ${baseVol} m): supera ~3× el main.`,
        suggestedFix: "Recorta el trabajo correctivo a ≤ ~2,5-3× el volumen del main.",
      });
    }
  }

  return issues;
}
