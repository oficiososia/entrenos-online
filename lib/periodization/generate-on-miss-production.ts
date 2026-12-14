/**
 * generate-on-miss-production.ts — CABLEADO REAL del PATH B: qué generador
 * atiende cada disciplina cuando el interruptor (`path-b-config.ts`) está
 * encendido.
 *
 * Este módulo es el ÚNICO del motor de la Foto que importa generadores de IA,
 * y por eso solo se carga por `await import(...)` desde `foto-fill-core.ts`
 * cuando `isPathBEnabled()` es true. Con el interruptor apagado, ni el módulo
 * ni `@ai-sdk/openai` entran en el grafo: el motor sigue corriendo desde
 * `scripts/eval`, fuera de Next, exactamente como hoy.
 *
 * ── LOS TRES GENERADORES, Y NINGUNO ES NUEVO ───────────────────────────────
 *  · **natación** → `generateSwimSession` (lib/ai/swim-generator.ts). Genera la
 *    sesión ENTERA desde cero para una coordenada, que es justo lo que el hueco
 *    pide. Mapeo idéntico al del hook ya probado: se reutiliza literalmente su
 *    `proposalToGeneratedSession` (swim-generate-hook.ts), sin tocarlo.
 *  · **ciclismo** y **carrera** → `findOrGenerateRung` (lib/ai/rung-generator.ts).
 *    Busca primero en la celda y, si no hay nada dentro de tolerancia, genera un
 *    peldaño con la ley dura de la doctrina y lo VERIFICA (dureza, volumen,
 *    <30 repes, tope de tramo continuo).
 *
 * ── LÍMITE CONOCIDO Y DECLARADO (bici/carrera) ─────────────────────────────
 * `findOrGenerateRung` exige que la CELDA (disciplina × zona × objetivo ×
 * nivel) exista en `workout_blocks`: de ahí saca los hermanos que fijan
 * mecánica, volumen ancla y distancias legales. En un hueco de PATH B
 * *canónico* —una (disciplina, zona) SIN ningún bloque, como bici Z3— esa celda
 * no existe y el generador lanza; el hook lo captura y DECLINA, así que el
 * motor degrada como hoy. Es decir: hoy bici/carrera generan cuando la celda
 * existe pero su contenido no sirve, y no cuando la zona está entera vacía.
 * **No se ha escrito un generador nuevo para taparlo a propósito** (habría sido
 * doctrina inventada sin el visto bueno del entrenador); queda declarado aquí y
 * en el informe. El día que exista un generador de sesión desde cero para
 * bici/carrera, cablearlo es cambiar la entrada de este registro.
 *
 * ── CUOTA DE IA POR GENERACIÓN (auditoría ronda 2, R2-M2) ──────────────────
 * Un solo «Rellenar foto» (o dial, modo de mesociclo, objetivo del periodo,
 * «Actualizar sesiones») puede pedir UNA generación por casilla que falte, así
 * que la cuota del entrenador (`lib/ai/cuota.ts`) se mira ANTES DE CADA
 * generación, no una vez a la entrada de la acción: así se corta a mitad de un
 * relleno grande. Agotada (o sin usuario en la sesión), el generador DECLINA y
 * esa casilla degrada como con el interruptor apagado; el resto del relleno,
 * que no es IA, sigue. Aquí y no en las acciones porque es el único punto por
 * el que pasan los seis llamantes. Solo con la bandera `AI_CUOTA_TODAS`
 * encendida (por defecto apagada: el relleno se comporta como antes).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { GeneratedSession } from "./resolve-catalog-workout";
import type {
  DisciplineSessionGenerator,
  GenerateOnMissDeps,
  GenerateSessionRequest,
} from "./generate-on-miss-hook";
import { makeGenerateOnMissHook } from "./generate-on-miss-hook";
import { cuotaEnTodasLasEntradas, errorSiCuotaAgotada } from "@/lib/ai/cuota";
import {
  PATH_B_DEFAULT_LEVEL_N,
  PATH_B_DEFAULT_OBJECTIVE_CODE,
  PATH_B_RUNG_TARGET_HARDNESS,
  PATH_B_TIMEOUT_MS,
} from "./path-b-config";
import type { GenerateOnMissHook } from "./resolve-catalog-workout";

type Db = SupabaseClient<Database>;

export interface ProductionHookContext {
  disciplineCodeById: ReadonlyMap<number, string>;
  objectiveCodeById: ReadonlyMap<number, string>;
  levelNById: ReadonlyMap<number, number>;
  /** Longitud de piscina del atleta (m). Ausente = el default del generador. */
  poolLengthM?: number;
  /** Metodología activa del atleta: ancla el RAG al deporte + la escuela. */
  methodologyCode?: string;
  /** Telemetría opcional de declinaciones. */
  onDecline?: GenerateOnMissDeps["onDecline"];
}

/** natación → `generateSwimSession`, con el mapeo del hook ya probado. */
export function swimSessionGenerator(
  supabase: Db,
  ctx: Pick<ProductionHookContext, "poolLengthM" | "methodologyCode">,
): DisciplineSessionGenerator {
  return async (req: GenerateSessionRequest): Promise<GeneratedSession | null> => {
    const [{ generateSwimSession }, { proposalToGeneratedSession }] = await Promise.all([
      import("@/lib/ai/swim-generator"),
      import("./swim-generate-hook"),
    ]);
    const proposal = await generateSwimSession(
      supabase,
      {
        objective_code: req.objectiveCode,
        zone_code: req.zoneCode,
        level_n: req.levelN,
        ...(ctx.poolLengthM != null ? { pool_length_m: ctx.poolLengthM } : {}),
        ...(ctx.methodologyCode ? { methodologyCode: ctx.methodologyCode } : {}),
      },
      { timeoutMs: PATH_B_TIMEOUT_MS, usageTool: "motor_path_b" },
    );
    // Misma guarda que el hook de natación: sin volumen en la zona pedida no
    // hay estímulo, y una sesión vacía en la zona es peor que degradar.
    if (!proposal || proposal.main_zone_volume_m <= 0) return null;
    return proposalToGeneratedSession(proposal, req);
  };
}

/** ciclismo/carrera → `findOrGenerateRung` (ver el límite conocido de la cabecera). */
export function rungSessionGenerator(supabase: Db): DisciplineSessionGenerator {
  return async (req: GenerateSessionRequest): Promise<GeneratedSession | null> => {
    const { findOrGenerateRung } = await import("@/lib/ai/rung-generator");
    const proposal = await findOrGenerateRung(
      supabase,
      {
        discipline_code: req.disciplineCode as "ciclismo" | "carrera" | "natacion",
        zone_code: req.zoneCode,
        objective_code: req.objectiveCode,
        level_n: req.levelN,
        durezaObjetivo: PATH_B_RUNG_TARGET_HARDNESS,
      },
      { timeoutMs: PATH_B_TIMEOUT_MS, usageTool: "motor_path_b" },
    );
    // `origen:'catalogo'` significa que el peldaño YA existe en el catálogo: si
    // el resolver no lo encontró es que no era de esta coordenada, así que
    // servirlo por aquí sería colar contenido por la puerta de atrás. Declina.
    if (!proposal || proposal.origen === "catalogo") return null;
    return {
      structure: proposal.structure,
      zoneCode: req.zoneCode,
      objectiveId: req.objectiveId,
      levelId: req.levelId,
      // El generador no emite TSS: la carga se pondera aguas abajo por la zona
      // ENTREGADA (que aquí es la CORRECTA), así que null es honesto.
      estimatedTss: null,
      meta: {
        rationale: `Peldaño generado con dureza objetivo ${PATH_B_RUNG_TARGET_HARDNESS} (desviación ${proposal.desviacion.toFixed(3)}).`,
        warnings: proposal.avisos,
        texto: proposal.texto,
        hardness: proposal.metrics.hardness,
      },
    };
  };
}

/**
 * Envuelve un generador para que mire la cuota de IA del usuario de la sesión
 * ANTES de cada generación. Sin usuario o con la cuota agotada, `null` (declina).
 * El usuario se lee una vez por hook (un relleno); la cuota, cada vez. Con la
 * bandera `AI_CUOTA_TODAS` apagada (por defecto) no mira nada: como antes.
 */
export function conCuotaDeIA(supabase: Db, generar: DisciplineSessionGenerator): DisciplineSessionGenerator {
  let usuario: Promise<string | null> | null = null;
  const quien = () =>
    (usuario ??= supabase.auth
      .getUser()
      .then(({ data }) => data.user?.id ?? null)
      .catch(() => null));
  return async (req) => {
    if (!cuotaEnTodasLasEntradas()) return generar(req);
    const userId = await quien();
    if (!userId) return null;
    if (await errorSiCuotaAgotada(supabase, userId)) return null;
    return generar(req);
  };
}

/**
 * El hook de producción de las TRES disciplinas. Se llama SOLO con el
 * interruptor encendido (`isPathBEnabled()`), desde `fillFotoGridCore`.
 */
export function buildProductionGenerateOnMissHook(
  supabase: Db,
  ctx: ProductionHookContext,
): GenerateOnMissHook {
  return makeGenerateOnMissHook({
    generators: {
      natacion: conCuotaDeIA(supabase, swimSessionGenerator(supabase, ctx)),
      ciclismo: conCuotaDeIA(supabase, rungSessionGenerator(supabase)),
      carrera: conCuotaDeIA(supabase, rungSessionGenerator(supabase)),
    },
    disciplineCodeById: ctx.disciplineCodeById,
    objectiveCodeById: ctx.objectiveCodeById,
    levelNById: ctx.levelNById,
    defaultObjectiveCode: PATH_B_DEFAULT_OBJECTIVE_CODE,
    defaultLevelN: PATH_B_DEFAULT_LEVEL_N,
    timeoutMs: PATH_B_TIMEOUT_MS,
    ...(ctx.onDecline ? { onDecline: ctx.onDecline } : {}),
  });
}
