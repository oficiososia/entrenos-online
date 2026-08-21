/**
 * SOLO LECTURA. EL CASO REAL: él pega SEIS entrenos suyos que no están en el
 * sistema y quiere saber (1) dónde caen, (2) si son una progresión, (3) si la
 * progresión se sostiene.
 *
 * Los seis salen de su histórico crudo (historico-tp/y2425), carrera Z4,
 * agosto-septiembre 2024, en orden de fecha. Se pasan por el motor REAL:
 * parser → measureHardness → classifyProgressionMechanic → locateRung →
 * construirMatrizCelda/ubicarPeldanos. Cero llamadas al modelo.
 */
import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { computeLadderMechanic } from "@/lib/workouts/hardness-metrics";
import { measureHardness } from "@/lib/workouts/hardness";
import { locateRung, readShape, type KnownRung } from "@/lib/workouts/ladder-grammar";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

const DISCIPLINA: DisciplineCode = "carrera";
const ZONA = "Z4";

const PEGADOS = [
  { dia: "2024-08-01", texto: "8x2' Z4 /1'" },
  { dia: "2024-08-08", texto: "2x 4'/3'/2'/1' * todo con 1' de recuperacion" },
  { dia: "2024-08-15", texto: "4x6' Z4 /2'" },
  { dia: "2024-08-21", texto: "3x8' Z4 /2'" },
  { dia: "2024-08-29", texto: "3x10' Z4 /2'" },
  { dia: "2024-09-05", texto: "4x2' Z4 /1'" },
];

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

function fmt(n: number | null | undefined, d = 3): string {
  return typeof n === "number" && isFinite(n) ? n.toFixed(d) : "—";
}

async function main() {
  console.log("=".repeat(78));
  console.log("PASO 1 - LEER: que saca el motor de cada texto, sin ayuda de nadie");
  console.log("=".repeat(78));
  const medidos = PEGADOS.map((p) => {
    const parsed = parseWorkoutDescription(p.texto, DISCIPLINA);
    const conZona = measureHardness(parsed.structure, { cellZone: ZONA });
    const sinZona = measureHardness(parsed.structure);
    const forma = readShape(p.texto);
    return { ...p, parsed, conZona, sinZona, forma };
  });
  for (const m of medidos) {
    console.log(`\n  <<${m.texto}>>`);
    console.log(
      `    parser: ${m.parsed.status}${m.parsed.warnings.length ? "  avisos: " + m.parsed.warnings.join("; ") : ""}` +
        (m.parsed.unparsedRemainder ? `  resto sin parsear: <<${m.parsed.unparsedRemainder}>>` : ""),
    );
    console.log(
      `    esqueleto de la forma: ${m.forma.skeleton.replace(/\s+/g, " ")}   huecos: [${m.forma.slots.map((s) => `${s.mask}=${s.value}`).join(", ")}]`,
    );
    const a = m.sinZona;
    console.log(
      `    SIN saber la zona de la celda: ${a.measurable ? `zona=${a.zoneSeconds} piezas=${a.pieces} cont=${fmt(a.continuity)} dureza=${fmt(a.hardness)}` : "NO MEDIBLE"}`,
    );
    const b = m.conZona;
    console.log(
      `    SABIENDO que la celda es ${ZONA}: ${b.measurable ? `zona=${b.zoneSeconds} piezas=${b.pieces} bout=${b.longestBoutSeconds} desc=${b.recoverySeconds} dens=${fmt(b.density)} cont=${fmt(b.continuity)} dureza=${fmt(b.hardness)}` : "NO MEDIBLE"}`,
    );
  }

  console.log("\n" + "=".repeat(78));
  console.log("PASO 2 - ES UNA PROGRESION? (regla ya viva: classifyProgressionMechanic)");
  console.log("=".repeat(78));
  const ms = medidos.map((m) => m.conZona);
  const res = computeLadderMechanic(ms);
  console.log("  mecanica dominante:", res?.mechanic, " recorrido de dureza:", fmt(res?.hardnessSpan));
  console.log("  dureza:      ", ms.map((m) => fmt(m.hardness)).join("  "));
  console.log("  densidad:    ", ms.map((m) => fmt(m.density)).join("  "));
  console.log("  continuidad: ", ms.map((m) => fmt(m.continuity)).join("  "));
  console.log("  volumen zona:", ms.map((m) => String(m.zoneSeconds ?? "—")).join("    "));
  console.log("  piezas:      ", ms.map((m) => String(m.pieces ?? "—")).join("    "));
  console.log("  descanso:    ", ms.map((m) => String(m.recoverySeconds ?? "—")).join("    "));
  const solo5 = computeLadderMechanic(ms.slice(0, 5));
  console.log("  ...sin el sexto (que reinicia):", solo5?.mechanic, "recorrido", fmt(solo5?.hardnessSpan));

  console.log("\n" + "=".repeat(78));
  console.log("PASO 3 - DONDE CAE CADA UNO EN SU ESCALERA YA EXISTENTE");
  console.log("=".repeat(78));
  const { data: zs } = await db.from("zones").select("id,code,discipline_id").eq("code", "Z4").eq("discipline_id", 3);
  const zoneId = zs?.[0]?.id;
  const { data: bs } = await db
    .from("workout_blocks")
    .select("id,level_id,discipline_id,zone_id,objective_id")
    .eq("discipline_id", 3)
    .eq("objective_id", 2)
    .eq("zone_id", zoneId!);
  const cols = (bs ?? []).sort((a, b) => a.level_id - b.level_id);
  console.log(`  columna carrera|Z4|desarrollo_activar: niveles ${cols.map((c) => "N" + c.level_id).join(",")}`);
  const escalera: KnownRung[] = [];
  const peldanosPorNivel = new Map<number, { id: number; description: string; structure: unknown; variation_index: number | null }[]>();
  for (const c of cols) {
    const { data: w } = await db
      .from("workouts")
      .select("id,description,structure,variation_index")
      .eq("block_id", c.id)
      .order("variation_index");
    peldanosPorNivel.set(c.level_id, (w ?? []) as never);
    if (w?.[0]) escalera.push({ level: c.level_id, description: w[0].description });
  }
  console.log("  peldano v1 de cada nivel (las anclas):");
  for (const r of escalera) console.log(`    N${r.level}: ${r.description}`);
  console.log();
  for (const m of medidos) {
    const p = locateRung(m.texto, escalera, { discipline: DISCIPLINA, cellZone: ZONA });
    console.log(`  <<${m.texto}>>`);
    console.log(
      `      nivel exacto=${p.exactLevel ?? "—"}  entre N${p.between.below ?? "?"} y N${p.between.above ?? "?"}  estimado=${p.estimatedLevel ?? "—"}  misma forma=${p.sameShapeAsLadder}`,
    );
    console.log(`      dureza=${fmt(p.hardness)}  volumen de nivel=${fmt(p.levelVolume)}  trabajo=${p.workAmount ?? "—"}`);
    if (p.notes.length) console.log(`      notas: ${p.notes.join(" | ")}`);
  }

  console.log("\n" + "=".repeat(78));
  console.log("PASO 4 - CABEN EN LA REJILLA DE SU CELDA? (construirMatrizCelda + ubicarPeldanos)");
  console.log("=".repeat(78));
  for (const nivel of [1, 3, 5]) {
    const bloque = cols.find((c) => c.level_id === nivel);
    if (!bloque) continue;
    const reales = peldanosPorNivel.get(nivel) ?? [];
    const suyos: PeldanoDeCelda[] = reales.map((w) => ({
      id: w.id,
      texto: w.description,
      structure: w.structure,
      indice: w.variation_index,
    }));
    if (suyos.length === 0) continue;
    const nuevos: PeldanoDeCelda[] = medidos.map((m, i) => ({
      id: -(i + 1),
      texto: m.texto,
      structure: m.parsed.structure,
      indice: null,
    }));
    const matriz = construirMatrizCelda({
      disciplina: DISCIPLINA,
      zona: ZONA,
      nivel,
      semilla: suyos[0]!,
      peldanos: [...suyos, ...nuevos],
    });
    if (!matriz.medible) {
      console.log(`  N${nivel}: rejilla NO medible - ${matriz.motivo}`);
      continue;
    }
    console.log(
      `  N${nivel}: rejilla ${matriz.esqueleto.rows.length} filas x ${matriz.esqueleto.volumes.length} columnas  (volumenes ${matriz.esqueleto.volumes.join(", ")})`,
    );
    for (const u of matriz.peldanosUbicados.filter((p) => p.id < 0)) {
      const i = -u.id - 1;
      console.log(
        `    <<${PEGADOS[i]!.texto}>> -> ${u.casilla ? `casilla fila ${u.casilla.fila}, col ${u.casilla.col}` : `NO CABE (${u.codigo})`}`,
      );
      if (!u.casilla && u.motivo) console.log(`        ${u.motivo.slice(0, 260)}`);
    }
  }
}

void main();
