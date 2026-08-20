/**
 * generate-on-miss-hook.ts — ADAPTADOR GENÉRICO entre el resolver PURO de
 * coordenadas (`resolve-catalog-workout.ts`) y los generadores REALES de las
 * TRES disciplinas.
 *
 * ── POR QUÉ EXISTE, HABIENDO YA UN `swim-generate-hook.ts` ─────────────────
 * Aquel adaptador ya decía en su propio docblock que *"la mecánica del resolver
 * es genérica: cablear bici/carrera es añadir su generador en un hook, no tocar
 * el resolver"*. Esto es exactamente eso: el MISMO contrato, con un REGISTRO de
 * generadores por disciplina en vez de un único gate de natación. El hook de
 * natación NO se toca (funciona y tiene tests): su generador entra aquí como
 * una entrada más del registro, con el mismo mapeo
 * (`proposalToGeneratedSession`) que ya usaba.
 *
 * ── CONTRATO, HEREDADO Y NO NEGOCIABLE: EL HOOK NUNCA LANZA ────────────────
 * Un fallo del LLM, un timeout, una disciplina sin generador o una sesión sin
 * volumen REAL en la zona pedida DECLINAN (devuelven `null`) y el resolver
 * degrada a la zona adyacente, como siempre. Rellenar la foto no puede
 * romperse nunca por esto: en el peor caso, el plan sale como salía hoy.
 *
 * PURO respecto a la IA: este módulo no importa ningún generador. Los
 * generadores se INYECTAN (`deps.generators`), así que es testeable sin LLM y
 * no arrastra `@ai-sdk/openai` a `assign-catalog-workouts` (que debe seguir
 * corriendo desde `scripts/eval`, fuera de Next). El cableado real vive en
 * `generate-on-miss-production.ts`, que solo se carga si el interruptor está
 * encendido.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import type {
  GeneratedSession,
  GenerateOnMissCoord,
  GenerateOnMissHook,
} from "./resolve-catalog-workout";
import {
  PATH_B_DEFAULT_LEVEL_N,
  PATH_B_DEFAULT_OBJECTIVE_CODE,
  PATH_B_TIMEOUT_MS,
} from "./path-b-config";

/**
 * Coordenada del hueco TRADUCIDA a códigos (lo que los generadores esperan).
 * Extiende la coordenada en IDs para que un generador que los necesite los
 * tenga a mano sin volver a consultar nada.
 */
export interface GenerateSessionRequest extends GenerateOnMissCoord {
  /** "natacion" | "ciclismo" | "carrera" (código de `disciplines.code`). */
  disciplineCode: string;
  /** Código de `objectives.code`, o el default de doctrina si la coordenada no trae. */
  objectiveCode: string;
  /** Nivel N del atleta para ESTA disciplina, o el default de doctrina. */
  levelN: number;
}

/**
 * Generador de UNA disciplina. Devuelve la sesión PROVISIONAL en la zona
 * CORRECTA, o `null` para DECLINAR. Puede lanzar: el hook lo captura.
 */
export type DisciplineSessionGenerator = (
  req: GenerateSessionRequest,
) => Promise<GeneratedSession | null>;

/** Por qué se declinó. Telemetría honesta; nunca cambia el comportamiento. */
export type GenerateDeclineReason =
  | "disciplina_desconocida"
  | "sin_generador"
  | "timeout"
  | "error"
  | "sesion_vacia";

export interface GenerateOnMissDeps {
  /**
   * Registro código de disciplina → generador. Una disciplina AUSENTE del
   * registro DECLINA (degrada como siempre): cablear una disciplina nueva es
   * añadir su entrada aquí, nada más.
   */
  generators: Readonly<Record<string, DisciplineSessionGenerator>>;
  /** id→código de disciplina (`disciplines`). */
  disciplineCodeById: ReadonlyMap<number, string>;
  /** id→código de objetivo (`objectives`). */
  objectiveCodeById: ReadonlyMap<number, string>;
  /** levelId→N (`athlete_levels`). */
  levelNById: ReadonlyMap<number, number>;
  /** Default si la coordenada no trae objetivo (doctrina, path-b-config). */
  defaultObjectiveCode?: string;
  /** Default si la coordenada no trae nivel (doctrina, path-b-config). */
  defaultLevelN?: number;
  /** Tope por generación (doctrina, path-b-config). Vencer NO es error: declina. */
  timeoutMs?: number;
  /** Telemetría opcional. Si lanza, se ignora: el hook nunca puede romper. */
  onDecline?: (reason: GenerateDeclineReason, coord: GenerateOnMissCoord) => void;
}

/**
 * ¿Esta estructura tiene volumen REAL en la zona pedida? Guarda equivalente a
 * la del hook de natación (`main_zone_volume_m > 0`), pero genérica: recorre el
 * árbol de pasos buscando un `interval`/`ramp` con duración o distancia > 0
 * cuya zona objetivo sea la pedida. Sin esto, un generador podría entregar una
 * sesión "de Z4" sin un solo metro en Z4 — precisamente el hueco que se quería
 * tapar. Exportada para poder testearla suelta.
 */
export function hasVolumeInZone(
  structure: WorkoutStructure | null | undefined,
  zoneCode: string,
): boolean {
  if (!structure || !Array.isArray(structure.steps)) return false;
  const wanted = zoneCode.trim().toUpperCase();
  const size = (s: Step): number => (s.distance_m ?? 0) + (s.duration_s ?? 0);
  const visit = (steps: Step[] | undefined): boolean => {
    if (!Array.isArray(steps)) return false;
    for (const s of steps) {
      if (!s || typeof s !== "object") continue;
      if (s.type === "repeat") {
        if (visit(s.children)) return true;
        continue;
      }
      if (s.type === "rest") continue;
      const zones = [s.target?.zone, s.ramp_to?.zone, s.ramp_from?.zone];
      if (
        zones.some((z) => typeof z === "string" && z.trim().toUpperCase() === wanted) &&
        size(s) > 0
      ) {
        return true;
      }
    }
    return false;
  };
  return visit(structure.steps);
}

/** Corre `p` con tope de tiempo. Vencido = `null` (declina), nunca lanza. */
async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Construye el `GenerateOnMissHook` de las TRES disciplinas. Declina (→ el
 * resolver degrada) cuando: la disciplina no está en el registro, el generador
 * falla o vence el timeout, o la sesión sale sin volumen real en la zona
 * pedida. **Nunca lanza.**
 */
export function makeGenerateOnMissHook(deps: GenerateOnMissDeps): GenerateOnMissHook {
  const timeoutMs = deps.timeoutMs ?? PATH_B_TIMEOUT_MS;
  const decline = (reason: GenerateDeclineReason, coord: GenerateOnMissCoord): null => {
    try {
      deps.onDecline?.(reason, coord);
    } catch {
      // La telemetría JAMÁS puede tumbar la generación de un plan.
    }
    return null;
  };

  return async (coord: GenerateOnMissCoord): Promise<GeneratedSession | null> => {
    const disciplineCode = deps.disciplineCodeById.get(coord.disciplineId);
    if (!disciplineCode) return decline("disciplina_desconocida", coord);
    const generator = deps.generators[disciplineCode];
    if (!generator) return decline("sin_generador", coord);

    const objectiveCode =
      (coord.objectiveId != null ? deps.objectiveCodeById.get(coord.objectiveId) : undefined) ??
      deps.defaultObjectiveCode ??
      PATH_B_DEFAULT_OBJECTIVE_CODE;
    const levelN =
      (coord.levelId != null ? deps.levelNById.get(coord.levelId) : undefined) ??
      deps.defaultLevelN ??
      PATH_B_DEFAULT_LEVEL_N;

    let session: GeneratedSession | null = null;
    try {
      session = await withTimeout(
        generator({ ...coord, disciplineCode, objectiveCode, levelN }),
        timeoutMs,
      );
    } catch {
      return decline("error", coord);
    }
    // `null` aquí es a la vez "el generador declinó" y "venció el timeout": los
    // dos degradan igual, y distinguirlos exigiría una señal que el generador
    // no da. Se reporta como `timeout` por ser el caso que interesa vigilar.
    if (!session) return decline("timeout", coord);
    if (!hasVolumeInZone(session.structure, coord.zoneCode)) {
      return decline("sesion_vacia", coord);
    }
    // La zona ENTREGADA es SIEMPRE la pedida: es la razón de ser del PATH B.
    return { ...session, zoneCode: coord.zoneCode };
  };
}
