/**
 * Familia de tools de natación del copiloto (export `swimTools`): generar y variar sesiones y bloques,
 * escaleras, transformar un entreno pegado, propuesta de calentamientos, bloque de técnica y editar una parte.
 * Las monta lib/ai/tools.ts dentro de `chatTools` y app/api/chat/route.ts las filtra por agente con
 * `agentToolNames`; las usa el agente de natación (NATACION_TOOLS en lib/ai/agent-tools.ts).
 * Los modelos que usan los generadores se configuran en lib/ai/model-config.ts.
 */
import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  SWIM_STROKES,
  SWIM_EQUIPMENT,
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import {
  generateSwimSession,
  generateSwimVariation,
  generateSwimBlock,
  generateSwimBlockVariation,
  generateSwimLadder,
  dominantZone,
  type SwimGenParams,
  type SwimBlockParams,
} from "@/lib/ai/swim-generator";
import { modelFor } from "@/lib/ai/model-config";
import { mensajeYRegistro } from "@/lib/errores-registro";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { parsePastedSwimWorkout } from "@/lib/ai/swim/paste-parse";
import {
  transformSwimWorkout,
  transformProposalText,
} from "@/lib/ai/swim/transform-workout";
import {
  proposeSwimWarmups,
  missingMetersQuestion,
} from "@/lib/ai/swim/warmup-proposals";
import { generateSwimTechniqueBlock } from "@/lib/ai/swim/technique-block";
import { carenciaConGuardadas } from "@/lib/athletes/tecnica-natacion";
import { leerTecnicaDelTurno } from "@/lib/athletes/tecnica-natacion-queries";
import { leerPiscinaDelTurno } from "@/lib/athletes/piscina-natacion-queries";
import { piscinaQueManda } from "@/lib/athletes/piscina-natacion";

/**
 * LA PISCINA DEL TURNO (17-oct): la que diga el coach (`pool_length_m`)
 * manda; si no dice ninguna y el turno es de un atleta o de un grupo con la
 * piscina guardada (`athletes`/`athlete_groups.pool_length_m`), ésa; si no, 25.
 * Sin la columna, 25 con aviso.
 */
async function piscinaParaElTurno(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { pool_length_m?: 25 | 50; athlete_id?: string; group_id?: string },
): Promise<{ piscina: 25 | 50; aviso: string | null; /** ¿la dijo el coach o la tiene guardada? (si no, es el 25 por defecto) */ definida: boolean }> {
  if (input.pool_length_m) return { piscina: input.pool_length_m, aviso: null, definida: true };
  const r = await leerPiscinaDelTurno(supabase, { athleteId: input.athlete_id ?? null, groupId: input.group_id ?? null });
  const manda = piscinaQueManda(null, r.piscina);
  return { piscina: manda ?? 25, aviso: r.aviso, definida: manda != null };
}

/** Los campos del turno para la piscina guardada (como en la técnica guardada). */
const turnoParaLaPiscina = {
  athlete_id: z
    .string()
    .uuid()
    .optional()
    .describe("Atleta del turno (del CONTEXTO o el que nombre el coach): si no se dice la piscina, se usa la suya guardada. Nunca lo inventes."),
  group_id: z
    .string()
    .uuid()
    .optional()
    .describe("Grupo del turno, si es para un grupo: manda sobre athlete_id (se usa la piscina del GRUPO). Nunca lo inventes."),
};
import {
  SWIM_CARENCIAS,
  knownCarenciasLabel,
  missingTechniqueMetersQuestion,
} from "@/lib/ai/swim/technique-drills";
import { editSwimPart } from "@/lib/ai/swim/edit-part";

/**
 * MEMORIA de técnica entre llamadas de la conversación: los `drill_ids` que
 * devolvieron las cards anteriores. Se evitan mientras haya otros ejercicios
 * para la misma carencia (`pickDrills`).
 */
const avoidDrillIdsField = z
  .array(z.string().max(60))
  .max(40)
  .optional()
  .describe(
    "Ids de ejercicios de técnica ya usados en esta conversación (los drill_ids que devolvieron las propuestas anteriores): se evitan para variar. Omítelo si no hay.",
  );

/**
 * Semilla de la variedad de una llamada (forma del main, menú de técnica). Se
 * fija AQUÍ, en el borde: todo lo de `lib/ai/swim/` es determinista con ella
 * (y los tests la pasan fija). Sin esto, dos conversaciones nuevas con la
 * misma petición recibirían exactamente la misma serie principal.
 */
function semillaDeVariedad(): number {
  return Date.now();
}

const objectiveEnum = z.enum([
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_habilidad",
  "desarrollo_progresion",
  "desarrollo_generico",
]);

/** Roles de bloque (piezas reutilizables). */
const blockRoleEnum = z.enum([
  "warmup",
  "drill",
  "preset",
  "main",
  "pull",
  "kick",
  "cooldown",
]);

/* -------------------------------------------------------------------------- */
/* Tool: generate_swim_session                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Generador de sesiones de natación estilo OpenSwim: objetivo + parámetros →
 * sesión completa y VARIADA (calentamiento + técnica + serie principal + vuelta
 * a la calma), con estilo/modo/material estructurados. NO persiste: devuelve una
 * propuesta para que el coach la revise/edite/guarde.
 */
export const generateSwimSessionTool = tool({
  description:
    "Genera una SESIÓN COMPLETA y VARIADA de natación (estilo OpenSwim): a partir de un objetivo + zona + nivel produce calentamiento, técnica, serie principal y vuelta a la calma, variando estilo (crol/espalda/braza/mariposa/estilos), modo (nado/patada/brazada/técnica) y material (palas, pull-buoy, aletas, tabla...). Úsala cuando el coach quiera CREAR un entreno de natación nuevo y diferente, no buscar uno existente. Puede PARTIR DE un entreno como plantilla: pásale based_on_workout_id y generará uno NUEVO e independiente inspirado en él ('haz uno parecido a/basado en/como este'), sin tocar el original. Para evitar repetir, pásale en avoid_signatures las firmas (main_signature) de sesiones anteriores. NO persiste: es una propuesta editable.",
  inputSchema: z.object({
    objective_code: objectiveEnum.describe("Objetivo/foco de la sesión."),
    zone_code: z
      .string()
      .regex(/^Z[1-8]$/)
      .describe("Zona principal de la serie main (Z2..Z7 normalmente)."),
    level_n: z.number().int().min(1).max(10).describe("Nivel del atleta N1..N10."),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Si se omite: la guardada del atleta o grupo del turno; si no, 25."),
    ...turnoParaLaPiscina,
    total_volume_m: z
      .number()
      .int()
      .min(400)
      .max(12000)
      .optional()
      .describe("Volumen total objetivo en metros. Si se omite, se deriva del nivel."),
    equipment_available: z
      .array(z.enum(SWIM_EQUIPMENT))
      .optional()
      .describe("Material disponible. Si se da, la IA NO usará material fuera de la lista."),
    stroke_focus: z
      .enum(SWIM_STROKES)
      .optional()
      .describe("Énfasis de estilo, si el coach quiere centrar la sesión."),
    include_warmup: z.boolean().optional().describe("Incluir calentamiento (default sí)."),
    include_cooldown: z.boolean().optional().describe("Incluir vuelta a la calma (default sí)."),
    avoid_signatures: z
      .array(z.string())
      .optional()
      .describe("Firmas (main_signature) de las sesiones ya propuestas en la conversación: su FORMA de serie principal se evita (variedad real)."),
    avoid_drill_ids: avoidDrillIdsField,
    notes: z.string().max(500).optional().describe("Instrucciones libres del coach."),
    methodology_code: z
      .string()
      .optional()
      .describe(
        "Código de la metodología activa del atleta (p.ej. 'polarized_80_20'): ancla el RAG a su doctrina. Si se omite, el RAG usa solo conocimiento agnóstico a la metodología. TODO: inferirlo del contexto/plan activo cuando exista, no solo del harness.",
      ),
    based_on_workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "ID de un entreno de natación que sirve de PLANTILLA/semilla: genera uno NUEVO e independiente inspirado en él (no lo modifica ni lo ata). Úsalo para 'haz uno parecido a/basado en/como este'. Para MODIFICAR un entreno existente preservándolo usa vary_swim_session. OPCIONAL — solo si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA: si no, OMÍTELO. Nunca inventes un número.",
      ),
  }),
  execute: async (input) => {
    const supabase = await createClient();

    // Entreno PLANTILLA opcional: lo cargamos y lo pasamos como semilla. La
    // salida es una propuesta NUEVA e independiente (no ata al original).
    let seed: SwimGenParams["seed"];
    if (input.based_on_workout_id != null) {
      const loaded = await loadSwimWorkout(input.based_on_workout_id);
      if (!loaded.ok) return { error: loaded.error };
      seed = { description: loaded.description, structure: loaded.structure };
    }
    const turnoPiscina = await piscinaParaElTurno(supabase, input);
    // La técnica GUARDADA del atleta o del grupo (la del mesociclo vigente si
    // la tiene): la técnica de la sesión va dirigida a esas carencias.
    const turnoTecnica = await leerTecnicaDelTurno(supabase, {
      athleteId: input.athlete_id ?? null,
      groupId: input.group_id ?? null,
    });

    const params: SwimGenParams = {
      objective_code: input.objective_code,
      zone_code: input.zone_code,
      level_n: input.level_n,
      pool_length_m: turnoPiscina.piscina,
      total_volume_m: input.total_volume_m,
      equipment_available: input.equipment_available,
      stroke_focus: input.stroke_focus,
      include_warmup: input.include_warmup,
      include_cooldown: input.include_cooldown,
      avoid_signatures: input.avoid_signatures,
      avoid_drill_ids: input.avoid_drill_ids,
      tecnica_guardada: turnoTecnica.tecnica,
      tecnica_de: turnoTecnica.de,
      variety_seed: semillaDeVariedad(),
      notes: input.notes,
      methodologyCode: input.methodology_code,
      seed,
    };

    let proposal;
    try {
      proposal = await generateSwimSession(supabase, params, {
        usageTool: "generate_swim_session",
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.generate_swim_session", err, {
          queIntentaba: "No hemos podido generar la sesión de natación",
        }),
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      // Si se sembró desde un entreno, lo señalamos: la salida es NUEVA e
      // independiente (no ata al original), solo deriva de él.
      based_on_workout_id: input.based_on_workout_id ?? null,
      pool_length_m: proposal.structure.pool_length_m ?? 25,
      proposed_structure: proposal.structure,
      proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      main_zone_volume_m: proposal.main_zone_volume_m,
      main_signature: proposal.main_signature,
      drill_ids: proposal.drill_ids ?? [],
      examples_used: proposal.examples_used,
      warnings: [
        ...(turnoPiscina.aviso ? [turnoPiscina.aviso] : []),
        ...(turnoTecnica.aviso ? [turnoTecnica.aviso] : []),
        ...proposal.warnings,
      ],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: vary_swim_session                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Carga la estructura de un entreno de natación (fuente de verdad:
 * workouts.structure; si no, parsea la descripción al vuelo).
 */
async function loadSwimWorkout(
  workoutId: number,
): Promise<
  | { ok: true; structure: WorkoutStructure; description: string; structure_status: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("workouts")
    .select(
      "id, description, structure, structure_status, workout_blocks ( disciplines ( code ) )",
    )
    .eq("id", workoutId)
    .maybeSingle();

  if (!data) {
    return {
      ok: false,
      error: `No encuentro el entreno #${workoutId} en tu biblioteca (no existe, se eliminó, o no es tuyo). Este id NO es válido — no lo reintentes con otro número inventado: si lo necesitas, pide el id exacto al coach o búscalo con search_workouts; si era un parámetro opcional, sigue sin él.`,
    };
  }

  const disc =
    (data.workout_blocks as unknown as { disciplines: { code: string } | null } | null)
      ?.disciplines?.code ?? null;
  if (disc !== "natacion") {
    return {
      ok: false,
      error: `El entreno #${workoutId} no es de natación (${disc ?? "?"}), así que no vale para esta operación. No pruebes con otro número inventado: pide el id exacto al coach o búscalo con search_workouts; si era un parámetro opcional, sigue sin él.`,
    };
  }

  if (isValidStructure(data.structure)) {
    return {
      ok: true,
      structure: data.structure,
      description: data.description,
      structure_status: data.structure_status,
    };
  }
  // Fallback: parsear la descripción.
  const parsed = parseWorkoutDescription(data.description, "natacion");
  if (parsed.structure && isValidStructure(parsed.structure)) {
    return {
      ok: true,
      structure: parsed.structure,
      description: data.description,
      structure_status: data.structure_status,
    };
  }
  return {
    ok: false,
    error: "El entreno no tiene estructura parseable; estructúralo primero.",
  };
}

/**
 * Variación por FOCO: coge un entreno de natación, PRESERVA su serie principal
 * (zona + volumen) y genera el trabajo correctivo alrededor para atacar una
 * debilidad concreta. NO persiste: propuesta editable.
 */
export const varySwimSessionTool = tool({
  description:
    "Crea una VARIACIÓN de un entreno de natación EXISTENTE para corregir una debilidad concreta del nadador (p.ej. 'arrastra las piernas' → más patada con tabla; 'mala posición' → pull-buoy/snorkel). PRESERVA la serie principal (misma zona y volumen) y añade alrededor el trabajo correctivo (calentamiento, técnica, patada/brazada). Úsala cuando el coach selecciona un entreno y pide trabajarlo enfocado a algo. NO persiste: es una propuesta.",
  inputSchema: z.object({
    workout_id: z
      .number()
      .int()
      .positive()
      .describe(
        "ID del entreno de natación base. OBLIGATORIO: tiene que venir del coach o del CONTEXTO DE LA BIBLIOTECA. Si no lo tienes, PREGÚNTASELO al coach — nunca inventes un número para poder llamar a la tool.",
      ),
    focus: z
      .string()
      .min(3)
      .describe("Debilidad/foco a trabajar (p.ej. 'arrastra las piernas', 'respiración', 'mala posición')."),
    level_n: z.number().int().min(1).max(10).optional(),
    pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
    ...turnoParaLaPiscina,
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
    methodology_code: z
      .string()
      .optional()
      .describe(
        "Código de la metodología activa del atleta (ancla el RAG). Opcional. TODO: inferirlo del contexto/plan activo cuando exista.",
      ),
  }),
  execute: async ({
    workout_id,
    focus,
    level_n,
    pool_length_m,
    athlete_id,
    group_id,
    equipment_available,
    methodology_code,
  }) => {
    const loaded = await loadSwimWorkout(workout_id);
    if (!loaded.ok) return { error: loaded.error };

    const supabase = await createClient();
    // Piscina: la dicha, la guardada del atleta/grupo, la del entreno de origen, 25.
    const turno = await piscinaParaElTurno(supabase, { pool_length_m, athlete_id, group_id });
    const poolDeLaVariacion = turno.definida ? turno.piscina : loaded.structure.pool_length_m === 50 ? 50 : 25;
    let proposal;
    try {
      proposal = await generateSwimVariation(
        supabase,
        {
          baseStructure: loaded.structure,
          baseDescription: loaded.description,
          focus,
          level_n,
          pool_length_m: poolDeLaVariacion,
          equipment_available,
          methodologyCode: methodology_code,
        },
        { usageTool: "vary_swim_session" },
      );
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.vary_swim_session", err, {
          queIntentaba: "No hemos podido generar la variación",
        }),
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      base_workout_id: workout_id,
      // Entreno REFERENCIADO (REFERENCIA→MODIFICACIÓN): la sesión variada siempre
      // parte de un workout_id, así que la card puede ofrecer aplicar la variación.
      target_workout_id: workout_id,
      target_structure_status: loaded.structure_status,
      focus,
      preserved_main: proposal.preserved_main,
      proposed_structure: proposal.structure,
      proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      examples_used: proposal.examples_used,
      warnings: [...(turno.aviso ? [turno.aviso] : []), ...proposal.warnings],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: generate_swim_block                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Generador de UN BLOQUE suelto de natación (una "pieza" reutilizable:
 * calentamiento, técnica/drill, serie principal, pull, kick, vuelta a la calma).
 * NO es una sesión: el coach lo guarda como bloque y lo compone con otros. NO
 * persiste: devuelve una propuesta editable con el mismo shape que la sesión
 * (segments[], pool_length_m, total_volume_m, rationale, warnings).
 */
export const generateSwimBlockTool = tool({
  description:
    "Genera UN SOLO BLOQUE reutilizable de natación (una pieza), no una sesión entera. Roles: warmup (calentamiento), drill (técnica), preset (pre-serie), main (serie principal), pull (brazada), kick (patada), cooldown (vuelta a la calma). Úsala cuando el coach pide una pieza concreta ('genérame un calentamiento', 'una serie de técnica de respiración', 'un cooldown', 'una serie principal de Z4'). Puede PARTIR DE un entreno/bloque como plantilla: pásale based_on_workout_id y generará uno NUEVO e independiente inspirado en él ('haz uno parecido a/basado en este'), sin tocar el original. Devuelve 1-2 segmentos coherentes con stroke/mode/equipment estructurados. Para 'sesión completa' usa generate_swim_session. NO persiste: es una propuesta.",
  inputSchema: z.object({
    role: blockRoleEnum.describe("Rol/pieza a generar (warmup, drill, preset, main, pull, kick, cooldown)."),
    zone_code: z
      .string()
      .regex(/^Z[1-8]$/)
      .describe("Zona del bloque. Para warmup/cooldown se fuerza a suave (Z1-Z2)."),
    objective_code: objectiveEnum.describe("Objetivo/foco del catálogo."),
    level_n: z.number().int().min(1).max(10).describe("Nivel del atleta N1..N10."),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Si se omite: la guardada del atleta o grupo del turno; si no, 25."),
    ...turnoParaLaPiscina,
    total_volume_m: z
      .number()
      .int()
      .min(100)
      .max(4000)
      .optional()
      .describe("Volumen objetivo del bloque (m). Si se omite, se deriva de rol+nivel."),
    equipment_available: z
      .array(z.enum(SWIM_EQUIPMENT))
      .optional()
      .describe("Material disponible. Si se da, la IA NO usará material fuera de la lista."),
    stroke_focus: z.enum(SWIM_STROKES).optional().describe("Énfasis de estilo."),
    avoid_signatures: z
      .array(z.string())
      .optional()
      .describe("Firmas (signature) de los bloques ya propuestos en la conversación: en una serie principal su FORMA se evita (variedad real)."),
    avoid_drill_ids: avoidDrillIdsField,
    notes: z.string().max(500).optional().describe("Instrucciones libres del coach."),
    methodology_code: z
      .string()
      .optional()
      .describe(
        "Código de la metodología activa del atleta (ancla el RAG). Opcional. TODO: inferirlo del contexto/plan activo cuando exista.",
      ),
    based_on_workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "ID de un entreno/bloque de natación que sirve de PLANTILLA/semilla: genera uno NUEVO e independiente inspirado en él (no lo modifica ni lo ata). Úsalo para 'haz uno parecido a/basado en/como este'. Para MODIFICAR un bloque existente preservándolo usa vary_swim_block. OPCIONAL — solo si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA: si no, OMÍTELO. Nunca inventes un número.",
      ),
  }),
  execute: async (input) => {
    const supabase = await createClient();

    // Entreno PLANTILLA opcional: lo cargamos y lo pasamos como semilla. La
    // salida es una propuesta NUEVA e independiente (no ata al original).
    let seed: SwimBlockParams["seed"];
    if (input.based_on_workout_id != null) {
      const loaded = await loadSwimWorkout(input.based_on_workout_id);
      if (!loaded.ok) return { error: loaded.error };
      seed = { description: loaded.description, structure: loaded.structure };
    }

    const turnoPiscina = await piscinaParaElTurno(supabase, input);
    const turnoTecnica = await leerTecnicaDelTurno(supabase, {
      athleteId: input.athlete_id ?? null,
      groupId: input.group_id ?? null,
    });

    const params: SwimBlockParams = {
      role: input.role,
      zone_code: input.zone_code,
      objective_code: input.objective_code,
      level_n: input.level_n,
      pool_length_m: turnoPiscina.piscina,
      total_volume_m: input.total_volume_m,
      equipment_available: input.equipment_available,
      stroke_focus: input.stroke_focus,
      avoid_signatures: input.avoid_signatures,
      avoid_drill_ids: input.avoid_drill_ids,
      tecnica_guardada: turnoTecnica.tecnica,
      tecnica_de: turnoTecnica.de,
      variety_seed: semillaDeVariedad(),
      notes: input.notes,
      methodologyCode: input.methodology_code,
      seed,
    };

    let proposal;
    try {
      proposal = await generateSwimBlock(supabase, params, {
        usageTool: "generate_swim_block",
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.generate_swim_block", err, {
          queIntentaba: "No hemos podido generar el bloque de natación",
        }),
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      granularity: "block",
      role: proposal.role,
      // Si se sembró desde un entreno, lo señalamos: la salida es NUEVA e
      // independiente (no ata al original), solo deriva de él.
      based_on_workout_id: input.based_on_workout_id ?? null,
      // Coordenada de catálogo (viene del input): permite GUARDAR la pieza como
      // celda reutilizable (discipline_code=natacion, zone, objective, level).
      zone_code: input.zone_code,
      objective_code: input.objective_code,
      level_n: input.level_n,
      pool_length_m: proposal.structure.pool_length_m ?? 25,
      proposed_structure: proposal.structure,
      proposed_text,
      // `description` = notación legible de la pieza (lo que se guarda como
      // workouts.description al persistir la variación de catálogo).
      description: proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      signature: proposal.signature,
      drill_ids: proposal.drill_ids ?? [],
      examples_used: proposal.examples_used,
      warnings: [
        ...(turnoPiscina.aviso ? [turnoPiscina.aviso] : []),
        ...(turnoTecnica.aviso ? [turnoTecnica.aviso] : []),
        ...proposal.warnings,
      ],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: vary_swim_block                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Variación de UN BLOQUE suelto: cambia foco/material preservando rol e
 * intención ("este calentamiento con aletas", "este cooldown enfocado a
 * respiración"). Acepta el bloque base por workout_id (catálogo) o por notación
 * inline (role + base_text). NO persiste: propuesta editable.
 */
export const varySwimBlockTool = tool({
  description:
    "Crea una VARIANTE de UN BLOQUE de natación (pieza suelta) preservando su rol e intención y aplicando un cambio de foco o material ('este calentamiento con aletas', 'este cooldown enfocado a respiración', 'esta serie de técnica con snorkel'). Pasa el bloque base por workout_id (si está en el catálogo) o inline con role + base_text (notación). Para corregir una debilidad sobre una sesión entera usa vary_swim_session. NO persiste: es una propuesta.",
  inputSchema: z.object({
    role: blockRoleEnum.describe("Rol del bloque base (se preserva: un warmup sigue siendo warmup)."),
    focus: z
      .string()
      .min(3)
      .describe("Cambio pedido (foco/material): 'con aletas', 'enfocado a respiración', 'con palas'."),
    workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "ID del bloque base en el catálogo (si existe). Alternativa a base_text. Solo si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA: si no tienes ninguno de los dos, usa base_text (o pide el id) — nunca inventes un número.",
      ),
    base_text: z
      .string()
      .min(2)
      .optional()
      .describe("Notación del bloque base inline (si no hay workout_id), p.ej. '6x50Z2 r=20\"'."),
    level_n: z.number().int().min(1).max(10).optional(),
    pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
    ...turnoParaLaPiscina,
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
    // Coordenada de catálogo (opcional): si el coach quiere PODER GUARDAR la
    // variante como pieza reutilizable, pásala. La variación no la deriva sola
    // (un base_text inline no trae zona/objetivo).
    zone_code: z
      .string()
      .regex(/^Z[1-8]$/)
      .optional()
      .describe("Zona de la celda de catálogo (para poder guardar la variante como pieza)."),
    objective_code: objectiveEnum
      .optional()
      .describe("Objetivo de la celda de catálogo (para poder guardar la variante como pieza)."),
    methodology_code: z
      .string()
      .optional()
      .describe(
        "Código de la metodología activa del atleta (ancla el RAG). Opcional. TODO: inferirlo del contexto/plan activo cuando exista.",
      ),
  }),
  execute: async (input) => {
    const {
      role,
      focus,
      workout_id,
      base_text,
      level_n,
      pool_length_m,
      athlete_id,
      group_id,
      equipment_available,
      zone_code,
      objective_code,
      methodology_code,
    } = input;

    // Resuelve la estructura base: del catálogo (workout_id) o inline (base_text).
    let baseStructure: WorkoutStructure;
    let baseDescription: string | undefined;
    // Estado de estructura del entreno REFERENCIADO (solo si viene por workout_id):
    // la card lo usa para saber el objetivo de REFERENCIA→MODIFICACIÓN.
    let targetStructureStatus: string | null = null;
    if (workout_id != null) {
      const loaded = await loadSwimWorkout(workout_id);
      if (!loaded.ok) return { error: loaded.error };
      baseStructure = loaded.structure;
      baseDescription = loaded.description;
      targetStructureStatus = loaded.structure_status;
    } else if (base_text) {
      const parsed = parseWorkoutDescription(base_text, "natacion");
      if (!parsed.structure || !isValidStructure(parsed.structure)) {
        return { error: "No hemos podido parsear el bloque base (revisa la notación)." };
      }
      baseStructure = parsed.structure;
      baseDescription = base_text;
    } else {
      return { error: "Indica el bloque base: workout_id (catálogo) o base_text (notación inline)." };
    }

    const supabase = await createClient();
    // Piscina: la dicha, la guardada del atleta/grupo, la del bloque de origen, 25.
    const turno = await piscinaParaElTurno(supabase, { pool_length_m, athlete_id, group_id });
    const poolDelBloque = turno.definida ? turno.piscina : baseStructure.pool_length_m === 50 ? 50 : 25;
    let proposal;
    try {
      proposal = await generateSwimBlockVariation(
        supabase,
        {
          baseStructure,
          baseDescription,
          role,
          focus,
          level_n,
          pool_length_m: poolDelBloque,
          equipment_available,
          methodologyCode: methodology_code,
        },
        { usageTool: "vary_swim_block" },
      );
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.vary_swim_block", err, {
          queIntentaba: "No hemos podido generar la variante del bloque",
        }),
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      granularity: "block",
      role: proposal.role,
      focus,
      base_workout_id: workout_id ?? null,
      // Entreno REFERENCIADO (REFERENCIA→MODIFICACIÓN): si el bloque base vino de
      // un workout_id, lo echamos para que la card ofrezca "Guardar como
      // variación" / "Reemplazar" sobre ese entreno de origen.
      target_workout_id: workout_id ?? null,
      target_structure_status: targetStructureStatus,
      // Coordenada de catálogo: solo presente si el coach la pasó (la variación
      // por base_text inline no la conoce). Sin ella la UI NO podrá guardar.
      zone_code: zone_code ?? null,
      objective_code: objective_code ?? null,
      level_n: level_n ?? null,
      pool_length_m: proposal.structure.pool_length_m ?? 25,
      proposed_structure: proposal.structure,
      proposed_text,
      description: proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      signature: proposal.signature,
      examples_used: proposal.examples_used,
      warnings: [...(turno.aviso ? [turno.aviso] : []), ...proposal.warnings],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: generate_swim_ladder                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Generador de la ESCALERA de peldaños de una serie principal de natación
 * (fraccionado → continuo, mismo volumen y zona). ROBUSTO para nado: distancias
 * SIEMPRE de piscina (múltiplos de 25/50) y notación de natación, a diferencia
 * del generador genérico de escaleras (que rompe en nado). NO persiste.
 */
export const generateSwimLadderTool = tool({
  description:
    "Genera la ESCALERA de peldaños de una SERIE PRINCIPAL de natación: N versiones del MISMO trabajo (mismo volumen, misma zona) de FRACCIONADO (peldaño 1) a CONTINUO (peldaño N). Úsala cuando el coach quiere los peldaños/variaciones de dificultad de una serie de nado ('dame la escalera de esta serie', 'los peldaños de 16x100 umbral'). Garantiza distancias NADABLES (múltiplos de piscina) y notación de nado (c/, r=, sets compuestos). Pásale el peldaño de referencia (el más fraccionado) en target_text. NO persiste: es una propuesta.",
  inputSchema: z.object({
    zone_code: z
      .string()
      .regex(/^Z[1-8]$/)
      .describe("Zona del esfuerzo principal (fija en todos los peldaños)."),
    objective_code: objectiveEnum.describe("Objetivo/foco del catálogo."),
    level_n: z.number().int().min(1).max(10).describe("Nivel del atleta N1..N10."),
    target_text: z
      .string()
      .min(2)
      .max(400)
      .describe("Peldaño 1 de referencia (la serie más fraccionada), p.ej. '16x100Z4 r=15\"'."),
    count: z.number().int().min(2).max(12).optional().describe("Nº de peldaños (default 10)."),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Si se omite: la guardada del atleta o grupo del turno; si no, 25."),
    ...turnoParaLaPiscina,
    methodology_code: z
      .string()
      .optional()
      .describe("Código de la metodología activa del atleta (ancla el RAG). Opcional."),
  }),
  execute: async (input) => {
    const supabase = await createClient();
    const turno = await piscinaParaElTurno(supabase, input);
    let proposal;
    try {
      proposal = await generateSwimLadder(
        supabase,
        {
          zone_code: input.zone_code,
          objective_code: input.objective_code,
          level_n: input.level_n,
          target_text: input.target_text,
          count: input.count,
          pool_length_m: turno.piscina,
          methodologyCode: input.methodology_code,
        },
        { usageTool: "generate_swim_ladder" },
      );
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.generate_swim_ladder", err, {
          queIntentaba: "No hemos podido generar la escalera de natación",
        }),
      };
    }

    return {
      persisted: false,
      discipline: "natacion",
      granularity: "ladder",
      zone_code: input.zone_code,
      objective_code: input.objective_code,
      level_n: input.level_n,
      pool_length_m: turno.piscina,
      // Peldaños ya saneados (distancias nadables): { peldano, text, volume_m }.
      peldanos: proposal.peldanos,
      target_volume_m: proposal.target_volume_m,
      rationale: proposal.rationale,
      examples_used: proposal.examples_used,
      warnings: [...(turno.aviso ? [turno.aviso] : []), ...proposal.warnings],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: transform_swim_workout                                                */
/* -------------------------------------------------------------------------- */

/**
 * TRANSFORMA un entreno que el coach PEGA (o referencia por id) aplicando una
 * instrucción acotada y PRESERVANDO el contrato del entreno original: volumen
 * total, zona objetivo y arquitectura de sets. El material se aplica POR
 * SEGMENTO (`equipment[]`), nunca como nota suelta.
 *
 * Los invariantes se verifican EN CÓDIGO tras la respuesta del modelo
 * (`lib/ai/swim/transform-invariants.ts`); si se rompen, se reintenta con el
 * error concreto y, si aun así no se logra, la propuesta sale MARCADA como no
 * conseguida (`achieved:false` + `unmet[]`) — nunca en silencio.
 *
 * ENTREGA: la misma card de propuesta que el resto de natación
 * (`SwimSessionCard`). Si el coach referenció un entreno del catálogo por id,
 * la card ofrece "Guardar como variación" / "Reemplazar"; si pegó texto suelto,
 * ofrece guardar la sesión en la biblioteca. No persiste nada por su cuenta.
 */
export const transformSwimWorkoutTool = tool({
  description:
    "TRANSFORMA un entreno de natación que el coach PEGA en el chat (o referencia por workout_id) aplicando un cambio concreto y MANTENIENDO EL OBJETIVO: mismo volumen total, misma zona objetivo y misma arquitectura de sets; solo cambia lo que pide el coach. Úsala cuando el coach pegue un entreno (suyo, de TrainingPeaks, de MySwimPro, de un club) y pida cambiarlo: 'hazlo con pull y palas manteniendo el objetivo', 'pásalo a sin material', 'los 200 en espalda', 'este mismo pero con snorkel'. El material se aplica POR SEGMENTO en equipment[], no como nota. El sistema VERIFICA los invariantes tras generar y reintenta si se rompen; si no lo consigue, lo dice. NO persiste: es una propuesta.",
  inputSchema: z.object({
    instruction: z
      .string()
      .min(3)
      .max(500)
      .describe(
        "El cambio que pide el coach, LITERAL ('con pull y palas manteniendo el objetivo', 'sin material', 'pásalo a espalda los 200').",
      ),
    workout_text: z
      .string()
      .min(5)
      .max(4000)
      .optional()
      .describe(
        "El entreno PEGADO por el coach, tal cual lo escribió (su notación o la de cualquier app). Alternativa a workout_id.",
      ),
    workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "ID de un entreno de natación del catálogo, si el coach lo referenció en vez de pegarlo. Alternativa a workout_text. Solo si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA: si no tienes ninguno de los dos, usa workout_text (pídele que lo pegue) — nunca inventes un número.",
      ),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Si se omite: la guardada del atleta o grupo del turno; si no, 25."),
    ...turnoParaLaPiscina,
    level_n: z
      .number()
      .int()
      .min(1)
      .max(10)
      .optional()
      .describe("Nivel del atleta N1..N10 (solo informa la revisión experta; no reescala el entreno)."),
    equipment_available: z
      .array(z.enum(SWIM_EQUIPMENT))
      .optional()
      .describe("Material disponible. Si se da, la IA NO usará material fuera de la lista."),
    methodology_code: z
      .string()
      .optional()
      .describe("Código de la metodología activa del atleta (ancla el RAG). Opcional."),
  }),
  execute: async (input) => {
    const turno = await piscinaParaElTurno(await createClient(), input);
    const poolLen = turno.piscina;

    // ── Base: entreno del catálogo (por id) o texto pegado ──────────────────
    let baseSegments;
    let baseStructure;
    let baseMainZone: string | null = null;
    let targetWorkoutId: number | null = null;
    let targetStructureStatus: string | null = null;
    const parseWarnings: string[] = turno.aviso ? [turno.aviso] : [];

    if (input.workout_id != null) {
      const loaded = await loadSwimWorkout(input.workout_id);
      if (!loaded.ok) return { error: loaded.error };
      // El entreno del catálogo ya trae estructura: se re-lee como "pegado"
      // para obtener los SEGMENTOS con rol (la estructura sola no los tiene).
      const parsed = await parsePastedSwimWorkout(loaded.description, {
        poolLengthM: loaded.structure.pool_length_m ?? poolLen,
        llm: { model: modelFor("workout_parse") },
      });
      baseSegments =
        parsed.segments.length > 0
          ? parsed.segments
          : [{ role: "main" as const, text: loaded.description }];
      baseStructure = parsed.structure ?? loaded.structure;
      baseMainZone = parsed.mainZone ?? dominantZone(loaded.structure);
      targetWorkoutId = input.workout_id;
      targetStructureStatus = loaded.structure_status;
      parseWarnings.push(...parsed.warnings);
    } else if (input.workout_text) {
      const parsed = await parsePastedSwimWorkout(input.workout_text, {
        poolLengthM: poolLen,
        // Fallback LLM barato (mismo modelo que el parseo del dictado): el
        // camino determinista solo se abandona si no reconoce NADA.
        llm: { model: modelFor("workout_parse") },
      });
      if (!parsed.structure || parsed.segments.length === 0) {
        return {
          error: `No hemos podido leer el entreno pegado. ${parsed.warnings.join(" ")}`.trim(),
        };
      }
      baseSegments = parsed.segments;
      baseStructure = parsed.structure;
      baseMainZone = parsed.mainZone;
      parseWarnings.push(...parsed.warnings);
    } else {
      return {
        error:
          "Necesito el entreno: pégalo en el mensaje (workout_text) o dame su id del catálogo (workout_id).",
      };
    }

    const supabase = await createClient();
    let proposal;
    try {
      proposal = await transformSwimWorkout(supabase, {
        baseSegments,
        baseStructure,
        baseMainZone,
        instruction: input.instruction,
        pool_length_m: poolLen,
        level_n: input.level_n,
        equipment_available: input.equipment_available,
        methodologyCode: input.methodology_code,
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.transform_swim_workout", err, {
          queIntentaba: "No hemos podido transformar el entreno",
        }),
      };
    }

    const proposed_text = transformProposalText(proposal);

    return {
      persisted: false,
      discipline: "natacion",
      kind: "transform",
      // La card lo pinta como "foco" de la propuesta.
      focus: proposal.instruction,
      // Entreno REFERENCIADO (solo si vino por id): habilita "Guardar como
      // variación" / "Reemplazar" en la card, igual que `vary_swim_session`.
      target_workout_id: targetWorkoutId,
      target_structure_status: targetStructureStatus,
      base_workout_id: targetWorkoutId,
      pool_length_m: proposal.structure.pool_length_m ?? poolLen,
      proposed_structure: proposal.structure,
      proposed_text,
      description: proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      main_zone_volume_m: proposal.main_zone_volume_m,
      // "Serie principal preservada" en la card: el objetivo que se mantuvo.
      preserved_main: proposal.base_main_zone
        ? { zone: proposal.base_main_zone, volume_m: proposal.main_zone_volume_m }
        : null,
      // Contrato verificado: lo que se cumplió y lo que no.
      achieved: proposal.achieved,
      unmet: proposal.unmet,
      invariants: proposal.invariants,
      attempts: proposal.attempts,
      base_total_volume_m: proposal.base_total_volume_m,
      base_main_zone: proposal.base_main_zone,
      base_architecture: proposal.base_architecture,
      expert_review: proposal.expert_review
        ? {
            verdict: proposal.expert_review.verdict,
            overall: proposal.expert_review.overall,
            issues: proposal.expert_review.issues.map((i) => ({
              severity: i.severity,
              message: i.message,
            })),
            summary: proposal.expert_review.summary,
          }
        : null,
      warnings: [...parseWarnings, ...proposal.warnings],
      citations: proposal.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: propose_swim_warmups                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Propone 2-3 CALENTAMIENTOS (o vueltas a la calma) VARIADOS y coherentes con
 * un entreno dado, para GUARDARLOS y ASOCIARLOS al bloque de catálogo.
 *
 * REGLA DE LOS METROS (mecánica pedida por el coach): si la petición no trae
 * metros, esta tool NO inventa ninguno — devuelve `status:"faltan_metros"` con
 * la pregunta que el agente debe hacer. El agente pregunta y vuelve a llamar
 * con `meters_m`. Ver también el prompt del agente.
 */
export const proposeSwimWarmupsTool = tool({
  description:
    "Propone 2-3 CALENTAMIENTOS (o vueltas a la calma) VARIADOS entre sí y coherentes con un entreno de natación concreto, para que el coach los guarde y queden ASOCIADOS a ese bloque del catálogo. Pásale el entreno por workout_id (bloque del catálogo) o pegado en workout_text. METROS (ver LEY: PROPÓN, NO INTERROGUES): si el coach ha dicho los metros, pásalos en meters_m y se respetan exactos; si NO los ha dicho pero SÍ tienes con qué proponerlos (el entreno principal, la celda abierta), PROPÓN un metraje razonable, pásalo en meters_m y DECLÁRALO en tu respuesta ('asumo 600 m; dime si prefieres otro'). Solo si no tienes ninguna base para proponer, omite meters_m y la tool devolverá status='faltan_metros'. Proponer declarándolo está bien; colar un número sin avisar de que es tuyo, no. NO persiste: el coach acepta en la card.",
  inputSchema: z.object({
    kind: z
      .enum(["warmup", "cooldown"])
      .optional()
      .describe("Pieza a proponer: calentamiento (default) o vuelta a la calma."),
    workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "ID del entreno/bloque de natación para el que se calienta. Si se da, la propuesta aceptada se puede ASOCIAR a ese bloque como calentamiento por defecto. Solo si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA: si no tienes ninguno, usa workout_text o pregunta — nunca inventes un número.",
      ),
    workout_text: z
      .string()
      .min(5)
      .max(4000)
      .optional()
      .describe("El entreno principal PEGADO por el coach (alternativa a workout_id)."),
    meters_m: z
      .number()
      .int()
      .min(100)
      .max(3000)
      .optional()
      .describe(
        "METROS del calentamiento. Si el coach los ha dicho, los suyos exactos. Si no, un metraje que TÚ propones a partir del entreno principal — y entonces decláralo en tu respuesta ('asumo X m'). Omítelo solo si no tienes con qué proponer: la tool pedirá el dato. Nunca lo pases como si te lo hubiera dicho él.",
      ),
    instruction: z
      .string()
      .max(500)
      .optional()
      .describe(
        "Texto libre del coach por si el metraje viene ahí ('de unos 600') o pide algún matiz.",
      ),
    count: z
      .number()
      .int()
      .min(2)
      .max(3)
      .optional()
      .describe("Cuántas propuestas variadas (2-3). Default 3."),
    level_n: z.number().int().min(1).max(10).optional().describe("Nivel del atleta N1..N10."),
    pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
    ...turnoParaLaPiscina,
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
    avoid_signatures: z
      .array(z.string())
      .optional()
      .describe("Firmas de calentamientos ya propuestos antes (variedad entre llamadas)."),
    methodology_code: z.string().optional(),
  }),
  execute: async (input) => {
    const kind = input.kind ?? "warmup";
    // Piscina: la dicha, la guardada del atleta/grupo, la del entreno de origen, 25.
    const turno = await piscinaParaElTurno(await createClient(), input);
    const poolLen = turno.piscina;

    // ── Entreno principal: del catálogo o pegado ────────────────────────────
    let mainZone: string | null = null;
    let mainVolumeM = 0;
    // La piscina del entreno de origen manda sobre el default (si la trae).
    let blockPoolLen: 25 | 50 = poolLen;
    const baseWarnings: string[] = turno.aviso ? [turno.aviso] : [];

    if (input.workout_id != null) {
      const loaded = await loadSwimWorkout(input.workout_id);
      if (!loaded.ok) return { error: loaded.error };
      mainZone = dominantZone(loaded.structure);
      mainVolumeM = summarizeWorkload(loaded.structure).total_distance_m;
      if (!turno.definida) blockPoolLen = loaded.structure.pool_length_m === 50 ? 50 : 25;
    } else if (input.workout_text) {
      const parsed = await parsePastedSwimWorkout(input.workout_text, {
        poolLengthM: poolLen,
        llm: { model: modelFor("workout_parse") },
      });
      if (!parsed.structure) {
        return {
          error: `No hemos podido leer el entreno pegado. ${parsed.warnings.join(" ")}`.trim(),
        };
      }
      mainZone = parsed.mainZone;
      mainVolumeM = parsed.totalVolumeM;
      baseWarnings.push(...parsed.warnings);
    } else {
      return {
        error:
          "Necesito el entreno principal: dame su id del catálogo (workout_id) o pégalo (workout_text).",
      };
    }

    // ── Metros: si no los hay, se PREGUNTA (no se genera nada) ──────────────
    // Se comprueba aquí además de en el motor para no pagar ni una llamada al
    // modelo cuando la respuesta es una pregunta.
    const declaredMeters =
      input.meters_m && input.meters_m > 0 ? input.meters_m : null;
    if (!declaredMeters && !input.instruction) {
      return {
        persisted: false,
        discipline: "natacion",
        granularity: kind,
        status: "faltan_metros",
        question: missingMetersQuestion(kind, mainVolumeM || undefined),
        main_zone: mainZone,
        main_volume_m: mainVolumeM,
        proposals: [],
        warnings: baseWarnings,
      };
    }

    const supabase = await createClient();
    let result;
    try {
      result = await proposeSwimWarmups(supabase, {
        kind,
        meters_m: declaredMeters,
        instruction: input.instruction ?? null,
        mainZone,
        mainVolumeM,
        level_n: input.level_n,
        pool_length_m: blockPoolLen === 50 ? 50 : 25,
        equipment_available: input.equipment_available,
        methodologyCode: input.methodology_code,
        count: input.count,
        avoid_signatures: input.avoid_signatures,
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.propose_swim_warmups", err, {
          queIntentaba: `No hemos podido proponer ${
            kind === "warmup" ? "los calentamientos" : "las vueltas a la calma"
          }`,
        }),
      };
    }

    if (result.status === "faltan_metros") {
      return {
        persisted: false,
        discipline: "natacion",
        granularity: kind,
        status: "faltan_metros",
        question: result.question,
        main_zone: result.mainZone,
        main_volume_m: result.mainVolumeM,
        proposals: [],
        warnings: [...baseWarnings, ...result.warnings],
      };
    }

    return {
      persisted: false,
      discipline: "natacion",
      granularity: kind,
      status: "ok",
      // Bloque al que se ASOCIARÁ la propuesta aceptada (si vino por id).
      attach_to_workout_id: input.workout_id ?? null,
      meters_m: result.metersM,
      pool_length_m: result.poolLengthM,
      main_zone: result.mainZone,
      main_volume_m: result.mainVolumeM,
      proposals: result.proposals.map((p) => ({
        id: p.id,
        variant: p.variant,
        variant_label: p.variantLabel,
        name: p.name,
        segments: p.segments,
        structure: p.structure,
        text: p.text,
        total_volume_m: p.totalVolumeM,
        rationale: p.rationale,
        signature: p.signature,
        warnings: p.warnings,
      })),
      // Firmas para que la siguiente llamada NO repita.
      signatures: result.proposals.map((p) => p.signature),
      warnings: [...baseWarnings, ...result.warnings],
      citations: result.proposals[0]?.citations ?? [],
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: generate_swim_technique_block                                         */
/* -------------------------------------------------------------------------- */

/**
 * BLOQUE DE TÉCNICA a partir de una CARENCIA que el entrenador ha visto en el
 * agua ("se le cae el codo en el agarre", "patada floja", "se le va la cadera").
 *
 * Los ejercicios salen de un repertorio CERRADO en código
 * (`technique-drills.ts`) y se VERIFICA que la salida no nombre ninguno fuera
 * de él: el coach pidió técnicas de verdad, no "4x50 técnica" ni drills
 * inventados. La regla de los metros es la misma que en los calentamientos: si
 * los dice, esos; si no, se PREGUNTA (y se corta antes de llamar al modelo).
 */
export const generateSwimTechniqueBlockTool = tool({
  description:
    "Crea un BLOQUE DE TÉCNICA de natación para corregir una CARENCIA concreta que el entrenador ha detectado en un atleta ('se le cae el codo en el agarre', 'necesita respiración bilateral', 'patada floja', 'se le va la cadera'). Devuelve ejercicios NOMBRADOS con su foco, sus cues y su material — nunca '4x50 técnica' a secas. Pásale la carencia EN LAS PALABRAS DEL ENTRENADOR, sin reformularla. TÉCNICA GUARDADA: si el turno es de un atleta (athlete_id) o de un grupo (group_id), pásalo; si el coach pide técnica SIN decir cuál ('mete técnica', 'un bloque de técnica para él'), omite carencia y la tool usa las carencias guardadas de ese atleta o de ese grupo (en el grupo, solo las del grupo). METROS (ver LEY: PROPÓN, NO INTERROGUES): si el coach ha dicho los metros pásalos en meters_m; si ha dicho minutos, en duration_min. Si no ha dicho ninguna de las dos pero SÍ tienes contexto (la celda abierta, el entreno del que habláis), PROPÓN un tamaño razonable para un bloque de técnica y DECLÁRALO en tu respuesta ('asumo 600 m; dime si prefieres otro'). Omite ambos solo si no tienes con qué proponer: la tool devolverá status='faltan_metros'. Proponer declarándolo está bien; colar un número sin avisar de que es tuyo, no. NO persiste: el coach acepta en la card.",
  inputSchema: z.object({
    carencia: z
      .string()
      .max(500)
      .optional()
      .describe(
        "La carencia EN PALABRAS DEL ENTRENADOR, literal ('se le cae el codo en el agarre'). No la reformules ni la traduzcas a jerga. Omítela si pide técnica sin decir cuál: se usan las guardadas del atleta o del grupo.",
      ),
    athlete_id: z
      .string()
      .uuid()
      .optional()
      .describe("Atleta del turno (del CONTEXTO o el que nombre el coach). Sus carencias guardadas se usan si no se dice cuál. Nunca lo inventes."),
    group_id: z
      .string()
      .uuid()
      .optional()
      .describe("Grupo del turno, si se pide para un grupo. Manda sobre athlete_id: se usan las carencias del GRUPO (si no tiene, ninguna). Nunca lo inventes."),
    meters_m: z
      .number()
      .int()
      .min(100)
      .max(3000)
      .optional()
      .describe("METROS del bloque: los del coach si los dijo, o los que TÚ propongas — y entonces decláralo en tu respuesta. Omítelo solo si no tienes con qué proponer. Nunca lo pases como si te lo hubiera dicho él."),
    duration_min: z
      .number()
      .int()
      .min(5)
      .max(90)
      .optional()
      .describe("MINUTOS del bloque, si el coach los dio en tiempo. Se convierten a metros con aviso."),
    level_n: z.number().int().min(1).max(10).optional().describe("Nivel del atleta N1..N10."),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Si se omite: la guardada del atleta o grupo del turno; si no, 25."),
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
    drill_count: z
      .number()
      .int()
      .min(1)
      .max(5)
      .optional()
      .describe("Cuántos ejercicios distintos como mucho. Default 3."),
    session_workout_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        "Entreno del catálogo donde va a encajar el bloque, si lo hay: ancla la zona y el volumen. ES DECORATIVO — el bloque se genera igual de bien sin él. Pásalo SOLO si el coach te dio ese id o está en el CONTEXTO DE LA BIBLIOTECA (ENTRENO EN CONVERSACIÓN); si no tienes ninguno de los dos, OMÍTELO por completo. Nunca inventes un número aquí: la petición de técnica casi nunca necesita este campo.",
      ),
    session_main_zone: z
      .string()
      .optional()
      .describe("Zona de la serie principal de la sesión donde encaja ('Z4'), si se conoce."),
    avoid_drill_ids: avoidDrillIdsField,
    methodology_code: z.string().optional(),
  }),
  execute: async (input) => {
    // La piscina: la dicha, o la guardada del atleta o del grupo del turno, o 25.
    const supabase = await createClient();
    const turnoPiscina = await piscinaParaElTurno(supabase, input);
    const poolLen = turnoPiscina.piscina;

    // Contexto de sesión: si el coach señala un entreno del catálogo, la zona y
    // el volumen salen de ahí en vez de adivinarse.
    let sessionMainZone: string | null = input.session_main_zone ?? null;
    let sessionVolumeM = 0;
    let blockPoolLen: 25 | 50 = poolLen;
    const baseWarnings: string[] = turnoPiscina.aviso ? [turnoPiscina.aviso] : [];
    // session_workout_id es SOLO un ancla opcional (zona/volumen de referencia):
    // el bloque de técnica se genera igual de bien sin ella. Si no resuelve (id
    // inventado, borrado, de otra disciplina...) NO abortamos el encargo entero
    // — degradamos a "sin ancla" avisando, en vez de devolver {error} y cortar
    // toda la respuesta (lo que además invitaba al modelo a "reintentar" con
    // OTRO id inventado en vez de seguir sin él).
    if (input.session_workout_id != null) {
      const loaded = await loadSwimWorkout(input.session_workout_id);
      if (loaded.ok) {
        sessionMainZone = sessionMainZone ?? dominantZone(loaded.structure);
        sessionVolumeM = summarizeWorkload(loaded.structure).total_distance_m;
        blockPoolLen = loaded.structure.pool_length_m === 50 ? 50 : 25;
      } else {
        baseWarnings.push(
          `No he podido anclar el bloque al entreno #${input.session_workout_id} (${loaded.error}); genero el bloque de técnica sin esa referencia.`,
        );
      }
    }

    // Lo GUARDADO del atleta o del grupo del turno: solo cuenta si el coach
    // no nombra la carencia (lo que dice manda; `carenciaConGuardadas`).
    const turno = await leerTecnicaDelTurno(supabase, {
      athleteId: input.athlete_id ?? null,
      groupId: input.group_id ?? null,
    });
    if (turno.aviso) baseWarnings.push(turno.aviso);
    const carenciaTexto = input.carencia?.trim() || "técnica";

    // La pregunta se resuelve AQUÍ, sin pagar una llamada al modelo para
    // devolver una pregunta (mismo criterio que `propose_swim_warmups`).
    const match = carenciaConGuardadas(carenciaTexto, turno.tecnica, turno.de).match;
    if (!input.meters_m && !input.duration_min) {
      return {
        persisted: false,
        discipline: "natacion",
        granularity: "drill",
        status: "faltan_metros",
        question: missingTechniqueMetersQuestion(
          match.code ? SWIM_CARENCIAS[match.code].label : null,
        ),
        carencia: carenciaTexto,
        carencia_code: match.code,
        carencia_label: match.code ? SWIM_CARENCIAS[match.code].label : null,
        carencias_detectadas: match.all,
        carencias_conocidas: knownCarenciasLabel(),
        drills: [],
        warnings: baseWarnings,
      };
    }

    let result;
    try {
      result = await generateSwimTechniqueBlock(supabase, {
        carencia_text: carenciaTexto,
        tecnica_guardada: turno.tecnica,
        tecnica_de: turno.de,
        meters_m: input.meters_m ?? null,
        duration_min: input.duration_min ?? null,
        level_n: input.level_n,
        pool_length_m: blockPoolLen,
        equipment_available: input.equipment_available,
        methodologyCode: input.methodology_code,
        drill_count: input.drill_count,
        sessionMainZone,
        sessionVolumeM,
        avoid_drill_ids: input.avoid_drill_ids,
        variety_seed: semillaDeVariedad(),
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.generate_swim_technique_block", err, {
          queIntentaba: "No hemos podido montar el bloque de técnica",
        }),
      };
    }

    if (result.status === "faltan_metros") {
      return {
        persisted: false,
        discipline: "natacion",
        granularity: "drill",
        status: "faltan_metros",
        question: result.question,
        carencia: result.carencia_text,
        carencia_code: result.carencia_code,
        carencia_label: result.carencia_label,
        carencias_conocidas: knownCarenciasLabel(),
        drills: [],
        warnings: [...baseWarnings, ...result.warnings],
      };
    }

    return {
      persisted: false,
      discipline: "natacion",
      granularity: "drill",
      status: "ok",
      carencia: result.carencia_text,
      carencia_code: result.carencia_code,
      carencia_label: result.carencia_label,
      carencias_detectadas: result.carencias_detected,
      meters_m: result.metersM,
      pool_length_m: result.poolLengthM,
      name: `Técnica ${result.carencia_label ?? "general"} · ${result.total_volume_m} m`,
      // Los ejercicios con su foco y sus cues: es lo que hace que esto valga
      // más que una notación suelta.
      drills: result.drills,
      // Memoria para la siguiente llamada (avoid_drill_ids).
      drill_ids: result.drills.map((d) => d.id),
      segments: result.segments,
      structure: result.structure,
      text: result.text,
      total_volume_m: result.total_volume_m,
      rationale: result.rationale,
      signature: result.signature,
      achieved: result.achieved,
      unmet: result.unmet,
      invariants: result.invariants,
      attempts: result.attempts,
      warnings: [...baseWarnings, ...result.warnings],
      citations: result.citations,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: edit_swim_part                                                        */
/* -------------------------------------------------------------------------- */

/** Segmento de la propuesta viva, tal y como lo devuelven las cards de natación. */
const liveSegmentSchema = z.object({
  role: blockRoleEnum,
  text: z.string().min(1).max(300),
  stroke: z.enum(SWIM_STROKES).optional(),
  mode: z.enum(["nado", "patada", "brazada", "tecnica"]).optional(),
  equipment: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
  note: z.string().max(220).optional(),
});

/**
 * EDITAR UNA PARTE de la sesión dejando el resto INTACTO (verbatim verificado
 * en código, no prometido por el prompt). Fase 1: sobre la propuesta VIVA de la
 * card o sobre un entreno pegado — todavía no sobre una sesión guardada.
 */
export const editSwimPartTool = tool({
  description:
    "Cambia UNA PARTE de una sesión de natación (la serie principal, el calentamiento, la técnica, la vuelta a la calma…) dejando TODO LO DEMÁS EXACTAMENTE IGUAL. Úsala cuando el coach dice 'cámbiame solo el main', 'otro calentamiento para este entreno', 'regenera la técnica pero deja lo demás' o 'quita el bloque de patada'. Pásale la sesión por segments (los segmentos de la card que acabas de proponer) o por session_text (pegada). El 'deja lo demás' se VERIFICA en código: si alguna otra parte cambiase, se avisa. Si el cambio deja alguna parte descolgada (p.ej. subes el main a Z4 y el calentamiento no prepara esa zona) se AVISA y se propone el arreglo al lado — NUNCA se toca por su cuenta. NO persiste: el coach acepta en la card.",
  inputSchema: z.object({
    // LA MISMA TRAMPA QUE TUMBÓ `grow_cell_matrix` EL 27-AGO, aquí en su otra
    // forma: `segments` y `session_text` son las DOS vías de pasar la sesión y
    // se excluyen. Cuando el coach la pega, `segments` no aplica — y un
    // `.min(1)` (`"minItems": 1`) le prohibía al modelo abrir el array para
    // decir «vacío, uso la otra vía». El mínimo no hacía falta ni aquí: el
    // `execute` ya pregunta `segments && segments.length > 0` y, si no, se va a
    // `session_text`. El tipo no sabe por qué vía viene la sesión; el `execute` sí.
    segments: z
      .array(liveSegmentSchema)
      .max(12)
      .nullable()
      .optional()
      .describe(
        "Segmentos de la sesión VIVA (los de la card que acabas de proponer). " +
          "Si la sesión viene pegada en session_text, omítelo (o manda `null` o `[]`).",
      ),
    session_text: z
      .string()
      .min(5)
      .max(4000)
      .optional()
      .describe("La sesión PEGADA por el coach (alternativa a segments)."),
    part_role: blockRoleEnum
      .optional()
      .describe("Qué parte se toca, por rol: main, warmup, drill, cooldown, preset, pull, kick."),
    part_position: z
      .number()
      .int()
      .min(1)
      .max(12)
      .optional()
      .describe("Qué parte se toca, por posición 1-based. Manda sobre part_role."),
    action: z
      .enum(["regenerate", "transform", "remove"])
      .describe(
        "regenerate = rehacer esa parte desde cero · transform = aplicarle un cambio concreto conservando su contrato (material, estilo, modo) · remove = quitarla.",
      ),
    instruction: z
      .string()
      .max(500)
      .optional()
      .describe(
        "Lo que pide el coach para esa parte, literal. Obligatorio con action='transform'.",
      ),
    meters_m: z
      .number()
      .int()
      .min(50)
      .max(4000)
      .optional()
      .describe(
        "Metros de la parte nueva, SOLO si el coach los ha dicho. Si no, se conservan los que ya tenía.",
      ),
    keep_zone: z
      .boolean()
      .optional()
      .describe(
        "Solo al REGENERAR el main. `false` = el coach quiere cambiar la zona del main (pásala en new_zone). Omítelo o `true` para conservar la zona que tenía. Cambiar la zona del main es lo que hace que se avise de las partes que se quedan descolgadas.",
      ),
    new_zone: z
      .string()
      .regex(/^Z[1-8]$/)
      .optional()
      .describe(
        "La zona NUEVA del main ('Z4'), cuando keep_zone=false. Sin ella, keep_zone=false conserva la zona vieja y avisa. Formato Z1..Z8.",
      ),
    level_n: z.number().int().min(1).max(10).optional(),
    pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
    ...turnoParaLaPiscina,
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
    objective_code: objectiveEnum.optional(),
    methodology_code: z.string().optional(),
  }),
  execute: async (input) => {
    const turno = await piscinaParaElTurno(await createClient(), input);
    const poolLen = turno.piscina;
    const baseWarnings: string[] = turno.aviso ? [turno.aviso] : [];

    // ── La sesión: estructurada de la card, o pegada ────────────────────────
    let baseSegments;
    if (input.segments && input.segments.length > 0) {
      baseSegments = input.segments.map((s) => ({
        role: s.role,
        text: s.text,
        stroke: s.stroke,
        mode: s.mode,
        equipment: s.equipment,
        note: s.note,
      }));
    } else if (input.session_text) {
      const parsed = await parsePastedSwimWorkout(input.session_text, {
        poolLengthM: poolLen,
        llm: { model: modelFor("workout_parse") },
      });
      if (!parsed.structure || parsed.segments.length === 0) {
        return {
          error: `No hemos podido leer la sesión. ${parsed.warnings.join(" ")}`.trim(),
        };
      }
      baseSegments = parsed.segments;
      baseWarnings.push(...parsed.warnings);
    } else {
      return {
        error:
          "Necesito la sesión: pásame sus segmentos (segments) o pégala entera (session_text).",
      };
    }

    if (input.part_role == null && input.part_position == null) {
      return {
        error:
          "Necesito saber QUÉ parte cambio: dime el rol (part_role) o la posición (part_position).",
      };
    }

    const supabase = await createClient();
    let result;
    try {
      result = await editSwimPart(supabase, {
        baseSegments,
        part: {
          role: input.part_role,
          // La card habla en 1-based y el motor en 0-based.
          position: input.part_position != null ? input.part_position - 1 : undefined,
        },
        action: input.action,
        instruction: input.instruction ?? null,
        meters_m: input.meters_m ?? null,
        keep_zone: input.keep_zone,
        new_zone: input.new_zone ?? null,
        level_n: input.level_n,
        pool_length_m: poolLen,
        equipment_available: input.equipment_available,
        objective_code: input.objective_code,
        methodologyCode: input.methodology_code,
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("swim.edit_swim_part", err, {
          queIntentaba: "No hemos podido cambiar esa parte",
        }),
      };
    }

    return {
      persisted: false,
      discipline: "natacion",
      granularity: "session",
      status: result.status,
      question: result.question,
      // Posiciones en 1-based, como las ve el coach.
      candidates: result.candidates?.map((p) => p + 1),
      action: result.action,
      segments: result.segments,
      structure: result.structure,
      text: result.text,
      total_volume_m: result.total_volume_m,
      part_before: result.part_before
        ? { ...result.part_before, position: result.part_before.position + 1 }
        : null,
      part_after: result.part_after
        ? { ...result.part_after, position: result.part_after.position + 1 }
        : null,
      untouched: result.untouched.map((p) => ({ ...p, position: p.position + 1 })),
      invariants: result.invariants,
      stale_parts: result.stale_parts.map((s) => ({ ...s, position: s.position + 1 })),
      achieved: result.achieved,
      unmet: result.unmet,
      alternatives: result.alternatives,
      rationale: result.rationale,
      warnings: [...baseWarnings, ...result.warnings],
      citations: result.citations,
    };
  },
});

export const swimTools = {
  generate_swim_session: generateSwimSessionTool,
  vary_swim_session: varySwimSessionTool,
  generate_swim_block: generateSwimBlockTool,
  vary_swim_block: varySwimBlockTool,
  generate_swim_ladder: generateSwimLadderTool,
  transform_swim_workout: transformSwimWorkoutTool,
  propose_swim_warmups: proposeSwimWarmupsTool,
  generate_swim_technique_block: generateSwimTechniqueBlockTool,
  edit_swim_part: editSwimPartTool,
} as const;
