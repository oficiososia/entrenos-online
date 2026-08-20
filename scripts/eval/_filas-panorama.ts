/**
 * ¿CUÁNTAS FILAS TIENE CADA CELDA, Y CUÁNTAS LLEGAN A LAS 10 QUE ÉL PIDE?
 *
 * Su instrucción del 2026-08-19, mirando natación·Z7·mantenimiento·N10:
 * *«esto tendría que tener 10 filas para todos los volúmenes, mínimo, porque no
 * aparecen»*. Hasta entonces el número de filas lo dictaba la geometría y las 10
 * eran un techo aspiracional; ahora son un SUELO.
 *
 * Este barrido mide el suelo sobre el catálogo entero — no sobre una celda —
 * antes y después de tocar el motor. Cero llamadas al modelo: es aritmética.
 * Solo lectura.
 *
 * Se mide en DOS varas, porque «10 filas» y «10 filas para todos los volúmenes»
 * no son lo mismo:
 *   · FILAS de la rejilla (`esqueleto.rows.length`): cuántas hay, tengan huecos
 *     o no.
 *   · FILAS LLENAS POR COLUMNA: cuántas casillas NO vacías tiene la columna peor
 *     servida. Ésta es la que responde a «para todos los volúmenes».
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** El suelo que él pidió el 2026-08-19. */
const SUELO = 10;

/** Mediana entera, para describir un grupo sin que un extremo la arrastre. */
function mediana(xs: number[]): number {
  if (xs.length === 0) return 0;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)]!;
}

/**
 * TODA la espina, en páginas de 1.000. `.limit(20000)` NO trae 20.000:
 * PostgREST corta en 1.000 (`db_max_rows`) y devuelve las primeras mil sin decir
 * una palabra. Ver el mismo bucle en `_no-caben-panorama.ts`.
 */
async function leerEspina(): Promise<Array<Record<string, never>>> {
  const PAGINA = 1000;
  const out: Array<Record<string, never>> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as never as Array<Record<string, never>>));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

interface Fila {
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
  workout: number;
  texto: string;
  structure: unknown;
  indice: number | null;
}

interface MedidaDeCelda {
  celda: string;
  filas: number;
  /** Filas llenas de la columna PEOR servida. La vara de «para todos los volúmenes». */
  filasLlenasMin: number;
  columnas: number;
  huecos: number;
  /** Cuántas filas PIDIÓ el eje (anclas + relleno) antes de la geometría. */
  pedidas: number;
  /** Peldaños suyos medibles: de ellos salen las anclas. */
  peldanos: number;
  /** Motivo dominante de los huecos, para saber POR QUÉ no llega. */
  motivoTope: string;
  /** POR QUÉ esta celda no llega al suelo. Vacío = llega. */
  porQueNoLlega: string;
}

async function main() {
  const data = await leerEspina();

  const filas: Fila[] = data.map((r) => {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    return {
      disciplina: g("disciplines", "code"),
      zona: g("zones", "code"),
      objetivo: g("objectives", "code"),
      nivel: Number((wb as never as { athlete_levels: { n: number } }).athlete_levels.n),
      workout: (r as never as { id: number }).id,
      texto: ((r as never as { description: string | null }).description ?? "").trim(),
      structure: (r as never as { structure: unknown }).structure,
      indice: (r as never as { variation_index: number | null }).variation_index,
    };
  });

  const porCelda = new Map<string, Fila[]>();
  for (const f of filas) {
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}|${f.nivel}`;
    porCelda.set(k, [...(porCelda.get(k) ?? []), f]);
  }

  const medidas: MedidaDeCelda[] = [];
  let noMedibles = 0;

  for (const [clave, grupo] of porCelda) {
    const [disciplina, zona, , nivelStr] = clave.split("|");
    const peldanos: PeldanoDeCelda[] = grupo.map((f) => ({
      id: f.workout,
      texto: f.texto,
      structure: f.structure,
      indice: f.indice,
    }));
    let m;
    try {
      m = construirMatrizCelda({
        disciplina: disciplina as DisciplineCode,
        zona: zona!,
        nivel: Number(nivelStr),
        semilla: peldanos[0]!,
        peldanos,
      });
    } catch {
      noMedibles++;
      continue;
    }
    if (!m.medible) {
      noMedibles++;
      continue;
    }
    const columnas = m.esqueleto.volumes.length;
    const llenasPorColumna = m.esqueleto.volumes.map(
      (_v, j) => m.esqueleto.rows.filter((r) => r.cells[j] !== null).length,
    );
    const motivos = new Map<string, number>();
    for (const h of m.huecos) motivos.set(h.motivo.clase, (motivos.get(h.motivo.clase) ?? 0) + 1);
    const motivoTope = [...motivos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
    const filas = m.esqueleto.rows.length;
    const pedidas = m.parametros.filas.valor;
    const vacias = pedidas - filas;
    // POR QUÉ NO LLEGA AL SUELO. Son dos cosas distintas y confundirlas manda a
    // arreglar lo que no es: o el eje ni siquiera PIDIÓ diez (su escalera trae
    // pocas formas y pocos descansos distintos), o pidió diez y la geometría se
    // comió las que faltan (ninguna dosis produce ese reparto).
    const porQueNoLlega =
      filas >= SUELO
        ? ""
        : vacias > 0 && pedidas >= SUELO
          ? `la geometría se comió ${vacias} (${motivoTope})`
          : vacias > 0
            ? `el eje pidió ${pedidas} y la geometría se comió ${vacias} (${motivoTope})`
            : `el eje solo pidió ${pedidas}: tus ${m.contencion.medibles} peldaños no traen más formas distintas`;
    medidas.push({
      celda: clave,
      filas,
      filasLlenasMin: llenasPorColumna.length === 0 ? 0 : Math.min(...llenasPorColumna),
      columnas,
      huecos: m.huecos.length,
      pedidas,
      peldanos: m.contencion.medibles,
      motivoTope,
      porQueNoLlega,
    });
  }

  const n = medidas.length;
  const sum = (f: (m: MedidaDeCelda) => number) => medidas.reduce((a, m) => a + f(m), 0);
  const pct = (x: number, d: number) => (d === 0 ? "—" : `${((100 * x) / d).toFixed(1)}%`);

  console.log(`\n${"=".repeat(72)}`);
  console.log("FILAS POR CELDA — ¿llega la rejilla a las 10 que él pide?");
  console.log("=".repeat(72));
  console.log(`Celdas-nivel con matriz: ${n}  ·  sin poder medir: ${noMedibles}`);
  console.log(`\nFILAS de la rejilla`);
  console.log(`  total:            ${sum((m) => m.filas)}`);
  console.log(`  media por celda:  ${(sum((m) => m.filas) / n).toFixed(2)}`);
  const con10 = medidas.filter((m) => m.filas >= SUELO).length;
  console.log(`  celdas con ≥${SUELO}:    ${con10}  (${pct(con10, n)})`);

  console.log(`\nFILAS LLENAS EN LA COLUMNA PEOR SERVIDA («para todos los volúmenes»)`);
  console.log(`  media por celda:  ${(sum((m) => m.filasLlenasMin) / n).toFixed(2)}`);
  const llenas10 = medidas.filter((m) => m.filasLlenasMin >= SUELO).length;
  console.log(`  celdas con ≥${SUELO}:    ${llenas10}  (${pct(llenas10, n)})`);

  console.log(`\nDISTRIBUCIÓN DE FILAS`);
  const histo = new Map<number, number>();
  for (const m of medidas) histo.set(m.filas, (histo.get(m.filas) ?? 0) + 1);
  for (const [k, v] of [...histo.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(k).padStart(3)} fila(s): ${String(v).padStart(4)} celda(s)  ${"█".repeat(Math.ceil(v / 4))}`);
  }

  console.log(`\nDISTRIBUCIÓN DE FILAS LLENAS (columna peor servida)`);
  const histo2 = new Map<number, number>();
  for (const m of medidas) histo2.set(m.filasLlenasMin, (histo2.get(m.filasLlenasMin) ?? 0) + 1);
  for (const [k, v] of [...histo2.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`  ${String(k).padStart(3)} llena(s): ${String(v).padStart(4)} celda(s)  ${"█".repeat(Math.ceil(v / 4))}`);
  }

  const cortas = medidas.filter((x) => x.filas < SUELO);
  console.log(`\nPOR QUÉ NO LLEGAN AL SUELO — ${cortas.length} celda(s) de ${n}`);
  const ejeCorto = cortas.filter((x) => x.pedidas < SUELO);
  const geometria = cortas.filter((x) => x.pedidas >= SUELO);
  console.log(
    `  ${String(ejeCorto.length).padStart(4)}  el EJE ni siquiera pidió ${SUELO}: su escalera no trae más formas`,
  );
  console.log(
    `        (mediana de peldaños medibles en esas celdas: ${mediana(ejeCorto.map((x) => x.peldanos))})`,
  );
  console.log(
    `  ${String(geometria.length).padStart(4)}  el eje pidió ${SUELO} o más y la GEOMETRÍA se comió las que faltan`,
  );
  const porMotivo = new Map<string, number>();
  for (const m of geometria) porMotivo.set(m.motivoTope, (porMotivo.get(m.motivoTope) ?? 0) + 1);
  for (const [k, v] of [...porMotivo.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`        ${String(v).padStart(4)}  ${k}`);
  }
  console.log(`\nLAS 10 QUE MÁS LEJOS SE QUEDAN, con su motivo`);
  for (const m of [...cortas].sort((a, b) => a.filas - b.filas).slice(0, 10)) {
    console.log(`  ${String(m.filas).padStart(2)}/${SUELO}  ${m.celda.padEnd(42)} ${m.porQueNoLlega}`);
  }

  console.log(`\nLAS 15 CELDAS CON MENOS FILAS`);
  for (const m of [...medidas].sort((a, b) => a.filas - b.filas).slice(0, 15)) {
    console.log(
      `  ${String(m.filas).padStart(2)} filas (${String(m.filasLlenasMin).padStart(2)} llenas · ${m.columnas} col · ${m.huecos} huecos · ${m.motivoTope})  ${m.celda}`,
    );
  }

  // La celda de su queja, siempre visible aunque no esté entre las peores.
  const suya = medidas.find((m) => m.celda === "natacion|Z7|mantenimiento|10");
  console.log(`\nLA CELDA DE SU QUEJA (natacion|Z7|mantenimiento|10)`);
  console.log(
    suya
      ? `  ${suya.filas} filas · ${suya.filasLlenasMin} llenas en la peor columna · ${suya.columnas} columnas · ${suya.huecos} huecos`
      : `  no está en el catálogo con ese código`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
