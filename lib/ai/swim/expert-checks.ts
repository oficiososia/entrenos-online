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
  isCorrectiveInflated,
  type SwimSessionProposal,
} from "@/lib/ai/swim-generator";
import type { ExpertReviewDimensionId } from "@/lib/ai/swim/expert-review-rubric";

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
/* Helpers de recorrido de estructura (mismos que swim-quality-battery.ts)     */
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

interface StructMeta {
  strokes: Set<string>;
  modes: Set<string>;
  equip: Set<string>;
}

function collectFromStructure(structure: WorkoutStructure): StructMeta {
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
/* Rango de volumen esperado por nivel (±20%, mismo criterio que el generador) */
/* ========================================================================== */

/** Volumen mínimo/máximo (m) razonable para una sesión de este nivel (±20% del típico). */
export function volumeRangeForLevel(levelN: number): { min: number; max: number } {
  const typical = 1200 + (Math.max(1, Math.min(10, Math.round(levelN))) - 1) * 350;
  return { min: Math.round(typical * 0.8), max: Math.round(typical * 1.2) };
}

/* ========================================================================== */
/* runExpertChecks                                                             */
/* ========================================================================== */

/**
 * Corre todos los checks deterministas sobre una sesión propuesta. Puro: no
 * llama al LLM ni hace I/O. `session` es lo que devuelven los generadores
 * (`SwimSessionProposal`) o una edición equivalente del coach.
 */
export function runExpertChecks(
  session: Pick<SwimSessionProposal, "structure" | "warnings">,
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
    }
  }

  // ── P1: volumen fuera del rango del nivel ─────────────────────────────────
  if (ctx.levelN !== undefined) {
    const { min, max } = volumeRangeForLevel(ctx.levelN);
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
    const cdMin = 300; // ver cooldownRequirementForZone: ≥300-400 m tras Z4+
    if (cdVol < cdMin) {
      issues.push({
        id: "cooldown_corto_tras_alta_intensidad",
        severity: "P1",
        dimension: "progresion_intensidad",
        message: `Vuelta a la calma de solo ${cdVol} m tras una serie principal de alta intensidad (${
          ctx.declaredZone ?? ctx.baseMainZone
        }): se requiere ${cooldownRequirementForZone(ctx.declaredZone ?? ctx.baseMainZone)}.`,
        suggestedFix: "Alarga la vuelta a la calma a ≥300-400 m en Z1 para limpiar lactato.",
      });
    }
  }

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
