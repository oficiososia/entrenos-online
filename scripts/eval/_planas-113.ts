/**
 * LAS "PLANAS": entrenos persistidos con `pieces=1, continuity=1, hardness=1`
 * que en realidad son SERIES.
 *
 * ¿Son la misma avería que el trabajo fuera de zona contado como recuperación?
 * Este script las cuenta, las clasifica por CAUSA y enseña ejemplos. SOLO
 * LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, inferTargetZone } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

function zoneRank(z: string): number | null {
  const m = /^Z(\d+)$/i.exec(z.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** ¿Su texto describe una SERIE? (`6x8'`, `3x(...)`, `12X25`) */
function pareceSerie(desc: string): boolean {
  return /\b\d+\s*[xX]\s*\(?\s*\d/.test(desc);
}

/** ¿Cuántas piezas de trabajo hay REALMENTE en el árbol, expandiendo repeats? */
function piezasDeTrabajoReales(steps: readonly Step[]): number {
  let n = 0;
  const visit = (list: readonly Step[], veces: number) => {
    for (const s of list) {
      const k = s.type === "repeat" ? Math.max(1, s.reps ?? 1) : 1;
      if (s.children?.length) {
        visit(s.children, veces * k);
        continue;
      }
      if (s.type === "rest") continue;
      if (((s.duration_s ?? 0) + (s.distance_m ?? 0)) <= 0) continue;
      n += veces;
    }
  };
  visit(steps, 1);
  return n;
}

/** ¿Hay algún `rest` o alguna salida `c/` escrita en el árbol? */
function tieneCorte(steps: readonly Step[]): { rest: boolean; salida: boolean } {
  let rest = false;
  let salida = false;
  const visit = (list: readonly Step[]) => {
    for (const s of list) {
      if (s.type === "rest") rest = true;
      if (typeof s.send_off_s === "number" && s.send_off_s > 0) salida = true;
      if (s.children?.length) visit(s.children);
    }
  };
  visit(steps);
  return { rest, salida };
}

async function main() {
  const filas: Array<{
    id: number;
    description: string | null;
    structure: unknown;
    block_id: number | null;
    pieces: number | null;
    continuity: number | null;
    hardness: number | null;
    density: number | null;
    metrics_computed_at: string | null;
  }> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("id, description, structure, block_id, pieces, continuity, hardness, density, metrics_computed_at")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as never as typeof filas));
    if (!data || data.length < PAGINA) break;
  }

  const bloqueZona = new Map<number, string>();
  const bloqueCoord = new Map<number, string>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const g = (k: string, f: string) => String((r[k] as never as Record<string, unknown>)[f]);
      const id = r["id"] as never as number;
      bloqueZona.set(id, g("zones", "code"));
      bloqueCoord.set(id, `${g("disciplines", "code")}·${g("zones", "code")}·${g("objectives", "code")}·N${g("athlete_levels", "n")}`);
    }
    if (!data || data.length < PAGINA) break;
  }

  const planas = filas.filter(
    (f) => f.pieces === 1 && Number(f.continuity) === 1 && Math.abs(Number(f.hardness) - 1) < 1e-9,
  );
  console.log(`PERSISTIDAS con pieces=1, continuity=1, hardness=1.000 : ${planas.length}`);

  const serie = planas.filter((f) => pareceSerie(f.description ?? ""));
  console.log(`  de ellas, su TEXTO es una serie (\\d+x…)            : ${serie.length}`);
  console.log(`  de ellas, su texto NO es una serie (continuo)      : ${planas.length - serie.length}`);

  // Clasificación por causa, sobre las que SÍ son series
  const causas = new Map<string, Array<{ id: number; desc: string; coord: string }>>();
  const anota = (causa: string, f: (typeof planas)[number]) => {
    if (!causas.has(causa)) causas.set(causa, []);
    causas.get(causa)!.push({
      id: f.id,
      desc: (f.description ?? "").trim().slice(0, 80),
      coord: f.block_id != null ? (bloqueCoord.get(f.block_id) ?? "?") : "(sin bloque)",
    });
  };

  for (const f of serie) {
    const st = f.structure as WorkoutStructure | null;
    if (!st?.steps?.length) {
      anota("sin structure", f);
      continue;
    }
    const cellZone = f.block_id != null ? bloqueZona.get(f.block_id) : undefined;
    const m = measureHardness(st, cellZone ? { cellZone } : undefined);
    if (!m.measurable) {
      anota("hoy NO medible (la fila persistida está obsoleta)", f);
      continue;
    }
    const target = inferTargetZone(st) ?? cellZone ?? "";
    const tRank = zoneRank(target);
    // ¿hay trabajo etiquetado en otra zona?
    let ajena = false;
    const unidad = m.unit ?? "m";
    const visit = (list: readonly Step[]) => {
      for (const s of list) {
        if (s.children?.length) {
          visit(s.children);
          continue;
        }
        if (s.type === "rest") continue;
        const z = s.target?.zone;
        if (typeof z !== "string") continue;
        const r = zoneRank(z);
        if (r === null || tRank === null || r === tRank) continue;
        if (((unidad === "s" ? s.duration_s : s.distance_m) ?? 0) > 0) ajena = true;
      }
    };
    visit(st.steps);

    const corte = tieneCorte(st.steps);
    const reales = piezasDeTrabajoReales(st.steps);

    if (m.pieces !== 1 || Math.abs(m.continuity - 1) > 1e-9) {
      anota(`DESINCRONIZADA: hoy mide piezas=${m.pieces} cont=${m.continuity.toFixed(3)}`, f);
    } else if (ajena) {
      anota("trabajo fuera de zona contado como recuperación", f);
    } else if (reales > 1 && !corte.rest && !corte.salida) {
      anota("SU TEXTO no anota descanso: el aplanado funde las repeticiones", f);
    } else if (reales > 1) {
      anota(`otra causa (piezas reales=${reales}, rest=${corte.rest}, salida=${corte.salida})`, f);
    } else {
      anota("de verdad es una sola pieza (el `Nx` no es de trabajo)", f);
    }
  }

  console.log(`\n── CAUSA de las ${serie.length} que son series ──`);
  for (const [c, lista] of [...causas].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n  ${lista.length}  ${c}`);
    for (const l of lista.slice(0, 6)) console.log(`       ${l.id} ${l.coord}  «${l.desc}»`);
  }

  // Las NO-serie, para enseñar que están bien
  console.log(`\n── muestra de las ${planas.length - serie.length} que NO son series (bien medidas) ──`);
  for (const f of planas.filter((x) => !pareceSerie(x.description ?? "")).slice(0, 8))
    console.log(`  ${f.id}  «${(f.description ?? "").trim().slice(0, 70)}»`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
