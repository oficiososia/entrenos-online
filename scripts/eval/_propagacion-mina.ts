/**
 * LA MINA DE LA PROPAGACIÓN — medida en seco, CERO ESCRITURAS.
 *
 * `lib/library/propagate-family.ts` escribe en cada peldaño derivado:
 *
 *     description: cp.description        ← el TEXTO del ancla, SIN escalar
 *     structure:   resolved.structure    ← la ESTRUCTURA, YA escalada
 *
 * Este script contesta, sin tocar la base:
 *
 *   1. ¿Cuántas familias están HOY bloqueadas por no tener `scaling_rule`?
 *      (la hipótesis de por qué la mina no ha explotado todavía).
 *   2. ¿Hay daño YA en la base? (peldaños derivados con el texto del ancla y una
 *      estructura que dice otra cantidad).
 *   3. Con las reglas de HOY, ¿cuántos peldaños escribiría la propagación y
 *      cuántos quedarían con texto y estructura contradiciéndose?
 *   4. Si el entrenador CALIBRA las reglas que faltan (lo que está a punto de
 *      pasar), ¿cuánto se arma la mina?
 *   5. ¿Cuántas de esas escrituras son ALTAS (peldaño nuevo) y cuántas PISAN una
 *      descripción que ya existía? — la cifra que decide si «no escribir
 *      descripción» deja huecos o respeta texto suyo.
 *   6. Nota al pie: aunque se hubiera querido REESCRIBIR su notación (opción
 *      descartada por el entrenador), ¿en cuántos peldaños se podía siquiera
 *      hacer con garantías?
 *
 * MÉTODO — dos trampas conocidas, las dos evitadas:
 *   · PostgREST corta en 1.000 filas y NO avisa (`db_max_rows`). Todo se pagina
 *     con `.range()` en bucle.
 *   · Comparar estructuras por igualdad de JSON es falso (Postgres reordena las
 *     claves de un `jsonb`). Aquí NO se comparan objetos: se comparan MEDIDAS
 *     (metros / segundos / series / pasos), independientes del orden.
 *
 * NO ESCRIBE NADA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_propagacion-mina.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { medirEstructura } from "@/lib/workouts/structure-loss";
import { reescalarMetros, reescalarDuraciones } from "@/lib/workouts/rescale-notation";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { Json } from "@/lib/database.types";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface WRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  description: string;
  structure: unknown;
  peldano_locked: boolean | null;
}
interface BRow {
  id: number;
  family_id: string | null;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  level_locked: boolean | null;
}
interface FRow {
  id: string;
  canonical_block_id: number | null;
  scaling_rule: unknown;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
}

type Medida = { metros: number; segundos: number; series: number; pasos: number };

/** Medida cuantitativa: lo que el entreno AFIRMA, reducido a números. */
function medida(st: unknown): Medida {
  const m = medirEstructura(st as WorkoutStructure | null);
  return { metros: m.metros, segundos: m.segundos, series: m.series, pasos: m.pasos };
}

/** ¿Dicen cosas distintas? Comparación por MEDIDA — inmune al orden de claves. */
function difieren(a: Medida, b: Medida): boolean {
  return (
    Math.abs(a.metros - b.metros) > 0.5 ||
    Math.abs(a.segundos - b.segundos) > 0.5 ||
    a.series !== b.series ||
    a.pasos !== b.pasos
  );
}

/**
 * ¿Se podía haber reescrito el texto in situ para que dijera lo mismo que la
 * estructura escalada? Solo cuenta si el RE-PARSEO lo confirma exactamente.
 * (Opción descartada por el entrenador; se mide para dejar constancia de que no
 * se descartó a ciegas.)
 */
function textoReescalableVerificado(
  texto: string,
  mAncla: Medida,
  mEscalada: Medida,
  disciplina: DisciplineCode,
): string | null {
  const intentos: string[] = [];
  if (mAncla.metros > 0 && mEscalada.metros > 0) {
    const r = reescalarMetros(texto, mEscalada.metros / mAncla.metros, disciplina);
    if (r) intentos.push(r.texto);
  }
  if (mAncla.segundos > 0 && mEscalada.segundos > 0) {
    const r = reescalarDuraciones(texto, mEscalada.segundos / mAncla.segundos, disciplina);
    if (r) intentos.push(r.texto);
  }
  for (const t of intentos) {
    const re = parseWorkoutDescription(t, disciplina);
    if (re.structure && !difieren(medida(re.structure), mEscalada)) return t;
  }
  return null;
}

interface Caso {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivelAncla: number;
  nivelDerivado: number;
  variationIndex: number;
  texto: string;
  textoQueHayHoy: string | null;
  mAncla: Medida;
  mEscalada: Medida;
  esAlta: boolean;
  reescalable: boolean;
}

interface Resumen {
  peldanos: number;
  coherentes: number;
  divergentes: number;
  divergentesReescalables: number;
  altas: number;
  pisaExistente: number;
  pisaExistenteConTexto: number;
  pisaTextoDistintoDelAncla: number;
  /** De los que pisan: su texto de HOY ya concuerda con su estructura de HOY. */
  existenteCoherenteHoy: number;
  /** …y además concordaría con la estructura NUEVA (o sea: conservarlo es seguro). */
  existenteCoherenteTrasEscalar: number;
  /** …pero NO con la nueva: conservarlo dejaría una contradicción que hay que decir. */
  existenteQuedariaDesfasado: number;
  /** La propagación no cambia la estructura de este peldaño (escritura inocua). */
  estructuraNoCambia: number;
  familiasConDano: Set<string>;
  ejemplos: Caso[];
}

const nuevoResumen = (): Resumen => ({
  peldanos: 0,
  coherentes: 0,
  divergentes: 0,
  divergentesReescalables: 0,
  altas: 0,
  pisaExistente: 0,
  pisaExistenteConTexto: 0,
  pisaTextoDistintoDelAncla: 0,
  existenteCoherenteHoy: 0,
  existenteCoherenteTrasEscalar: 0,
  existenteQuedariaDesfasado: 0,
  estructuraNoCambia: 0,
  familiasConDano: new Set(),
  ejemplos: [],
});

async function main() {
  const [workouts, blocks, fams, levels, discs, zones, objs] = await Promise.all([
    pageAll<WRow>("workouts", "id,block_id,variation_index,description,structure,peldano_locked"),
    pageAll<BRow>(
      "workout_blocks",
      "id,family_id,discipline_id,zone_id,objective_id,level_id,level_locked",
    ),
    pageAll<FRow>(
      "workout_families",
      "id,canonical_block_id,scaling_rule,discipline_id,zone_id,objective_id",
    ),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string }>("disciplines", "id,code"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string }>("objectives", "id,code"),
  ]);

  const lvlN = new Map(levels.map((l) => [l.id, l.n]));
  const lvlIdByN = new Map(levels.map((l) => [l.n, l.id]));
  const discC = new Map(discs.map((d) => [d.id, d.code]));
  const zoneC = new Map(zones.map((z) => [z.id, z.code]));
  const objC = new Map(objs.map((o) => [o.id, o.code]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const peldanosPorBlock = new Map<number, WRow[]>();
  for (const w of workouts) {
    if (w.variation_index == null) continue; // solo la ESPINA (igual que la propagación)
    const l = peldanosPorBlock.get(w.block_id) ?? [];
    l.push(w);
    peldanosPorBlock.set(w.block_id, l);
  }
  for (const l of peldanosPorBlock.values()) {
    l.sort((a, b) => (a.variation_index ?? 0) - (b.variation_index ?? 0));
  }

  // Espejo EXACTO de `upsertDerivedBlock`: busca por (disc, zona, obj, nivel).
  const blockPorCoord = new Map<string, BRow>();
  for (const b of blocks) {
    blockPorCoord.set(`${b.discipline_id}|${b.zone_id}|${b.objective_id}|${b.level_id}`, b);
  }

  const L = "═".repeat(96);
  console.log(L);
  console.log("LA MINA DE LA PROPAGACIÓN — pasada en seco (NADA se escribe)");
  console.log(L);
  console.log(`población leída: ${workouts.length} workouts · ${blocks.length} bloques · ${fams.length} familias`);

  /* ── 1. ¿Por qué no ha explotado? ───────────────────────────────────────── */
  const conCanonico = fams.filter((f) => f.canonical_block_id != null);
  const conRegla = conCanonico.filter((f) => f.scaling_rule != null);
  const sinRegla = conCanonico.filter((f) => f.scaling_rule == null);

  console.log("");
  console.log("1) ¿POR QUÉ NO HA EXPLOTADO? — estado de las familias");
  console.log(`   familias totales:                        ${fams.length}`);
  console.log(`   · sin canonical_block_id (no propagan):  ${fams.length - conCanonico.length}`);
  console.log(`   · CON regla calibrada (propagan HOY):    ${conRegla.length}`);
  console.log(`   · SIN regla → abortan (no_scaling_rule): ${sinRegla.length}`);

  /* ── 2. ¿Hay daño ya en la base? ────────────────────────────────────────── */
  let yaDanados = 0;
  let derivadosInspeccionados = 0;
  const ejemplosDano: string[] = [];
  for (const fam of conCanonico) {
    const canonico = blockById.get(fam.canonical_block_id!);
    if (!canonico) continue;
    const anclaPeldanos = peldanosPorBlock.get(canonico.id) ?? [];
    const textoAncla = new Map(anclaPeldanos.map((p) => [p.variation_index, p]));
    for (const nivel of levels) {
      const derivado = blockPorCoord.get(
        `${fam.discipline_id}|${fam.zone_id}|${fam.objective_id}|${lvlIdByN.get(nivel.n)}`,
      );
      if (!derivado || derivado.id === canonico.id) continue;
      for (const dp of peldanosPorBlock.get(derivado.id) ?? []) {
        const cp = textoAncla.get(dp.variation_index);
        if (!cp) continue;
        derivadosInspeccionados++;
        if (dp.description !== cp.description) continue; // no lleva el texto del ancla
        if (difieren(medida(dp.structure), medida(cp.structure))) {
          yaDanados++;
          if (ejemplosDano.length < 5) {
            ejemplosDano.push(
              `   workout #${dp.id} · N${nivel.n} · "${dp.description.replace(/\s+/g, " ").slice(0, 60)}" ` +
                `→ estructura ${JSON.stringify(medida(dp.structure))}`,
            );
          }
        }
      }
    }
  }
  console.log("");
  console.log("2) ¿HAY DAÑO YA EN LA BASE?");
  console.log(`   peldaños derivados comparables con su ancla: ${derivadosInspeccionados}`);
  console.log(`   · llevan el texto del ancla Y otra cantidad: ${yaDanados}`);
  for (const e of ejemplosDano) console.log(e);

  /* ── 3 y 4. Simulación ──────────────────────────────────────────────────── */
  const hoy = nuevoResumen();
  const armada = nuevoResumen();

  for (const fam of conCanonico) {
    const canonico = blockById.get(fam.canonical_block_id!);
    if (!canonico) continue;
    const anclaN = lvlN.get(canonico.level_id) ?? 10;
    const anclaPeldanos = peldanosPorBlock.get(canonico.id) ?? [];
    if (anclaPeldanos.length === 0) continue;

    const zoneCode = zoneC.get(fam.zone_id) ?? "";
    const disciplina = (discC.get(fam.discipline_id) ?? "natacion") as DisciplineCode;

    const reglaReal = fam.scaling_rule as ProgressionRules | null;
    const reglaArmada =
      reglaReal ??
      (defaultScalingRule(zoneCode, null, null, anclaN) as unknown as ProgressionRules);

    for (const [acc, regla] of [
      [hoy, reglaReal],
      [armada, reglaArmada],
    ] as Array<[Resumen, ProgressionRules | null]>) {
      if (!regla) continue; // HOY: sin regla la propagación aborta — cero peldaños

      for (const nivel of levels) {
        if (nivel.n === anclaN || nivel.n > 10) continue; // el ancla no se re-deriva

        const derivado = blockPorCoord.get(
          `${fam.discipline_id}|${fam.zone_id}|${fam.objective_id}|${lvlIdByN.get(nivel.n)}`,
        );
        if (derivado?.level_locked) continue; // 5b: nivel entero fijado

        const existentes = new Map(
          (derivado ? (peldanosPorBlock.get(derivado.id) ?? []) : []).map((p) => [
            p.variation_index,
            p,
          ]),
        );

        for (const cp of anclaPeldanos) {
          const existente = existentes.get(cp.variation_index);
          if (existente?.peldano_locked) continue; // se conserva sin tocar

          const resolved = resolveWithRule(cp.structure as Json | null, nivel.n, 1, regla);
          const mEsc = medida(resolved.structure);

          // Espejo del freno `escaladoVacio` que YA existe: vacío sobre lleno
          // no se escribe (el peldaño se preserva).
          if (mEsc.pasos === 0 && existente && medida(existente.structure).pasos > 0) continue;

          acc.peldanos++;
          if (existente) {
            acc.pisaExistente++;
            const suTexto = (existente.description ?? "").trim();
            if (suTexto) acc.pisaExistenteConTexto++;
            if (suTexto && existente.description !== cp.description) {
              acc.pisaTextoDistintoDelAncla++;
            }
            const mExistente = medida(existente.structure);
            if (!difieren(mExistente, mEsc)) acc.estructuraNoCambia++;
            // ¿El texto que YA hay concuerda con su propia estructura? ¿Y con la
            // que la propagación va a poner al lado? Esta es LA cifra que decide
            // si «no escribir descripción» deja contradicciones.
            if (suTexto) {
              const leido = parseWorkoutDescription(existente.description, disciplina);
              if (leido.structure && !difieren(medida(leido.structure), mExistente)) {
                acc.existenteCoherenteHoy++;
                if (!difieren(medida(leido.structure), mEsc)) acc.existenteCoherenteTrasEscalar++;
                else acc.existenteQuedariaDesfasado++;
              }
            }
          } else {
            acc.altas++;
          }

          const mAncla = medida(cp.structure);
          if (!difieren(mAncla, mEsc)) {
            acc.coherentes++;
            continue;
          }

          acc.divergentes++;
          acc.familiasConDano.add(fam.id);
          if (textoReescalableVerificado(cp.description, mAncla, mEsc, disciplina)) {
            acc.divergentesReescalables++;
          }

          if (acc.ejemplos.length < 500) {
            acc.ejemplos.push({
              disciplina,
              zona: zoneCode,
              objetivo: objC.get(fam.objective_id) ?? "",
              nivelAncla: anclaN,
              nivelDerivado: nivel.n,
              variationIndex: cp.variation_index!,
              texto: cp.description,
              textoQueHayHoy: existente?.description ?? null,
              mAncla,
              mEscalada: mEsc,
              esAlta: !existente,
              reescalable: false,
            });
          }
        }
      }
    }
  }

  const pinta = (titulo: string, r: Resumen, totalFams: number) => {
    console.log("");
    console.log(titulo);
    console.log(`   peldaños que la propagación escribiría:   ${r.peldanos}`);
    console.log(`   · ALTAS (peldaño nuevo, sin texto previo): ${r.altas}`);
    console.log(`   · pisan un peldaño que YA existe:          ${r.pisaExistente}`);
    console.log(`       · …con descripción no vacía:           ${r.pisaExistenteConTexto}`);
    console.log(`       · …con un texto DISTINTO al del ancla: ${r.pisaTextoDistintoDelAncla}  ← texto que hoy se DESTRUYE`);
    console.log(`       · …cuyo texto de hoy YA concuerda con su estructura: ${r.existenteCoherenteHoy}`);
    console.log(`           · seguiría concordando tras escalar (conservarlo es seguro): ${r.existenteCoherenteTrasEscalar}`);
    console.log(`           · quedaría desfasado (hay que DECIRLO):                      ${r.existenteQuedariaDesfasado}`);
    console.log(`   · escrituras en las que la estructura NO cambia:  ${r.estructuraNoCambia}`);
    console.log(`   · texto y estructura DE ACUERDO:           ${r.coherentes}`);
    console.log(
      `   · texto y estructura CONTRADICIÉNDOSE:     ${r.divergentes}` +
        (r.peldanos > 0 ? `   (${((r.divergentes / r.peldanos) * 100).toFixed(1)}%)` : ""),
    );
    console.log(`   · familias afectadas:                      ${r.familiasConDano.size} de ${totalFams}`);
    console.log(
      `   · nota al pie — de los contradictorios, el texto se podía reescribir con garantías: ` +
        `${r.divergentesReescalables}` +
        (r.divergentes > 0
          ? ` (${((r.divergentesReescalables / r.divergentes) * 100).toFixed(1)}%)`
          : ""),
    );
  };

  pinta("3) HOY — solo las familias que YA tienen regla calibrada", hoy, conCanonico.length);
  pinta("4) ARMADA — si calibra las reglas que faltan (lo que va a pasar)", armada, conCanonico.length);

  /* ── 5. Ejemplos literales ──────────────────────────────────────────────── */
  const muestra = (hoy.divergentes > 0 ? hoy : armada).ejemplos;
  console.log("");
  console.log("5) LO QUE SE ESCRIBIRÍA, LITERAL (primeros 8 casos)");
  for (const c of muestra.slice(0, 8)) {
    console.log("");
    console.log(
      `   ${c.disciplina} ${c.zona}·${c.objetivo} · ancla N${c.nivelAncla} → N${c.nivelDerivado} · peldaño ${c.variationIndex}` +
        (c.esAlta ? "  [alta]" : "  [pisa uno existente]"),
    );
    if (c.textoQueHayHoy != null) {
      console.log(`     texto que HAY HOY en ese nivel:  ${c.textoQueHayHoy.replace(/\s+/g, " ").slice(0, 88)}`);
    }
    console.log(`     TEXTO que se escribiría:  ${c.texto.replace(/\s+/g, " ").slice(0, 88)}`);
    console.log(
      `     …ese texto dice:          ${c.mAncla.metros} m / ${c.mAncla.segundos} s / ${c.mAncla.series} series`,
    );
    console.log(
      `     ESTRUCTURA al lado dice:  ${c.mEscalada.metros} m / ${c.mEscalada.segundos} s / ${c.mEscalada.series} series`,
    );
  }
  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
