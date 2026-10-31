"use server";

/**
 * IMPORTAR DE TRAININGPEAKS Y AUTOCOMPLETAR LA CUADRÍCULA — acciones finas.
 *
 * Dos acciones y una regla:
 *
 *   `previewImportedGrid`  — SOLO LECTURA. Lee lo que ya hay en la celda (para
 *                            usarlo como familia hermana) y devuelve la
 *                            propuesta. No escribe absolutamente nada.
 *   `saveApprovedCells`    — escribe EXACTAMENTE las casillas que él ha
 *                            marcado, ni una más.
 *
 * **Regla dura**: no se llama a `propagateFamily` desde aquí. Esa función BORRA
 * los peldaños derivados que caen fuera del índice del ancla, y el contenido de
 * esta cuadrícula es del entrenador. `setLadderCore` hace upsert por
 * `(block_id, variation_index)` y no borra nada — por eso es la vía elegida.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
} from "@/lib/library/catalog-scaffold";
import { setLadderCore, readableSupabaseError, type PeldanoInput } from "@/lib/library/catalog-cell-core";
import { primerosBloques } from "@/lib/library/segundo-bloque";
import { buildGrid, type GridAnchor, type GridProposal } from "@/lib/workouts/grid-autofill";
import {
  normalizarSufijo,
  parseTrainingPeaksPaste,
  type TPImportResult,
} from "@/lib/workouts/import-trainingpeaks";
import {
  planificarImportacion,
  type CasillaGuardada,
  type PlanDeImportacion,
} from "@/lib/workouts/tp-import-plan";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { perdidaAlGuardar } from "@/lib/workouts/structure-loss";
import type { WorkoutStructure } from "@/lib/workouts/structure";

export type ActionResult<T = void> = { ok: true; data?: T } | { ok: false; error: string };

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];

const coordSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
});

const anchorSchema = z.object({
  level: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), { message: "Nivel fuera de rango" }),
  variation: z.number().int().min(1).max(12),
  description: z.string().trim().min(1).max(4000),
});

const previewSchema = coordSchema.extend({
  anchors: z.array(anchorSchema).min(1).max(12),
});

const saveSchema = coordSchema.extend({
  cells: z
    .array(
      z.object({
        level: z
          .number()
          .int()
          .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n)),
        variation: z.number().int().min(1).max(12),
        text: z.string().trim().min(1).max(4000),
        /** Es su texto de TrainingPeaks (un ancla), no una casilla que ha rellenado la máquina. */
        ancla: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(120),
});

export interface ImportPreviewData {
  proposal: GridProposal;
  /** Lo que ya había guardado en la celda: se enseña, no se propone. */
  existing: GridAnchor[];
  /** Nº de columnas hermanas que han servido de donante de pendiente. */
  siblingColumns: number;
}

/* -------------------------------------------------------------------------- */
/* Leer el pegado — puro, sin BD. Se expone como acción para no arrastrar el   */
/* parser al bundle del cliente.                                               */
/* -------------------------------------------------------------------------- */

export async function readTrainingPeaksPaste(input: {
  text: string;
  discipline_code?: DisciplineCode;
}): Promise<ActionResult<TPImportResult>> {
  await requireCoach();
  const text = String(input.text ?? "");
  if (text.length > 200_000) return { ok: false, error: "El pegado es demasiado grande (máx. 200 KB)." };
  return { ok: true, data: parseTrainingPeaksPaste(text, { discipline: input.discipline_code }) };
}

/* -------------------------------------------------------------------------- */
/* Previsualizar la cuadrícula — SOLO LECTURA                                  */
/* -------------------------------------------------------------------------- */

export async function previewImportedGrid(
  input: z.input<typeof previewSchema>,
): Promise<ActionResult<ImportPreviewData>> {
  const user = await requireCoach();
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { discipline_code, zone_code, objective_code, anchors } = parsed.data;

  const supabase = await createClient();

  /* Lo que YA hay en esta celda, en todos sus niveles: es su contenido y es la
   * "familia hermana" con la que el motor compara. */
  const { data: rows, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(variation_index, description)",
    )
    .eq("disciplines.code", discipline_code)
    .eq("zones.code", zone_code)
    .eq("objectives.code", objective_code)
    .eq("owner_user_id", user.id);
  if (error) return { ok: false, error: readableSupabaseError(error.message) };

  // Las columnas de la cuadrícula son los `variation_index` de UN bloque por
  // nivel (el primero, el que la importación escribe): un segundo bloque
  // (segundo-bloque.ts) no se cuela como columna hermana.
  const existing: GridAnchor[] = [];
  const bloques = (rows ?? []) as unknown as Array<{
    id: number;
    level_id: number;
    workouts: Array<{ variation_index: number | null; description: string | null }> | null;
  }>;
  for (const b of await primerosBloques(supabase, bloques, (f) => String(f.level_id))) {
    for (const w of b.workouts ?? []) {
      if (w.variation_index === null || !w.description) continue;
      existing.push({
        level: b.level_id,
        variation: w.variation_index,
        description: w.description,
        origin: "catalogo",
      });
    }
  }

  const importedAnchors: GridAnchor[] = anchors.map((a) => ({ ...a, origin: "importado" as const }));
  const anchorVariations = new Set(importedAnchors.map((a) => a.variation));
  // Una columna hermana solo sirve de donante si NO es una de las que él está
  // llenando ahora: si no, se estaría copiando la pendiente a sí misma.
  const siblings = existing.filter((e) => !anchorVariations.has(e.variation));
  const siblingColumns = new Set(siblings.map((s) => s.variation)).size;

  const variationsUsed = [...anchorVariations];
  const proposal = buildGrid(importedAnchors, {
    discipline: discipline_code,
    cellZone: zone_code,
    levels: { from: 1, to: 10 },
    variations: { from: Math.min(...variationsUsed), to: Math.max(...variationsUsed) },
    siblings,
  });

  return { ok: true, data: { proposal, existing, siblingColumns } };
}

/* -------------------------------------------------------------------------- */
/* Guardar SOLO lo aprobado                                                    */
/* -------------------------------------------------------------------------- */

export interface SaveApprovedResult {
  written: number;
  /** Casillas que no se escriben porque ese entreno ya es otro peldaño de su nivel. */
  duplicados: number;
  levels: number[];
  /** Casillas que no se pudieron escribir, con el motivo. */
  failed: Array<{ level: number; variation: number; error: string }>;
}

export async function saveApprovedCells(
  input: z.input<typeof saveSchema>,
): Promise<ActionResult<SaveApprovedResult>> {
  const user = await requireCoach();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { discipline_code, zone_code, objective_code, cells } = parsed.data;

  const supabase = await createClient();

  // Su texto de TrainingPeaks es SUYO (`coach_imported`); lo que ha rellenado
  // la máquina (las «propuesta» de buildGrid, también las marcadas en bloque
  // con «Marcar solo las de más confianza») es de máquina (`machine_generated`)
  // aunque él lo apruebe: su regla del 15-oct, «los creados por el entrenador
  // son los 10; el resto son variaciones hechas con IA». Era `coach_approved`,
  // que desde ese día cuenta como suyo.
  const byLevel = new Map<number, PeldanoInput[]>();
  for (const c of cells) {
    if (!byLevel.has(c.level)) byLevel.set(c.level, []);
    byLevel.get(c.level)!.push({
      peldano: c.variation,
      text: c.text,
      source: c.ancla ? "coach_imported" : "machine_generated",
    });
  }

  let written = 0;
  let duplicados = 0;
  const failed: SaveApprovedResult["failed"] = [];
  for (const [level_n, peldanos] of [...byLevel].sort((a, b) => a[0] - b[0])) {
    const res = await setLadderCore(
      supabase,
      user.id,
      { discipline_code, zone_code, objective_code, level_n },
      peldanos,
      // Cada peldaño lleva su origen (arriba); éste es solo el de respaldo.
      "machine_generated",
    );
    if (res.ok) {
      written += res.data.count;
      duplicados += res.data.duplicados.length;
    } else for (const p of peldanos) failed.push({ level: level_n, variation: p.peldano, error: res.error });
  }

  revalidatePath("/library");
  revalidatePath(`/library/celda/${discipline_code}/${zone_code}/${objective_code}`);

  if (written === 0 && duplicados === 0) {
    return { ok: false, error: failed[0]?.error ?? "No se pudo guardar ninguna casilla." };
  }
  return { ok: true, data: { written, duplicados, levels: [...byLevel.keys()].sort((a, b) => a - b), failed } };
}

/* ========================================================================== */
/* IMPORTAR LEYENDO LA COORDENADA DEL TÍTULO                                   */
/* ========================================================================== */

/*
 * Camino distinto del de arriba, y a propósito.
 *
 * El de arriba AUTOCOMPLETA: se le dan tres anclas y el motor propone las
 * otras noventa y siete. Éste no propone nada — coloca lo que él trae donde
 * su propio título dice, y lo que no trae se queda vacío y se CUENTA. Mezclar
 * los dos en la misma escritura sería servir setenta entrenos suyos y treinta
 * inventados como si fueran lo mismo.
 *
 * ## Por qué se escribe por `setLadderCore` y no por las otras dos puertas
 *
 * - `upsertCatalogCell` **no añade un peldaño: pisa el `variation_index = 1`**
 *   del nivel, y encima marca `level_locked` o propaga a la familia entera
 *   según el nivel. Importar por ahí machacaría el peldaño 1 del entrenador
 *   diez veces por celda.
 * - `upsertCellWithStructureCore` inserta en `max + 1`. No pisa nada, pero
 *   **no sabe escribir en una coordenada concreta**, y aquí la coordenada es
 *   justo el dato que traemos: `10N.TOP` es el peldaño 10, no «el siguiente».
 * - `setLadderCore` escribe por `(block_id, variation_index)` EXACTOS, hace
 *   upsert del bloque por su coordenada, no toca `level_locked` y no propaga.
 *   Es la única de las tres que hace lo que hay que hacer aquí.
 */

const sufijosSchema = z.record(z.string().max(20), z.string().max(60)).optional();

const secoSchema = z.object({
  text: z.string().max(200_000),
  sufijos: sufijosSchema,
});

export interface PasadaEnSecoData {
  plan: PlanDeImportacion;
  /** Lo que el lector descartó antes de llegar al plan, con su motivo. */
  descartadas: Array<{ raw: string; reason: string }>;
  notas: string[];
}

/**
 * LA PASADA EN SECO. **No escribe nada.** Dice qué pasaría si escribiera.
 */
export async function pasadaEnSecoPorTitulo(
  input: z.input<typeof secoSchema>,
): Promise<ActionResult<PasadaEnSecoData>> {
  await requireCoach();
  const parsed = secoSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "No se ha podido leer lo pegado." };
  if (!parsed.data.text.trim()) return { ok: false, error: "No hay nada que importar." };

  const leido = parseTrainingPeaksPaste(parsed.data.text);
  if (leido.workouts.length === 0)
    return {
      ok: false,
      error:
        leido.skipped.length > 0
          ? `No se ha reconocido ningún entreno. ${leido.skipped.length} filas descartadas: ${leido.skipped
              .slice(0, 3)
              .map((s) => s.reason)
              .join("; ")}.`
          : "No se ha reconocido ningún entreno en lo pegado.",
    };

  const supabase = await createClient();

  // Coordenadas tocadas: lo guardado se lee SOLO de esas celdas.
  // Los sufijos que él decide se normalizan igual que en el plan (`D.A` y
  // `D-AR` son el mismo sufijo), para que la lectura y el plan no discrepen.
  const decididos = new Map<string, string>();
  for (const [k, v] of Object.entries(parsed.data.sufijos ?? {})) decididos.set(normalizarSufijo(k), v);

  const coords = new Map<string, { d: string; z: string; o: string }>();
  for (const w of leido.workouts) {
    const c = w.coordinate;
    if (!c || !w.discipline || !c.zoneCode) continue;
    // `objectiveToken`, no `objectiveSuffix`: cuando el título trae prefijo Y
    // sufijo manda el prefijo, y esta lectura tiene que mirar la misma celda que
    // el plan. Si discrepan, la pasada en seco cuenta una celda y la escritura
    // toca otra.
    const o = c.objectiveCode ?? decididos.get(normalizarSufijo(c.objectiveToken)) ?? null;
    if (!o) continue;
    coords.set(`${w.discipline}|${c.zoneCode}|${o}`, { d: w.discipline, z: c.zoneCode, o });
  }

  const guardado: CasillaGuardada[] = [];
  const estructuras = new Map<string, WorkoutStructure | null>();
  for (const { d, z, o } of coords.values()) {
    const res = await leerCasillasDeCelda(supabase, d, z, o, estructuras);
    if (!res.ok) return res;
    guardado.push(...res.data!);
  }

  const plan = planificarImportacion(leido.workouts, guardado, parsed.data.sufijos ?? {});
  perdidaDeLasQuePisan(plan, estructuras);
  return { ok: true, data: { plan, descartadas: leido.skipped, notas: leido.notes } };
}

/**
 * QUÉ SE PIERDE DE LO MEDIDO al pisar una casilla — con su número.
 *
 * El plan compara TEXTOS, y dos textos distintos no dicen si el nuevo mide la
 * mitad que el viejo. Esto sí: mide la estructura guardada contra la que
 * saldría del texto nuevo y devuelve la diferencia en las palabras de siempre
 * («6.600 m menos, 2 series menos»).
 *
 * Existe porque su confirmación de pisar apaga el guardarraíl de
 * `setLadderCore` (si no, la escalera se pararía a mitad de escritura después
 * de haber dicho que sí). Apagarlo es correcto solo si lo que apaga ya se le
 * ha enseñado: esto es lo que se le enseña.
 */
function perdidaDeLasQuePisan(
  plan: PlanDeImportacion,
  estructuras: ReadonlyMap<string, WorkoutStructure | null>,
): void {
  for (const celda of plan.celdas) {
    for (const f of celda.filas) {
      if (f.estado !== "pisa") continue;
      const antes = estructuras.get(
        `${celda.disciplineCode}|${celda.zoneCode}|${celda.objectiveCode}|${f.level}|${f.peldano}`,
      );
      const perdida = perdidaAlGuardar(antes ?? null, estructuraQueSeGuardaria(f.texto, celda.disciplineCode));
      f.perdidaMedida = perdida?.resumen ?? null;
    }
  }
}

/**
 * La estructura que `setLadderCore` va a guardar para este texto.
 *
 * Espeja `parseCell` de `catalog-cell-core.ts` A PROPÓSITO y a mano: si la
 * derivación de allí cambia y ésta no, la pasada en seco mediría una cosa y la
 * escritura guardaría otra. Si tocas una, mira la otra.
 */
function estructuraQueSeGuardaria(text: string, disc: string): WorkoutStructure | null {
  const pr = parseWorkoutDescription(text.trim(), disc as DisciplineCode);
  return (pr.status === "parsed" || pr.status === "partial") && pr.structure ? pr.structure : null;
}

/**
 * Lo que hay HOY en una celda: sus diez niveles y sus peldaños.
 *
 * **Sin filtro de dueño, a propósito.** El upsert de `workout_blocks` choca
 * por `(discipline_id, zone_id, objective_id, level_id)` y ahí no entra el
 * dueño: filtrar por `owner_user_id` aquí haría que un bloque con dueño nulo
 * —hay 130 en la base— se contase como «casilla vacía» en la pasada en seco y
 * luego la escritura lo pisara sin haberlo dicho. La pasada en seco tiene que
 * mirar exactamente lo que la escritura va a tocar.
 *
 * Paginado con `.range()`: PostgREST corta en 1.000 filas y `.limit()` no lo
 * levanta ni avisa.
 */
async function leerCasillasDeCelda(
  supabase: Awaited<ReturnType<typeof createClient>>,
  disciplineCode: string,
  zoneCode: string,
  objectiveCode: string,
  /** Se rellena de paso: la estructura guardada de cada casilla, para medir
   *  qué se perdería al pisarla. Ver `perdidaDeLasQuePisan`. */
  estructuras: Map<string, WorkoutStructure | null>,
): Promise<ActionResult<CasillaGuardada[]>> {
  const out: CasillaGuardada[] = [];
  const TAM = 500;
  type Fila = {
    id: number;
    level_id: number;
    workouts: Array<{
      variation_index: number | null;
      description: string | null;
      structure: unknown;
    }> | null;
  };
  const todas: Fila[] = [];
  for (let desde = 0; ; desde += TAM) {
    const { data, error } = await supabase
      .from("workout_blocks")
      .select(
        "id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(variation_index, description, structure)",
      )
      .eq("disciplines.code", disciplineCode)
      .eq("zones.code", zoneCode)
      .eq("objectives.code", objectiveCode)
      .order("level_id", { ascending: true })
      .order("id", { ascending: true })
      .range(desde, desde + TAM - 1);
    if (error) return { ok: false, error: readableSupabaseError(error.message) };
    const filas = (data ?? []) as unknown as Fila[];
    todas.push(...filas);
    if (filas.length < TAM) break;
  }
  // La escritura va por la coordenada, que es el PRIMER bloque de cada nivel:
  // un segundo bloque (segundo-bloque.ts) no se mira ni se pisa.
  for (const b of await primerosBloques(supabase, todas, (f) => String(f.level_id)))
    for (const w of b.workouts ?? []) {
        if (w.variation_index === null || w.description === null) continue;
        out.push({
          disciplineCode,
          zoneCode,
          objectiveCode,
          level: b.level_id,
          peldano: w.variation_index,
          description: w.description,
        });
        estructuras.set(`${disciplineCode}|${zoneCode}|${objectiveCode}|${b.level_id}|${w.variation_index}`,
          (w.structure ?? null) as WorkoutStructure | null);
      }
  return { ok: true, data: out };
}

/* -------------------------------------------------------------------------- */
/* Escribir — solo lo que la pasada en seco dijo, y solo si él lo dispara      */
/* -------------------------------------------------------------------------- */

const escribirSchema = secoSchema.extend({
  /** Las celdas que él ha marcado: `"ciclismo|Z6|desarrollo_activar"`. */
  celdas: z.array(z.string().min(3).max(120)).min(1).max(60),
  /** Sin esto, ninguna casilla que PISE algo se escribe. */
  confirmar_pisar: z.boolean().optional(),
});

export interface ImportacionHecha {
  escritas: number;
  pisadas: number;
  saltadas_identicas: number;
  /** Las que no se escriben porque ese entreno ya es otro peldaño de su nivel. */
  duplicadas: number;
  fallidas: Array<{ celda: string; level: number; error: string }>;
}

/**
 * Escribe lo que la pasada en seco dijo, ni una casilla más.
 *
 * El plan se vuelve a calcular AQUÍ, en el servidor, con el mismo texto: el
 * cliente no manda casillas, manda el pegado y qué celdas aprueba. Así lo que
 * se escribe no puede diferir de lo que se le enseñó.
 *
 * Las idénticas no se escriben: una escritura que no cambia el texto sí cambia
 * la procedencia, y ensuciaría el linaje sin cambiar un solo entreno.
 */
export async function importarPorTitulo(
  input: z.input<typeof escribirSchema>,
): Promise<ActionResult<ImportacionHecha>> {
  const user = await requireCoach();
  const parsed = escribirSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };

  const seco = await pasadaEnSecoPorTitulo({ text: parsed.data.text, sufijos: parsed.data.sufijos });
  if (!seco.ok) return seco;
  const plan = seco.data!.plan;

  const pedidas = new Set(parsed.data.celdas);
  const supabase = await createClient();

  let escritas = 0;
  let pisadas = 0;
  let duplicadas = 0;
  let saltadas = 0;
  const fallidas: ImportacionHecha["fallidas"] = [];

  for (const celda of plan.celdas) {
    const clave = `${celda.disciplineCode}|${celda.zoneCode}|${celda.objectiveCode}`;
    if (!pedidas.has(clave)) continue;

    const aEscribir = celda.filas.filter(
      (f) => f.estado === "nueva" || (f.estado === "pisa" && parsed.data.confirmar_pisar === true),
    );
    saltadas += celda.filas.filter((f) => f.estado === "identica").length;
    if (aEscribir.length === 0) continue;

    const porNivel = new Map<number, Array<{ peldano: number; text: string }>>();
    for (const f of aEscribir) {
      // SU TEXTO, byte a byte: `f.texto` es `rawPaste`, sin normalizar.
      const fila = { peldano: f.peldano as number, text: f.texto };
      const l = porNivel.get(f.level as number);
      if (l) l.push(fila);
      else porNivel.set(f.level as number, [fila]);
    }

    for (const [level_n, peldanos] of [...porNivel].sort((a, b) => a[0] - b[0])) {
      const res = await setLadderCore(
        supabase,
        user.id,
        {
          discipline_code: celda.disciplineCode,
          zone_code: celda.zoneCode,
          objective_code: celda.objectiveCode,
          level_n,
        },
        peldanos,
        // `coach_imported`: su texto, traído de fuera de la app. Ni lo tecleó
        // aquí (`coach_authored`) ni se lo propuso la máquina para que dijera
        // que sí (`coach_approved`). Lo escribió él, en TrainingPeaks.
        "coach_imported",
        // Pisar ya se le ha confirmado arriba, casilla a casilla y con el texto
        // viejo delante; volver a preguntarlo aquí pararía la escalera entera a
        // mitad de escritura.
        { confirmarPerdida: parsed.data.confirmar_pisar === true },
      );
      if (res.ok) {
        escritas += res.data.count;
        duplicadas += res.data.duplicados.length;
        pisadas += peldanos.filter((p) =>
          celda.filas.some((f) => f.level === level_n && f.peldano === p.peldano && f.estado === "pisa"),
        ).length;
      } else {
        fallidas.push({ celda: clave, level: level_n, error: res.error });
      }
    }
  }

  revalidatePath("/library");
  for (const celda of plan.celdas)
    revalidatePath(`/library/celda/${celda.disciplineCode}/${celda.zoneCode}/${celda.objectiveCode}`);

  if (escritas === 0 && duplicadas === 0 && fallidas.length > 0) return { ok: false, error: fallidas[0].error };
  return { ok: true, data: { escritas, pisadas, saltadas_identicas: saltadas, duplicadas, fallidas } };
}
