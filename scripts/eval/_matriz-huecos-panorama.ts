/**
 * ¿CUÁNTAS CASILLAS DE LA REJILLA ESTÁN EN BLANCO, Y POR QUÉ?
 *
 * Su encargo del 2026-08-18: las casillas vacías «se leen como “no cabe”, que
 * suena a fallo del sistema, cuando para él son huecos suyos por rellenar». La
 * pantalla ya no dice «no cabe»; lo que este barrido responde es la pregunta de
 * después: **de todos los huecos del catálogo, ¿cuántos chocan de verdad con un
 * tope suyo y cuántos son pura aritmética?** Es lo que decide cuántas casillas
 * llevan frase en tono de aviso y cuántas se quedan calladas invitando a
 * escribir — o sea, si la rejilla acaba siendo un muro de explicaciones.
 *
 * Barre TODAS las celdas del catálogo con el motor real (`construirMatrizCelda`)
 * y agrupa por `ClaseDeHueco`. Cero llamadas al modelo: es aritmética.
 * **Solo lectura** — no escribe ni una fila.
 *
 * Se pagina con `.range()` a propósito: PostgREST corta en 1.000 filas
 * (`db_max_rows`) y un `.limit(20000)` devuelve las mil primeras sin avisar. La
 * espina son ~3.400 peldaños; sin paginar, este informe mediría el 29% y lo
 * llamaría «el catálogo».
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { ClaseDeHueco } from "@/lib/workouts/cell-matrix";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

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

/** Toda la espina, en páginas de 1.000. Ver el docblock del módulo. */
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

  const clases = new Map<ClaseDeHueco, number>();
  let celdas = 0;
  let casillas = 0;
  let huecos = 0;
  let conTope = 0;
  /** Celdas donde MÁS DE LA MITAD de los huecos llevarían frase en ámbar. */
  const celdasRuidosas: Array<{ celda: string; conTope: number; huecos: number }> = [];
  /** Un ejemplo de cada clase, para poder leer la frase que verá el entrenador. */
  const ejemplos = new Map<ClaseDeHueco, string>();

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
      continue;
    }
    if (!m.medible) continue;

    celdas++;
    casillas += m.esqueleto.rows.length * m.esqueleto.volumes.length;
    huecos += m.huecos.length;

    let topesAqui = 0;
    for (const h of m.huecos) {
      clases.set(h.motivo.clase, (clases.get(h.motivo.clase) ?? 0) + 1);
      if (h.esTope) {
        conTope++;
        topesAqui++;
      }
      if (!ejemplos.has(h.motivo.clase)) {
        ejemplos.set(h.motivo.clase, `${clave} · fila ${h.fila} col ${h.col} → «${h.texto}»`);
      }
    }
    if (m.huecos.length > 0 && topesAqui * 2 > m.huecos.length) {
      celdasRuidosas.push({ celda: clave, conTope: topesAqui, huecos: m.huecos.length });
    }
  }

  const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);

  console.log(`\n${"=".repeat(68)}`);
  console.log("LOS HUECOS DE LA REJILLA: cuántos son, y cuántos tienen tope que citar");
  console.log("=".repeat(68));
  console.log(`Celdas-nivel con rejilla: ${celdas}`);
  console.log(`Casillas totales:         ${casillas}`);
  console.log(`  · con forma:            ${casillas - huecos}  (${pct(casillas - huecos, casillas)})`);
  console.log(`  · en blanco (huecos):   ${huecos}  (${pct(huecos, casillas)})`);
  console.log(`\nDE LOS HUECOS`);
  console.log(`  · con TOPE que citar (llevan frase en ámbar): ${conTope}  (${pct(conTope, huecos)})`);
  console.log(`  · sin tope (se quedan callados, solo invitan): ${huecos - conTope}  (${pct(huecos - conTope, huecos)})`);

  console.log(`\nPOR CLASE`);
  for (const [k, v] of [...clases.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(v).padStart(5)}  ${k}  (${pct(v, huecos)})`);
  }

  console.log(`\nUNA FRASE DE CADA CLASE, tal cual la leerá él`);
  for (const [k, v] of ejemplos) console.log(`  [${k}] ${v}`);

  console.log(`\n¿SE CONVIERTE ALGUNA CELDA EN UN MURO? (>50% de sus huecos con frase)`);
  console.log(`  celdas así: ${celdasRuidosas.length} de ${celdas}`);
  for (const c of celdasRuidosas.sort((a, b) => b.conTope - a.conTope).slice(0, 10)) {
    console.log(`  ${String(c.conTope).padStart(3)}/${c.huecos}  ${c.celda}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
