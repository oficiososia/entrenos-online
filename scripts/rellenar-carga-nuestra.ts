/**
 * scripts/rellenar-carga-nuestra.ts — calcula NUESTRA carga (TSS, IF, ECO, su
 * base y, si no hay TSS, el motivo) de TODAS las actividades de intervals.icu
 * ya guardadas, con los umbrales del atleta de cada día y sus streams.
 *
 * Por qué: el 28-oct-2026 el dueño decidió «los TSS los tenemos que calcular
 * nosotros de todo, igual que los ECOs; no nos fiamos de intervals en los
 * cálculos». La base y las apps dejan de tomar la carga de intervals.icu
 * (`training_load`); lo que estaba guardado sin TSS nuestro se queda sin carga
 * hasta que esto lo rellene.
 *
 * EL MISMO CÁLCULO QUE LA APP: `planearCarga` (lib/actividades/metrics-backfill.ts),
 * la fase 1 de `backfillTssForAthlete` («Traer actividades», «Recalcular
 * TSS»), con `forceAll`. Aquí solo se escriben las filas de
 * `intervals_activities` (las de TrainingPeaks que van solas no se tocan).
 *
 * REQUISITO para escribir: la migración 20261028140000_carga_nuestra.sql
 * aplicada (columnas `eco`, `carga_base`, `carga_motivo`). La pasada en seco
 * funciona sin ella.
 *
 * USO (por defecto NO escribe: cuenta y enseña lo que cambiaría):
 *   npx dotenvx run -f .env.local --quiet -- npx tsx \
 *     --tsconfig scripts/eval/tsconfig.v2.json scripts/rellenar-carga-nuestra.ts \
 *     [--athlete=<uuid>] [--detalle]
 *   ... --apply --backup=<ruta.json>
 *   ... --deshacer=<ruta.json>
 *
 * DESHACER: la copia (`--backup`) guarda, de cada fila que se va a tocar, lo
 * que tenía antes (`tss`, `if_factor`, `eco`, `carga_base`, `carga_motivo`);
 * `--deshacer=<copia>` lo vuelve a poner tal cual.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { planearCarga, type Trabajo } from "@/lib/actividades/metrics-backfill";

type SC = SupabaseClient<Database>;

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const DETALLE = process.argv.includes("--detalle");
const ATLETA = arg("athlete");
const BACKUP = arg("backup");
const DESHACER = arg("deshacer");
const A_LA_VEZ = 8;
const POR_CONSULTA = 100;

interface Copia {
  id: string;
  tss: number | null;
  if_factor: number | null;
  eco: number | null;
  carga_base: string | null;
  carga_motivo: string | null;
}

function cliente(): SC {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/** Los atletas con actividades de intervals.icu (o el de `--athlete`). */
async function atletas(sb: SC): Promise<Array<{ id: string; nombre: string }>> {
  const { data, error } = await sb.from("athletes").select("id, first_name, last_name").order("first_name");
  if (error) throw new Error(`atletas: ${error.message}`);
  const todos = (data ?? []).map((a) => ({ id: a.id, nombre: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() }));
  if (ATLETA) return todos.filter((a) => a.id === ATLETA);
  const con: typeof todos = [];
  for (const a of todos) {
    const { count, error: e } = await sb.from("intervals_activities").select("id", { count: "exact", head: true }).eq("athlete_id", a.id);
    if (e) throw new Error(`contando actividades: ${e.message}`);
    if ((count ?? 0) > 0) con.push(a);
  }
  return con;
}

/** Lo que tienen ahora las filas (para la copia y para comparar). */
async function antes(sb: SC, ids: readonly string[]): Promise<Map<string, Copia & { training_load: number | null }>> {
  const out = new Map<string, Copia & { training_load: number | null }>();
  for (let i = 0; i < ids.length; i += POR_CONSULTA) {
    // Con las columnas nuevas si existen; sin ellas (migración sin aplicar), sin.
    let r = await sb
      .from("intervals_activities")
      .select("id, tss, if_factor, eco, carga_base, carga_motivo, training_load")
      .in("id", ids.slice(i, i + POR_CONSULTA));
    if (r.error && ["42703", "PGRST204"].includes(r.error.code ?? "")) {
      r = (await sb
        .from("intervals_activities")
        .select("id, tss, if_factor, training_load")
        .in("id", ids.slice(i, i + POR_CONSULTA))) as typeof r;
    }
    if (r.error) throw new Error(`leyendo lo de antes: ${r.error.message}`);
    for (const f of (r.data ?? []) as Array<Record<string, unknown>>) {
      const num = (v: unknown) => (v == null ? null : Number(v));
      out.set(String(f.id), {
        id: String(f.id),
        tss: num(f.tss),
        if_factor: num(f.if_factor),
        eco: num(f.eco),
        carga_base: (f.carga_base as string | null) ?? null,
        carga_motivo: (f.carga_motivo as string | null) ?? null,
        training_load: num(f.training_load),
      });
    }
  }
  return out;
}

async function escribir(sb: SC, filas: ReadonlyArray<Copia>): Promise<number> {
  let n = 0;
  for (let i = 0; i < filas.length; i += A_LA_VEZ) {
    const tanda = await Promise.all(
      filas.slice(i, i + A_LA_VEZ).map(async (f) => {
        const { data, error } = await sb
          .from("intervals_activities")
          .update({ tss: f.tss, if_factor: f.if_factor, eco: f.eco, carga_base: f.carga_base, carga_motivo: f.carga_motivo })
          .eq("id", f.id)
          .select("id");
        if (error) throw new Error(`escribiendo ${f.id}: ${error.message}`);
        return data?.length ?? 0;
      }),
    );
    n += tanda.reduce((s, x) => s + x, 0);
  }
  return n;
}

const fmt = (v: number | null | undefined) => (v == null ? "—" : String(Math.round(v * 10) / 10));

async function main() {
  const sb = cliente();

  if (DESHACER) {
    const copia = JSON.parse(readFileSync(DESHACER, "utf8")) as Copia[];
    const n = await escribir(sb, copia);
    console.log(`Deshecho: ${n} de ${copia.length} filas devueltas a lo de antes.`);
    return;
  }
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");

  const plan: Array<{ atleta: string; t: Trabajo & { actividad: { start_date_local: string; sport_type: string | null } } }> = [];
  for (const a of await atletas(sb)) {
    const p = await planearCarga(sb, a.id, { forceAll: true });
    if (!p.ok) throw new Error(`no se pudo calcular la carga de ${a.nombre} (${a.id}): mira el error de arriba`);
    for (const t of p.trabajos) if (t.tabla === "intervals_activities") plan.push({ atleta: a.nombre, t });
  }

  const previo = await antes(sb, plan.map((x) => x.t.filaId));
  const conTss = plan.filter((x) => x.t.tss != null);
  const sinTss = plan.filter((x) => x.t.tss == null);
  const porMotivo = new Map<string, number>();
  for (const x of sinTss) porMotivo.set(x.t.motivo ?? "?", (porMotivo.get(x.t.motivo ?? "?") ?? 0) + 1);
  const porBase = new Map<string, number>();
  for (const x of conTss) porBase.set(x.t.base ?? "?", (porBase.get(x.t.base ?? "?") ?? 0) + 1);
  const cambian = plan.filter((x) => {
    const b = previo.get(x.t.filaId);
    return !b || b.tss !== x.t.tss || b.if_factor !== x.t.ifFactor || b.eco !== x.t.eco || b.carga_base !== x.t.base || b.carga_motivo !== x.t.motivo;
  });
  const antesSinTss = plan.filter((x) => previo.get(x.t.filaId)?.tss == null).length;

  console.log(`\nActividades de intervals.icu: ${plan.length}`);
  console.log(`  con TSS nuestro: ${conTss.length}  (${[...porBase].map(([k, v]) => `${k} ${v}`).join(" · ")})`);
  console.log(`  sin TSS:         ${sinTss.length}  (${[...porMotivo].map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"})`);
  console.log(`  con ECO:         ${conTss.filter((x) => x.t.eco != null).length}`);
  console.log(`  antes sin TSS nuestro (contaban con la carga de intervals.icu o con nada): ${antesSinTss}`);
  console.log(`  filas que cambian: ${cambian.length}`);

  if (DETALLE) {
    console.log("\natleta | día | deporte | TSS antes → nuestro | carga icu | ECO | base | motivo");
    for (const x of plan) {
      const b = previo.get(x.t.filaId);
      console.log(
        [x.atleta, x.t.actividad.start_date_local.slice(0, 10), x.t.actividad.sport_type, `${fmt(b?.tss)} → ${fmt(x.t.tss)}`, fmt(b?.training_load), fmt(x.t.eco), x.t.base ?? "—", x.t.motivo ?? ""].join(" | "),
      );
    }
  }

  if (!APPLY) {
    console.log("\nEn seco: no se ha escrito nada. Para escribir: --apply --backup=<ruta.json>");
    return;
  }

  const copia: Copia[] = cambian.map((x) => {
    const b = previo.get(x.t.filaId);
    return { id: x.t.filaId, tss: b?.tss ?? null, if_factor: b?.if_factor ?? null, eco: b?.eco ?? null, carga_base: b?.carga_base ?? null, carga_motivo: b?.carga_motivo ?? null };
  });
  writeFileSync(BACKUP!, JSON.stringify(copia, null, 2));
  console.log(`\nCopia para deshacer: ${BACKUP} (${copia.length} filas).`);
  const n = await escribir(
    sb,
    cambian.map((x) => ({ id: x.t.filaId, tss: x.t.tss, if_factor: x.t.ifFactor, eco: x.t.eco, carga_base: x.t.base, carga_motivo: x.t.motivo })),
  );
  console.log(`Escritas: ${n} de ${cambian.length}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
