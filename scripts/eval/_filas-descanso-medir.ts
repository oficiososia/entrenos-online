/**
 * ¿CON QUÉ VARA SE SEPARAN DOS DESCANSOS? MEDIDO EN SUS PROPIAS ESCALERAS.
 *
 * Al meter el descanso en el eje de filas hace falta decidir cuándo dos
 * descansos son «la misma fila». La vara de la continuidad (±15% RELATIVO,
 * `CONTINUITY_MATCH_RATIO`) no vale aquí y está medido: su escalera de
 * carrera·Z4·activar·N1 son diez `10x2'Z4` con descansos de 2' a 30" en pasos
 * de 10", y de 2' a 1'50" hay un 8,3% — por debajo del 15%, así que los diez
 * primeros peldaños colapsarían en tres filas en vez de diez.
 *
 * La magnitud sin unidad que sí se puede comparar entre natación (metros) y
 * carrera (segundos) es el **descanso RELATIVO a la pieza**:
 *
 *     descansoRelativo = recuperación / trabajo
 *
 * `r=2'` sobre piezas de `2'` vale 1,00; `r=30"` sobre `2'` vale 0,25; `r=100Z1`
 * sobre `100` vale 1,00. Su escalera de arriba da 1,00 · 0,92 · 0,83 … 0,25:
 * pasos de 0,083 exactos.
 *
 * Esto mide la distribución REAL de esos pasos en todo el catálogo, para elegir
 * el umbral con datos y no con gusto.
 *
 * SOLO LECTURA. Paginado.
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { estructuraDePeldano, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import { sameContinuity, VOLUME_TOLERANCE } from "@/lib/workouts/cell-matrix";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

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

interface M {
  id: number;
  texto: string;
  disciplina: string;
  volumen: number;
  continuidad: number;
  piezaEfectiva: number;
  trozos: number;
  trozosEfectivos: number;
  descansoRelativo: number | null;
  uniforme: boolean;
}

const UMBRALES = [0.03, 0.05, 0.0833, 0.1, 0.15, 0.2];

function mismaDosis(a: number, b: number): boolean {
  const escala = Math.max(a, b);
  return escala === 0 ? true : Math.abs(a - b) / escala <= VOLUME_TOLERANCE;
}

async function main() {
  const data = await leerEspina();

  const porCelda = new Map<string, Array<{ p: PeldanoDeCelda; disciplina: string; zona: string }>>();
  for (const r of data) {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    const disciplina = g("disciplines", "code");
    const zona = g("zones", "code");
    const clave = `${disciplina}|${zona}|${g("objectives", "code")}|${(wb as never as { athlete_levels: { n: number } }).athlete_levels.n}`;
    porCelda.set(clave, [
      ...(porCelda.get(clave) ?? []),
      {
        p: {
          id: (r as never as { id: number }).id,
          texto: ((r as never as { description: string | null }).description ?? "").trim(),
          structure: (r as never as { structure: unknown }).structure,
          indice: (r as never as { variation_index: number | null }).variation_index,
        },
        disciplina,
        zona,
      },
    ]);
  }

  const saltos: number[] = [];
  const filasPorUmbral = new Map<number, number>(UMBRALES.map((u) => [u, 0]));
  const desmontadosPorUmbral = new Map<number, number>(UMBRALES.map((u) => [u, 0]));
  let montones = 0;
  let conDescanso = 0;
  let sinDescanso = 0;
  const porDisciplina = new Map<string, { con: number; sin: number }>();

  for (const [, grupo] of porCelda) {
    const medidos: M[] = [];
    for (const { p, disciplina, zona } of grupo) {
      const st = estructuraDePeldano(p, disciplina as DisciplineCode, zona);
      if (!st) continue;
      const h = measureHardness(st, { targetZone: zona });
      if (!h.measurable || h.zoneSeconds <= 0 || h.unit === null) continue;
      const piezaEfectiva = h.zoneSeconds * h.shapeContinuity;
      // EL DESCANSO QUE SÍ SE HA PODIDO CONTAR, siempre — no solo cuando
      // `densityReliable`. `measureHardness` ya suma Únicamente los tramos que
      // están en la unidad del trabajo y marca los demás con `crossUnit`
      // (amount 0), así que este número no estima nada: es lo que hay escrito.
      // `2x(5x50 c/1’)r’;200Z1` trae 200 m de Z1 contables y `10x50 c/1’` no
      // trae ninguno — la DIFERENCIA entre los dos es legible aunque el descanso
      // que esconde la salida no lo sea, y `densityReliable` lo dice aparte.
      const descansoRelativo = h.effectivePieces > 1 ? h.recoverySeconds / h.zoneSeconds : null;
      if (h.densityReliable) conDescanso++;
      else sinDescanso++;
      const d = porDisciplina.get(disciplina) ?? { con: 0, sin: 0 };
      if (h.densityReliable) d.con++;
      else d.sin++;
      porDisciplina.set(disciplina, d);
      medidos.push({
        id: p.id,
        texto: p.texto,
        disciplina,
        volumen: Math.round(h.zoneSeconds),
        continuidad: h.shapeContinuity,
        piezaEfectiva,
        trozos: h.pieces,
        trozosEfectivos: h.effectivePieces,
        descansoRelativo,
        uniforme: h.effectivePieces > 0 && h.pieces / h.effectivePieces <= 1 + 1e-6,
      });
    }

    // LOS MONTONES DE HOY, y qué umbral los desmonta.
    const visto = new Set<number>();
    for (const a of medidos) {
      if (visto.has(a.id)) continue;
      const juntos = medidos.filter(
        (b) => sameContinuity(a.continuidad, b.continuidad) && mismaDosis(a.volumen, b.volumen),
      );
      if (juntos.length < 2) continue;
      for (const j of juntos) visto.add(j.id);
      montones++;

      const conD = juntos.filter((x) => x.descansoRelativo !== null);
      // Los saltos entre descansos consecutivos DENTRO del montón: es la
      // granularidad con la que él escribe una escalera de descanso.
      const orden = [...conD].sort((x, y) => x.descansoRelativo! - y.descansoRelativo!);
      for (let i = 1; i < orden.length; i++) {
        const salto = orden[i]!.descansoRelativo! - orden[i - 1]!.descansoRelativo!;
        if (salto > 1e-9) saltos.push(salto);
      }
      for (const u of UMBRALES) {
        // ¿Se desmonta el montón con este umbral (contando también el reparto)?
        const clases = new Set<string>();
        for (const x of juntos) {
          const paso = x.descansoRelativo === null ? null : Math.round(x.descansoRelativo / u);
          clases.add(`${paso ?? "?"}|${x.uniforme ? "u" : "c"}`);
        }
        if (clases.size > 1) desmontadosPorUmbral.set(u, desmontadosPorUmbral.get(u)! + 1);
      }
    }

    // Cuántas FILAS distintas dan sus peldaños con cada umbral.
    for (const u of UMBRALES) {
      const filas: M[] = [];
      for (const m of medidos) {
        const igual = filas.some(
          (f) =>
            sameContinuity(f.continuidad, m.continuidad) &&
            f.uniforme === m.uniforme &&
            (f.descansoRelativo === null || m.descansoRelativo === null
              ? f.descansoRelativo === m.descansoRelativo
              : Math.abs(f.descansoRelativo - m.descansoRelativo) < u),
        );
        if (!igual) filas.push(m);
      }
      filasPorUmbral.set(u, filasPorUmbral.get(u)! + filas.length);
    }
  }

  saltos.sort((a, b) => a - b);
  const q = (p: number) => (saltos.length === 0 ? 0 : saltos[Math.floor(saltos.length * p)] ?? 0);

  console.log(`\n${"=".repeat(72)}`);
  console.log("EL DESCANSO COMO EJE — con qué vara se separan dos filas");
  console.log("=".repeat(72));
  console.log(`Peldaños con descanso LEGIBLE:   ${conDescanso}`);
  console.log(`Peldaños sin descanso legible:   ${sinDescanso}`);
  console.log(`\nPOR DISCIPLINA`);
  for (const [d, v] of [...porDisciplina.entries()].sort()) {
    console.log(`  ${d.padEnd(10)}  legible ${String(v.con).padStart(5)}   no legible ${String(v.sin).padStart(5)}`);
  }

  console.log(`\nSALTOS DE DESCANSO RELATIVO entre peldaños que hoy comparten casilla (${saltos.length} saltos)`);
  console.log(`  mínimo   ${q(0).toFixed(4)}`);
  console.log(`  p10      ${q(0.1).toFixed(4)}`);
  console.log(`  mediana  ${q(0.5).toFixed(4)}`);
  console.log(`  p90      ${q(0.9).toFixed(4)}`);
  console.log(`  máximo   ${(saltos[saltos.length - 1] ?? 0).toFixed(4)}`);

  console.log(`\nEFECTO DE CADA UMBRAL (montones de hoy: ${montones})`);
  for (const u of UMBRALES) {
    console.log(
      `  umbral ${u.toFixed(4)}  →  desmonta ${String(desmontadosPorUmbral.get(u)).padStart(4)} montones  ·  filas de sus peldaños: ${filasPorUmbral.get(u)}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
