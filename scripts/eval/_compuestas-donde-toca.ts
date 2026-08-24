/**
 * ¿DÓNDE PROPONE LA REJILLA UNA COMPUESTA QUE ÉL NO ESCRIBE AHÍ?  Solo lectura.
 *
 * `_compuestas-suyas.ts` midió con un regex que él escribe compuestas el 24,2%
 * de las veces y que en 20 coordenadas de 38 no escribe NI UNA. Esto lo vuelve
 * a medir con **el lector de verdad** (`medirPeldanos`, el mismo que ancla las
 * filas) y añade lo que faltaba: **qué casillas dejarían de proponerse** si la
 * compuesta se apagara donde él no la escribe, y **cuántas se quedarían sin
 * poder clavar el volumen**.
 *
 * Población: los `workouts` con `variation_index` (la espina de cada celda),
 * paginados con `.range()`.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  construirMatrizCelda,
  medirPeldanos,
  type MatrizCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { esCompuesta, validShapes, DEFAULT_MAX_REPS, VOLUME_TOLERANCE } from "@/lib/workouts/cell-matrix";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

interface Fila {
  id: number;
  description: string | null;
  structure: unknown;
  variation_index: number | null;
  block_id: number;
  workout_blocks: {
    id: number;
    discipline_id: number;
    zone_id: number;
    objective_id: number;
    level_id: number;
    disciplines: { code: string };
    zones: { code: string };
    objectives: { code: string };
    athlete_levels: { n: number };
  };
}

async function leer(): Promise<Fila[]> {
  const PAGINA = 1000;
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, block_id, workout_blocks!inner(id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

/** El ritmo de la zona para el nivel, solo natación. Cacheado por celda-nivel. */
const cacheRitmo = new Map<string, number | null>();
async function ritmoDeCelda(
  disciplina: DisciplineCode,
  disciplineId: number,
  levelId: number,
  zona: string,
): Promise<number | null> {
  if (disciplina !== "natacion") return null;
  const k = `${disciplineId}|${levelId}|${zona}`;
  if (cacheRitmo.has(k)) return cacheRitmo.get(k)!;
  const { data } = await db
    .from("level_thresholds")
    .select("z4_pace_seconds")
    .eq("discipline_id", disciplineId)
    .eq("level_id", levelId)
    .maybeSingle();
  const { data: zd } = await db
    .from("zone_definitions")
    .select("pace_low_pct, pace_high_pct, zones!inner(code)")
    .eq("discipline_id", disciplineId)
    .eq("zones.code", zona)
    .maybeSingle();
  const umbral = (data as { z4_pace_seconds: number | null } | null)?.z4_pace_seconds ?? null;
  const z = zd as unknown as { pace_low_pct: number | null; pace_high_pct: number | null } | null;
  let ritmo: number | null = null;
  if (umbral !== null && z && z.pace_low_pct !== null && z.pace_high_pct !== null) {
    ritmo = (umbral * (z.pace_low_pct + z.pace_high_pct)) / 2 / 100;
  }
  cacheRitmo.set(k, ritmo);
  return ritmo;
}

interface Celda {
  clave: string;
  coord: string;
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
  filas: Fila[];
}

const MISMA_FILA = 0.15;
const cerca = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b) <= MISMA_FILA;

async function main() {
  const filas = await leer();
  console.log(`peldaños leídos (variation_index no nulo): ${filas.length}`);

  const celdas = new Map<string, Celda>();
  for (const f of filas) {
    const wb = f.workout_blocks;
    const coord = `${wb.disciplines.code}·${wb.zones.code}·${wb.objectives.code}`;
    const k = `${coord}·N${wb.athlete_levels.n}#${f.block_id}`;
    const c = celdas.get(k);
    if (c) c.filas.push(f);
    else
      celdas.set(k, {
        clave: k,
        coord,
        disciplina: wb.disciplines.code as DisciplineCode,
        zona: wb.zones.code,
        objetivo: wb.objectives.code,
        nivel: wb.athlete_levels.n,
        filas: [f],
      });
  }
  console.log(`celdas del código (bloque = disciplina x zona x objetivo x nivel): ${celdas.size}`);

  /* ── 1. SU REPARTO DE FORMAS, con el lector de verdad ────────────────── */
  interface Cuenta {
    uni: number;
    comp: number;
    ilegibles: number;
  }
  const porCelda = new Map<string, Cuenta>();
  const porCoord = new Map<string, Cuenta>();

  for (const [k, c] of celdas) {
    const wb = c.filas[0]!.workout_blocks;
    const ritmo = await ritmoDeCelda(c.disciplina, wb.discipline_id, wb.level_id, c.zona);
    const peldanos: PeldanoDeCelda[] = c.filas.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    const medidos = medirPeldanos(peldanos, c.disciplina, c.zona, ritmo);
    const comp = medidos.filter((m) => m.rasgos.reparto === "compuesta").length;
    const uni = medidos.length - comp;
    porCelda.set(k, { uni, comp, ilegibles: peldanos.length - medidos.length });
    const a = porCoord.get(c.coord) ?? { uni: 0, comp: 0, ilegibles: 0 };
    a.uni += uni;
    a.comp += comp;
    a.ilegibles += peldanos.length - medidos.length;
    porCoord.set(c.coord, a);
  }

  const totU = [...porCoord.values()].reduce((a, b) => a + b.uni, 0);
  const totC = [...porCoord.values()].reduce((a, b) => a + b.comp, 0);
  console.log(`\n-- SU REPARTO DE FORMAS (lector real: measureHardness -> reparto) --`);
  console.log(`  UNIFORMES  ${totU}  (${((totU * 100) / (totU + totC)).toFixed(1)}%)`);
  console.log(`  COMPUESTAS ${totC}  (${((totC * 100) / (totU + totC)).toFixed(1)}%)`);
  const coordSinComp = [...porCoord.entries()].filter(([, v]) => v.comp === 0);
  console.log(`  coordenadas SIN una sola compuesta suya: ${coordSinComp.length} de ${porCoord.size}`);
  const celdaSinComp = [...porCelda.entries()].filter(([, v]) => v.comp === 0);
  console.log(`  celdas-nivel SIN una sola compuesta suya: ${celdaSinComp.length} de ${porCelda.size}`);

  console.log(`\n  Por coordenada (compuestas / legibles):`);
  const orden = [...porCoord.entries()].sort(
    (a, b) =>
      b[1].comp / Math.max(1, b[1].comp + b[1].uni) - a[1].comp / Math.max(1, a[1].comp + a[1].uni),
  );
  for (const [k, v] of orden) {
    const n = v.comp + v.uni;
    console.log(
      `    ${k.padEnd(46)} ${String(v.comp).padStart(4)} / ${String(n).padStart(4)}  ` +
        `${((v.comp * 100) / Math.max(1, n)).toFixed(0).padStart(3)}%   (ilegibles ${v.ilegibles})`,
    );
  }

  /* ── 2. LA REJILLA DE HOY: dónde propone compuestas ──────────────────── */
  console.log(`\n-- LA REJILLA DE HOY: casillas compuestas, y en qué fila caen --`);
  let casillasTot = 0;
  let compEnFilaSuya = 0;
  let compDeRelleno = 0;
  let huecosHoy = 0;
  let perdidas = 0;
  const perdidasPorCoord = new Map<string, number>();
  let quedanEnBlanco = 0;
  const desviacionesDelRescate: number[] = [];
  let sinRescate = 0;
  let celdasMedibles = 0;
  const celdasTocadas = new Set<string>();
  const ejemplos: string[] = [];
  const porClase = new Map<string, number>();
  const retiradasPorCoord = new Map<string, number>();
  const celdasConRetirada = new Set<string>();
  const muestrasRetiradas: string[] = [];
  let filasPedidas = 0;
  let filasVivas = 0;
  let filasBorradasPorCompuesta = 0;
  const celdasConFilaBorrada = new Set<string>();

  for (const [k, c] of celdas) {
    const suyo = porCelda.get(k)!;
    const wb = c.filas[0]!.workout_blocks;
    const ritmo = await ritmoDeCelda(c.disciplina, wb.discipline_id, wb.level_id, c.zona);
    const peldanos: PeldanoDeCelda[] = c.filas.map((f) => ({
      id: f.id,
      texto: (f.description ?? "").trim(),
      structure: f.structure,
      indice: f.variation_index,
    }));
    let m: MatrizCelda;
    try {
      m = construirMatrizCelda({
        disciplina: c.disciplina,
        zona: c.zona,
        nivel: c.nivel,
        semilla: peldanos[0]!,
        peldanos,
        columnas: 2,
        ritmoZona: ritmo === null ? null : { valor: ritmo, procedencia: "medida" },
      });
    } catch {
      continue;
    }
    if (!m.medible) continue;
    celdasMedibles++;

    const quantum = m.parametros.quantum.valor;
    const minPiece = m.parametros.minPiece.valor;
    const maxPiece = m.parametros.maxPiece.valor;

    for (const h of m.huecos) {
      porClase.set(h.motivo.clase, (porClase.get(h.motivo.clase) ?? 0) + 1);
      if (h.motivo.clase === "compuesta-no-tuya") {
        retiradasPorCoord.set(c.coord, (retiradasPorCoord.get(c.coord) ?? 0) + 1);
        celdasConRetirada.add(k);
        if (muestrasRetiradas.length < 12 && h.motivo.descartada) {
          muestrasRetiradas.push(`${k} f${h.fila}c${h.col} → ${h.motivo.descartada} · «${h.texto}»`);
        }
      }
    }
    filasPedidas += m.parametros.filas.valor;
    filasVivas += m.esqueleto.rows.length;
    for (const a of m.avisos) {
      const hit = /(\d+) fila\(s\) se quedan sin ninguna casilla por este motivo/.exec(a);
      if (hit) {
        filasBorradasPorCompuesta += Number(hit[1]);
        celdasConFilaBorrada.add(k);
      }
    }

    m.esqueleto.rows.forEach((row) => {
      row.cells.forEach((cell, col) => {
        if (cell === null) {
          huecosHoy++;
          return;
        }
        casillasTot++;
        if (!esCompuesta(cell)) return;
        if (row.rasgos.reparto === "compuesta") {
          compEnFilaSuya++;
          return;
        }
        compDeRelleno++;
        if (suyo.comp > 0) return; // él sí escribe compuestas aquí: se queda
        perdidas++;
        celdasTocadas.add(k);
        perdidasPorCoord.set(c.coord, (perdidasPorCoord.get(c.coord) ?? 0) + 1);

        const v = m.esqueleto.volumes[col]!;
        const dentro = validShapes(v, quantum, minPiece, DEFAULT_MAX_REPS, maxPiece, VOLUME_TOLERANCE).filter(
          (s) => cerca(s.continuity, row.rasgos.continuidad),
        );
        if (dentro.length > 0) return; // la uniforme existía y la compuesta se coló delante
        quedanEnBlanco++;
        const libres = validShapes(v, quantum, minPiece, DEFAULT_MAX_REPS, maxPiece, 1).filter((s) =>
          cerca(s.continuity, row.rasgos.continuidad),
        );
        if (libres.length === 0) {
          sinRescate++;
          return;
        }
        const mejor = libres.reduce((a, b) => (b.volumeDeviation < a.volumeDeviation ? b : a));
        desviacionesDelRescate.push(mejor.volumeDeviation);
        if (ejemplos.length < 15) {
          ejemplos.push(
            `${k}  fila ${row.rasgos.continuidad.toFixed(3)} @ ${v} -> hoy ` +
              `${cell.reps}x${cell.piece}+${cell.segunda!.reps}x${cell.segunda!.piece}  ` +
              `| uniforme más cercana ${mejor.reps}x${mejor.piece} = ${mejor.volume} ` +
              `(${(mejor.volumeDeviation * 100).toFixed(1)}%)`,
          );
        }
      });
    });
  }

  console.log(`  celdas medibles: ${celdasMedibles}`);
  console.log(`  casillas con forma: ${casillasTot}   huecos hoy: ${huecosHoy}`);
  console.log(`  compuestas en FILAS SUYAS (un peldaño suyo es compuesto): ${compEnFilaSuya}`);
  console.log(`  compuestas de RELLENO en filas uniformes: ${compDeRelleno}`);
  console.log(`\n  => SE DEJARÍAN DE PROPONER: ${perdidas} casillas, en ${celdasTocadas.size} celdas-nivel`);
  console.log(`     la uniforme YA cuadraba (la compuesta se colaba delante): ${perdidas - quedanEnBlanco}`);
  console.log(`     se quedarían EN BLANCO: ${quedanEnBlanco}`);
  if (desviacionesDelRescate.length > 0) {
    const ord = [...desviacionesDelRescate].sort((a, b) => a - b);
    console.log(`       · con uniforme fuera de banda (rescatables): ${ord.length}`);
    console.log(
      `         desviación de volumen — mediana ${(ord[Math.floor(ord.length / 2)]! * 100).toFixed(1)}%, ` +
        `p90 ${(ord[Math.floor(ord.length * 0.9)]! * 100).toFixed(1)}%, máx ${(ord[ord.length - 1]! * 100).toFixed(1)}%`,
    );
    console.log(
      `         ≤5%: ${ord.filter((d) => d <= 0.05).length}   ≤10%: ${ord.filter((d) => d <= 0.1).length}   ` +
        `≤20%: ${ord.filter((d) => d <= 0.2).length}`,
    );
  }
  console.log(`       · sin ninguna uniforme en esa fila ni relajando el volumen: ${sinRescate}`);

  console.log(`\n  Casillas que se dejan de proponer, por coordenada:`);
  for (const [k, n] of [...perdidasPorCoord.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k.padEnd(46)} ${String(n).padStart(4)}`);
  }
  console.log(`\n  Ejemplos de las que quedarían en blanco:`);
  for (const e of ejemplos) console.log(`    ${e}`);

  console.log(`\n-- LOS HUECOS, POR CLASE (lo que la pantalla dice de cada casilla vacía) --`);
  for (const [k, n] of [...porClase.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k.padEnd(22)} ${String(n).padStart(5)}`);
  }
  console.log(`  filas vivas ${filasVivas} de ${filasPedidas} pedidas`);
  console.log(`  filas BORRADAS porque solo las llenaba una compuesta no suya: ${filasBorradasPorCompuesta} en ${celdasConFilaBorrada.size} celdas-nivel`);
  for (const k of [...celdasConFilaBorrada].sort()) console.log(`      ${k}`);
  console.log(`\n  Casillas RETIRADAS por no ser forma de la celda, por coordenada (${celdasConRetirada.size} celdas-nivel):`);
  for (const [k, n] of [...retiradasPorCoord.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k.padEnd(46)} ${String(n).padStart(4)}`);
  }
  console.log(`\n  Cómo se lee un hueco retirado:`);
  for (const s of muestrasRetiradas) console.log(`    ${s}`);
}
void main();
