/**
 * ¿SE PUEBLA LA REJILLA DE UNA CELDA EN LAS TRES DISCIPLINAS? Medido contra la
 * base real, por la RUTA VIVA.
 *
 * ── Qué tiene de distinto respecto a `scripts/tmp-medir-matriz-celda-en-vivo.ts`
 * Aquel arnés reproducía A MANO lo que hace la server action, y por eso se
 * dejaba fuera las dos lecturas que sólo existen en ella: el TECHO del nivel
 * (`techoDeNivelSiguiente`) y el RITMO de la zona (`ritmoDeZonaParaCelda`). Sin
 * el techo, el eje de volumen medido no es el que ve la pantalla.
 *
 * Aquí se llama a `proponerMatrizCelda` —la acción de verdad— a través de
 * `scripts/eval/tsconfig.matriz3d.json`, que sólo sustituye `@/lib/auth` por un
 * shim con el usuario del entrenador. Todo lo demás (visibilidad, coordenada,
 * techo, ritmo, aritmética) es el código de producción sin tocar.
 *
 * SOLO LEE. No escribe ni una fila y no llama al LLM.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-medir.ts
 *
 * Env:
 *   DISC     lista de disciplinas separadas por coma (def. natacion,ciclismo,carrera)
 *   LIMITE   bloques por disciplina (def. 400)
 *   DETALLE  block_id separados por coma: los imprime enteros
 *   JSON     ruta donde volcar el detalle por bloque (opcional)
 */

import * as dotenv from "dotenv";
import * as path from "node:path";
import { writeFileSync } from "node:fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import {
  AVISO_TECHO_NIVEL,
  STEP_TOLERANCE,
  VOLUME_TOLERANCE,
  sameContinuity,
} from "@/lib/workouts/cell-matrix";
import type { DisciplineCode } from "@/lib/workouts/parser";

const DISCS = (process.env.DISC ?? "natacion,ciclismo,carrera")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean) as DisciplineCode[];
const LIMITE = Number(process.env.LIMITE ?? 400);
const DETALLE = new Set(
  (process.env.DETALLE ?? "").split(",").map((s) => s.trim()).filter(Boolean),
);

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/* ========================================================================== */
/* Las medidas                                                                */
/* ========================================================================== */

interface MedidaDeMatriz {
  blockId: number;
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
  seedId: number;
  seedTexto: string;
  medible: boolean;
  motivo?: string;
  unidad?: "m" | "s";
  base?: number;
  filas?: number;
  columnas?: number;
  casillas?: number;
  huecos?: number;
  /** EJE 2 · VOLUMEN */
  desvioMax?: number;
  casillasFueraDeBanda?: number;
  pasosFueraDeTolerancia?: number;
  pasosReales?: number[];
  /** EJE 2 · FRACCIONAMIENTO */
  inversionesContinuidad?: number;
  formasRepetidasEnColumna?: number;
  formasRepetidasEnMatriz?: number;
  filasDesalineadas?: number;
  spreadMaxDeFila?: number;
  /** Contención de su escalera */
  anclasMedibles?: number;
  anclasConFila?: number;
  semillaCabe?: boolean;
  /** Techo de nivel */
  techo?: number | null;
  techoProcedencia?: string;
  ejeParadoEnTecho?: boolean;
  /** Avisos: ¿son ciertos? */
  avisos?: number;
  avisosHuecoFalsos?: number;
  avisosTechoFalsos?: number;
  fueraDeVocabulario?: number;
}

async function medirBloque(
  supabase: SupabaseClient<Database>,
  b: { id: number; disciplina: string; zona: string; objetivo: string; nivel: number },
): Promise<MedidaDeMatriz | null> {
  const { data: filas, error } = await supabase
    .from("workouts")
    .select("id, description, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true })
    .limit(1);
  if (error) throw error;
  const seed = (filas ?? [])[0];
  if (!seed) return null;

  const res = await proponerMatrizCelda({ workout_id: seed.id });
  const base: MedidaDeMatriz = {
    blockId: b.id,
    disciplina: b.disciplina,
    zona: b.zona,
    objetivo: b.objetivo,
    nivel: b.nivel,
    seedId: seed.id,
    seedTexto: (seed.description ?? "").trim(),
    medible: false,
  };

  if (!res.ok) return { ...base, motivo: `ACCIÓN FALLÓ: ${res.error}` };
  const m = res.data.matriz;
  if (!m.medible) return { ...base, motivo: m.motivo };

  const sk = m.esqueleto;
  const vols = sk.volumes;

  /* ── EJE 2 · VOLUMEN ───────────────────────────────────────────────────── */
  let desvioMax = 0;
  let fueraDeBanda = 0;
  let casillas = 0;
  let huecos = 0;
  for (const row of sk.rows) {
    row.cells.forEach((c, j) => {
      if (c === null) {
        huecos += 1;
        return;
      }
      casillas += 1;
      // Se remide desde cero: volumen real de la forma contra el nominal de su
      // columna. No se confía en `volumeDeviation`, se comprueba.
      const nominal = vols[j]!;
      const real = c.reps * c.piece;
      const dev = Math.abs(real - nominal) / nominal;
      if (dev > desvioMax) desvioMax = dev;
      if (dev > VOLUME_TOLERANCE + 1e-9) fueraDeBanda += 1;
      if (real !== c.volume) fueraDeBanda += 1; // la casilla se miente a sí misma
    });
  }
  const pasosFuera = m.pasos.filter(
    (p) => p.nominal > 0 && Math.abs(p.real - p.nominal) > STEP_TOLERANCE,
  ).length;

  /* ── EJE 2 · FRACCIONAMIENTO ───────────────────────────────────────────── */
  // 1. Monotonía por COLUMNA: bajando por las filas, la continuidad medida de
  //    las casillas tiene que crecer (de fragmentado a continuo).
  let inversiones = 0;
  let repesColumna = 0;
  vols.forEach((_, j) => {
    let previa = -Infinity;
    const vistas = new Set<string>();
    for (const row of sk.rows) {
      const c = row.cells[j];
      if (!c) continue;
      if (c.continuity <= previa + 1e-12) inversiones += 1;
      previa = c.continuity;
      const firma = `${c.reps}x${c.piece}`;
      if (vistas.has(firma)) repesColumna += 1;
      vistas.add(firma);
    }
  });
  // 2. Formas repetidas en TODA la matriz (misma forma y mismo volumen: es la
  //    misma casilla escrita dos veces).
  const firmas = new Map<string, number>();
  for (const row of sk.rows) {
    for (const c of row.cells) {
      if (!c) continue;
      const f = `${c.reps}x${c.piece}`;
      firmas.set(f, (firmas.get(f) ?? 0) + 1);
    }
  }
  const repesMatriz = [...firmas.values()].filter((n) => n > 1).reduce((a, n) => a + (n - 1), 0);
  // 3. ¿Cada FILA es de verdad una fila? Todas sus casillas deben caer en la
  //    banda de la etiqueta (`sameContinuity`, la misma vara del producto).
  let filasDesalineadas = 0;
  let spreadMax = 0;
  for (const row of sk.rows) {
    const cs = row.cells.filter((c): c is NonNullable<typeof c> => c !== null);
    if (cs.length === 0) continue;
    const fuera = cs.filter((c) => !sameContinuity(c.continuity, row.targetContinuity)).length;
    if (fuera > 0) filasDesalineadas += 1;
    const lo = Math.min(...cs.map((c) => c.continuity));
    const hi = Math.max(...cs.map((c) => c.continuity));
    const spread = hi > 0 ? (hi - lo) / hi : 0;
    if (spread > spreadMax) spreadMax = spread;
  }

  /* ── ¿Son CIERTOS los avisos? ──────────────────────────────────────────── */
  let huecoFalsos = 0;
  let techoFalsos = 0;
  for (const a of m.avisos) {
    const hueco = /^hueco: continuidad ≈([\d.]+) no cabe en el volumen (\d+)/.exec(a);
    if (hueco) {
      const vol = Number(hueco[2]);
      const j = vols.indexOf(vol);
      // La etiqueta del aviso va a 2 decimales, y dos filas distintas pueden
      // redondear al mismo texto: se compara la ETIQUETA, no el número, y basta
      // con que UNA de las filas así etiquetadas tenga de verdad el hueco.
      const candidatas = sk.rows.filter((r) => r.targetContinuity.toFixed(2) === hueco[1]);
      if (j < 0 || candidatas.length === 0 || !candidatas.some((r) => r.cells[j] === null)) {
        huecoFalsos += 1;
      }
    }
    if (a.startsWith(AVISO_TECHO_NIVEL)) {
      const ultimo = m.pasos[m.pasos.length - 1]!;
      if (!ultimo.topeDeNivel) techoFalsos += 1;
    }
  }
  const ultimo = m.pasos[m.pasos.length - 1]!;

  return {
    ...base,
    medible: true,
    unidad: m.semilla.unidad,
    base: m.semilla.volumen,
    filas: sk.rows.length,
    columnas: vols.length,
    casillas,
    huecos,
    desvioMax,
    casillasFueraDeBanda: fueraDeBanda,
    pasosFueraDeTolerancia: pasosFuera,
    pasosReales: m.pasos.map((p) => Number((p.real * 100).toFixed(2))),
    inversionesContinuidad: inversiones,
    formasRepetidasEnColumna: repesColumna,
    formasRepetidasEnMatriz: repesMatriz,
    filasDesalineadas,
    spreadMaxDeFila: spreadMax,
    anclasMedibles: m.contencion.medibles,
    anclasConFila: m.contencion.conFila,
    semillaCabe: m.semillaEnLaMatriz !== null,
    techo: m.parametros.techoVolumen.valor,
    techoProcedencia: m.parametros.techoVolumen.procedencia.slice(0, 90),
    ejeParadoEnTecho: ultimo.topeDeNivel === true,
    avisos: m.avisos.length,
    avisosHuecoFalsos: huecoFalsos,
    avisosTechoFalsos: techoFalsos,
    fueraDeVocabulario: m.casillasFueraDeVocabulario.length,
  };
}

function pintar(m: MedidaDeMatriz, detalle: unknown): string[] {
  const L: string[] = [];
  L.push(`\n── bloque ${m.blockId} · ${m.disciplina}/${m.zona}/${m.objetivo}/N${m.nivel}`);
  L.push(`   semilla ${m.seedId}: ${m.seedTexto}`);
  if (!m.medible) {
    L.push(`   NO MEDIBLE: ${m.motivo}`);
    return L;
  }
  const d = detalle as {
    matriz: {
      esqueleto: { volumes: number[]; rows: Array<{ targetContinuity: number; cells: Array<{ reps: number; piece: number; volumeDeviation: number } | null> }> };
      pasos: Array<{ volume: number; nominal: number; real: number; aligned?: number; topeDeNivel?: boolean }>;
      parametros: Record<string, { valor: unknown; procedencia: string }>;
      avisos: string[];
      vocabulario: number[];
    };
  };
  const p = d.matriz.parametros;
  L.push(
    `   base ${m.base} ${m.unidad} · grano ${p.quantum!.valor} · pieza ${p.minPiece!.valor}..${p.maxPiece!.valor} ` +
      `· escalón +${((p.escalon!.valor as number) * 100).toFixed(1)}% · techo ${p.techoVolumen!.valor ?? "—"}`,
  );
  L.push(`   vocabulario suyo: ${d.matriz.vocabulario.join(", ")}`);
  const cab = d.matriz.esqueleto.volumes.map((v) => String(v).padStart(10)).join(" ");
  L.push(`   cont.    ${cab}`);
  for (const row of d.matriz.esqueleto.rows) {
    const celdas = row.cells
      .map((c) =>
        c === null ? "         —" : `${c.reps}x${c.piece}${c.volumeDeviation > 1e-9 ? "*" : ""}`.padStart(10),
      )
      .join(" ");
    L.push(`   ≈${row.targetContinuity.toFixed(3)} ${celdas}`);
  }
  L.push(
    `   pasos: ${d.matriz.pasos
      .map((s) => `${s.volume}${s.nominal ? ` (+${(s.real * 100).toFixed(1)}%${s.aligned !== undefined ? `, ${s.aligned} filas vivas` : ""})` : " (base)"}${s.topeDeNivel ? " ⛔TECHO" : ""}`)
      .join(" → ")}`,
  );
  L.push(
    `   MEDIDO: ${m.filas} filas × ${m.columnas} col · ${m.casillas} casillas · ${m.huecos} huecos · ` +
      `desvío vol. máx ${(m.desvioMax! * 100).toFixed(2)}% (fuera de banda: ${m.casillasFueraDeBanda}) · ` +
      `inversiones ${m.inversionesContinuidad} · repes ${m.formasRepetidasEnMatriz} · ` +
      `filas desalineadas ${m.filasDesalineadas} · su escalera con fila ${m.anclasConFila}/${m.anclasMedibles} · ` +
      `semilla cabe: ${m.semillaCabe ? "sí" : "NO"}`,
  );
  for (const a of d.matriz.avisos) L.push(`   ⚠ ${a}`);
  return L;
}

async function main() {
  const supabase = sb();
  const salida: string[] = [];
  const todas: MedidaDeMatriz[] = [];

  for (const DISC of DISCS) {
    const { data: bloques, error } = await supabase
      .from("workout_blocks")
      .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
      .eq("disciplines.code", DISC)
      .limit(LIMITE);
    if (error) throw error;

    const lista = (bloques ?? []).map((b) => ({
      id: b.id,
      disciplina: DISC,
      zona: (b as unknown as { zones: { code: string } }).zones.code,
      objetivo: (b as unknown as { objectives: { code: string } }).objectives.code,
      nivel: (b as unknown as { athlete_levels: { n: number } }).athlete_levels.n,
    }));

    for (const b of lista) {
      const m = await medirBloque(supabase, b);
      if (!m) continue;
      todas.push(m);
      if (DETALLE.has(String(b.id))) {
        const { data: filas } = await supabase
          .from("workouts").select("id").eq("block_id", b.id)
          .not("variation_index", "is", null).order("variation_index").limit(1);
        const res = await proponerMatrizCelda({ workout_id: filas![0]!.id });
        salida.push(...pintar(m, res.ok ? res.data : {}));
      }
    }
  }

  /* ── Resumen por disciplina ──────────────────────────────────────────────*/
  const R: string[] = [];
  for (const DISC of DISCS) {
    const xs = todas.filter((t) => t.disciplina === DISC);
    const ok = xs.filter((t) => t.medible);
    const suma = (f: (t: MedidaDeMatriz) => number) => ok.reduce((a, t) => a + f(t), 0);
    const unidades = new Map<string, number>();
    for (const t of ok) unidades.set(t.unidad!, (unidades.get(t.unidad!) ?? 0) + 1);
    const motivos = new Map<string, number>();
    for (const t of xs.filter((t) => !t.medible)) {
      const k = (t.motivo ?? "").slice(0, 70);
      motivos.set(k, (motivos.get(k) ?? 0) + 1);
    }

    R.push(`\n═══ ${DISC.toUpperCase()} · ${xs.length} celdas con peldaños ═══`);
    R.push(`  MEDIBLES: ${ok.length}/${xs.length} (${((ok.length / Math.max(1, xs.length)) * 100).toFixed(1)}%)`);
    R.push(`  unidad: ${[...unidades].map(([u, n]) => `${u}=${n}`).join(" · ") || "—"}`);
    if (ok.length > 0) {
      R.push(`  filas por matriz: media ${(suma((t) => t.filas!) / ok.length).toFixed(2)} · min ${Math.min(...ok.map((t) => t.filas!))} · max ${Math.max(...ok.map((t) => t.filas!))}`);
      R.push(`  casillas ${suma((t) => t.casillas!)} · huecos ${suma((t) => t.huecos!)} (${((suma((t) => t.huecos!) / Math.max(1, suma((t) => t.casillas!) + suma((t) => t.huecos!))) * 100).toFixed(1)}% de la rejilla)`);
      R.push(`  VOLUMEN · casillas fuera de la banda ±${VOLUME_TOLERANCE * 100}%: ${suma((t) => t.casillasFueraDeBanda!)} · desvío máx observado ${(Math.max(...ok.map((t) => t.desvioMax!)) * 100).toFixed(2)}%`);
      R.push(`  VOLUMEN · columnas cuyo escalón real se aleja >${STEP_TOLERANCE * 100}pp del pedido: ${suma((t) => t.pasosFueraDeTolerancia!)}`);
      R.push(`  FRACCIONAMIENTO · inversiones de continuidad en columna: ${suma((t) => t.inversionesContinuidad!)}`);
      R.push(`  FRACCIONAMIENTO · formas repetidas dentro de una columna: ${suma((t) => t.formasRepetidasEnColumna!)} · en toda la matriz: ${suma((t) => t.formasRepetidasEnMatriz!)}`);
      R.push(`  FRACCIONAMIENTO · filas con alguna casilla fuera de su banda: ${suma((t) => t.filasDesalineadas!)} · spread máx dentro de una fila ${(Math.max(...ok.map((t) => t.spreadMaxDeFila!)) * 100).toFixed(1)}%`);
      R.push(`  SU ESCALERA · peldaños con fila: ${suma((t) => t.anclasConFila!)}/${suma((t) => t.anclasMedibles!)} · matrices que contienen su semilla: ${ok.filter((t) => t.semillaCabe).length}/${ok.length}`);
      R.push(`  TECHO · con techo medido: ${ok.filter((t) => t.techo !== null).length}/${ok.length} · eje detenido en el techo: ${ok.filter((t) => t.ejeParadoEnTecho).length}`);
      R.push(`  AVISOS · ${suma((t) => t.avisos!)} en total · de hueco FALSOS: ${suma((t) => t.avisosHuecoFalsos!)} · de techo FALSOS: ${suma((t) => t.avisosTechoFalsos!)}`);
      R.push(`  VOCABULARIO · casillas con pieza que él no escribe aquí: ${suma((t) => t.fueraDeVocabulario!)} (variación, NO defecto)`);
    }
    if (motivos.size > 0) {
      R.push(`  motivos de «no medible»:`);
      for (const [k, v] of [...motivos].sort((a, b) => b[1] - a[1])) R.push(`   ${String(v).padStart(4)} × ${k}…`);
    }
  }

  console.log(salida.join("\n"));
  console.log(R.join("\n"));

  if (process.env.JSON) {
    writeFileSync(path.resolve(process.cwd(), process.env.JSON), JSON.stringify(todas, null, 2), "utf-8");
    console.log(`\nJSON: ${process.env.JSON}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
